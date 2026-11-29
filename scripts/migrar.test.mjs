// Migração de um produto montado quando o plugin se chamava "esteira" (fsf / Mr. Whiz).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { migrar, temLegado, trocarIdentificadores } from "./migrar.mjs";
import { ensure } from "./ensure.mjs";

// gh falso em todos os testes (nenhuma chamada sai para o GitHub).
process.env.FSF_FAKE_GH = join(mkdtempSync(join(tmpdir(), "fsf-migrar-gh-")), "gh.log");

const T = (p) => readFileSync(new URL(`../templates/app/${p}`, import.meta.url), "utf8");

function produto(arquivos) {
  const dir = mkdtempSync(join(tmpdir(), "fsf-migrar-"));
  for (const [rel, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), conteudo);
  }
  return dir;
}
const ler = (dir, rel) => readFileSync(join(dir, rel), "utf8");

const ANTIGO = {
  "package.json": JSON.stringify({ name: "app", scripts: { build: "node scripts/esteira/migrate.mjs && next build", trace: "node scripts/esteira/traceability.mjs" } }, null, 2),
  "eslint.config.mjs": 'import esteiraDs from "./eslint-rules/esteira-ds.mjs";\nimport esteiraArch from "./eslint-rules/esteira-arch.mjs";\nexport default [esteiraDs, ...esteiraArch];\n',
  ".gitignore": "node_modules\n\n# esteira / Next.js\n.esteira/\n",
  ".github/workflows/esteira-piloto.yml": T("workflows/legacy/fsf-whiz-v9.yml"),
  ".github/workflows/esteira-gates.yml": T("workflows/legacy/fsf-gates-v3.yml"),
  ".github/workflows/ci.yml": T("workflows/legacy/ci-v4.yml"),
  "scripts/esteira/traceability.mjs": T("fsf/legacy/traceability-v2.mjs"),
  "scripts/esteira/migrate.mjs": T("fsf/legacy/migrate-v1.mjs"),
  "scripts/esteira/migracoes.mjs": T("fsf/legacy/migracoes-v1.mjs"),
  "eslint-rules/esteira-arch.mjs": T("eslint-rules/legacy/esteira-arch-v1.mjs"),
  "eslint-rules/esteira-ds.mjs": T("eslint-rules/legacy/esteira-ds-v1.mjs"),
  "src/app/page.tsx": '// eslint-disable-next-line esteira-ds/no-raw-styles\nexport const titulo = "Escala do piloto da esteira 3";\n',
  "docs/arquitetura.md": "Rode /esteira:dev. O lint esteira-arch/camadas barra imports.\n",
  ".esteira/diario/relato.md": "relato",
};

test("produto com os templates antigos sem customização: tudo vai para os nomes novos, igual aos templates atuais", () => {
  const dir = produto(ANTIGO);
  assert.equal(temLegado(dir), true);
  const r = migrar({ cwd: dir });
  assert.equal(r.ok, true, r.error);
  for (const [rel, tpl] of [
    [".github/workflows/fsf-whiz.yml", "workflows/fsf-whiz.yml"],
    [".github/workflows/fsf-gates.yml", "workflows/fsf-gates.yml"],
    [".github/workflows/ci.yml", "workflows/ci.yml"],
    ["scripts/fsf/traceability.mjs", "fsf/traceability.mjs"],
    ["scripts/fsf/migrate.mjs", "fsf/migrate.mjs"],
    ["scripts/fsf/migracoes.mjs", "fsf/migracoes.mjs"],
    ["eslint-rules/fsf-arch.mjs", "eslint-rules/fsf-arch.mjs"],
    ["eslint-rules/fsf-ds.mjs", "eslint-rules/fsf-ds.mjs"],
  ]) assert.equal(ler(dir, rel), T(tpl), rel);
  for (const rel of [".github/workflows/esteira-piloto.yml", ".github/workflows/esteira-gates.yml", "scripts/esteira", "eslint-rules/esteira-ds.mjs"]) assert.equal(existsSync(join(dir, rel)), false, rel);
  assert.match(ler(dir, "package.json"), /node scripts\/fsf\/migrate\.mjs && next build/);
  assert.equal(ler(dir, "eslint.config.mjs"), 'import fsfDs from "./eslint-rules/fsf-ds.mjs";\nimport fsfArch from "./eslint-rules/fsf-arch.mjs";\nexport default [fsfDs, ...fsfArch];\n');
  assert.match(ler(dir, ".gitignore"), /^\.fsf\/$/m);
  assert.match(ler(dir, "docs/arquitetura.md"), /\/fsf:dev\. O lint fsf-arch\/camadas/);
  assert.equal(ler(dir, ".fsf/diario/relato.md"), "relato");
  // conteúdo do produto: só o identificador da regra muda, o texto ("piloto", "esteira") fica
  assert.equal(ler(dir, "src/app/page.tsx"), '// eslint-disable-next-line fsf-ds/no-raw-styles\nexport const titulo = "Escala do piloto da esteira 3";\n');
  assert.ok(r.paths.includes(".github/workflows/esteira-piloto.yml") && r.paths.includes(".github/workflows/fsf-whiz.yml"), "o commit leva a remoção e o arquivo novo");
  assert.equal(temLegado(dir), false);
  // idempotente
  assert.deepEqual(migrar({ cwd: dir }).changed, []);
});

test("workflow customizado: vai para o caminho novo só com os nomes trocados, e a nota pede para conferir", () => {
  const custom = T("workflows/legacy/fsf-whiz-v9.yml") + "\n# meu passo extra: avisa no Slack\n";
  const dir = produto({ "package.json": "{}", ".github/workflows/esteira-piloto.yml": custom });
  const r = migrar({ cwd: dir });
  const novo = ler(dir, ".github/workflows/fsf-whiz.yml");
  assert.match(novo, /meu passo extra/);
  assert.match(novo, /^name: fsf-whiz$/m);
  assert.match(novo, /secrets\.FSF_WHIZ_TOKEN/);
  assert.doesNotMatch(novo, /ESTEIRA_|esteira-piloto|\/esteira:/);
  assert.ok(r.notes.some((n) => /fsf-whiz\.yml foi customizado/.test(n)), r.notes.join("\n"));
});

test("arquivo novo já existe: não sobrescreve nem apaga o antigo", () => {
  const dir = produto({ "package.json": "{}", ".github/workflows/esteira-gates.yml": "antigo", ".github/workflows/fsf-gates.yml": "novo" });
  const r = migrar({ cwd: dir });
  assert.equal(ler(dir, ".github/workflows/fsf-gates.yml"), "novo");
  assert.equal(ler(dir, ".github/workflows/esteira-gates.yml"), "antigo");
  assert.ok(r.notes.some((n) => /existem os dois/.test(n)));
});

test("secrets e variáveis com o nome antigo saem na lista do que renomear no GitHub", () => {
  const dir = produto({ "package.json": "{}", ".gitignore": ".esteira/\n" });
  process.env.FSF_FAKE_GH_SECRETS = JSON.stringify([{ name: "ESTEIRA_PILOTO_TOKEN" }]);
  process.env.FSF_FAKE_GH_VARIABLES = JSON.stringify([{ name: "ESTEIRA_AUTOMERGE" }, { name: "FSF_WHIZ_SPEC" }, { name: "ESTEIRA_PILOTO_SPEC" }]);
  try {
    const r = migrar({ cwd: dir });
    assert.deepEqual(r.github.map((g) => `${g.antigo}>${g.novo}`), ["ESTEIRA_PILOTO_TOKEN>FSF_WHIZ_TOKEN", "ESTEIRA_AUTOMERGE>FSF_AUTOMERGE"]);
    assert.ok(r.notes.some((n) => /FSF_MIGRATE/.test(n)));
  } finally {
    delete process.env.FSF_FAKE_GH_SECRETS; delete process.env.FSF_FAKE_GH_VARIABLES;
  }
});

test("--check não muda nada; produto sem legado não é migrado", () => {
  const dir = produto(ANTIGO);
  assert.equal(migrar({ cwd: dir, check: true }).legado, true);
  assert.equal(existsSync(join(dir, ".github/workflows/esteira-piloto.yml")), true);
  const limpo = produto({ "package.json": "{}", ".gitignore": ".fsf/\n" });
  assert.deepEqual(migrar({ cwd: limpo }), { ok: true, legado: false, changed: [], removed: [], notes: [], github: [], paths: [] });
});

test("ensure recusa produto com os nomes antigos e manda migrar pelo /fsf:setup", () => {
  const r = ensure("tests", { cwd: produto(ANTIGO), "skip-install": true });
  assert.equal(r.ok, false);
  assert.match(r.error, /\/fsf:setup/);
});

test("trocarIdentificadores mexe só em identificadores", () => {
  assert.equal(trocarIdentificadores("gh workflow run esteira-piloto.yml; /esteira:piloto 12; vars.ESTEIRA_AUTOMERGE"), "gh workflow run fsf-whiz.yml; /fsf:whiz 12; vars.FSF_AUTOMERGE");
  assert.equal(trocarIdentificadores("O piloto da esteira pousou."), "O piloto da esteira pousou.");
});
