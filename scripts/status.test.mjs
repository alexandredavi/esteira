// Testes determinísticos do coletor de status. Rodar: node --test scripts/
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collect, nextStep, readSpecFrontmatter } from "./status.mjs";

function repo({ files = [], gh = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "esteira-status-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");
  writeFileSync(join(dir, "README.md"), "# produto\n");
  for (const f of files) {
    mkdirSync(join(dir, f, ".."), { recursive: true });
    writeFileSync(join(dir, f), "conteúdo\n");
  }
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  if (gh) {
    const fixture = join(dir, "..", `${dir.split(/[\\/]/).pop()}-gh.json`);
    writeFileSync(fixture, JSON.stringify(gh));
    process.env.ESTEIRA_GH_FIXTURE = fixture;
  } else {
    delete process.env.ESTEIRA_GH_FIXTURE;
  }
  return dir;
}

const story = (number, labels = [], state = "OPEN") => ({ number, title: `Story ${number}`, state, labels: ["type:story", ...labels].map((name) => ({ name })) });
const PRODUCT = ["package.json", "docs/product/discovery.md", "docs/product/prd.md"];
const BACKLOG = [...PRODUCT, "docs/specs/10-timer.md"];
const ALL = [...BACKLOG, "docs/design/README.md"];

test("repo vazio sugere /setup (episódio 0)", () => {
  const s = collect(repo({ gh: { issues: [], prs: [] } }));
  assert.equal(s.next.command, "/esteira:setup");
  assert.equal(s.next.action, "run");
});

test("app montado e nada mais → /discovery", () => {
  const s = collect(repo({ files: ["package.json"], gh: { issues: [], prs: [] } }));
  assert.equal(s.next.command, "/esteira:discovery");
});

test("discovery em PR aberto pede merge, não rodar de novo", () => {
  const gh = { issues: [], prs: [{ number: 3, url: "u", headRefName: "docs/discovery", body: "", files: [{ path: "docs/product/discovery.md" }] }] };
  const s = collect(repo({ files: ["package.json"], gh }));
  assert.equal(s.next.action, "merge");
  assert.equal(s.next.pr.number, 3);
});

test("arquivo só no working tree (não commitado) não conta como mergeado", () => {
  const dir = repo({ files: ["package.json"], gh: { issues: [], prs: [] } });
  mkdirSync(join(dir, "docs/product"), { recursive: true });
  writeFileSync(join(dir, "docs/product/discovery.md"), "rascunho\n");
  assert.equal(collect(dir).next.command, "/esteira:discovery");
});

test("discovery e prd prontos, sem stories → /backlog", () => {
  const s = collect(repo({ files: PRODUCT, gh: { issues: [], prs: [] } }));
  assert.equal(s.next.command, "/esteira:backlog");
});

test("sem GitHub, depois do PRD pede para conectar o GitHub (action github, sem comando)", () => {
  const s = nextStep({ app: { merged: true }, discovery: { merged: true }, prd: { merged: true }, designSystem: { merged: false } }, [], false);
  assert.equal(s.action, "github");
  assert.equal(s.command, null);
  assert.match(s.reason, /\/esteira:backlog/);
});

test("nenhum next usa action setup: o nome colide com o comando /esteira:setup", () => {
  const casos = [
    [{ app: { merged: false }, discovery: { merged: false }, prd: { merged: false } }, [], false],
    [{ app: { merged: true }, discovery: { merged: true }, prd: { merged: true }, designSystem: { merged: false } }, [], false],
    [{ app: { merged: true }, discovery: { merged: true }, prd: { merged: true }, designSystem: { merged: false } }, [], true],
  ];
  for (const args of casos) assert.notEqual(nextStep(...args).action, "setup");
});

test("issues criadas mas specs em PR aberto → mergear o PR do backlog", () => {
  const gh = { issues: [story(10)], prs: [{ number: 4, url: "u", headRefName: "docs/backlog", body: "", files: [{ path: "docs/specs/10-timer.md" }] }] };
  const s = collect(repo({ files: PRODUCT, gh }));
  assert.equal(s.next.action, "merge");
  assert.equal(s.next.command, "/esteira:backlog");
  assert.equal(s.next.pr.number, 4);
});

test("issues criadas sem specs nem PR → rodar /backlog de novo", () => {
  const s = collect(repo({ files: PRODUCT, gh: { issues: [story(10)], prs: [] } }));
  assert.equal(s.next.command, "/esteira:backlog");
  assert.equal(s.next.action, "run");
});

test("stories sem design system → /design-system", () => {
  const s = collect(repo({ files: BACKLOG, gh: { issues: [story(10)], prs: [] } }));
  assert.equal(s.next.command, "/esteira:design-system");
});

test("estágios das stories e prioridade do próximo passo", () => {
  const gh = {
    issues: [story(10), story(11, ["design:approved"]), story(12, ["spec:approved", "ready-for-dev"]), story(13, [], "CLOSED"), { number: 1, title: "Épico", state: "OPEN", labels: [{ name: "type:epic" }] }],
    prs: [],
  };
  const s = collect(repo({ files: ALL, gh }));
  assert.deepEqual(s.summary, { epics: 1, stories: 4, backlog: 1, designReview: 0, designApproved: 1, specReview: 0, readyForDev: 1, inReview: 0, done: 1 });
  assert.equal(s.next.command, "/esteira:dev 12");
});

test("PR com Closes # coloca a story em review e review vem primeiro", () => {
  const gh = {
    issues: [story(12, ["ready-for-dev"]), story(14, ["ready-for-dev"])],
    prs: [{ number: 20, url: "u", headRefName: "feat/12-timer", body: "Closes #12", files: [] }],
  };
  const s = collect(repo({ files: ALL, gh }));
  assert.equal(s.stories.find((x) => x.number === 12).stage, "in-review");
  assert.equal(s.next.command, "/esteira:review 20");
});

test("branch feat/<issue>-slug também liga o PR à story", () => {
  const gh = { issues: [story(15, ["ready-for-dev"])], prs: [{ number: 21, url: "u", headRefName: "feat/15-relatorio", body: "", files: [] }] };
  assert.equal(collect(repo({ files: ALL, gh })).stories[0].stage, "in-review");
});

test("tudo concluído → /release", () => {
  const s = collect(repo({ files: ALL, gh: { issues: [story(10, [], "CLOSED")], prs: [] } }));
  assert.equal(s.next.command, "/esteira:release");
});

const gatePr = (number, stage, stories) => ({ number, url: `u${number}`, headRefName: `design/${stories[0]}-x`, body: `Gate\n\n<!-- esteira:gate stage=${stage} stories=${stories.join(",")} -->`, files: [] });

test("protótipo em PR de gate aberto: story em design-review e o próximo passo é o merge", () => {
  const gh = { issues: [story(10), story(11)], prs: [gatePr(30, "prototipo", [10])] };
  const s = collect(repo({ files: ALL, gh }));
  assert.equal(s.stories[0].stage, "design-review");
  assert.deepEqual(s.stories[0].pr, { number: 30, url: "u30" });
  assert.equal(s.stories[1].stage, "backlog");
  assert.equal(s.summary.designReview, 1);
  assert.equal(s.next.action, "merge");
  assert.equal(s.next.command, "/esteira:prototipo 10");
  assert.equal(s.next.pr.number, 30);
});

test("spec em PR de gate aberto: spec-review tem prioridade sobre protótipos pendentes", () => {
  const gh = { issues: [story(10, ["design:approved"]), story(11)], prs: [gatePr(31, "spec", [10]), gatePr(32, "prototipo", [11])] };
  const s = collect(repo({ files: ALL, gh }));
  assert.equal(s.stories[0].stage, "spec-review");
  assert.equal(s.next.command, "/esteira:spec 10");
});

test("PR de gate não é confundido com PR de dev (não vira in-review)", () => {
  const pr = { ...gatePr(33, "prototipo", [12]), body: "Closes #12\n<!-- esteira:gate stage=prototipo stories=12 -->" };
  const s = collect(repo({ files: ALL, gh: { issues: [story(12)], prs: [pr] } }));
  assert.equal(s.stories[0].stage, "design-review");
});

test("design system em PR aberto pede merge antes do protótipo", () => {
  const gh = { issues: [story(10)], prs: [{ number: 5, url: "u5", headRefName: "design/system", body: "", files: [{ path: "docs/design/README.md" }] }] };
  const s = collect(repo({ files: BACKLOG, gh }));
  assert.equal(s.next.action, "merge");
  assert.equal(s.next.command, "/esteira:design-system");
});

test("revisão F2: PR de revisão do protótipo aberto vence a label design:approved", () => {
  const s = collect(repo({ files: ALL, gh: { issues: [story(10, ["design:approved"])], prs: [gatePr(40, "prototipo", [10])] } }));
  assert.equal(s.stories[0].stage, "design-review");
  assert.equal(s.next.action, "merge");
  assert.equal(s.next.pr.number, 40);
});

test("revisão F2: dois gates abertos na mesma story — o de spec prevalece em qualquer ordem", () => {
  for (const prs of [[gatePr(41, "prototipo", [10]), gatePr(42, "spec", [10])], [gatePr(42, "spec", [10]), gatePr(41, "prototipo", [10])]]) {
    const s = collect(repo({ files: ALL, gh: { issues: [story(10, ["design:approved"])], prs } }));
    assert.equal(s.stories[0].stage, "spec-review");
    assert.equal(s.stories[0].pr.number, 42);
  }
});

test("F3: specs aprovadas listadas do branch padrão com o status do frontmatter", () => {
  const dir = repo({ files: ALL, gh: { issues: [], prs: [] } });
  writeFileSync(join(dir, "docs/specs/10-timer.md"), "---\nissue: 10\nepic: 2\nslug: timer\nstatus: spec\n---\n# x\n");
  execFileSync("git", ["commit", "-qam", "spec aprovada"], { cwd: dir });
  writeFileSync(join(dir, "docs/specs/10-timer.md"), "---\nissue: 10\nslug: timer\nstatus: dev\n---\n");
  const s = collect(dir);
  assert.deepEqual(s.specs, [{ path: "docs/specs/10-timer.md", issue: 10, slug: "timer", status: "spec" }]);
});

test("F3: story em review sem teste de aceite no branch do PR → /esteira:testes; com teste → /esteira:review", () => {
  const dir = repo({ files: ALL, gh: { issues: [story(12, ["ready-for-dev"])], prs: [{ number: 50, url: "u50", headRefName: "feat/12-timer", body: "Closes #12", files: [] }] } });
  const g = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  g("switch", "-q", "-c", "feat/12-timer");
  writeFileSync(join(dir, "README.md"), "# dev\n");
  g("commit", "-qam", "dev sem teste");
  let s = collect(dir);
  assert.equal(s.stories[0].acceptanceTests, false);
  assert.equal(s.next.command, "/esteira:testes 12");
  mkdirSync(join(dir, "e2e"), { recursive: true });
  writeFileSync(join(dir, "e2e/12-timer.spec.ts"), 'test("AC-12.1 — x", () => {});\n');
  g("add", "-A");
  g("commit", "-qm", "testes");
  s = collect(dir);
  assert.equal(s.stories[0].acceptanceTests, true);
  assert.equal(s.next.command, "/esteira:review 50");
});

test("revisão F3: frontmatter com BOM, aspas e comentário; status ausente = null", () => {
  assert.equal(readSpecFrontmatter("﻿---\nissue: 3\nstatus: spec\n---\n").status, "spec");
  assert.equal(readSpecFrontmatter('---\nstatus: "dev" # x\n---\n').status, "dev");
  assert.equal(readSpecFrontmatter("---\nissue: 3\n---\n").status, null);
});

test("revisão F3: só título de test() com o AC conta como teste de aceite no branch do PR", () => {
  const dir = repo({ files: ALL, gh: { issues: [story(12, ["ready-for-dev"])], prs: [{ number: 51, url: "u51", headRefName: "feat/12-x", body: "Closes #12", files: [] }] } });
  const g = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  g("switch", "-q", "-c", "feat/12-x");
  mkdirSync(join(dir, "e2e"), { recursive: true });
  writeFileSync(join(dir, "e2e/12-x.spec.ts"), "// TODO: escrever o teste do AC-12.1\n");
  g("add", "-A");
  g("commit", "-qm", "só comentário");
  assert.equal(collect(dir).stories[0].acceptanceTests, false);
});

test("retro 2026-11-29: com o piloto instalado, story pronta para dev → esperar o piloto, não rodar o dev local", () => {
  const gh = { issues: [story(12, ["spec:approved", "ready-for-dev"])], prs: [] };
  const antes = process.env.GITHUB_WORKFLOW;
  delete process.env.GITHUB_WORKFLOW;
  try {
    const s = collect(repo({ files: [...ALL, ".github/workflows/esteira-piloto.yml"], gh }));
    assert.equal(s.piloto, true);
    assert.equal(s.next.action, "wait");
    assert.equal(s.next.story, 12);
    assert.equal(s.next.command, "/esteira:dev 12 --local");
    assert.match(s.next.reason, /piloto/);
    // Dentro do próprio piloto (GitHub Actions), o dev segue normalmente.
    process.env.GITHUB_WORKFLOW = "esteira-piloto";
    const noPiloto = collect(repo({ files: [...ALL, ".github/workflows/esteira-piloto.yml"], gh }));
    assert.equal(noPiloto.next.action, "run");
    assert.equal(noPiloto.next.command, "/esteira:dev 12");
  } finally {
    if (antes === undefined) delete process.env.GITHUB_WORKFLOW; else process.env.GITHUB_WORKFLOW = antes;
  }
});

test("retro 2026-11-29: sem o piloto, story pronta para dev → /esteira:dev", () => {
  const gh = { issues: [story(12, ["spec:approved", "ready-for-dev"])], prs: [] };
  const s = collect(repo({ files: ALL, gh }));
  assert.equal(s.piloto, false);
  assert.equal(s.next.action, "run");
  assert.equal(s.next.command, "/esteira:dev 12");
});

// Merge automático (piloto v8): o review do PR de código é da IA, no Actions; a pessoa não roda review à mão.
const SHA = "a".repeat(40);
const devPr = (extra = {}) => ({ number: 60, url: "u60", headRefName: "feat/12-x", headRefOid: SHA, body: "Closes #12", files: [], ...extra });
const comTeste = (gh, files = ALL) => {
  const dir = repo({ files, gh });
  const g = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  g("switch", "-q", "-c", "feat/12-x");
  mkdirSync(join(dir, "e2e"), { recursive: true });
  writeFileSync(join(dir, "e2e/12-x.spec.ts"), 'test("AC-12.1 — x", () => {});\n');
  g("add", "-A");
  g("commit", "-qm", "testes");
  g("switch", "-q", "main");
  return dir;
};
const PILOTO = [...ALL, ".github/workflows/esteira-piloto.yml"];
const review = (sha, bloqueia, submittedAt = "2026-11-29T17:19:00Z") => ({ body: `## Review\n\n<!-- esteira:review sha=${sha} bloqueia=${bloqueia} -->`, submittedAt });
const pilotoCommit = { authors: [{ email: "esteira-piloto@users.noreply.github.com" }] };

test("automerge: o veredito vale só para o commit atual do PR, e o review mais recente vence", async () => {
  const { reviewVerdict } = await import("./status.mjs");
  assert.equal(reviewVerdict(devPr()), null);
  assert.deepEqual(reviewVerdict(devPr({ reviews: [review(SHA, "nao")] })), { bloqueia: false });
  assert.deepEqual(reviewVerdict(devPr({ reviews: [review(SHA, "sim", "2026-11-29T17:00:00Z"), review(SHA, "nao", "2026-11-29T18:00:00Z")] })), { bloqueia: false });
  assert.deepEqual(reviewVerdict(devPr({ reviews: [review(SHA, "nao", "2026-11-29T18:00:00Z"), review(SHA, "sim", "2026-11-29T17:00:00Z")] })), { bloqueia: false });
  // revisão de um commit anterior não vale para o commit novo
  assert.equal(reviewVerdict(devPr({ reviews: [review("b".repeat(40), "nao")] })), null);
  // grafia diferente não libera
  assert.equal(reviewVerdict(devPr({ reviews: [{ body: `<!-- esteira:review sha=${SHA} bloqueia=não -->` }] })), null);
});

test("automerge: com o piloto, PR do piloto ainda sem review → esperar o piloto, não rodar /esteira:review à mão", () => {
  const gh = { issues: [story(12, ["ready-for-dev"])], prs: [devPr({ commits: [pilotoCommit] })], variables: [{ name: "ESTEIRA_AUTOMERGE", value: "dev" }] };
  const s = collect(comTeste(gh, PILOTO));
  assert.equal(s.automerge, true);
  assert.equal(s.next.action, "wait");
  assert.equal(s.next.command, "/esteira:piloto 12 review");
  assert.match(s.next.reason, /mergeia/);
});

test("automerge: com o piloto, PR feito à mão sem review → o review roda no Actions (/esteira:piloto N review)", () => {
  const gh = { issues: [story(12, ["ready-for-dev"])], prs: [devPr({ commits: [{ authors: [{ email: "pessoa@example.com" }] }] })] };
  const s = collect(comTeste(gh, PILOTO));
  assert.equal(s.automerge, false);
  assert.equal(s.next.action, "run");
  assert.equal(s.next.command, "/esteira:piloto 12 review");
});

test("automerge: review com bloqueio → corrigir com /esteira:dev e pedir o review de novo no Actions", () => {
  const gh = { issues: [story(12, ["ready-for-dev"])], prs: [devPr({ reviews: [review(SHA, "sim")], commits: [pilotoCommit] })] };
  const s = collect(comTeste(gh, PILOTO));
  assert.equal(s.next.action, "run");
  assert.equal(s.next.command, "/esteira:dev 12");
  assert.match(s.next.reason, /\/esteira:piloto 12 review/);
});

test("automerge: review liberou — com ESTEIRA_AUTOMERGE=dev espera o piloto; sem ela, o merge é da pessoa", () => {
  const prs = [devPr({ reviews: [review(SHA, "nao")], commits: [pilotoCommit] })];
  const ligado = collect(comTeste({ issues: [story(12, ["ready-for-dev"])], prs, variables: [{ name: "ESTEIRA_AUTOMERGE", value: "dev" }] }, PILOTO));
  assert.equal(ligado.next.action, "wait");
  const desligado = collect(comTeste({ issues: [story(12, ["ready-for-dev"])], prs, variables: [{ name: "ESTEIRA_AUTOMERGE", value: "off" }] }, PILOTO));
  assert.equal(desligado.automerge, false);
  assert.equal(desligado.next.action, "merge");
  assert.equal(desligado.next.pr.number, 60);
});

test("automerge: sem o piloto, a variável não liga nada e o review continua sendo o /esteira:review", () => {
  const gh = { issues: [story(12, ["ready-for-dev"])], prs: [devPr()], variables: [{ name: "ESTEIRA_AUTOMERGE", value: "dev" }] };
  const s = collect(comTeste(gh));
  assert.equal(s.automerge, false);
  assert.equal(s.next.command, "/esteira:review 60");
});

test("retro 2026-11-29: checagens instaladas no produto (a spec não promete no docs/arquitetura.md o que o CI ainda não faz)", () => {
  const antigo = repo({ files: [...PRODUCT, "scripts/esteira/traceability.mjs", "eslint.config.mjs"] });
  assert.deepEqual(collect(antigo).checagens, { camadas: false, migracoes: false, regras: false });

  const novo = repo({ files: [...PRODUCT, "eslint-rules/esteira-arch.mjs", "scripts/esteira/migracoes.mjs"] });
  writeFileSync(join(novo, "eslint.config.mjs"), 'import esteiraArch from "./eslint-rules/esteira-arch.mjs";\nexport default [...esteiraArch];\n');
  mkdirSync(join(novo, "scripts/esteira"), { recursive: true });
  writeFileSync(join(novo, "scripts/esteira/traceability.mjs"), "export function parseRegras(text) {}\n");
  assert.deepEqual(collect(novo).checagens, { camadas: true, migracoes: true, regras: true });

  const soArquivo = repo({ files: [...PRODUCT, "eslint-rules/esteira-arch.mjs", "eslint.config.mjs"] });
  assert.equal(collect(soArquivo).checagens.camadas, false, "a regra só vale registrada no eslint.config.mjs");
});

// Spec pelo piloto (v9): com o protótipo aprovado, o piloto escreve a spec no Actions; o merge do PR da spec é da pessoa.
const WF = (f) => readFileSync(new URL(`../templates/app/workflows/${f}`, import.meta.url), "utf8");
const comPilotoInstalado = (gh, conteudo) => {
  const dir = repo({ files: PILOTO, gh });
  writeFileSync(join(dir, ".github/workflows/esteira-piloto.yml"), conteudo);
  execFileSync("git", ["commit", "-qam", "piloto"], { cwd: dir, stdio: "ignore" });
  return dir;
};
const semGithubWorkflow = (fn) => {
  const antes = process.env.GITHUB_WORKFLOW;
  delete process.env.GITHUB_WORKFLOW;
  try { return fn(); } finally { if (antes === undefined) delete process.env.GITHUB_WORKFLOW; else process.env.GITHUB_WORKFLOW = antes; }
};

test("piloto v9: story com protótipo aprovado → esperar o piloto escrever a spec, não rodar /esteira:spec", () => semGithubWorkflow(() => {
  const gh = { issues: [story(12, ["design:approved"])], prs: [] };
  const s = collect(comPilotoInstalado(gh, WF("esteira-piloto.yml")));
  assert.equal(s.pilotoSpec, true);
  assert.equal(s.rodandoNoPiloto, false);
  assert.equal(s.next.action, "wait");
  assert.equal(s.next.story, 12);
  assert.equal(s.next.command, "/esteira:spec 12 --local");
  assert.match(s.next.reason, /piloto/);
  assert.match(s.next.reason, /merge do PR da spec continua sendo seu/);
}));

test("piloto v9: dentro do próprio piloto, a spec roda (e o status avisa que ninguém responde)", () => {
  const antes = process.env.GITHUB_WORKFLOW;
  process.env.GITHUB_WORKFLOW = "esteira-piloto";
  try {
    const s = collect(comPilotoInstalado({ issues: [story(12, ["design:approved"])], prs: [] }, WF("esteira-piloto.yml")));
    assert.equal(s.rodandoNoPiloto, true);
    assert.equal(s.next.action, "run");
    assert.equal(s.next.command, "/esteira:spec 12");
  } finally {
    if (antes === undefined) delete process.env.GITHUB_WORKFLOW; else process.env.GITHUB_WORKFLOW = antes;
  }
});

test("piloto v9: ESTEIRA_PILOTO_SPEC=manual ou um piloto v8 (sem a etapa spec) → /esteira:spec à mão", () => semGithubWorkflow(() => {
  const manual = { issues: [story(12, ["design:approved"])], prs: [], variables: [{ name: "ESTEIRA_PILOTO_SPEC", value: "manual" }] };
  let s = collect(comPilotoInstalado(manual, WF("esteira-piloto.yml")));
  assert.equal(s.pilotoSpec, false);
  assert.equal(s.next.action, "run");
  assert.equal(s.next.command, "/esteira:spec 12");

  s = collect(comPilotoInstalado({ issues: [story(12, ["design:approved"])], prs: [] }, WF("legacy/esteira-piloto-v8.yml")));
  assert.equal(s.piloto, true);
  assert.equal(s.pilotoSpec, false);
  assert.equal(s.next.command, "/esteira:spec 12");
}));

test("piloto v9: PR da spec aberto → o merge é da pessoa, mesmo com o piloto e o merge automático", () => semGithubWorkflow(() => {
  const gate = { number: 70, url: "u70", headRefName: "docs/spec-12-x", body: "<!-- esteira:gate stage=spec stories=12 -->", files: [{ path: "docs/specs/12-x.md" }] };
  const gh = { issues: [story(12, ["design:approved"])], prs: [gate], variables: [{ name: "ESTEIRA_AUTOMERGE", value: "dev" }] };
  const s = collect(comPilotoInstalado(gh, WF("esteira-piloto.yml")));
  assert.equal(s.stories[0].stage, "spec-review");
  assert.equal(s.next.action, "merge");
  assert.equal(s.next.command, "/esteira:spec 12");
}));
