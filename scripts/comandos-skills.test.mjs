// Os identificadores que as skills passam aos scripts (camada do ensure.mjs, etapa do diario.mjs) precisam
// existir nos scripts. Retro 2026-12-02: a troca de nome "piloto" → "Mr. Whiz" pegou também o identificador
// `whiz`, e o /fsf:whiz mandava rodar `ensure.mjs Mr. Whiz` e `diario.mjs registrar --etapa Mr. Whiz`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { PACKAGES } from "./ensure.mjs";
import { ETAPAS } from "./diario.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const docs = [
  ...readdirSync(new URL("skills/", root))
    .filter((s) => existsSync(new URL(`skills/${s}/SKILL.md`, root)))
    .map((s) => `skills/${s}/SKILL.md`),
  ...readdirSync(new URL("instrucoes/", root)).filter((f) => f.endsWith(".md")).map((f) => `instrucoes/${f}`),
];

// Só o que é literal: placeholders (<etapa>) e curingas do allowed-tools (*) ficam de fora.
const literais = (md, re) => [...md.matchAll(re)].map((m) => m[1]).filter((v) => !/^[<*$]/.test(v));

test("toda camada passada ao ensure.mjs nas skills existe no ensure.mjs", () => {
  const camadas = Object.keys(PACKAGES);
  let vistos = 0;
  for (const doc of docs) {
    for (const camada of literais(read(doc), /scripts\/ensure\.mjs (\S+)/g)) {
      vistos++;
      assert.ok(camadas.includes(camada.replace(/[`,.)]+$/, "")) && !/\s/.test(camada), `${doc}: ensure.mjs ${camada} (use ${camadas.join(", ")})`);
    }
  }
  assert.ok(vistos >= 5, `só ${vistos} chamadas ao ensure.mjs encontradas`);
});

test("toda --etapa passada ao diario.mjs nas skills existe no diario.mjs, sem espaço", () => {
  let vistos = 0;
  for (const doc of docs) {
    const md = read(doc);
    for (const m of md.matchAll(/diario\.mjs registrar --etapa (\S+)( \S+)?/g)) {
      const etapa = m[1];
      if (/^[<$]/.test(etapa)) continue;
      vistos++;
      assert.ok(ETAPAS.includes(etapa), `${doc}: --etapa ${etapa} (use ${ETAPAS.join(", ")})`);
      assert.ok(!m[2] || m[2].trim().startsWith("--"), `${doc}: --etapa ${etapa}${m[2]}: a etapa não pode ter espaço`);
    }
  }
  assert.ok(vistos >= 10, `só ${vistos} registros de diário encontrados`);
  assert.match(read("skills/whiz/SKILL.md"), /diario\.mjs registrar --etapa whiz /);
});
