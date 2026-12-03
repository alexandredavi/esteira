// Retro 2026-12-02 (whiz do Lida): a story #10 teve o protótipo aprovado antes de o Mr. Whiz ser instalado, e
// o disparo automático da spec nunca aconteceria. O fechamento do /fsf:whiz confere as stories já aprovadas
// e oferece o disparo à mão.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("whiz: no fechamento, stories aprovadas antes da instalação ganham o comando de disparo à mão", () => {
  const md = read("skills/whiz/SKILL.md");
  const fechar = md.slice(md.indexOf("### 4. Fechar"), md.indexOf("## Diário da execução"));
  assert.match(fechar, /design-approved/);
  assert.match(fechar, /ready-for-dev/);
  assert.match(fechar, /\/fsf:whiz <n> spec/);
  assert.match(fechar, /nunca vai disparar sozinho/);
});
