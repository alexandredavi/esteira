#!/usr/bin/env node
// Instala no app do produto as camadas que as etapas de engenharia precisam. Idempotente.
//
// node ensure.mjs db     → Drizzle + PGlite (local/testes) + Neon (produção), src/db/, drizzle.config.ts
// node ensure.mjs tests  → Vitest + Playwright, e2e/support.ts, rastreabilidade, checagem de migrações, CI v4
//   db e tests também instalam a regra de camadas (eslint-rules/fsf-arch.mjs, registrada no
//   eslint.config.mjs) e o docs/arquitetura.md, se faltarem: produtos criados antes delas as ganham no próximo dev.
// node ensure.mjs deploy → migração no build da Vercel (scripts/fsf/migrate.mjs) + docs/deploy.md
// node ensure.mjs release → release-please (workflow, config e manifest com a versão do package.json)
// node ensure.mjs whiz → Mr. Whiz (workflow fsf-whiz + gates e CI que o disparam)
//   [--cwd repo] [--skip-install]
//
// Nunca sobrescreve arquivo existente (exceto o ci.yml, e só se ainda for o template original da fábrica).
// Imprime JSON com o que mudou e os caminhos para o commit.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs, print } from "./lib.mjs";
import { mergeGitignore, patchEslintArch, sh } from "./setup.mjs";
import { temLegado } from "./migrar.mjs";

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
  whiz: { deps: [], dev: [] },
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
    ["fsf/traceability.mjs", "scripts/fsf/traceability.mjs"],
    ["fsf/migracoes.mjs", "scripts/fsf/migracoes.mjs"],
  ],
  deploy: [
    ["fsf/migrate.mjs", "scripts/fsf/migrate.mjs"],
    ["../deploy.md", "docs/deploy.md"],
  ],
  release: [
    ["workflows/release-please.yml", ".github/workflows/release-please.yml"],
    ["release-please-config.json", "release-please-config.json"],
  ],
  whiz: [],
};
const NEXT_CONFIGS = ["next.config.ts", "next.config.mjs", "next.config.js"];
const RESET_ROUTE = ["api-e2e-reset/route.ts", "src/app/api/e2e/reset/route.ts"];
// Arquitetura: as camadas impostas pelo lint e os padrões em vigor. Valem para todo produto com código (db e tests).
const ARCH = [["eslint-rules/fsf-arch.mjs", "eslint-rules/fsf-arch.mjs"], ["../arquitetura.md", "docs/arquitetura.md"]];
const COM_ARCH = new Set(["db", "tests"]);

const SCRIPTS = {
  db: { "db:generate": "drizzle-kit generate" },
  tests: { test: "vitest run", "test:e2e": "playwright test", trace: "node scripts/fsf/traceability.mjs", migracoes: "node scripts/fsf/migracoes.mjs" },
  deploy: {},
  release: {},
  whiz: {},
};

const GITIGNORE = { db: [".fsf/"], tests: ["test-results/", "playwright-report/", "blob-report/"], deploy: [], release: [], whiz: [".fsf/"] };

const MIGRATE = "node scripts/fsf/migrate.mjs";
/** O build passa a migrar antes do next build (a migração só roda na Vercel com FSF_MIGRATE=1). */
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
 * Atualiza um workflow da fábrica no produto: cria se não existe, troca se ainda é uma versão antiga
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
    return { action: "warn", note: `O ${latest} do produto é a v${noProduto}, mais nova que a v${doPlugin} deste plugin: não mexi. Atualize o plugin (/plugin update fsf@fsf e reinicie a sessão) antes de rodar esta etapa de novo.` };
  }
  if (keepIf(current)) return { action: "keep" };
  return { action: "warn", note };
}

/** O "(vN)" do comentário de cabeçalho de um workflow da fábrica, ou null. */
function versaoDoCabecalho(texto) {
  const m = /\(v(\d+)\)/.exec(texto.split("\n").slice(0, 6).join("\n"));
  return m ? Number(m[1]) : null;
}

/** Mesma regra para um script da fábrica no produto (scripts/fsf/*): troca só a versão antiga sem customização. */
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
    latest: "fsf/traceability.mjs",
    legacy: ["fsf/legacy/traceability-v1.mjs", "fsf/legacy/traceability-v2.mjs"],
    note: "scripts/fsf/traceability.mjs foi customizado: compare com o template da fábrica (templates/app/fsf/traceability.mjs), que agora também confere as regras de negócio da spec.",
  });
}

/** Decide o que fazer com o ci.yml do produto. */
export function upgradeCi(current) {
  return upgradeWorkflow(current, {
    latest: "ci.yml",
    legacy: ["ci-v1.yml", "ci-v2.yml", "ci-v3.yml", "ci-v4.yml"],
    keepIf: (c) => c.includes("test:e2e") && c.includes("traceability") && c.includes("workflow_dispatch") && c.includes("migracoes"),
    note: "O ci.yml foi customizado: acrescente à mão os passos de teste, migrações (scripts/fsf/migracoes.mjs), rastreabilidade e Playwright e o gatilho workflow_dispatch (veja o template da fábrica em templates/app/workflows/ci.yml).",
  });
}

/** Decide o que fazer com o fsf-gates.yml do produto (a versão atual dispara o Mr. Whiz). */
export function upgradeGates(current) {
  return upgradeWorkflow(current, {
    latest: "fsf-gates.yml",
    legacy: ["fsf-gates-v1.yml", "fsf-gates-v2.yml", "fsf-gates-v3.yml"],
    keepIf: (c) => c.includes("fsf-whiz.yml") && c.includes("etapa=spec"),
    note: "O fsf-gates.yml foi customizado: acrescente o disparo do Mr. Whiz (gh workflow run fsf-whiz.yml quando a spec é aprovada, e com -f etapa=spec quando o protótipo é aprovado, respeitando FSF_WHIZ_SPEC=manual) e a permissão actions: write (veja templates/app/workflows/fsf-gates.yml).",
  });
}

export function ensure(feature, opts = {}) {
  const cwd = resolve(opts.cwd ?? process.cwd());
  if (!FILES[feature]) return { ok: false, error: `Camada desconhecida: ${feature}. Use db, tests, deploy, release ou whiz.` };
  const pkgPath = join(cwd, "package.json");
  if (!existsSync(pkgPath)) return { ok: false, error: "Sem package.json: rode /fsf:setup antes." };
  // Produto montado com os nomes antigos (esteira): migra primeiro, senão a camada nova fica ao lado da antiga.
  if (temLegado(cwd)) return { ok: false, error: "O produto ainda usa os nomes antigos (esteira): rode /fsf:setup, que migra para fsf, e depois esta etapa de novo." };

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
      catch (err) { return { ok: false, error: `${err.message} Registre ...fsfArch (de ./eslint-rules/fsf-arch.mjs) no eslint.config.mjs e rode de novo.` }; }
    } else notes.push("eslint.config.mjs não encontrado: a regra de camadas (eslint-rules/fsf-arch.mjs) não foi registrada.");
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
  if (feature === "tests" || feature === "whiz") applyUpgrade(".github/workflows/ci.yml", upgradeCi);
  if (feature === "tests") applyUpgrade("scripts/fsf/traceability.mjs", upgradeTraceability);
  if (feature === "whiz") {
    applyUpgrade(".github/workflows/fsf-gates.yml", upgradeGates);
    applyUpgrade(".github/workflows/fsf-whiz.yml", (cur) => upgradeWorkflow(cur, {
      latest: "fsf-whiz.yml",
      legacy: ["fsf-whiz-v1.yml", "fsf-whiz-v2.yml", "fsf-whiz-v3.yml", "fsf-whiz-v4.yml", "fsf-whiz-v5.yml", "fsf-whiz-v6.yml", "fsf-whiz-v7.yml", "fsf-whiz-v8.yml", "fsf-whiz-v9.yml"],
      keepIf: (c) => c.includes("allowed_bots") && c.includes("FSF_WHIZ_TOKEN") && c.includes("steps.pre.outputs.skip") && c.includes("fsf-diario") && c.includes("shadcn@4.23.1 view") && c.includes("gh issue create") && c.includes("FSF_AUTOMERGE") && c.includes("somente_review") && c.includes("/fsf:spec"),
      note: "O fsf-whiz.yml foi customizado: compare com o template da fábrica (allowed_bots: github-actions, FSF_WHIZ_TOKEN só nos passos que precisam, pré-checagem da story, a espera pelo CI antes do review, o artifact fsf-diario no fim, as consultas ao shadcn (search, view e info) liberadas no passo de dev, o gh issue create liberado no passo de review, o input somente_review para revisar de novo o PR aberto, o passo de merge automático com FSF_AUTOMERGE=dev e o input etapa com a etapa spec, que roda /fsf:spec e o parecer e nunca mergeia o PR da spec).",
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
