#!/usr/bin/env node
// Instala no app do produto as camadas que as etapas de engenharia precisam. Idempotente.
//
// node ensure.mjs db     → Drizzle + PGlite (local/testes) + Neon (produção), src/db/, drizzle.config.ts
// node ensure.mjs tests  → Vitest + Playwright, e2e/support.ts, rastreabilidade, checagem de migrações, CI v4
//   db e tests também instalam a regra de camadas (eslint-rules/esteira-arch.mjs, registrada no
//   eslint.config.mjs) e o docs/arquitetura.md, se faltarem: produtos criados antes delas as ganham no próximo dev.
// node ensure.mjs deploy → migração no build da Vercel (scripts/esteira/migrate.mjs) + docs/deploy.md
// node ensure.mjs release → release-please (workflow, config e manifest com a versão do package.json)
// node ensure.mjs piloto → piloto automático (workflow esteira-piloto + gates e CI que o disparam)
//   [--cwd repo] [--skip-install]
//
// Nunca sobrescreve arquivo existente (exceto o ci.yml, e só se ainda for o template original da esteira).
// Imprime JSON com o que mudou e os caminhos para o commit.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs, print } from "./lib.mjs";
import { mergeGitignore, patchEslintArch, sh } from "./setup.mjs";

const T = fileURLToPath(new URL("../templates/app/", import.meta.url));

export const PACKAGES = {
  db: {
    deps: ["drizzle-orm@0.45.4", "@electric-sql/pglite@0.6.0", "@neondatabase/serverless@1.2.1"],
    dev: ["drizzle-kit@0.31.11"],
  },
  // @types/node ^24: o template do Next traz ^20, e o Vitest 5 exige >= 22.
  tests: { deps: [], dev: ["vitest@5.1.2", "@playwright/test@1.65.1", "@types/node@^24"] },
  deploy: { deps: [], dev: [] },
  release: { deps: [], dev: [] },
  piloto: { deps: [], dev: [] },
};

const FILES = {
  db: [
    ["db/index.ts", "src/db/index.ts"],
    ["db/local.ts", "src/db/local.ts"],
    ["db/schema.ts", "src/db/schema.ts"],
    ["db/testing.ts", "src/db/testing.ts"],
    ["drizzle.config.ts", "drizzle.config.ts"],
  ],
  tests: [
    ["vitest.config.ts", "vitest.config.ts"],
    ["playwright.config.ts", "playwright.config.ts"],
    ["e2e/support.ts", "e2e/support.ts"],
    ["esteira/traceability.mjs", "scripts/esteira/traceability.mjs"],
    ["esteira/migracoes.mjs", "scripts/esteira/migracoes.mjs"],
  ],
  deploy: [
    ["esteira/migrate.mjs", "scripts/esteira/migrate.mjs"],
    ["../deploy.md", "docs/deploy.md"],
  ],
  release: [
    ["workflows/release-please.yml", ".github/workflows/release-please.yml"],
    ["release-please-config.json", "release-please-config.json"],
  ],
  piloto: [],
};
const NEXT_CONFIGS = ["next.config.ts", "next.config.mjs", "next.config.js"];
const RESET_ROUTE = ["api-e2e-reset/route.ts", "src/app/api/e2e/reset/route.ts"];
// Arquitetura: as camadas impostas pelo lint e os padrões em vigor. Valem para todo produto com código (db e tests).
const ARCH = [["eslint-rules/esteira-arch.mjs", "eslint-rules/esteira-arch.mjs"], ["../arquitetura.md", "docs/arquitetura.md"]];
const COM_ARCH = new Set(["db", "tests"]);

const SCRIPTS = {
  db: { "db:generate": "drizzle-kit generate" },
  tests: { test: "vitest run", "test:e2e": "playwright test", trace: "node scripts/esteira/traceability.mjs", migracoes: "node scripts/esteira/migracoes.mjs" },
  deploy: {},
  release: {},
  piloto: {},
};

const GITIGNORE = { db: [".esteira/"], tests: ["test-results/", "playwright-report/", "blob-report/"], deploy: [], release: [], piloto: [".esteira/"] };

const MIGRATE = "node scripts/esteira/migrate.mjs";
/** O build passa a migrar antes do next build (a migração só roda na Vercel com ESTEIRA_MIGRATE=1). */
export function withMigrateBuild(build) {
  if (!build) return `${MIGRATE} && next build`;
  if (build.includes(MIGRATE)) return build;
  return `${MIGRATE} && ${build}`;
}

export function patchNextConfig(src) {
  if (src.includes("serverExternalPackages")) {
    if (src.includes("@electric-sql/pglite")) return src;
    return src.replace(/serverExternalPackages:\s*\[/, 'serverExternalPackages: ["@electric-sql/pglite", ');
  }
  const m = /const nextConfig(?::\s*NextConfig)?\s*=\s*\{/.exec(src) ?? /export default\s*(?:\(\s*)?\{/.exec(src);
  if (!m) throw new Error("Não reconheci o next.config para adicionar serverExternalPackages.");
  const at = m.index + m[0].length;
  return src.slice(0, at) + '\n  serverExternalPackages: ["@electric-sql/pglite"],' + src.slice(at);
}

const normalize = (s) => s.replace(/\r\n/g, "\n").trim();

/**
 * Atualiza um workflow da esteira no produto: cria se não existe, troca se ainda é uma versão antiga
 * SEM customização (igual a um template legado), mantém se já é o atual ou se tem o que precisa (keepIf),
 * e só avisa se foi customizado — nunca sobrescreve trabalho da pessoa.
 */
export function upgradeWorkflow(current, { latest, legacy, keepIf, note }) {
  const content = readFileSync(join(T, "workflows", latest), "utf8");
  if (current == null) return { action: "create", content };
  if (normalize(current) === normalize(content)) return { action: "keep" };
  if (legacy.some((l) => normalize(current) === normalize(readFileSync(join(T, "workflows/legacy", l), "utf8")))) return { action: "upgrade", content };
  // O produto já tem uma versão mais nova que a deste plugin (instalada por um plugin mais novo): nunca rebaixa,
  // e quem roda a etapa fica sabendo que o plugin está velho.
  const noProduto = versaoDoCabecalho(current);
  const doPlugin = versaoDoCabecalho(content);
  if (noProduto != null && doPlugin != null && noProduto > doPlugin) {
    return { action: "warn", note: `O ${latest} do produto é a v${noProduto}, mais nova que a v${doPlugin} deste plugin: não mexi. Atualize o plugin (/plugin update esteira@esteira e reinicie a sessão) antes de rodar esta etapa de novo.` };
  }
  if (keepIf(current)) return { action: "keep" };
  return { action: "warn", note };
}

/** O "(vN)" do comentário de cabeçalho de um workflow da esteira, ou null. */
function versaoDoCabecalho(texto) {
  const m = /\(v(\d+)\)/.exec(texto.split("\n").slice(0, 6).join("\n"));
  return m ? Number(m[1]) : null;
}

/** Mesma regra para um script da esteira no produto (scripts/esteira/*): troca só a versão antiga sem customização. */
export function upgradeScript(current, { latest, legacy, note }) {
  const content = readFileSync(join(T, latest), "utf8");
  if (current == null) return { action: "create", content };
  if (normalize(current) === normalize(content)) return { action: "keep" };
  if (legacy.some((l) => normalize(current) === normalize(readFileSync(join(T, l), "utf8")))) return { action: "upgrade", content };
  return { action: "warn", note };
}

/** A rastreabilidade v2 também cobra as regras de negócio da spec (código + teste de unidade). */
export function upgradeTraceability(current) {
  return upgradeScript(current, {
    latest: "esteira/traceability.mjs",
    legacy: ["esteira/legacy/traceability-v1.mjs"],
    note: "scripts/esteira/traceability.mjs foi customizado: compare com o template da esteira (templates/app/esteira/traceability.mjs), que agora também confere as regras de negócio da spec.",
  });
}

/** Decide o que fazer com o ci.yml do produto. */
export function upgradeCi(current) {
  return upgradeWorkflow(current, {
    latest: "ci.yml",
    legacy: ["ci-v1.yml", "ci-v2.yml", "ci-v3.yml"],
    keepIf: (c) => c.includes("test:e2e") && c.includes("traceability") && c.includes("workflow_dispatch") && c.includes("migracoes"),
    note: "O ci.yml foi customizado: acrescente à mão os passos de teste, migrações (scripts/esteira/migracoes.mjs), rastreabilidade e Playwright e o gatilho workflow_dispatch (veja o template da esteira em templates/app/workflows/ci.yml).",
  });
}

/** Decide o que fazer com o esteira-gates.yml do produto (a versão atual dispara o piloto). */
export function upgradeGates(current) {
  return upgradeWorkflow(current, {
    latest: "esteira-gates.yml",
    legacy: ["esteira-gates-v1.yml", "esteira-gates-v2.yml"],
    keepIf: (c) => c.includes("esteira-piloto.yml") && c.includes("etapa=spec"),
    note: "O esteira-gates.yml foi customizado: acrescente o disparo do piloto (gh workflow run esteira-piloto.yml quando a spec é aprovada, e com -f etapa=spec quando o protótipo é aprovado, respeitando ESTEIRA_PILOTO_SPEC=manual) e a permissão actions: write (veja templates/app/workflows/esteira-gates.yml).",
  });
}

export function ensure(feature, opts = {}) {
  const cwd = resolve(opts.cwd ?? process.cwd());
  if (!FILES[feature]) return { ok: false, error: `Camada desconhecida: ${feature}. Use db, tests, deploy, release ou piloto.` };
  const pkgPath = join(cwd, "package.json");
  if (!existsSync(pkgPath)) return { ok: false, error: "Sem package.json: rode /esteira:setup antes." };

  const changed = [];
  const notes = [];

  // Valida o que pode falhar ANTES de escrever qualquer coisa (nada de repo pela metade).
  let nextConfigPatch = null;
  if (feature === "db") {
    const ncName = NEXT_CONFIGS.find((n) => existsSync(join(cwd, n)));
    if (ncName) {
      const before = readFileSync(join(cwd, ncName), "utf8");
      try { nextConfigPatch = { name: ncName, before, after: patchNextConfig(before) }; }
      catch (err) { return { ok: false, error: `${err.message} Adicione serverExternalPackages: ["@electric-sql/pglite"] em ${ncName} e rode de novo.` }; }
    } else notes.push('next.config não encontrado: adicione serverExternalPackages: ["@electric-sql/pglite"] à mão.');
  }
  let eslintPatch = null;
  if (COM_ARCH.has(feature)) {
    const eslintPath = join(cwd, "eslint.config.mjs");
    if (existsSync(eslintPath)) {
      const before = readFileSync(eslintPath, "utf8");
      try { eslintPatch = { before, after: patchEslintArch(before) }; }
      catch (err) { return { ok: false, error: `${err.message} Registre ...esteiraArch (de ./eslint-rules/esteira-arch.mjs) no eslint.config.mjs e rode de novo.` }; }
    } else notes.push("eslint.config.mjs não encontrado: a regra de camadas (eslint-rules/esteira-arch.mjs) não foi registrada.");
  }
  const write = (rel, content) => {
    const abs = join(cwd, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    changed.push(rel);
  };
  const copy = ([from, to]) => { if (!existsSync(join(cwd, to))) write(to, readFileSync(join(T, from), "utf8")); };

  for (const f of FILES[feature]) copy(f);
  if (COM_ARCH.has(feature)) for (const f of ARCH) copy(f);
  if (eslintPatch && eslintPatch.after !== eslintPatch.before) write("eslint.config.mjs", eslintPatch.after);
  // A rota de reset precisa das duas camadas: banco (para zerar) e testes (quem usa).
  if (existsSync(join(cwd, "src/db/index.ts")) && existsSync(join(cwd, "e2e/support.ts"))) copy(RESET_ROUTE);

  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const scripts = { ...pkg.scripts };
  for (const [k, v] of Object.entries(SCRIPTS[feature])) if (!scripts[k]) scripts[k] = v;
  if (feature === "deploy") scripts.build = withMigrateBuild(scripts.build);
  if (JSON.stringify(scripts) !== JSON.stringify(pkg.scripts)) { pkg.scripts = scripts; write("package.json", JSON.stringify(pkg, null, 2) + "\n"); }

  if (feature === "release" && !existsSync(join(cwd, ".release-please-manifest.json"))) {
    // A versão atual do app é o ponto de partida do release-please.
    write(".release-please-manifest.json", JSON.stringify({ ".": pkg.version ?? "0.1.0" }, null, 2) + "\n");
  }

  if (nextConfigPatch && nextConfigPatch.after !== nextConfigPatch.before) write(nextConfigPatch.name, nextConfigPatch.after);

  const applyUpgrade = (rel, fn) => {
    const abs = join(cwd, rel);
    const r = fn(existsSync(abs) ? readFileSync(abs, "utf8") : null);
    if (r.action === "create" || r.action === "upgrade") write(rel, r.content);
    if (r.action === "warn") notes.push(r.note);
  };
  if (feature === "tests" || feature === "piloto") applyUpgrade(".github/workflows/ci.yml", upgradeCi);
  if (feature === "tests") applyUpgrade("scripts/esteira/traceability.mjs", upgradeTraceability);
  if (feature === "piloto") {
    applyUpgrade(".github/workflows/esteira-gates.yml", upgradeGates);
    applyUpgrade(".github/workflows/esteira-piloto.yml", (cur) => upgradeWorkflow(cur, {
      latest: "esteira-piloto.yml",
      legacy: ["esteira-piloto-v1.yml", "esteira-piloto-v2.yml", "esteira-piloto-v3.yml", "esteira-piloto-v4.yml", "esteira-piloto-v5.yml", "esteira-piloto-v6.yml", "esteira-piloto-v7.yml", "esteira-piloto-v8.yml"],
      keepIf: (c) => c.includes("allowed_bots") && c.includes("ESTEIRA_PILOTO_TOKEN") && c.includes("steps.pre.outputs.skip") && c.includes("esteira-diario") && c.includes("shadcn@4.23.1 view") && c.includes("gh issue create") && c.includes("ESTEIRA_AUTOMERGE") && c.includes("somente_review") && c.includes("/esteira:spec"),
      note: "O esteira-piloto.yml foi customizado: compare com o template da esteira (allowed_bots: github-actions, ESTEIRA_PILOTO_TOKEN só nos passos que precisam, pré-checagem da story, a espera pelo CI antes do review, o artifact esteira-diario no fim, as consultas ao shadcn (search, view e info) liberadas no passo de dev, o gh issue create liberado no passo de review, o input somente_review para revisar de novo o PR aberto, o passo de merge automático com ESTEIRA_AUTOMERGE=dev e o input etapa com a etapa spec, que roda /esteira:spec e o parecer e nunca mergeia o PR da spec).",
    }));
  }

  const gi = join(cwd, ".gitignore");
  const giBefore = existsSync(gi) ? readFileSync(gi, "utf8") : "";
  const giAfter = mergeGitignore(giBefore, "", GITIGNORE[feature]);
  if (giAfter !== giBefore) write(".gitignore", giAfter);

  const installed = [];
  if (!opts["skip-install"]) {
    const { deps, dev } = PACKAGES[feature];
    const has = (spec) => {
      const name = spec.replace(/@[^@/]+$/, "");
      const current = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
      if (!current) return false;
      // @types/node precisa ser >= 22 (Vitest 5); a versão ^20 do template do Next é trocada.
      if (name === "@types/node") return Number(/\d+/.exec(current)?.[0]) >= 22;
      return true;
    };
    const missingDeps = deps.filter((d) => !has(d));
    const missingDev = dev.filter((d) => !has(d));
    if (missingDeps.length) {
      const r = sh("npm", ["install", "--no-audit", "--no-fund", ...missingDeps], cwd);
      if (!r.ok) return { ok: false, error: `npm install falhou: ${r.err.slice(-800)}`, changed };
      installed.push(...missingDeps);
    }
    if (missingDev.length) {
      const r = sh("npm", ["install", "--no-audit", "--no-fund", "-D", ...missingDev], cwd);
      if (!r.ok) return { ok: false, error: `npm install -D falhou: ${r.err.slice(-800)}`, changed };
      installed.push(...missingDev);
    }
    if (installed.length) { changed.push("package.json", "package-lock.json"); }
  }

  const paths = [...new Set(changed)].filter((p) => existsSync(join(cwd, p))).sort();
  return { ok: true, feature, changed: paths, installed, notes, paths };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = parseArgs(process.argv.slice(2));
  let result;
  try { result = ensure(args._[0], args); }
  catch (err) { result = { ok: false, error: `Falha inesperada: ${err.message}` }; }
  print(result, result.ok ? 0 : 1);
}
