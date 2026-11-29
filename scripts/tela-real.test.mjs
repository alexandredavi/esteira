// Retro 2026-11-29 (3): no dryrun, o protótipo das stories #14 e #15 refez à mão a simulação em memória
// que o /esteira:dev da story anterior tinha apagado, e a #15 parou num teste de aceite mais rígido que o AC
// (comparava o texto inteiro da lista). As skills passam o caso adiante: protótipo → spec → dev, e o testes
// e a arquitetura dizem como escrever o teste de aceite que não quebra com texto novo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const AJUSTE = "Ajuste de teste para a spec técnica";

test("protótipo: tela que já é real ganha a simulação só com ?estado=, e as capturas começam limpas", () => {
  const md = read("skills/prototipo/SKILL.md");
  assert.match(md, /\*\*Tela que já é real\*\*/);
  assert.match(md, /prop `simulacao`/);
  assert.match(md, /navegador limpo \(sem localStorage/);
});

test("teste mais rígido que o AC: o protótipo registra, a spec decide e o dev ajusta só aquela asserção", () => {
  const linha = read("skills/prototipo/SKILL.md").split("\n").find((l) => l.includes("**Teste mais rígido que o AC**")) ?? "";
  assert.ok(linha.includes("só com `?estado=`") && linha.includes(AJUSTE), "protótipo: novidade só no preview e o ajuste registrado na spec");
  assert.ok(read("skills/spec/SKILL.md").includes(AJUSTE), "spec: lê o ajuste da seção Design");
  assert.ok(read("skills/dev/SKILL.md").includes(AJUSTE), "dev: a exceção ao 'não mexa no teste'");
});

test("testes e arquitetura: o teste de aceite confere o elemento do AC, e o lint esteira-arch/aceite barra o texto inteiro", () => {
  for (const p of ["skills/testes/SKILL.md", "templates/arquitetura.md", "skills/spec/SKILL.md"]) {
    assert.ok(read(p).includes("esteira-arch/aceite"), p);
  }
  assert.match(read("skills/testes/SKILL.md"), /page\.locator\("body"\)/);
});
