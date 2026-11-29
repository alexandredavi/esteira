import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensure, patchNextConfig, upgradeCi, upgradeTraceability } from "./ensure.mjs";

const NEXT_CONFIG = `import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
};

export default nextConfig;
`;
const V1 = readFileSync(new URL("../templates/app/workflows/legacy/ci-v1.yml", import.meta.url), "utf8");
const V2 = readFileSync(new URL("../templates/app/workflows/ci.yml", import.meta.url), "utf8");

function app() {
  const dir = mkdtempSync(join(tmpdir(), "esteira-ensure-"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "p", scripts: { dev: "next dev" }, dependencies: { next: "16.4.6" } }, null, 2));
  writeFileSync(join(dir, "next.config.ts"), NEXT_CONFIG);
  mkdirSync(join(dir, ".github/workflows"), { recursive: true });
  writeFileSync(join(dir, ".github/workflows/ci.yml"), V1);
  writeFileSync(join(dir, ".gitignore"), "node_modules\n");
  return dir;
}
const read = (dir, p) => readFileSync(join(dir, p), "utf8");

test("next.config recebe serverExternalPackages, sem duplicar e respeitando lista existente", () => {
  const out = patchNextConfig(NEXT_CONFIG);
  assert.match(out, /const nextConfig: NextConfig = \{\n  serverExternalPackages: \["@electric-sql\/pglite"\],/);
  assert.equal(patchNextConfig(out), out);
  assert.match(patchNextConfig('const nextConfig = {\n  serverExternalPackages: ["sharp"],\n};'), /\["@electric-sql\/pglite", "sharp"\]/);
  assert.throws(() => patchNextConfig("module.exports = require('./x');"), /Não reconheci/);
});

test("ci.yml: cria, atualiza o v1 da esteira, mantém o v2 e não toca em customizado", () => {
  assert.equal(upgradeCi(null).action, "create");
  assert.equal(upgradeCi(V1).action, "upgrade");
  assert.equal(upgradeCi(V1.replace(/\n/g, "\r\n")).action, "upgrade", "CRLF do Windows");
  assert.equal(upgradeCi(V2).action, "keep");
  assert.equal(upgradeCi(V1 + "\n  extra:\n    runs-on: x\n").action, "warn");
});

test("ensure db: arquivos, script, next.config e .gitignore; sem rota de reset enquanto não há testes", () => {
  const dir = app();
  const r = ensure("db", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  for (const p of ["src/db/index.ts", "src/db/local.ts", "src/db/schema.ts", "src/db/testing.ts", "drizzle.config.ts"]) assert.ok(existsSync(join(dir, p)), p);
  assert.equal(existsSync(join(dir, "src/app/api/e2e/reset/route.ts")), false);
  assert.equal(JSON.parse(read(dir, "package.json")).scripts["db:generate"], "drizzle-kit generate");
  assert.match(read(dir, "next.config.ts"), /serverExternalPackages/);
  assert.match(read(dir, ".gitignore"), /\.esteira\//);
  assert.ok(r.paths.includes("next.config.ts"));
});

test("ensure tests depois de db: rota de reset, scripts, CI v2 e gitignore de relatórios", () => {
  const dir = app();
  ensure("db", { cwd: dir, "skip-install": true });
  const r = ensure("tests", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  for (const p of ["vitest.config.ts", "playwright.config.ts", "e2e/support.ts", "scripts/esteira/traceability.mjs", "src/app/api/e2e/reset/route.ts"]) assert.ok(existsSync(join(dir, p)), p);
  const s = JSON.parse(read(dir, "package.json")).scripts;
  assert.equal(s.test, "vitest run");
  assert.equal(s["test:e2e"], "playwright test");
  assert.match(read(dir, ".github/workflows/ci.yml"), /test:e2e/);
  assert.match(read(dir, ".gitignore"), /test-results\//);
});

test("ensure é idempotente e não sobrescreve arquivo do produto", () => {
  const dir = app();
  ensure("db", { cwd: dir, "skip-install": true });
  writeFileSync(join(dir, "src/db/schema.ts"), "export const minhaTabela = 1;\n");
  const r = ensure("db", { cwd: dir, "skip-install": true });
  assert.deepEqual(r.changed, []);
  assert.equal(read(dir, "src/db/schema.ts"), "export const minhaTabela = 1;\n");
});

test("camada desconhecida e repo sem app dão erro", () => {
  assert.equal(ensure("xyz", { cwd: app() }).ok, false);
  assert.match(ensure("db", { cwd: mkdtempSync(join(tmpdir(), "esteira-ensure-vazio-")) }).error, /setup/);
});

test("revisão F3: next.config com export default direto e .mjs são aceitos", () => {
  assert.match(patchNextConfig("export default {\n  reactStrictMode: true,\n};\n"), /export default \{\n  serverExternalPackages: \["@electric-sql\/pglite"\],/);
  const dir = app();
  writeFileSync(join(dir, "next.config.mjs"), "export default {\n};\n");
  rmSync(join(dir, "next.config.ts"));
  const r = ensure("db", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.match(read(dir, "next.config.mjs"), /serverExternalPackages/);
});

test("revisão F3: next.config irreconhecível falha ANTES de escrever qualquer arquivo", () => {
  const dir = app();
  writeFileSync(join(dir, "next.config.ts"), "module.exports = require('./outra-config');\n");
  const r = ensure("db", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, false);
  assert.match(r.error, /serverExternalPackages/);
  assert.equal(existsSync(join(dir, "src/db/index.ts")), false);
  assert.equal(JSON.parse(read(dir, "package.json")).scripts["db:generate"], undefined);
});

test("F4: ensure deploy — migrate.mjs, runbook e build que migra antes (idempotente)", () => {
  const dir = app();
  const pkg = JSON.parse(read(dir, "package.json"));
  pkg.scripts.build = "next build";
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
  const r = ensure("deploy", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.ok(existsSync(join(dir, "scripts/esteira/migrate.mjs")));
  assert.match(read(dir, "docs/deploy.md"), /## Rollback/);
  assert.equal(JSON.parse(read(dir, "package.json")).scripts.build, "node scripts/esteira/migrate.mjs && next build");
  ensure("deploy", { cwd: dir, "skip-install": true });
  assert.equal(JSON.parse(read(dir, "package.json")).scripts.build, "node scripts/esteira/migrate.mjs && next build");
});

test("F4: ensure release — workflow, config e manifest com a versão do app", () => {
  const dir = app();
  const pkg = JSON.parse(read(dir, "package.json"));
  pkg.version = "0.3.0";
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
  const r = ensure("release", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.match(read(dir, ".github/workflows/release-please.yml"), /release-please-action@v5/);
  assert.equal(JSON.parse(read(dir, "release-please-config.json")).packages["."]["release-type"], "node");
  assert.deepEqual(JSON.parse(read(dir, ".release-please-manifest.json")), { ".": "0.3.0" });
  assert.ok(r.paths.includes(".release-please-manifest.json"));
});

test("dry-run F6: release-please sem prefixo de componente na tag (v0.2.0, não app-v0.2.0)", () => {
  const cfg = JSON.parse(readFileSync(new URL("../templates/app/release-please-config.json", import.meta.url), "utf8"));
  assert.equal(cfg.packages["."]["include-component-in-tag"], false);
});

test("F5: ensure piloto — workflow do piloto, gates v1 → v2 e CI v2 → v3 (com workflow_dispatch)", () => {
  const dir = app();
  const legacy = (f) => readFileSync(new URL(`../templates/app/workflows/legacy/${f}`, import.meta.url), "utf8");
  writeFileSync(join(dir, ".github/workflows/ci.yml"), legacy("ci-v2.yml"));
  writeFileSync(join(dir, ".github/workflows/esteira-gates.yml"), legacy("esteira-gates-v1.yml"));
  const r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.match(read(dir, ".github/workflows/esteira-piloto.yml"), /anthropics\/claude-code-action@v1/);
  assert.match(read(dir, ".github/workflows/esteira-gates.yml"), /gh workflow run esteira-piloto\.yml/);
  assert.match(read(dir, ".github/workflows/ci.yml"), /workflow_dispatch:/);
  assert.deepEqual(r.notes, []);
});

test("F5: gates e CI customizados não são sobrescritos (só aviso)", () => {
  const dir = app();
  writeFileSync(join(dir, ".github/workflows/ci.yml"), "name: ci\n# meu CI\n");
  writeFileSync(join(dir, ".github/workflows/esteira-gates.yml"), "name: esteira-gates\n# meu\n");
  const r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(read(dir, ".github/workflows/ci.yml"), "name: ci\n# meu CI\n");
  assert.equal(read(dir, ".github/workflows/esteira-gates.yml"), "name: esteira-gates\n# meu\n");
  assert.equal(r.notes.length, 2);
});

test("dry-run F5: piloto v1 e v2 são atualizados; o atual libera só o bot github-actions e usa o token do piloto", () => {
  const dir = app();
  const v1 = readFileSync(new URL("../templates/app/workflows/legacy/esteira-piloto-v1.yml", import.meta.url), "utf8");
  writeFileSync(join(dir, ".github/workflows/esteira-piloto.yml"), v1);
  const r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  const wf = read(dir, ".github/workflows/esteira-piloto.yml");
  assert.equal((wf.match(/allowed_bots: github-actions/g) || []).length, 4);
  assert.doesNotMatch(wf, /allowed_bots: "\*"|allowed_bots: \*/);
  assert.match(wf, /ESTEIRA_PILOTO_TOKEN/);
  assert.match(wf, /name: Esperar o CI do PR[\s\S]*name: Review/);
  for (const v of ["esteira-piloto-v2.yml", "esteira-piloto-v3.yml", "esteira-piloto-v4.yml", "esteira-piloto-v5.yml", "esteira-piloto-v6.yml", "esteira-piloto-v7.yml", "esteira-piloto-v8.yml"]) {
    writeFileSync(join(dir, ".github/workflows/esteira-piloto.yml"), readFileSync(new URL("../templates/app/workflows/legacy/" + v, import.meta.url), "utf8"));
    ensure("piloto", { cwd: dir, "skip-install": true });
    const cur = read(dir, ".github/workflows/esteira-piloto.yml");
    assert.match(cur, /steps.pre.outputs.skip/, v);
    assert.match(cur, /name: esteira-diario/, v);
    assert.match(cur, /Bash\(npx shadcn@4\.23\.1 view:\*\)/, v);
    assert.match(cur, /Bash\(gh issue create:\*\)/, v);
    assert.match(cur, /vars\.ESTEIRA_AUTOMERGE == 'dev'/, v);
    assert.match(cur, /prompt: "\/esteira:spec /, v);
    // o token nunca fica no env do job inteiro (npm ci, dependências)
    assert.ok(!cur.split("steps:")[0].includes("secrets.ESTEIRA_PILOTO_TOKEN"), `${v}: token no env do job`);
  }
});

// claude_args de cada passo do piloto, pela skill que o passo chama (dev, testes, review).
const argsPorEtapa = (wf) => Object.fromEntries([...wf.matchAll(/prompt: "\/esteira:(\w+)[^\n]*\n\s*claude_args: ([^\n]*)/g)].map(([, etapa, a]) => [etapa, a]));

test("piloto v7+: só o passo de review libera gh issue create (um achado Importante vira issue)", () => {
  const atual = readFileSync(new URL("../templates/app/workflows/esteira-piloto.yml", import.meta.url), "utf8");
  const v6 = readFileSync(new URL("../templates/app/workflows/legacy/esteira-piloto-v6.yml", import.meta.url), "utf8");
  const v7 = readFileSync(new URL("../templates/app/workflows/legacy/esteira-piloto-v7.yml", import.meta.url), "utf8");
  const porEtapa = argsPorEtapa(atual);
  assert.deepEqual(Object.keys(porEtapa).sort(), ["dev", "review", "spec", "testes"]);
  assert.match(porEtapa.review, /--allowedTools "[^"]*Bash\(gh issue create:\*\)[^"]*"/);
  // nada além de criar: o review não edita, fecha nem comenta issues
  assert.doesNotMatch(porEtapa.review, /gh issue (edit|close|delete|comment|reopen|transfer)|Bash\(gh issue:\*\)|Bash\(gh:\*\)/);
  for (const etapa of ["dev", "testes", "spec"]) assert.doesNotMatch(porEtapa[etapa], /gh issue/, etapa);
  // o review continua sem aceitar edições automaticamente; fora a permissão e os comentários, a v7 é a v6
  assert.doesNotMatch(porEtapa.review, /acceptEdits|bypassPermissions/);
  const semComentarios = (s) => s.replace(/^\s*#.*\n/gm, "");
  assert.equal(semComentarios(v7.replace("Bash(gh issue create:*),", "")), semComentarios(v6));
  assert.doesNotMatch(argsPorEtapa(v6).review, /gh issue create/);
});

// Passos do workflow: nome → bloco de texto até o próximo "- name:"/"- uses:" no mesmo nível.
const passo = (wf, nome) => {
  const i = wf.indexOf(`- name: ${nome}`);
  assert.ok(i >= 0, `sem o passo ${nome}`);
  const resto = wf.slice(i + 1);
  const fim = resto.search(/\n      - (name|uses|if):/);
  return wf.slice(i, fim < 0 ? undefined : i + 1 + fim);
};

test("piloto v8: o merge automático é um passo de shell, travado pela variável, pelo veredito do review e pelo CI", () => {
  const wf = readFileSync(new URL("../templates/app/workflows/esteira-piloto.yml", import.meta.url), "utf8");
  // o modelo nunca recebe merge nem aprovação
  for (const [etapa, a] of Object.entries(argsPorEtapa(wf))) assert.doesNotMatch(a, /gh pr merge|--approve|gh api|Bash\(gh:\*\)|gh pr:\*/, etapa);
  const merge = passo(wf, "Merge automático");
  assert.doesNotMatch(merge, /claude-code-action/);
  assert.match(merge, /if: steps\.pre\.outputs\.skip != 'true' && env\.ETAPA == 'dev' && steps\.pr\.outputs\.number != '' && vars\.ESTEIRA_AUTOMERGE == 'dev'/);
  assert.match(merge, /<!-- esteira:review sha=\$sha bloqueia=nao -->/);
  assert.match(merge, /select\(\.submittedAt >= \$t\)/, "só vale o review publicado neste job");
  assert.match(merge, /completed\/success/, "só com o CI do commit verde");
  assert.match(merge, /esteira:segurar/);
  assert.match(merge, /gh pr merge "\$PR" --squash --match-head-commit "\$sha"/);
  // o token da pessoa só aparece no merge; a leitura usa o github.token
  assert.match(merge, /MERGE_TOKEN: \$\{\{ secrets\.ESTEIRA_PILOTO_TOKEN \}\}/);
  assert.match(merge, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  const codigo = wf.replace(/^\s*#.*\n/gm, "");
  assert.equal((codigo.match(/gh pr merge/g) || []).length, 1, "gh pr merge só no passo de merge");
  // o merge vem depois do review, e o review recebe o número do PR
  assert.ok(wf.indexOf("- name: Review") < wf.indexOf("- name: Merge automático"));
  assert.match(passo(wf, "Review"), /prompt: "\/esteira:review \$\{\{ steps\.pr\.outputs\.number \|\| steps\.spec_pr\.outputs\.number \}\}"/);
  // somente_review pula o dev e os testes
  for (const nome of ["Dev", "Testes de aceite"]) assert.match(passo(wf, nome), /steps\.pre\.outputs\.so_review != 'true'/, nome);
});

test("ensure piloto: v6 e v7 sem customização viram a atual; v6 customizada fica e gera aviso; a atual customizada fica sem aviso", () => {
  const dir = app();
  const wfPath = join(dir, ".github/workflows/esteira-piloto.yml");
  const v6 = readFileSync(new URL("../templates/app/workflows/legacy/esteira-piloto-v6.yml", import.meta.url), "utf8");
  const v7 = readFileSync(new URL("../templates/app/workflows/esteira-piloto.yml", import.meta.url), "utf8");
  const v7Legado = readFileSync(new URL("../templates/app/workflows/legacy/esteira-piloto-v7.yml", import.meta.url), "utf8");
  writeFileSync(wfPath, v7Legado);
  assert.equal(ensure("piloto", { cwd: dir, "skip-install": true }).ok, true);
  assert.equal(read(dir, ".github/workflows/esteira-piloto.yml"), v7);

  writeFileSync(wfPath, v6);
  let r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.equal(read(dir, ".github/workflows/esteira-piloto.yml"), v7);
  assert.match(argsPorEtapa(read(dir, ".github/workflows/esteira-piloto.yml")).review, /Bash\(gh issue create:\*\)/);
  assert.ok(r.changed.includes(".github/workflows/esteira-piloto.yml"));
  assert.ok(!r.notes.some((n) => n.includes("esteira-piloto.yml")));

  // v6 com um ajuste da pessoa (timeout maior): não sobrescreve, avisa o que falta
  const v6Custom = v6.replace("timeout-minutes: 90", "timeout-minutes: 120");
  assert.notEqual(v6Custom, v6);
  writeFileSync(wfPath, v6Custom);
  r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(read(dir, ".github/workflows/esteira-piloto.yml"), v6Custom);
  const aviso = r.notes.find((n) => n.includes("esteira-piloto.yml"));
  assert.ok(aviso, "sem aviso para a v6 customizada");
  assert.match(aviso, /gh issue create/);
  assert.match(aviso, /review/);

  // v7 com o mesmo ajuste: já tem tudo, fica como está e sem aviso
  const v7Custom = v7.replace("timeout-minutes: 90", "timeout-minutes: 120");
  writeFileSync(wfPath, v7Custom);
  r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(read(dir, ".github/workflows/esteira-piloto.yml"), v7Custom);
  assert.ok(!r.notes.some((n) => n.includes("esteira-piloto.yml")));
});

test("piloto v9: a etapa spec roda /esteira:spec e o parecer, e nunca mergeia o PR da spec", () => {
  const wf = readFileSync(new URL("../templates/app/workflows/esteira-piloto.yml", import.meta.url), "utf8");
  assert.match(wf, /etapa:\n\s*description:[^\n]*\n\s*type: choice\n\s*options: \[dev, spec\]\n\s*default: dev/);
  assert.match(wf, /ETAPA: \$\{\{ github\.event\.inputs\.etapa \|\| 'dev' \}\}/, "a label ready-for-dev continua sendo a etapa dev");
  const spec = passo(wf, "Spec técnica");
  assert.match(spec, /env\.ETAPA == 'spec'/);
  assert.match(spec, /steps\.pre\.outputs\.so_review != 'true'/);
  // a spec só escreve documento e abre o PR pelo gate.mjs: sem npm, gh nem merge
  assert.match(argsPorEtapa(wf).spec, /--allowedTools "Bash\(node:\*\),Bash\(git status:\*\)"/);
  // dev, testes, npm ci, navegador, espera do CI e merge só na etapa dev
  for (const nome of ["Dev", "Testes de aceite", "Esperar o CI do PR", "Merge automático"]) assert.match(passo(wf, nome), /env\.ETAPA == 'dev'/, nome);
  assert.match(wf, /env\.ETAPA == 'dev'\n\s*run: npm ci/);
  assert.match(wf, /env\.ETAPA == 'dev'\n\s*run: npx playwright install/);
  // o PR da spec é achado pelo branch docs/spec-N-* e vai para o review (parecer de gate de spec)
  assert.match(wf, /spec\) prefixo="docs\/spec-\$\{STORY\}-" ;;/);
  const prSpec = passo(wf, "PR da spec");
  assert.doesNotMatch(prSpec, /gh pr merge|claude-code-action/);
  assert.ok(wf.indexOf("- name: Spec técnica") < wf.indexOf("- name: PR da spec"));
  assert.ok(wf.indexOf("- name: PR da spec") < wf.indexOf("- name: Review"));
  assert.match(passo(wf, "Review"), /steps\.spec_pr\.outputs\.number != ''/);
});

test("gates v3: protótipo aprovado dispara o piloto na etapa spec, a menos que ESTEIRA_PILOTO_SPEC=manual", () => {
  const wf = readFileSync(new URL("../templates/app/workflows/esteira-gates.yml", import.meta.url), "utf8");
  assert.match(wf, /PILOTO_SPEC: \$\{\{ vars\.ESTEIRA_PILOTO_SPEC \}\}/);
  assert.match(wf, /if \[ "\$PILOTO_SPEC" = "manual" \]/);
  assert.match(wf, /gh workflow run esteira-piloto\.yml --repo "\$REPO" -f story="\$n" -f etapa=spec/);
  // piloto anterior à v9 (sem o input etapa) não recebe a etapa spec
  assert.match(wf, /--yaml \| grep -q 'etapa:'/);
  // a spec aprovada continua disparando a etapa dev (sem -f etapa)
  assert.match(wf, /"\$stage" = "spec" \][\s\S]*gh workflow run esteira-piloto\.yml --repo "\$REPO" -f story="\$n"\n/);
});

test("ensure piloto: v8 e gates v2 sem customização viram os atuais; gates v2 customizado só avisa", () => {
  const dir = app();
  const legacy = (f) => readFileSync(new URL(`../templates/app/workflows/legacy/${f}`, import.meta.url), "utf8");
  const atual = (f) => readFileSync(new URL(`../templates/app/workflows/${f}`, import.meta.url), "utf8");
  writeFileSync(join(dir, ".github/workflows/esteira-piloto.yml"), legacy("esteira-piloto-v8.yml"));
  writeFileSync(join(dir, ".github/workflows/esteira-gates.yml"), legacy("esteira-gates-v2.yml"));
  let r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.equal(read(dir, ".github/workflows/esteira-piloto.yml"), atual("esteira-piloto.yml"));
  assert.equal(read(dir, ".github/workflows/esteira-gates.yml"), atual("esteira-gates.yml"));
  assert.ok(r.changed.includes(".github/workflows/esteira-gates.yml"));

  const custom = legacy("esteira-gates-v2.yml").replace("runs-on: ubuntu-latest", "runs-on: ubuntu-24.04");
  writeFileSync(join(dir, ".github/workflows/esteira-gates.yml"), custom);
  r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(read(dir, ".github/workflows/esteira-gates.yml"), custom);
  assert.ok(r.notes.some((n) => n.includes("esteira-gates.yml") && n.includes("etapa=spec")));
});

// eslint.config.mjs do Pauta (esteira-dryrun) depois do /esteira:setup: já tem a regra do DS.
const ESLINT_PAUTA = `import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import esteiraDs from "./eslint-rules/esteira-ds.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  esteiraDs,
  globalIgnores([".next/**"]),
]);

export default eslintConfig;
`;

test("arquitetura: ensure tests num produto antigo instala a regra de camadas, a checagem de migrações e o docs/arquitetura.md", () => {
  const dir = app();
  writeFileSync(join(dir, "eslint.config.mjs"), ESLINT_PAUTA);
  const r = ensure("tests", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  for (const p of ["eslint-rules/esteira-arch.mjs", "docs/arquitetura.md", "scripts/esteira/migracoes.mjs"]) {
    assert.ok(existsSync(join(dir, p)), p);
    assert.ok(r.paths.includes(p), `${p} vai para o commit`);
  }
  const eslint = read(dir, "eslint.config.mjs");
  assert.match(eslint, /import esteiraArch from "\.\/eslint-rules\/esteira-arch\.mjs";/);
  assert.match(eslint, /  esteiraDs,\n  \.\.\.esteiraArch,\n/);
  assert.ok(r.paths.includes("eslint.config.mjs"));
  assert.match(read(dir, ".github/workflows/ci.yml"), /node scripts\/esteira\/migracoes\.mjs/);
  assert.equal(JSON.parse(read(dir, "package.json")).scripts.migracoes, "node scripts/esteira/migracoes.mjs");
  assert.deepEqual(ensure("tests", { cwd: dir, "skip-install": true }).changed, [], "idempotente");
});

test("arquitetura: ensure db também registra a regra; sem eslint.config.mjs só avisa", () => {
  const comEslint = app();
  writeFileSync(join(comEslint, "eslint.config.mjs"), ESLINT_PAUTA);
  assert.equal(ensure("db", { cwd: comEslint, "skip-install": true }).ok, true);
  assert.match(read(comEslint, "eslint.config.mjs"), /\.\.\.esteiraArch,/);
  const semEslint = app();
  const r = ensure("db", { cwd: semEslint, "skip-install": true });
  assert.equal(r.ok, true);
  assert.ok(r.notes.some((n) => /regra de camadas/.test(n)));
  assert.ok(existsSync(join(semEslint, "docs/arquitetura.md")));
});

test("arquitetura: eslint.config.mjs irreconhecível falha ANTES de escrever qualquer arquivo", () => {
  const dir = app();
  writeFileSync(join(dir, "eslint.config.mjs"), "export default [];\n");
  const r = ensure("tests", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, false);
  assert.match(r.error, /esteiraArch/);
  assert.equal(existsSync(join(dir, "vitest.config.ts")), false);
  assert.equal(existsSync(join(dir, "eslint-rules/esteira-arch.mjs")), false);
});

test("arquitetura: docs/arquitetura.md do produto não é sobrescrito", () => {
  const dir = app();
  mkdirSync(join(dir, "docs"), { recursive: true });
  writeFileSync(join(dir, "docs/arquitetura.md"), "# Arquitetura do Pauta\n");
  ensure("db", { cwd: dir, "skip-install": true });
  assert.equal(read(dir, "docs/arquitetura.md"), "# Arquitetura do Pauta\n");
});

test("arquitetura: CI v3 (sem checagem de migrações) vira o atual; customizado sem migrações só avisa", () => {
  const v3 = readFileSync(new URL("../templates/app/workflows/legacy/ci-v3.yml", import.meta.url), "utf8");
  assert.equal(upgradeCi(v3).action, "upgrade");
  assert.match(upgradeCi(v3).content, /migracoes\.mjs/);
  assert.equal(upgradeCi(v3 + "\n# meu passo\n").action, "warn");
});

test("arquitetura: a rastreabilidade v1 (instalada na F3) vira a v2 com regras; customizada só avisa", () => {
  const v1 = readFileSync(new URL("../templates/app/esteira/legacy/traceability-v1.mjs", import.meta.url), "utf8");
  const dir = app();
  mkdirSync(join(dir, "scripts/esteira"), { recursive: true });
  writeFileSync(join(dir, "scripts/esteira/traceability.mjs"), v1.replace(/\n/g, "\r\n"));
  const r = ensure("tests", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.match(read(dir, "scripts/esteira/traceability.mjs"), /export function parseRegras/);
  assert.ok(r.paths.includes("scripts/esteira/traceability.mjs"));
  assert.equal(upgradeTraceability(v1 + "\n// meu ajuste\n").action, "warn");
  assert.equal(upgradeTraceability(read(dir, "scripts/esteira/traceability.mjs")).action, "keep");
});

test("retro 2026-11-29 (2): workflow do produto mais novo que o do plugin → não mexe e avisa para atualizar o plugin", () => {
  const dir = app();
  const wfPath = join(dir, ".github/workflows/esteira-piloto.yml");
  const atual = readFileSync(new URL("../templates/app/workflows/esteira-piloto.yml", import.meta.url), "utf8");
  const n = Number(/\(v(\d+)\)/.exec(atual)[1]);
  // Uma versão futura do piloto, instalada por um plugin mais novo (com um passo que este plugin não conhece).
  const futura = atual.replace(`(v${n})`, `(v${n + 1})`).replace("timeout-minutes: 90", "timeout-minutes: 95");
  writeFileSync(wfPath, futura);
  let r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.equal(r.ok, true, r.error);
  assert.equal(read(dir, ".github/workflows/esteira-piloto.yml"), futura, "nunca rebaixa o workflow");
  const aviso = r.notes.find((x) => x.includes("esteira-piloto.yml"));
  assert.ok(aviso, "sem aviso de plugin mais velho");
  assert.match(aviso, new RegExp(`v${n + 1}.*v${n}`));
  assert.match(aviso, /\/plugin update/);

  // Futura sem as marcas que o keepIf procura: continua sendo o aviso do plugin, não o de customização.
  writeFileSync(wfPath, futura.replace(/somente_review/g, "so_revisar"));
  r = ensure("piloto", { cwd: dir, "skip-install": true });
  assert.match(r.notes.find((x) => x.includes("esteira-piloto.yml")), /\/plugin update/);
});
