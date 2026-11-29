// As verificações da esteira rodam sem ninguém olhando: nenhuma mudança pode criar dependência de uma pessoa para
// ler a saída de um eval, responder uma pergunta ou rodar o CI de novo. A decisão de cada gate continua sendo o
// merge da pessoa (docs/revisao-assistida.md). Este teste trava isso no `npm test` de todo PR (inclusive os do
// /esteira:retro).
//
// 1. Um juiz LLM sozinho não reprova um caso: cada juiz pesa no máximo (1 − threshold do CI) da nota. Um voto
//    instável não deixa o CI vermelho num PR que não mexeu na skill (o que pedia alguém para rodar de novo).
// 2. Juiz novo faz uma pergunta só. Critério com lista ("PASS somente se TODOS…", "1.", "(1)") oscila; o que é
//    verificável vira regex ou contagem. Os juízes antigos com lista estão em JUIZES_COM_LISTA, uma dívida que só
//    diminui: ao reescrever um, tire-o da lista (o teste avisa se ele já não tem lista).
// 3. Nenhum critério de juiz delega a decisão a uma pessoa ("o revisor humano confere…").
// 4. Toda skill que pergunta (AskUserQuestion) diz o que fazer sem resposta ("Sem como perguntar"), e o eval
//    dessa skill roda sem respostas ("Não vou conseguir responder perguntas agora").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { RAIZ, casosDeEval, gradersDoCaso, thresholdDoCi } from "./eval-casos.mjs";

const JUIZES_COM_LISTA = new Set([
  "design-system-ponteiro/qualidade-do-readme",
  "discovery-ideia/qualidade",
  "prd-a-partir-do-discovery/qualidade",
  "prototipo-conteudo/divergencia-registrada",
  "prototipo-timer/qualidade-da-secao-design",
]);

const ehJuiz = (g) => g.type === "llm" || g.type === "baseline";
const temLista = (criterio) => /^\s*(?:\d+\.|\(\d+\))\s/m.test(criterio) || /\(\d+\)/.test(criterio) || /\bTOD[OA]S\b/.test(criterio);
const casos = casosDeEval();
const threshold = thresholdDoCi();

test("há casos de eval e um threshold no CI", () => {
  assert.ok(casos.length > 0);
  assert.ok(threshold > 0 && threshold <= 1);
});

for (const caso of casos) {
  const graders = gradersDoCaso(caso);
  const peso = (g) => Number(g.weight ?? 1);
  const total = graders.reduce((s, g) => s + peso(g), 0);

  for (const g of graders.filter(ehJuiz)) {
    const id = `${caso}/${g.name}`;

    test(`${id}: um voto do juiz sozinho não reprova o caso`, () => {
      const notaSemEle = 1 - peso(g) / total;
      assert.ok(
        notaSemEle >= threshold - 1e-9,
        `com o juiz reprovando e todo o resto passando, a nota é ${notaSemEle.toFixed(2)} (< ${threshold}). ` +
          "Troque o que for verificável por graders regex/contagem ou diminua o peso do juiz.",
      );
    });

    test(`${id}: critério de uma pergunta só`, () => {
      const lista = temLista(g.criteria ?? "");
      if (JUIZES_COM_LISTA.has(id)) {
        assert.ok(lista, `${id} já não tem lista: tire-o de JUIZES_COM_LISTA`);
      } else {
        assert.ok(!lista, "juiz novo com lista de critérios: passe o verificável para regex e deixe ao juiz uma pergunta");
      }
    });

    test(`${id}: não delega a decisão a uma pessoa`, () => {
      assert.doesNotMatch(g.criteria ?? "", /revis(?:or|ão|ao) human|revisão manual|a pessoa (?:revisa|confere|decide|aprova)/i);
    });
  }
}

test("JUIZES_COM_LISTA só tem juízes que existem", () => {
  const existentes = new Set(casos.flatMap((c) => gradersDoCaso(c).filter(ehJuiz).map((g) => `${c}/${g.name}`)));
  for (const id of JUIZES_COM_LISTA) assert.ok(existentes.has(id), `${id} não existe mais: tire-o da lista`);
});

const skills = readdirSync(join(RAIZ, "skills")).filter((s) => existsSync(join(RAIZ, "skills", s, "SKILL.md")));
const corpo = (s) => readFileSync(join(RAIZ, "skills", s, "SKILL.md"), "utf8").replace(/^---[\s\S]*?\n---\n/, "");
const perguntam = skills.filter((s) => /AskUserQuestion/.test(corpo(s)));

for (const s of perguntam) {
  test(`skill ${s}: pergunta, mas sabe seguir sem resposta`, () => {
    assert.match(corpo(s), /sem como perguntar/i);
  });
}

function promptDoCaso(caso) {
  const dir = join(RAIZ, "evals", caso);
  const md = join(dir, "prompt.md");
  if (existsSync(md)) return readFileSync(md, "utf8").replace(/^---[\s\S]*?\n---\n/, "");
  const yaml = readFileSync(join(dir, "case.yaml"), "utf8");
  return yaml.match(/^ {2}prompt: \|\n((?: {4}.*\n|\s*\n)+)/m)?.[1] ?? "";
}

for (const caso of casos) {
  const skill = promptDoCaso(caso).match(/\/esteira:([\w-]+)/)?.[1];
  if (!skill || !perguntam.includes(skill)) continue;
  test(`eval ${caso}: roda /esteira:${skill} sem ninguém para responder`, () => {
    assert.match(promptDoCaso(caso), /não vou conseguir responder perguntas/i);
  });
}
