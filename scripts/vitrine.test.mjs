// Retro 2026-12-02 (design-system do Lida): o template da vitrine trazia "Título de página", "Digite algo" e
// "R$ 1.234,56", que caem no G14 (texto de template) e no G16 (número redondo) do próprio guia anti-genérico.
// O template agora traz marcadores que o /fsf:design-system troca por textos e valores do domínio.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("vitrine: o template não traz texto de template (G14) nem número de mentira (G16)", () => {
  const tsx = read("templates/app/design-page.tsx");
  for (const cliche of ["Título de página", "Subtítulo de seção", "Digite algo", "R$ 1.234,56", "01:23:45", "Mensagem neutra para a pessoa"]) {
    assert.ok(!tsx.includes(cliche), `design-page.tsx ainda tem "${cliche}"`);
  }
  for (const marcador of ["{{titulo_de_pagina}}", "{{placeholder_do_campo}}", "{{valor_do_dominio}}"]) {
    assert.ok(tsx.includes(marcador), `falta o marcador ${marcador}`);
  }
});

test("design-system: a skill manda trocar todo marcador {{…}} da vitrine por texto do domínio", () => {
  const md = read("skills/design-system/SKILL.md");
  assert.match(md, /\{\{titulo_de_pagina\}\}/);
  assert.match(md, /nenhum `\{\{` pode sobrar/);
});
