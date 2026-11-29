import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSpec, parseTests, analyze, run, parseRegras, checkRegra } from "../templates/app/esteira/traceability.mjs";

const spec = (issue, status, acs) => `---\nissue: ${issue}\nepic: 2\nslug: x\nstatus: ${status}\n---\n\n# #${issue}\n\n${acs.map((a) => `#### ${a} — título\n\n\`\`\`gherkin\nCenário: x\n\`\`\``).join("\n\n")}\n`;

test("parseSpec lê issue, status e ACs (status ausente = backlog)", () => {
  assert.deepEqual(parseSpec(spec(12, "dev", ["AC-12.1", "AC-12.2"])), { issue: 12, status: "dev", invalidStatus: null, acs: ["AC-12.1", "AC-12.2"] });
  assert.equal(parseSpec("---\nissue: 3\n---\n").status, "backlog");
  assert.deepEqual(parseSpec("texto citando AC-9.1 fora de cabeçalho").acs, []);
});

test("parseTests: test e test.only contam; skip e fixme não; aspas e crases; vários IDs", () => {
  const src = `
    test("AC-12.1 — inicia", async () => {});
    test.only('AC-12.2 e AC-12.3 — para', async () => {});
    test(\`AC-12.4 — vazio\`, async () => {});
    test.skip("AC-12.5 — depois", async () => {});
    test.fixme("AC-12.6 — quebrado", async () => {});
    test.describe("AC-12.7 — describe não conta", () => {});
    test("sem id", async () => {});
  `;
  assert.deepEqual(parseTests(src), { counted: ["AC-12.1", "AC-12.2", "AC-12.3", "AC-12.4"], skipped: ["AC-12.5", "AC-12.6"] });
});

test("só specs em dev/done são exigidas", () => {
  const r = analyze(
    [{ file: "a.md", status: "spec", acs: ["AC-1.1"] }, { file: "b.md", status: "dev", acs: ["AC-2.1", "AC-2.2"] }],
    [{ file: "e2e/2.spec.ts", counted: ["AC-2.1"], skipped: ["AC-2.2"] }],
  );
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing, [{ ac: "AC-2.2", spec: "b.md", skipped: true }]);
  assert.deepEqual(r.required, [{ spec: "b.md", status: "dev", acs: 2, covered: 1, regras: 0, regrasOk: 0 }]);
});

test("teste citando AC inexistente falha; tudo coberto passa", () => {
  assert.deepEqual(analyze([{ file: "b.md", status: "done", acs: ["AC-2.1"] }], [{ file: "t", counted: ["AC-2.1", "AC-9.9"], skipped: [] }]).unknown, [{ ac: "AC-9.9", tests: ["t"] }]);
  assert.equal(analyze([{ file: "b.md", status: "dev", acs: ["AC-2.1"] }], [{ file: "t", counted: ["AC-2.1"], skipped: [] }]).ok, true);
  assert.equal(analyze([], []).ok, true);
});

test("run lê docs/specs e e2e/ recursivo num repo", () => {
  const dir = mkdtempSync(join(tmpdir(), "esteira-trace-"));
  mkdirSync(join(dir, "docs/specs"), { recursive: true });
  mkdirSync(join(dir, "e2e/sub"), { recursive: true });
  writeFileSync(join(dir, "docs/specs/10-timer.md"), spec(10, "dev", ["AC-10.1", "AC-10.2"]));
  writeFileSync(join(dir, "docs/specs/11-outra.md"), spec(11, "design", ["AC-11.1"]));
  writeFileSync(join(dir, "e2e/sub/10-timer.spec.ts"), 'test("AC-10.1 — x", () => {});\ntest("AC-10.2 — y", () => {});\n');
  const r = run(dir);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.required, [{ spec: "docs/specs/10-timer.md", status: "dev", acs: 2, covered: 2, regras: 0, regrasOk: 0 }]);
});

test("revisão F3: teste comentado não conta (// e /* */), string com // não vira comentário", () => {
  const src = [
    '// test("AC-12.1 — comentado", () => {});',
    '/* test("AC-12.2 — bloco", () => {}); */',
    'test("AC-12.3 — url http://x.y // não é comentário", () => {});',
    'const t = `a ${"b"} c`; test(`AC-12.4 — template`, () => {});',
  ].join("\n");
  assert.deepEqual(parseTests(src), { counted: ["AC-12.3", "AC-12.4"], skipped: [] });
});

test("revisão F3: describe.skip/fixme e test.skip() no corpo não contam", () => {
  const src = `
    test.describe.skip("grupo", () => {
      test("AC-12.1 — dentro do describe pulado", async () => {});
    });
    describe.fixme("outro", () => { test("AC-12.2 — fixme", () => {}); });
    test("AC-12.3 — pula no corpo", async ({ browserName }) => {
      test.skip(browserName === "webkit", "motivo");
    });
    test("AC-12.4 — pula sempre", async () => { test.fixme(); });
    test("AC-12.5 — conta (parênteses no título)", async () => { expect(f("x)")).toBe(1); });
    test.describe("normal", () => { test("AC-12.6 — conta", () => {}); });
  `;
  assert.deepEqual(parseTests(src), { counted: ["AC-12.5", "AC-12.6"], skipped: ["AC-12.1", "AC-12.2", "AC-12.3", "AC-12.4"] });
});

test("revisão F3: status com BOM, aspas e comentário; status inválido falha", () => {
  assert.equal(parseSpec("﻿---\nissue: 1\nstatus: dev\n---\n").status, "dev");
  assert.equal(parseSpec('---\nstatus: "dev"\n---\n').status, "dev");
  assert.equal(parseSpec("---\nstatus: dev # em andamento\n---\n").status, "dev");
  const s = parseSpec("---\nstatus: desenvolvimento\n---\n");
  assert.equal(s.invalidStatus, "desenvolvimento");
  const r = analyze([{ file: "x.md", ...s }], []);
  assert.equal(r.ok, false);
  assert.deepEqual(r.invalid, [{ spec: "x.md", status: "desenvolvimento" }]);
});

test("revisão F3: spec em dev sem nenhum AC falha (0/0 não é cobertura)", () => {
  const r = analyze([{ file: "y.md", status: "dev", acs: [] }], []);
  assert.equal(r.ok, false);
  assert.deepEqual(r.empty, ["y.md"]);
});

// Seção "Regras de negócio" da spec 8 do Pauta (esteira-dryrun), resumida: o formato que a /esteira:spec escreve.
const TECNICA_PAUTA = `
## Técnica

### Regras de negócio
- \`diaDeHoje(agora: Date)\` em \`src/lib/domain/dia.ts\` — função pura. (AC-8.1)
- \`normalizarTexto(texto: string)\` em \`src/lib/domain/tarefas.ts\` — tira os espaços. (AC-8.3)
- \`anotarTarefa(db, aparelhoId: string, texto: string, agora: Date)\` em \`src/lib/domain/tarefas.ts\` — CTE. (AC-8.3)
- O texto do aviso é conteúdo fixo (\`src/components/hoje/aviso-do-aparelho.tsx\`), não uma regra.

### Contratos
- **Server action** \`anotar(texto: string)\` em \`src/app/(app)/actions.ts\` → resultado.
- Leitura: \`listarTarefasDeHoje(db, aparelhoId, agora)\` em \`src/lib/domain/tarefas.ts\` (fora das Regras: não exigida aqui).
`;

test("regras: lê só a seção Regras de negócio, sem repetir, e ignora arquivos fora do domínio", () => {
  assert.deepEqual(parseRegras(TECNICA_PAUTA), [
    { funcao: "diaDeHoje", arquivo: "src/lib/domain/dia.ts" },
    { funcao: "normalizarTexto", arquivo: "src/lib/domain/tarefas.ts" },
    { funcao: "anotarTarefa", arquivo: "src/lib/domain/tarefas.ts" },
  ]);
  assert.deepEqual(parseRegras("## Técnica\n\n### Regras de negócio\nNão se aplica: conteúdo fixo.\n"), []);
  assert.deepEqual(parseRegras("sem seção"), []);
  assert.equal(parseRegras(`${TECNICA_PAUTA}\n### Regras de negócio\n- \`diaDeHoje()\` em \`src/lib/domain/dia.ts\`\n`).length, 3, "a segunda seção não é lida");
});

const fontes = (mapa) => (p) => mapa[p] ?? null;
const DIA = `export function diaDeHoje(agora: Date) { return ""; }\nexport const formatar = () => "";\nfunction interna() {}\nexport { interna as outra };\n`;
const DIA_TESTE = `import { describe, it } from "vitest";\ndescribe("diaDeHoje", () => { it("x", () => {}); });\n`;

test("regras: exportada e com describe passa; cada falta tem a sua mensagem", () => {
  const r = { funcao: "diaDeHoje", arquivo: "src/lib/domain/dia.ts" };
  assert.equal(checkRegra(r, fontes({ "src/lib/domain/dia.ts": DIA, "src/lib/domain/dia.test.ts": DIA_TESTE })), null);
  assert.match(checkRegra(r, fontes({})), /dia\.ts não existe/);
  assert.match(checkRegra(r, fontes({ "src/lib/domain/dia.ts": "function diaDeHoje() {}\n" })), /não exporta diaDeHoje/);
  assert.match(checkRegra(r, fontes({ "src/lib/domain/dia.ts": "// export function diaDeHoje() {}\n" })), /não exporta/, "comentado não conta");
  assert.match(checkRegra(r, fontes({ "src/lib/domain/dia.ts": "export function diaDeHojeEmSP() {}\n" })), /não exporta/, "prefixo não conta");
  assert.match(checkRegra(r, fontes({ "src/lib/domain/dia.ts": DIA })), /dia\.test\.ts não existe/);
  assert.match(checkRegra(r, fontes({ "src/lib/domain/dia.ts": DIA, "src/lib/domain/dia.test.ts": `it("diaDeHoje", () => {});\n` })), /não tem describe\("diaDeHoje"\)/);
  assert.match(checkRegra(r, fontes({ "src/lib/domain/dia.ts": DIA, "src/lib/domain/dia.test.ts": `// describe("diaDeHoje", () => {});\n` })), /não tem describe/, "describe comentado não conta");
});

test("regras: export const, export async e export { } valem; describe com crase e título composto também", () => {
  const ok = (codigo, teste, funcao = "f") => checkRegra({ funcao, arquivo: "src/lib/domain/x.ts" }, fontes({ "src/lib/domain/x.ts": codigo, "src/lib/domain/x.test.ts": teste }));
  assert.equal(ok("export const f = async (db) => db;\n", 'describe("f", () => {});'), null);
  assert.equal(ok("export async function f(db) {}\n", "describe(`f — regras`, () => {});"), null);
  assert.equal(ok("async function g() {}\nexport { g as f };\n", "describe('f', () => {});"), null);
  assert.match(ok("export async function f(db) {}\n", 'describe("fx", () => {});'), /não tem describe/);
});

test("regras: run cobra só specs em dev/done e reprova regra sem teste de unidade", () => {
  const dir = mkdtempSync(join(tmpdir(), "esteira-trace-regras-"));
  mkdirSync(join(dir, "docs/specs"), { recursive: true });
  mkdirSync(join(dir, "e2e"), { recursive: true });
  mkdirSync(join(dir, "src/lib/domain"), { recursive: true });
  const comRegras = (n, status) => spec(n, status, [`AC-${n}.1`]) + TECNICA_PAUTA;
  writeFileSync(join(dir, "docs/specs/8-abrir.md"), comRegras(8, "dev"));
  writeFileSync(join(dir, "docs/specs/12-editar.md"), comRegras(12, "spec").replace(/dia\.ts/g, "nao-existe.ts"));
  writeFileSync(join(dir, "e2e/8.spec.ts"), 'test("AC-8.1 — x", () => {});\n');
  writeFileSync(join(dir, "src/lib/domain/dia.ts"), DIA);
  writeFileSync(join(dir, "src/lib/domain/dia.test.ts"), DIA_TESTE);
  writeFileSync(join(dir, "src/lib/domain/tarefas.ts"), "export function normalizarTexto() {}\nexport async function anotarTarefa() {}\n");
  writeFileSync(join(dir, "src/lib/domain/tarefas.test.ts"), 'describe("normalizarTexto", () => {});\n');
  const r = run(dir);
  assert.equal(r.ok, false);
  assert.deepEqual(r.rules, [{ funcao: "anotarTarefa", arquivo: "src/lib/domain/tarefas.ts", spec: "docs/specs/8-abrir.md", problema: 'src/lib/domain/tarefas.test.ts não tem describe("anotarTarefa")' }]);
  assert.deepEqual(r.required.map((s) => [s.spec, s.regrasOk, s.regras]), [["docs/specs/8-abrir.md", 2, 3]]);
  writeFileSync(join(dir, "src/lib/domain/tarefas.test.ts"), 'describe("normalizarTexto", () => {});\ndescribe("anotarTarefa", () => {});\n');
  assert.equal(run(dir).ok, true);
});
