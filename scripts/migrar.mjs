#!/usr/bin/env node
// Migra um produto montado quando o plugin se chamava "esteira" para os nomes da Fantastic Software Factory
// (identificador fsf) e do Mr. Whiz (o antigo piloto automático). Idempotente.
//
// node migrar.mjs [--cwd repo] [--check]
// → JSON { ok, legado, changed, removed, notes, github, paths }
//   --check: só diz se o produto ainda tem os nomes antigos (legado), sem mudar nada.
//
// Arquivo do plugin igual a uma versão conhecida (templates/app/**/legacy) é trocado pelo template atual.
// Arquivo customizado vai para o caminho novo só com os identificadores trocados (comandos, caminhos,
// variáveis, regras de lint), e a nota pede para conferir. Nada do produto é apagado sem ir para o caminho novo.
// Secrets, variáveis e labels do GitHub e variáveis da Vercel não mudam por aqui: a saída lista o que renomear.
//
// Os nomes antigos aparecem aqui de propósito: é a tabela de tradução.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gh, parseArgs, print } from "./lib.mjs";

const T = fileURLToPath(new URL("../templates/app/", import.meta.url));

/** Só identificadores: nunca texto corrido, porque o resto é conteúdo do produto (um app de aviação tem "piloto"). */
const IDENTIFICADORES = [
  ["ESTEIRA_PILOTO_", "FSF_WHIZ_"],
  ["ESTEIRA_", "FSF_"],
  ["esteira-piloto.yml", "fsf-whiz.yml"],
  ["esteira-gates.yml", "fsf-gates.yml"],
  ["esteira-piloto", "fsf-whiz"],
  ["esteira-gates", "fsf-gates"],
  ["/esteira:piloto", "/fsf:whiz"],
  ["/esteira:", "/fsf:"],
  ["scripts/esteira/", "scripts/fsf/"],
  ["eslint-rules/esteira-", "eslint-rules/fsf-"],
  ["esteira-arch", "fsf-arch"],
  ["esteira-ds", "fsf-ds"],
  ["esteiraArch", "fsfArch"],
  ["esteiraDs", "fsfDs"],
  ["esteira-diario", "fsf-diario"],
  ["esteira:segurar", "fsf:segurar"],
  [".esteira/", ".fsf/"],
  ["# esteira / Next.js", "# fsf / Next.js"],
];

export function trocarIdentificadores(texto) {
  let s = texto;
  for (const [antigo, novo] of IDENTIFICADORES) s = s.split(antigo).join(novo);
  return s;
}

/** Arquivos que o plugin instala: caminho antigo → novo, template atual e as versões conhecidas (exatas). */
const DO_PLUGIN = [
  { de: ".github/workflows/esteira-piloto.yml", para: ".github/workflows/fsf-whiz.yml", atual: "workflows/fsf-whiz.yml",
    legado: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => `workflows/legacy/fsf-whiz-v${v}.yml`) },
  { de: ".github/workflows/esteira-gates.yml", para: ".github/workflows/fsf-gates.yml", atual: "workflows/fsf-gates.yml",
    legado: [1, 2, 3].map((v) => `workflows/legacy/fsf-gates-v${v}.yml`) },
  { de: ".github/workflows/ci.yml", para: ".github/workflows/ci.yml", atual: "workflows/ci.yml",
    legado: [1, 2, 3, 4].map((v) => `workflows/legacy/ci-v${v}.yml`) },
  { de: "scripts/esteira/traceability.mjs", para: "scripts/fsf/traceability.mjs", atual: "fsf/traceability.mjs",
    legado: ["fsf/legacy/traceability-v1.mjs", "fsf/legacy/traceability-v2.mjs"] },
  { de: "scripts/esteira/migrate.mjs", para: "scripts/fsf/migrate.mjs", atual: "fsf/migrate.mjs", legado: ["fsf/legacy/migrate-v1.mjs"] },
  { de: "scripts/esteira/migracoes.mjs", para: "scripts/fsf/migracoes.mjs", atual: "fsf/migracoes.mjs", legado: ["fsf/legacy/migracoes-v1.mjs"] },
  { de: "eslint-rules/esteira-arch.mjs", para: "eslint-rules/fsf-arch.mjs", atual: "eslint-rules/fsf-arch.mjs", legado: ["eslint-rules/legacy/esteira-arch-v1.mjs"] },
  { de: "eslint-rules/esteira-ds.mjs", para: "eslint-rules/fsf-ds.mjs", atual: "eslint-rules/fsf-ds.mjs", legado: ["eslint-rules/legacy/esteira-ds-v1.mjs"] },
];

/** Arquivos do produto que citam os identificadores (só eles mudam). */
const DO_PRODUTO = ["package.json", "eslint.config.mjs", ".gitignore", "CLAUDE.md", "AGENTS.md", "README.md"];
const PASTAS_DO_PRODUTO = [["docs", /\.md$/], ["src", /\.(ts|tsx|js|jsx|mjs)$/], ["e2e", /\.(ts|tsx|js|mjs)$/]];

/** Secrets e variáveis do GitHub Actions que o produto pode ter com o nome antigo. */
const NOMES_GITHUB = [
  ["ESTEIRA_PILOTO_TOKEN", "FSF_WHIZ_TOKEN", "secret"],
  ["ESTEIRA_AUTOMERGE", "FSF_AUTOMERGE", "variable"],
  ["ESTEIRA_PILOTO_SPEC", "FSF_WHIZ_SPEC", "variable"],
];

const normalize = (s) => s.replace(/\r\n/g, "\n").trim();
const ler = (abs) => (existsSync(abs) ? readFileSync(abs, "utf8") : null);

function arquivos(dir, re, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const abs = join(dir, n);
    if (n === "node_modules" || n.startsWith(".")) return [];
    return statSync(abs).isDirectory() ? arquivos(abs, re, base) : re.test(n) ? [abs] : [];
  });
}

/** O produto ainda tem algo com os nomes antigos? */
export function temLegado(cwd) {
  if (DO_PLUGIN.some((f) => f.de !== f.para && existsSync(join(cwd, f.de)))) return true;
  if (existsSync(join(cwd, "scripts/esteira"))) return true;
  const gi = ler(join(cwd, ".gitignore")) ?? "";
  if (/^\/?\.esteira\/?\s*$/m.test(gi)) return true;
  return /esteira-(arch|ds)|scripts\/esteira\//.test((ler(join(cwd, "eslint.config.mjs")) ?? "") + (ler(join(cwd, "package.json")) ?? ""));
}

export function migrar(opts = {}) {
  const cwd = resolve(opts.cwd ?? process.cwd());
  if (!existsSync(join(cwd, "package.json"))) return { ok: false, error: "Sem package.json: não é um produto montado pelo /fsf:setup." };
  const legado = temLegado(cwd);
  if (opts.check || !legado) return { ok: true, legado, changed: [], removed: [], notes: [], github: [], paths: [] };

  const changed = [];
  const removed = [];
  const notes = [];
  const write = (rel, content) => {
    const abs = join(cwd, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    changed.push(rel);
  };
  const remove = (rel) => { rmSync(join(cwd, rel), { force: true }); removed.push(rel); };

  for (const f of DO_PLUGIN) {
    const atualNoProduto = ler(join(cwd, f.de));
    if (atualNoProduto == null) continue;
    if (f.de !== f.para && existsSync(join(cwd, f.para))) {
      notes.push(`${f.de} e ${f.para} existem os dois: não mexi. Apague o antigo depois de conferir que o novo é o certo.`);
      continue;
    }
    const template = readFileSync(join(T, f.atual), "utf8");
    const conhecido = f.legado.some((l) => normalize(atualNoProduto) === normalize(readFileSync(join(T, l), "utf8")));
    let novo;
    if (conhecido || normalize(atualNoProduto) === normalize(template)) novo = template;
    else {
      novo = trocarIdentificadores(atualNoProduto);
      if (novo !== atualNoProduto || f.de !== f.para) notes.push(`${f.para} foi customizado: troquei só os nomes (comandos, caminhos, variáveis). Compare com o template (templates/app/${f.atual}).`);
    }
    if (novo !== atualNoProduto || f.de !== f.para) write(f.para, novo);
    if (f.de !== f.para) remove(f.de);
  }

  // O que sobrou em scripts/esteira/ (arquivos que a pessoa pôs lá) vai junto para scripts/fsf/.
  for (const abs of arquivos(join(cwd, "scripts/esteira"), /./)) {
    const rel = relative(cwd, abs).replace(/\\/g, "/");
    const para = rel.replace(/^scripts\/esteira\//, "scripts/fsf/");
    if (existsSync(join(cwd, para))) { notes.push(`${rel} e ${para} existem os dois: não mexi.`); continue; }
    write(para, trocarIdentificadores(readFileSync(abs, "utf8")));
    remove(rel);
  }
  if (existsSync(join(cwd, "scripts/esteira")) && readdirSync(join(cwd, "scripts/esteira")).length === 0) rmSync(join(cwd, "scripts/esteira"), { recursive: true });

  const doProduto = [
    ...DO_PRODUTO.filter((r) => existsSync(join(cwd, r))),
    ...PASTAS_DO_PRODUTO.flatMap(([d, re]) => arquivos(join(cwd, d), re).map((a) => relative(cwd, a).replace(/\\/g, "/"))),
  ];
  for (const rel of doProduto) {
    const antes = readFileSync(join(cwd, rel), "utf8");
    const depois = trocarIdentificadores(antes);
    if (depois !== antes) write(rel, depois);
  }

  // Pasta local (fora do git): diário, plano do backlog, capturas.
  if (existsSync(join(cwd, ".esteira"))) {
    if (existsSync(join(cwd, ".fsf"))) notes.push(".esteira/ e .fsf/ existem as duas: não mexi. A pasta local nova é a .fsf/.");
    else renameSync(join(cwd, ".esteira"), join(cwd, ".fsf"));
  }

  // GitHub: o que renomear à mão (secrets não podem ser lidos, só recriados).
  const github = [];
  const json = (r) => { try { return r.ok ? JSON.parse(r.out || "null") : null; } catch { return null; } };
  const secrets = (json(gh(cwd, "secret", "list", "--json", "name")) ?? []).map((s) => s.name);
  const variables = (json(gh(cwd, "variable", "list", "--json", "name")) ?? []).map((v) => v.name);
  for (const [antigo, novo, tipo] of NOMES_GITHUB) {
    const tem = (tipo === "secret" ? secrets : variables);
    if (tem.includes(antigo) && !tem.includes(novo)) github.push({ antigo, novo, tipo });
  }
  notes.push(
    "Na Vercel, renomeie a variável ESTEIRA_MIGRATE para FSF_MIGRATE (o migrate.mjs novo ainda aceita a antiga, mas ela vai sair).",
    "Uma label esteira:segurar no GitHub vira fsf:segurar: renomeie em Issues → Labels, se você usa.",
  );

  const paths = [...new Set([...changed, ...removed])].sort();
  return { ok: true, legado: true, changed: [...new Set(changed)].sort(), removed, notes, github, paths };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = parseArgs(process.argv.slice(2));
  let result;
  try { result = migrar(args); }
  catch (err) { result = { ok: false, error: `Falha inesperada: ${err.message}` }; }
  print(result, result.ok ? 0 : 1);
}
