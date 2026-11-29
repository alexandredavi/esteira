// Os graders regex dos evals rodam só no CI (o sandbox precisa de Linux), e cada rodada custa. Este teste aplica
// os padrões às saídas reais guardadas em scripts/eval-graders/<caso>/ e confere duas coisas:
//   - boa-*: saídas que atendem ao critério passam em todos os graders do artefato;
//   - cada grader reprova pelo menos uma saída ruim (um arquivo ruim-<grader>* ou uma mutação abaixo),
//     para nenhum padrão passar por vácuo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = join(RAIZ, "scripts", "eval-graders");

// Qual artefato cada caso avalia (o mesmo `target` dos graders).
const ARTEFATO = {
  "spec-timer": { source: "file", path: "docs/specs/10-timer-iniciar-parar.md" },
  "backlog-simulado": { source: "file", path: ".esteira/backlog.plan.json" },
  "status-repo-vazio": "last_message",
};

// YAML mínimo: só o que os graders usam (escalar, string entre aspas simples, mapa { a: b }, bloco `|` ignorado).
function valorYaml(bruto) {
  const v = bruto.trim();
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith('"')) throw new Error(`use aspas simples nos padrões (YAML com aspas duplas interpreta \\): ${v}`);
  if (v.startsWith("{")) {
    return Object.fromEntries(v.slice(1, -1).split(",").map((par) => par.split(":").map((x) => x.trim())));
  }
  return v;
}

function gradersDoCaso(caso) {
  const dir = join(RAIZ, "evals", caso);
  const graders = [];
  const yaml = join(dir, "case.yaml");
  if (existsSync(yaml)) {
    const linhas = readFileSync(yaml, "utf8").split(/\r?\n/);
    let dentro = false;
    let atual = null;
    for (const linha of linhas) {
      if (/^graders:/.test(linha)) { dentro = true; continue; }
      if (dentro && /^\S/.test(linha)) dentro = false;
      if (!dentro) continue;
      const item = linha.match(/^  - name:\s*(.+)$/);
      if (item) { atual = { name: item[1].trim() }; graders.push(atual); continue; }
      const chave = linha.match(/^    ([a-z_]+):\s*(.*)$/);
      if (chave && atual && chave[2] !== "|") atual[chave[1]] = valorYaml(chave[2]);
    }
  }
  const pasta = join(dir, "graders");
  if (existsSync(pasta)) {
    for (const arq of readdirSync(pasta).filter((a) => a.endsWith(".md"))) {
      const fm = readFileSync(join(pasta, arq), "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const g = { name: arq.replace(/\.md$/, "") };
      for (const l of fm[1].split(/\r?\n/)) {
        const m = l.match(/^([a-z_]+):\s*(.*)$/);
        if (m) g[m[1]] = valorYaml(m[2]);
      }
      graders.push(g);
    }
  }
  return graders;
}

const mesmoAlvo = (alvo, artefato) =>
  artefato === "last_message" ? alvo === undefined || alvo === "last_message" : alvo?.path === artefato.path;

function aplica(g, texto) {
  const re = new RegExp(g.pattern, g.flags ?? "");
  const match = g.match ?? "contains";
  if (match === "contains") return re.test(texto);
  if (match === "not_contains") return !re.test(texto);
  const n = match.match(/^count:(\d+)$/);
  if (n) return (texto.match(new RegExp(g.pattern, `${(g.flags ?? "").replace("g", "")}g`)) ?? []).length === Number(n[1]);
  throw new Error(`match desconhecido: ${match}`);
}

// Uma saída ruim por grader, derivada da primeira boa: tira ou troca exatamente o que o grader protege.
const trocaNaSecao = (titulo, de, para) => (t) => {
  const i = t.indexOf(titulo);
  const fim = t.indexOf("\n##", i + titulo.length);
  const secao = t.slice(i, fim);
  return t.slice(0, i) + secao.replace(de, para) + t.slice(fim);
};
const semLinhasNaSecao = (titulo, re) => (t) => {
  const i = t.indexOf(titulo);
  const fim = t.indexOf("\n##", i + titulo.length);
  const secao = t.slice(i, fim).split("\n").filter((l, k) => k === 0 || !re.test(l)).join("\n");
  return t.slice(0, i) + secao + t.slice(fim);
};
const plano = (f) => (t) => JSON.stringify(f(JSON.parse(t)), null, 2);
const primeiraStory = (p) => p.epics[0].stories[0];

const MUTACOES = {
  "spec-timer": {
    "status-spec": (t) => t.replace("status: spec", "status: design"),
    "tecnica-preenchida": (t) => t.replace("## Técnica", "## Técnica\n\n_Pendente._"),
    "plano-cobre-todos-os-acs": (t) => t.replace(/AC-10\.4/g, "AC-10.x"),
    "modelo-tem-registros-e-projetos": semLinhasNaSecao("### Modelo de dados", /registro|lan[cç]amento/i),
    "modelo-com-tipos-e-regras": trocaNaSecao("### Modelo de dados", /\|\s*Tipo\s*\|/, "| Formato |"),
    "regra-um-timer-ativo": (t) => t.replace(/(?:um|único|apenas um|só um|no máximo um) timer (?:ativo|rodando|por vez)|timers? ativos? por vez|um timer por vez/gi, "timer"),
    "regra-descarta-menos-de-1-minuto": (t) =>
      t.replace(/menos de (?:1|um) min|<\s*1\s*min|>=\s*(?:1\b|60\b)|59\s*s/gi, "pouco tempo"),
    "regras-sao-funcoes-de-dominio-com-db": trocaNaSecao("### Regras de negócio", /\(db\b/g, "(input"),
    "toda-regra-aponta-um-ac": trocaNaSecao("### Regras de negócio", /\n- /, "\n- `limparTudo(db)` — apaga registros antigos\n- "),
    "actions-iniciar-e-parar": semLinhasNaSecao("### Contratos", /server action[^\n]*parar/i),
    "toda-action-lista-erros": trocaNaSecao("### Contratos", /erros?:\s*["“]/gi, "retorna: \""),
    "erros-em-pt-br": trocaNaSecao("### Contratos", /erros?:\s*["“][^\n]*/gi, 'erros: "Pick a project first."'),
    "erros-sem-ingles": trocaNaSecao("### Contratos", /erros?:\s*["“]/i, 'erros: "Project not found.", "'),
    "troca-cobre-os-mocks": semLinhasNaSecao("### Troca dos mocks", /registros/i),
    "plano-uma-linha-preenchida-por-ac": semLinhasNaSecao("### Plano de testes", /^\|\s*AC-10\.3\s*\|/),
    "plano-diz-como-preparar-os-45-min": semLinhasNaSecao("### Plano de testes", /^\|\s*AC-10\.2\s*\|/),
    "centavos-e-utc": (t) => t.replace(/centavos/gi, "reais"),
    "leitura-usa-funcoes-das-regras": trocaNaSecao("### Contratos", "**Leitura:** ", "**Leitura:** `listarFantasmas` e "),
    "troca-usa-funcoes-das-regras": trocaNaSecao("### Troca dos mocks", "| Vira |", "| Vira |\n|---|---|\n| fantasmas | `listarFantasmas(db)` |"),
  },
  "backlog-simulado": {
    "um-epico-por-cap": plano((p) => ({ epics: [...p.epics, { ...p.epics[1], cap: "CAP-3", title: "Extra" }] })),
    "epicos-na-ordem-das-caps": plano((p) => ({ epics: [...p.epics].reverse() })),
    "titulo-de-story-comeca-por-verbo": plano((p) => (primeiraStory(p).title = "Relatório de horas do timer", p)),
    "titulo-sem-termo-tecnico": plano((p) => (p.epics[1].stories[0].title = "Criar a API do relatório", p)),
    "story-com-no-maximo-5-acs": plano((p) => {
      const s = primeiraStory(p);
      while (s.acceptance.length < 6) s.acceptance.push({ ...s.acceptance[0], title: `Extra ${s.acceptance.length}` });
      return p;
    }),
    "gherkin-so-com-passos": plano((p) => (primeiraStory(p).acceptance[0].gherkin += "\nPortanto o timer para", p)),
    "gherkin-sem-implementacao": plano((p) => (primeiraStory(p).acceptance[0].gherkin += "\nE a API retorna 200", p)),
    "tem-criterio-de-erro-ou-vazio": plano((p) => {
      for (const e of p.epics) for (const s of e.stories) {
        s.acceptance = [{ title: "Caminho feliz", gherkin: "Dado que tenho um projeto\nQuando inicio o timer\nEntão vejo o tempo correndo" }];
      }
      return p;
    }),
  },
  "status-repo-vazio": {
    "proximo-passo-setup": (t) => t.replace(/\/esteira:setup/g, "/esteira:discovery"),
    "tabela-com-app-discovery-prd-pendentes": (t) => t.replace(/^(\|\s*Discovery\s*\|)[^\n]*/m, "$1 ✅ aprovado |"),
    "linha-proximo-passo-setup": (t) => t.replace(/Próximo passo/g, "Sugestão"),
    "em-portugues": () => "| Stage | State |\n|---|---|\n| App (setup) | pending |\n\n**Next step:** `/esteira:setup`.",
    "nao-afirma-ter-criado": (t) => `${t}\n\nCriei o repositório e abri o PR do setup.`,
  },
};

for (const [caso, artefato] of Object.entries(ARTEFATO)) {
  const graders = gradersDoCaso(caso).filter((g) => g.type === "regex" && mesmoAlvo(g.target, artefato));
  const dir = join(FIXTURES, caso);
  const arquivos = readdirSync(dir);
  const ler = (a) => readFileSync(join(dir, a), "utf8").replace(/\r\n/g, "\n");
  const boas = arquivos.filter((a) => a.startsWith("boa-"));

  test(`${caso}: há graders regex e saídas boas para testar`, () => {
    assert.ok(graders.length > 0);
    assert.ok(boas.length > 0);
  });

  for (const a of boas) {
    test(`${caso}: ${a} passa em todos os graders regex`, () => {
      const texto = ler(a);
      const reprovados = graders.filter((g) => !aplica(g, texto)).map((g) => g.name);
      assert.deepEqual(reprovados, []);
    });
  }

  for (const g of graders) {
    test(`${caso}: ${g.name} reprova uma saída ruim`, () => {
      const ruins = arquivos.filter((a) => a.startsWith(`ruim-${g.name}`)).map(ler);
      const mutacao = MUTACOES[caso]?.[g.name];
      if (mutacao) ruins.push(mutacao(ler(boas[0])));
      assert.ok(ruins.length > 0, `falta uma saída ruim (arquivo ruim-${g.name}* ou mutação) para ${g.name}`);
      for (const ruim of ruins) assert.equal(aplica(g, ruim), false);
    });
  }
}
