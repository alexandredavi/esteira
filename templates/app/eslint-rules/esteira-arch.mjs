// Regra de lint da esteira: a arquitetura é imposta, não sugerida.
// Cada camada só importa o que pode. As camadas são as da spec técnica da esteira:
//
//   src/lib/domain/**  regras de negócio: recebem o `db` por parâmetro, sem framework, sem tela.
//   src/db/**          acesso ao banco (getDb, schema, PGlite/Neon): só ele conhece os drivers.
//   src/app/**         rotas, server components e server actions: chamam getDb() e o domínio.
//   src/components/**  telas: recebem dados por prop e chamam server actions. Não tocam no banco.
//
// O que a regra barra (cada motivo vira a mensagem do lint):
//   1. domínio importando next, react, rotas (src/app), telas (src/components) ou mocks do protótipo;
//   2. domínio importando valor de @/db (getDb): só `import type { Db }`, o db chega por parâmetro;
//   3. drizzle-orm e @/db/schema fora do domínio e de src/db: consulta ao banco mora no domínio
//      (`import type`, para derivar um tipo do schema, pode);
//   4. drivers do banco (Neon, PGlite) e @/db/local fora de src/db; @/db/testing só em teste;
//   5. telas importando @/db, ou de src/app algo que não seja um actions.ts.
//
// Resolve sozinha o alias @/ e os caminhos relativos (sem dependência nova).
// Instalado por /esteira:setup (e pelo ensure.mjs nos produtos antigos) em eslint-rules/esteira-arch.mjs
// e registrado em eslint.config.mjs.

import { posix } from "node:path";

// Infra instalada pela própria esteira, que precisa do banco cru (zera as tabelas no E2E).
const INFRA = new Set(["src/app/api/e2e/reset/route.ts"]);

const FRAMEWORK = /^(?:next|react|react-dom)(?:\/|$)/;
const ORM = /^drizzle-orm(?:\/|$)/;
const DRIVERS = /^(?:@neondatabase\/|@electric-sql\/pglite(?:\/|$))/;

const semExtensao = (p) => p.replace(/\.(?:tsx?|mjs|js)$/, "").replace(/\/index$/, "");

/** Caminho do repo (src/...) que o import alcança, ou null para pacote externo. */
export function resolver(arquivo, origem) {
  if (origem.startsWith("@/")) return semExtensao(posix.join("src", origem.slice(2)));
  if (origem.startsWith(".")) return semExtensao(posix.normalize(posix.join(posix.dirname(arquivo), origem)));
  return null;
}

const dentro = (p, pasta) => p === pasta || p.startsWith(pasta + "/");

/** Camada de um arquivo ou módulo do repo (caminho relativo, com /). */
export function camada(caminho) {
  if (INFRA.has(caminho)) return "infra";
  if (dentro(caminho, "src/lib/domain")) return "domain";
  if (dentro(caminho, "src/db")) return "db";
  if (dentro(caminho, "src/app")) return "app";
  if (dentro(caminho, "src/components/ui")) return "ui";
  if (dentro(caminho, "src/components")) return "components";
  if (dentro(caminho, "src/lib")) return "lib";
  return "outro";
}

const ehTeste = (arquivo) => /\.test\.tsx?$/.test(arquivo);

/**
 * Violações de um import. Puro e testável.
 * @param {{ arquivo: string, origem: string, soTipo?: boolean }} imp
 *   arquivo: o arquivo que importa, relativo ao repo (src/...); origem: o texto do import;
 *   soTipo: true se o import só traz tipos (`import type` ou todos os nomes com `type`).
 * @returns {string[]} motivos
 */
export function violacoes({ arquivo, origem, soTipo = false }) {
  const de = camada(arquivo);
  if (de === "db" || de === "infra" || de === "outro") return [];
  const alvo = resolver(arquivo, origem);
  const motivos = [];

  if (alvo === null) {
    if (de === "domain" && FRAMEWORK.test(origem)) motivos.push(`o domínio não depende do framework (${origem}): regra de negócio é função pura que recebe o db`);
    if (ORM.test(origem) && de !== "domain" && !soTipo) motivos.push(`${origem} só no domínio (src/lib/domain) e em src/db: consulta ao banco é regra de negócio`);
    if (DRIVERS.test(origem)) motivos.push(`${origem} só em src/db: o resto do app usa getDb()`);
    return motivos;
  }

  const ac = camada(alvo);
  const paraDb = alvo === "src/db";
  const paraSchema = alvo === "src/db/schema";
  const paraLocal = alvo === "src/db/local";
  const paraTesting = alvo === "src/db/testing";

  if (de === "domain") {
    if (ac === "app") motivos.push("o domínio não importa rotas nem server actions (src/app): quem chama o domínio é a action");
    if (ac === "components" || ac === "ui") motivos.push("o domínio não importa telas (src/components)");
    if (alvo.startsWith("src/lib/mocks")) motivos.push("o domínio não importa mocks do protótipo (src/lib/mocks)");
    if (paraDb && !soTipo) motivos.push("o domínio recebe o db por parâmetro: de @/db, só `import type { Db }` (nada de getDb)");
  }
  if (paraSchema && de !== "domain" && !soTipo) motivos.push("@/db/schema só no domínio (src/lib/domain) e em src/db: consulta ao banco é regra de negócio");
  if (paraLocal) motivos.push("@/db/local só em src/db: o resto do app usa getDb()");
  if (paraTesting && !ehTeste(arquivo)) motivos.push("@/db/testing só em testes (*.test.ts)");
  if (de === "components" || de === "ui") {
    if (paraDb) motivos.push("telas não acessam o banco: recebem dados por prop do server component");
    if (ac === "app" && posix.basename(alvo) !== "actions") motivos.push("de src/app, telas só importam server actions (actions.ts)");
  }
  return motivos;
}

const somenteTipos = (node) =>
  node.importKind === "type" ||
  node.exportKind === "type" ||
  (node.specifiers?.length > 0 && node.specifiers.every((s) => s.importKind === "type" || s.exportKind === "type"));

const rule = {
  meta: {
    type: "problem",
    docs: { description: "Cada camada do app só importa o que pode (domínio, banco, rotas, telas)." },
    schema: [],
    messages: { camada: "`{{origem}}`: {{motivo}}." },
  },
  create(context) {
    const cwd = context.cwd ?? context.getCwd?.() ?? process.cwd();
    const nome = context.filename ?? context.getFilename?.();
    const arquivo = posix.normalize(posix.relative(cwd.replace(/\\/g, "/"), String(nome).replace(/\\/g, "/")));
    const checar = (node, fonte, soTipo) => {
      if (!fonte || fonte.type !== "Literal" || typeof fonte.value !== "string") return;
      for (const motivo of violacoes({ arquivo, origem: fonte.value, soTipo })) {
        context.report({ node: fonte, messageId: "camada", data: { origem: fonte.value, motivo } });
      }
    };
    return {
      ImportDeclaration: (node) => checar(node, node.source, somenteTipos(node)),
      ExportNamedDeclaration: (node) => checar(node, node.source, somenteTipos(node)),
      ExportAllDeclaration: (node) => checar(node, node.source, node.exportKind === "type"),
      ImportExpression: (node) => checar(node, node.source, false),
    };
  },
};

const plugin = { meta: { name: "esteira-arch" }, rules: { camadas: rule } };

// Bloco de configuração pronto para o eslint.config.mjs.
// noInlineConfig: um comentário eslint-disable não desliga nenhuma regra em src/ (vira só um aviso).
// Os primitivos do shadcn (src/components/ui) ficam de fora dessa trava, como na regra do DS.
const esteiraArchConfig = {
  files: ["src/**/*.{ts,tsx}"],
  plugins: { "esteira-arch": plugin },
  rules: { "esteira-arch/camadas": "error" },
};
export const semEslintDisable = {
  files: ["src/**/*.{ts,tsx}"],
  ignores: ["src/components/ui/**"],
  linterOptions: { noInlineConfig: true },
};

// Nomeado antes do export default: array literal anônimo gera aviso (import/no-anonymous-default-export) no lint do produto.
const esteiraArch = [esteiraArchConfig, semEslintDisable];
export default esteiraArch;
