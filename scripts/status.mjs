#!/usr/bin/env node
// Coleta o estado da fábrica num repo de produto e imprime JSON.
// Determinístico e sem dependências: a skill /fsf formata a saída.
//
// Uso: node status.mjs [diretorio-do-produto]
// Fixture de testes: FSF_GH_FIXTURE=<arquivo.json> substitui as chamadas ao gh.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseGateMarker } from "./gate.mjs";
import { temLegado } from "./migrar.mjs";

// Etapa do PR de gate aberto → estágio da story enquanto o PR não é mergeado.
const GATE_REVIEW_STAGE = { prototipo: "design-review", spec: "spec-review" };

// path: o que precisa existir no branch padrão; prPrefix: arquivos que um PR de gate dessa etapa toca.
const ARTIFACTS = {
  app: { path: "package.json", prPrefix: "package.json", gateBranch: "chore/setup" },
  discovery: { path: "docs/product/discovery.md", prPrefix: "docs/product/discovery.md", gateBranch: "docs/discovery" },
  prd: { path: "docs/product/prd.md", prPrefix: "docs/product/prd.md", gateBranch: "docs/prd" },
  backlog: { path: "docs/specs", prPrefix: "docs/specs/", gateBranch: "docs/backlog" },
  designSystem: { path: "docs/design/README.md", prPrefix: "docs/design/", gateBranch: "design/system" },
};

function run(cmd, args, cwd) {
  try {
    return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

// Branch padrão e a ref que representa o "aprovado".
// Com remoto: busca (git fetch) e compara com origin/<padrão>, porque o merge do gate acontece no GitHub
// e a main local costuma estar desatualizada. Sem remoto: a main local (o merge local é o gate).
export function resolveDefault(cwd) {
  if (run("git", ["rev-parse", "--is-inside-work-tree"], cwd) === null) return { name: null, ref: null, fetched: false };
  const hasOrigin = run("git", ["remote", "get-url", "origin"], cwd) !== null;
  const fetched = hasOrigin && !process.env.FSF_NO_FETCH && run("git", ["fetch", "--quiet", "origin"], cwd) !== null;
  let name = run("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], cwd)?.replace(/^origin\//, "") ?? null;
  if (!name && hasOrigin) {
    const sym = run("git", ["ls-remote", "--symref", "origin", "HEAD"], cwd);
    name = /ref: refs\/heads\/(\S+)\s+HEAD/.exec(sym ?? "")?.[1] ?? null;
  }
  if (!name) name = ["main", "master"].find((b) => run("git", ["rev-parse", "--verify", "--quiet", b], cwd) !== null) ?? null;
  if (!name) return { name: null, ref: null, fetched };
  const remoteRef = `refs/remotes/origin/${name}`;
  const ref = hasOrigin && run("git", ["rev-parse", "--verify", "--quiet", remoteRef], cwd) !== null ? `origin/${name}` : name;
  return { name, ref, fetched };
}

// Conteúdo de um arquivo no branch padrão (sem git, no disco); null se não existe.
function readAt(cwd, ref, path) {
  if (ref) return run("git", ["show", `${ref}:${path}`], cwd);
  return existsSync(join(cwd, path)) ? readFileSync(join(cwd, path), "utf8") : null;
}

// Um artefato só conta quando está no branch padrão (entrou por PR mergeado). Sem git, vale o disco.
function artifactState(cwd, ref, path) {
  if (ref) return run("git", ["cat-file", "-e", `${ref}:${path}`], cwd) !== null;
  return existsSync(join(cwd, path));
}

// Specs aprovadas (no branch padrão; sem git, no disco): issue, slug e status do frontmatter.
// O status da spec diz até onde a story foi aprovada: backlog → design → spec → dev → done.
export function readSpecFrontmatter(text) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text.replace(/^\uFEFF/, ""))?.[1] ?? "";
  const field = (k) => {
    const raw = new RegExp(`^${k}:\\s*(.*)$`, "m").exec(fm)?.[1];
    if (raw == null) return null;
    return raw.replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2").trim() || null;
  };
  // status ausente (specs anteriores à F3) = null: quem lê usa o estágio da story pelas labels.
  return { issue: field("issue") ? Number(field("issue")) : null, slug: field("slug"), status: field("status") };
}

function listSpecs(cwd, ref) {
  let files = [];
  const read = (p) => (ref ? run("git", ["show", `${ref}:${p}`], cwd) : readFileSync(join(cwd, p), "utf8"));
  if (ref) files = (run("git", ["ls-tree", "--name-only", `${ref}:docs/specs`], cwd) ?? "").split("\n").filter((f) => f.endsWith(".md")).map((f) => `docs/specs/${f}`);
  else if (existsSync(join(cwd, "docs/specs"))) files = readdirSync(join(cwd, "docs/specs")).filter((f) => f.endsWith(".md")).map((f) => `docs/specs/${f}`);
  return files.map((path) => ({ path, ...readSpecFrontmatter(read(path) ?? "") })).sort((a, b) => (a.issue ?? 0) - (b.issue ?? 0));
}

// O branch do PR de dev já tem teste de aceite para a story (algum AC-<n>.x em e2e/)? null = não deu para saber.
function hasAcceptanceTests(cwd, head, issue) {
  const ref = run("git", ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${head}`], cwd) !== null ? `origin/${head}`
    : run("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${head}`], cwd) !== null ? head : null;
  if (!ref) return null;
  try {
    execFileSync("git", ["grep", "-q", "-E", `\\btest(\\.only)?\\(\\s*["'\`]AC-${issue}\\.[0-9]+`, ref, "--", "e2e"], { cwd, stdio: "ignore" });
    return true;
  } catch (e) {
    return e.status === 1 ? false : null; // 1 = nenhum teste com o AC; outro código = erro do git
  }
}

// Branch de gate só local (sem PR): o artefato está nele mas ainda não no padrão.
function pendingLocalBranch(cwd, ref, gateBranch, path) {
  if (!ref || !gateBranch) return null;
  return run("git", ["cat-file", "-e", `refs/heads/${gateBranch}:${path}`], cwd) !== null ? gateBranch : null;
}

function loadGh(cwd) {
  const fixture = process.env.FSF_GH_FIXTURE;
  if (fixture) return { available: true, ...JSON.parse(readFileSync(fixture, "utf8")) };

  if (run("gh", ["--version"], cwd) === null) return { available: false, reason: "gh não instalado" };
  if (run("gh", ["repo", "view", "--json", "name"], cwd) === null) {
    return { available: false, reason: "repo sem remoto no GitHub ou gh sem login" };
  }
  const issues = JSON.parse(
    run("gh", ["issue", "list", "--state", "all", "--limit", "500", "--json", "number,title,state,labels"], cwd) ?? "[]"
  );
  const prs = JSON.parse(
    run("gh", ["pr", "list", "--state", "open", "--json", "number,title,url,headRefName,headRefOid,body,files,reviews,commits"], cwd) ?? "[]"
  );
  // Variáveis do Actions (FSF_AUTOMERGE). Sem permissão para ler, fica vazio: o status só não sabe do merge automático.
  const variables = JSON.parse(run("gh", ["variable", "list", "--json", "name,value"], cwd) ?? "[]");
  return { available: true, issues, prs, variables };
}

const labelNames = (item) => (item.labels ?? []).map((l) => (typeof l === "string" ? l : l.name));
const has = (item, label) => labelNames(item).includes(label);

// backlog → design-review → design-approved → spec-review → ready-for-dev → in-review → done
function storyStage(story, prsByIssue, gatesByIssue = new Map()) {
  if (story.state === "CLOSED") return "done";
  if (prsByIssue.has(story.number)) return "in-review";
  // Um PR de gate aberto (inclusive revisão de algo já aprovado) vence a label: o próximo passo é o merge dele.
  const gate = gatesByIssue.get(story.number);
  if (gate?.stage === "spec-review") return "spec-review";
  if (has(story, "ready-for-dev") || has(story, "spec:approved")) return "ready-for-dev";
  if (gate?.stage === "design-review") return "design-review";
  if (has(story, "design:approved")) return "design-approved";
  return "backlog";
}

function linkedIssues(pr) {
  const nums = new Set();
  const re = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/gi;
  for (const m of (pr.body ?? "").matchAll(re)) nums.add(Number(m[1]));
  const branch = /^(?:feat|fix|chore)\/(\d+)-/.exec(pr.headRefName ?? "");
  if (branch) nums.add(Number(branch[1]));
  return [...nums];
}

// Identidade git do Mr. Whiz (fsf-whiz.yml): um commit dela no PR = o PR veio do Mr. Whiz, que revisa no fim do job.
export const WHIZ_EMAIL = "fsf-whiz@users.noreply.github.com";
// PRs abertos antes do nome Mr. Whiz trazem a identidade antiga do piloto.
export const WHIZ_EMAIL_ANTIGO = "esteira-piloto@users.noreply.github.com";

// Veredito do /fsf:review para o commit atual do PR: <!-- fsf:review sha=<commit> bloqueia=<sim|nao> -->.
// Vale o review mais recente com o marcador do headRefOid; null = esse commit ainda não foi revisado.
export function reviewVerdict(pr) {
  if (!pr?.headRefOid) return null;
  const re = /<!-- (?:fsf|esteira):review sha=([0-9a-f]{7,40}) bloqueia=(sim|nao) -->/;
  const reviews = [...(pr.reviews ?? [])].sort((a, b) => String(a.submittedAt ?? "").localeCompare(String(b.submittedAt ?? "")));
  let verdict = null;
  for (const r of reviews) {
    const m = re.exec(r.body ?? "");
    if (m && pr.headRefOid.startsWith(m[1]) && m[1].length >= 7) verdict = { bloqueia: m[2] === "sim" };
  }
  return verdict;
}

const fromWhiz = (pr) => (pr.commits ?? []).some((c) => (c.authors ?? []).some((a) => (a.email ?? "").toLowerCase() === WHIZ_EMAIL || (a.email ?? "").toLowerCase() === WHIZ_EMAIL_ANTIGO));

function pendingStagePr(prs, path) {
  return prs.find((pr) => (pr.files ?? []).some((f) => (f.path ?? f) === path || (f.path ?? f).startsWith(path)));
}

export function collect(cwd) {
  const def = resolveDefault(cwd);
  const gh = loadGh(cwd);
  const prs = gh.available ? gh.prs : [];

  const artifacts = {};
  for (const [key, { path, prPrefix, gateBranch }] of Object.entries(ARTIFACTS)) {
    const merged = artifactState(cwd, def.ref, path);
    const pr = merged ? null : pendingStagePr(prs, prPrefix);
    const localBranch = merged || pr ? null : pendingLocalBranch(cwd, def.ref, gateBranch, path);
    artifacts[key] = { path, merged, pendingPr: pr ? { number: pr.number, url: pr.url } : null, pendingBranch: localBranch };
  }

  const prsByIssue = new Map();
  const gatesByIssue = new Map();
  for (const pr of prs) {
    const ref = { number: pr.number, url: pr.url, head: pr.headRefName, review: reviewVerdict(pr), fromWhiz: fromWhiz(pr) };
    const gate = parseGateMarker(pr.body);
    if (gate && GATE_REVIEW_STAGE[gate.stage]) {
      const stage = GATE_REVIEW_STAGE[gate.stage];
      // Dois gates abertos para a mesma story: o de spec (etapa mais avançada) prevalece.
      for (const n of gate.stories) if (gatesByIssue.get(n)?.stage !== "spec-review") gatesByIssue.set(n, { ...ref, stage });
    } else {
      for (const n of linkedIssues(pr)) prsByIssue.set(n, ref);
    }
  }

  const all = gh.available ? gh.issues : [];
  const epics = all.filter((i) => has(i, "type:epic"));
  const stories = all
    .filter((i) => has(i, "type:story"))
    .map((s) => {
      const stage = storyStage(s, prsByIssue, gatesByIssue);
      const gate = gatesByIssue.get(s.number);
      const devPr = stage === "in-review" ? prsByIssue.get(s.number) : null;
      const pr = devPr ? { number: devPr.number, url: devPr.url, head: devPr.head } : stage === gate?.stage ? { number: gate.number, url: gate.url } : null;
      const tested = stage === "in-review" && pr?.head ? hasAcceptanceTests(cwd, pr.head, s.number) : null;
      return {
        number: s.number, title: s.title, stage, pr,
        ...(tested === null ? {} : { acceptanceTests: tested }),
        ...(devPr ? { review: devPr.review, fromWhiz: devPr.fromWhiz } : {}),
      };
    })
    .sort((a, b) => a.number - b.number);

  // Mr. Whiz instalado no branch padrão: ele roda o dev e os testes no GitHub Actions quando a spec é mergeada.
  const whiz = artifactState(cwd, def.ref, ".github/workflows/fsf-whiz.yml");
  // Merge automático do PR da story (Mr. Whiz v8): variável do repo FSF_AUTOMERGE=dev.
  const vars = gh.available ? gh.variables ?? [] : [];
  const automerge = whiz && vars.some((v) => v.name === "FSF_AUTOMERGE" && String(v.value).trim() === "dev");
  // Spec pelo Mr. Whiz (v9): o fsf-gates dispara a etapa spec quando o protótipo é aprovado. Desliga com a variável
  // FSF_WHIZ_SPEC=manual; um Mr. Whiz anterior à v9 (sem o passo da spec) também não a roda.
  const whizSpec = whiz && (readAt(cwd, def.ref, ".github/workflows/fsf-whiz.yml") ?? "").includes("prompt: \"/fsf:spec ")
    && !vars.some((v) => v.name === "FSF_WHIZ_SPEC" && String(v.value).trim() === "manual");
  // Esta execução é o próprio Mr. Whiz (GitHub Actions): ninguém responde, e a etapa segue sem esperar por ele.
  const rodandoNoWhiz = process.env.GITHUB_WORKFLOW === "fsf-whiz";
  // Produto montado quando o plugin se chamava "esteira": a migração vem antes de qualquer etapa.
  const legado = existsSync(join(cwd, "package.json")) && temLegado(cwd);

  const count = (stage) => stories.filter((s) => s.stage === stage).length;
  const summary = {
    epics: epics.length,
    stories: stories.length,
    backlog: count("backlog"),
    designReview: count("design-review"),
    designApproved: count("design-approved"),
    specReview: count("spec-review"),
    readyForDev: count("ready-for-dev"),
    inReview: count("in-review"),
    done: count("done"),
  };

  return {
    cwd, defaultBranch: def.name, comparedTo: def.ref, fetched: def.fetched,
    github: gh.available ? "ok" : gh.reason, artifacts, summary, stories, specs: listSpecs(cwd, def.ref), whiz, automerge, whizSpec, rodandoNoWhiz,
    checagens: checagensInstaladas(cwd),
    legado,
    next: legado
      ? { action: "run", command: "/fsf:setup", reason: "O app foi montado quando o plugin se chamava esteira: rode /fsf:setup para migrar os arquivos, comandos e variáveis para fsf antes de seguir." }
      : nextStep(artifacts, stories, gh.available, def.name, { whiz: whiz && !rodandoNoWhiz, automerge, whizSpec: whizSpec && !rodandoNoWhiz }),
  };
}

// Checagens da fábrica que o CI do produto já faz (produtos antigos as ganham no próximo /fsf:dev, pelo ensure).
// A spec usa isso para não escrever "O CI barra" no docs/arquitetura.md sobre algo que ainda não está instalado.
export function checagensInstaladas(cwd) {
  const ler = (rel) => (existsSync(join(cwd, rel)) ? readFileSync(join(cwd, rel), "utf8") : null);
  return {
    camadas: ler("eslint-rules/fsf-arch.mjs") !== null && /fsf-arch/.test(ler("eslint.config.mjs") ?? ""),
    migracoes: ler("scripts/fsf/migracoes.mjs") !== null,
    regras: /\bparseRegras\b/.test(ler("scripts/fsf/traceability.mjs") ?? ""),
  };
}

export function nextStep(artifacts, stories, ghAvailable, defaultName = "main", { whiz = false, automerge = false, whizSpec = false } = {}) {
  const waiting = (key, cmd) => {
    const a = artifacts[key];
    if (a.merged) return null;
    if (a.pendingPr) return { action: "merge", command: cmd, reason: `Revisar e mergear o PR #${a.pendingPr.number} (${a.path})`, pr: a.pendingPr };
    if (a.pendingBranch) {
      return { action: "merge", command: cmd, branch: a.pendingBranch, reason: `Revisar e mergear o branch ${a.pendingBranch} em ${defaultName}: sem PR no GitHub, o merge local é o gate` };
    }
    return { action: "run", command: cmd, reason: `${a.path} ainda não existe no branch padrão` };
  };

  const product = waiting("app", "/fsf:setup") ?? waiting("discovery", "/fsf:discovery") ?? waiting("prd", "/fsf:prd");
  if (product) return product;

  // "github", não "setup": o nome antigo se confundia com o comando /fsf:setup (que monta o app).
  if (!ghAvailable) return { action: "github", command: null, reason: "Conecte o repo ao GitHub (gh auth login + remoto) para seguir para o /fsf:backlog" };
  if (stories.length === 0) return { action: "run", command: "/fsf:backlog", reason: "Nenhuma story com a label type:story" };
  const specs = waiting("backlog", "/fsf:backlog");
  if (specs) return specs;

  const ds = waiting("designSystem", "/fsf:design-system");
  if (ds) return ds;

  const first = (stage) => stories.find((s) => s.stage === stage);
  const review = first("in-review");
  if (review && review.acceptanceTests === false) {
    return { action: "run", command: `/fsf:testes ${review.number}`, reason: `O PR #${review.pr.number} da story #${review.number} ainda não tem testes de aceite (a rastreabilidade do CI falha)`, story: review.number, pr: review.pr };
  }
  if (review) return reviewStep(review, { whiz, automerge });
  const gated = first("spec-review") ?? first("design-review");
  if (gated) {
    const cmd = gated.stage === "spec-review" ? "/fsf:spec" : "/fsf:prototipo";
    const what = gated.stage === "spec-review" ? "da spec técnica" : "do protótipo";
    return { action: "merge", command: `${cmd} ${gated.number}`, pr: gated.pr, story: gated.number, reason: `Revisar e mergear o PR #${gated.pr.number} ${what} da story #${gated.number}` };
  }
  const ready = first("ready-for-dev");
  if (ready && whiz) {
    return {
      action: "wait", command: `/fsf:dev ${ready.number} --local`, story: ready.number,
      reason: `O Mr. Whiz roda o dev e os testes da story #${ready.number} no GitHub Actions quando a spec é mergeada: acompanhe a aba Actions e o PR feat/${ready.number}-*. Rode o dev aqui (com --local) só se o Mr. Whiz não rodou ou falhou.`,
    };
  }
  if (ready) return { action: "run", command: `/fsf:dev ${ready.number}`, reason: `Story #${ready.number} está pronta para desenvolvimento`, story: ready.number };
  const designed = first("design-approved");
  if (designed && whizSpec) {
    return {
      action: "wait", command: `/fsf:spec ${designed.number} --local`, story: designed.number,
      reason: `O Mr. Whiz escreve a spec da story #${designed.number} no GitHub Actions quando o protótipo é mergeado e dá o parecer no PR docs/spec-${designed.number}-*: acompanhe a aba Actions. O merge do PR da spec continua sendo seu. Rode a spec aqui (com --local) só se o Mr. Whiz não rodou ou falhou.`,
    };
  }
  if (designed) return { action: "run", command: `/fsf:spec ${designed.number}`, reason: `Story #${designed.number} tem protótipo aprovado e falta a spec técnica`, story: designed.number };
  const backlog = first("backlog");
  if (backlog) return { action: "run", command: `/fsf:prototipo ${backlog.number}`, reason: `Story #${backlog.number} ainda não tem protótipo aprovado`, story: backlog.number };

  return { action: "run", command: "/fsf:release", reason: "Todas as stories estão concluídas" };
}

// PR de story em review. Com o Mr. Whiz instalado, o review é dele, no Actions (sessão nova): não há review manual.
function reviewStep(story, { whiz, automerge }) {
  const n = story.number;
  const pr = story.pr;
  const base = { story: n, pr };
  const reReview = `/fsf:whiz ${n} review`;
  if (story.review?.bloqueia) {
    return {
      ...base, action: "run", command: `/fsf:dev ${n}`,
      reason: `O review da fábrica apontou bloqueio no PR #${pr.number}: corrija no mesmo PR (o /fsf:dev continua no branch dele)${whiz ? ` e peça o review de novo com ${reReview}` : " e rode o /fsf:review de novo"}`,
    };
  }
  if (story.review) {
    if (automerge) {
      return {
        ...base, action: "wait", command: reReview,
        reason: `O review da fábrica liberou o PR #${pr.number} e o merge automático está ligado: o Mr. Whiz mergeia quando o CI do commit está verde. Se ele não mergeou, veja o resumo do job (CI vermelho ou label fsf:segurar) e rode ${reReview}.`,
      };
    }
    return { ...base, action: "merge", command: null, reason: `O review da fábrica liberou o PR #${pr.number} da story #${n}: revise o preview e mergeie (o merge é o gate)` };
  }
  if (whiz && story.fromWhiz) {
    return {
      ...base, action: "wait", command: reReview,
      reason: `O Mr. Whiz revisa o PR #${pr.number} no fim do job${automerge ? " e mergeia se o review não apontar bloqueio e o CI estiver verde" : ""}: acompanhe a aba Actions. ${reReview} é só para quando o review do Mr. Whiz não rodou ou o PR mudou depois dele.`,
    };
  }
  if (whiz) {
    return {
      ...base, action: "run", command: reReview,
      reason: `PR #${pr.number} da story #${n} aguarda review: o Mr. Whiz revisa no Actions, numa sessão sem contexto de quem escreveu${automerge ? ", e mergeia sem bloqueio e com o CI verde" : ""}`,
    };
  }
  return { ...base, action: "run", command: `/fsf:review ${pr.number}`, reason: `PR #${pr.number} da story #${n} aguarda review` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const cwd = resolve(process.argv[2] ?? process.cwd());
  process.stdout.write(JSON.stringify(collect(cwd), null, 2) + "\n");
}
