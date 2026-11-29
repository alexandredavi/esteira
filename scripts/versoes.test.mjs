// A versão do shadcn é fixada em setup.mjs (VERSIONS) para quem assiste reproduzir o vídeo.
// Skills e workflows citam a mesma versão: este teste quebra se uma delas ficar para trás.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { VERSIONS } from "./setup.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const skills = readdirSync(new URL("skills/", root)).map((s) => `skills/${s}/SKILL.md`);
const workflows = readdirSync(new URL("templates/app/workflows/", root)).filter((f) => f.endsWith(".yml")).map((f) => `templates/app/workflows/${f}`);
const allowedTools = (p) => /^allowed-tools: (.*)$/m.exec(read(p))?.[1] ?? "";

test("toda menção a shadcn@<versão> nas skills e nos workflows atuais usa VERSIONS.shadcn", () => {
  for (const p of [...skills, ...workflows]) {
    for (const [, v] of read(p).matchAll(/shadcn@([\w.-]+)/g)) assert.equal(v, VERSIONS.shadcn, `${p} cita shadcn@${v}`);
  }
});

test("prototipo, dev e design-system liberam as consultas de leitura do shadcn (Bash e PowerShell)", () => {
  for (const s of ["prototipo", "dev", "design-system"]) {
    const tools = allowedTools(`skills/${s}/SKILL.md`);
    for (const cmd of ["search", "view", "info"]) {
      for (const shell of ["Bash", "PowerShell"]) {
        assert.ok(tools.includes(`${shell}(npx shadcn@${VERSIONS.shadcn} ${cmd} *)`), `${s}: falta ${shell} ${cmd}`);
      }
    }
  }
});

test("nenhuma skill libera o shadcn com versão solta nem comandos que mudam o projeto além do add", () => {
  for (const p of skills) {
    const tools = allowedTools(p);
    assert.doesNotMatch(tools, /npx shadcn(@latest)?\s/, `${p}: shadcn sem versão fixa`);
    assert.doesNotMatch(tools, /shadcn@[\w.-]+ (init|apply|migrate|eject|build|mcp)\b/, `${p}: comando do shadcn que altera o projeto`);
  }
});

test("o passo de dev do piloto libera as consultas do shadcn; testes e review não", () => {
  const wf = read("templates/app/workflows/esteira-piloto.yml");
  const args = [...wf.matchAll(/prompt: "\/esteira:(\w+)[^\n]*\n\s*claude_args: ([^\n]*)/g)].map(([, etapa, a]) => [etapa, a]);
  const porEtapa = Object.fromEntries(args);
  for (const cmd of ["search", "view", "info"]) assert.ok(porEtapa.dev?.includes(`Bash(npx shadcn@${VERSIONS.shadcn} ${cmd}:*)`), `dev: falta ${cmd}`);
  for (const etapa of ["testes", "review"]) assert.doesNotMatch(porEtapa[etapa] ?? "", /shadcn/, etapa);
});
