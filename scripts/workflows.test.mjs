// Os templates de workflow e os comandos de gate das skills têm de ser válidos para o GitHub e para o fsf-gates.
// Retro 2026-11-30: a troca de nome (piloto → Mr. Whiz) fez o id do job virar "Mr. Whiz:", e o GitHub recusa o
// arquivo inteiro ("workflow file issue"), sem rodar nada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WF = join(ROOT, "templates/app/workflows");

function jobIds(yml) {
  const linhas = yml.split("\n");
  const ini = linhas.findIndex((l) => /^jobs:\s*$/.test(l));
  if (ini < 0) return [];
  const ids = [];
  for (const l of linhas.slice(ini + 1)) {
    if (/^\S/.test(l)) break;
    const m = /^  ([^\s#][^:]*):\s*(#.*)?$/.exec(l);
    if (m) ids.push(m[1]);
  }
  return ids;
}

test("templates de workflow: todo id de job é válido no GitHub Actions", () => {
  const arquivos = readdirSync(WF).filter((f) => f.endsWith(".yml"));
  assert.ok(arquivos.includes("fsf-whiz.yml"));
  for (const f of arquivos) {
    const ids = jobIds(readFileSync(join(WF, f), "utf8"));
    assert.ok(ids.length > 0, `${f}: sem jobs`);
    for (const id of ids) assert.match(id, /^[A-Za-z_][A-Za-z0-9_-]*$/, `${f}: id de job inválido "${id}"`);
  }
});

test("skills: todo --stage do gate.mjs é uma etapa que o fsf-gates reconhece e tem checklist", () => {
  const skills = readdirSync(join(ROOT, "skills"));
  let vistos = 0;
  for (const s of skills) {
    const md = join(ROOT, "skills", s, "SKILL.md");
    if (!existsSync(md)) continue;
    for (const linha of readFileSync(md, "utf8").split("\n").filter((l) => l.includes("scripts/gate.mjs --stage"))) {
      const stage = /--stage (\S+) --/.exec(linha)?.[1];
      assert.ok(stage, `${s}: --stage sem valor em uma palavra: ${linha.slice(0, 120)}`);
      assert.match(stage, /^[a-z-]+$/, `${s}: --stage ${stage} não casa com o marcador do fsf-gates`);
      assert.ok(existsSync(join(ROOT, "templates/gates", `${stage}.md`)), `${s}: sem templates/gates/${stage}.md`);
      vistos++;
    }
  }
  assert.ok(vistos >= 10);
});
