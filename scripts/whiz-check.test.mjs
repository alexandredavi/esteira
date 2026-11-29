import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { whizCheck } from "./whiz-check.mjs";

beforeEach(() => {
  process.env.FSF_FAKE_GH = join(mkdtempSync(join(tmpdir(), "fsf-ghlog-")), "gh.log");
  delete process.env.FSF_FAKE_GH_API;
  delete process.env.FSF_FAKE_GH_SECRETS;
  delete process.env.FSF_FAKE_GH_VARIABLES;
});
const secrets = (...n) => { process.env.FSF_FAKE_GH_SECRETS = JSON.stringify(n.map((name) => ({ name }))); };
const failing = (r) => r.checks.filter((c) => !c.ok).map((c) => c.id);

test("tudo pronto: credencial, token, main com PR por ruleset sem bypass", () => {
  secrets("CLAUDE_CODE_OAUTH_TOKEN", "FSF_WHIZ_TOKEN");
  process.env.FSF_FAKE_GH_API = JSON.stringify({
    "repos/{owner}/{repo}/rules/branches/main": [{ type: "pull_request", ruleset_id: 7 }],
    "repos/{owner}/{repo}/rulesets/7": { bypass_actors: [] },
  });
  const r = whizCheck({ cwd: "." });
  assert.equal(r.allOk, true, JSON.stringify(r.checks));
});

test("repo novo: main aceita push direto e faltam os secrets", () => {
  process.env.FSF_FAKE_GH_API = JSON.stringify({ "repos/{owner}/{repo}/rules/branches/main": [] });
  const r = whizCheck({ cwd: "." });
  assert.deepEqual(failing(r), ["credencial-claude", "token-whiz", "main-exige-pr", "sem-bypass"]);
  assert.match(r.checks.find((c) => c.id === "main-exige-pr").comoCorrigir, /Require a pull request/);
});

test("ruleset com bypass não basta: o token de quem pode pular também pula", () => {
  secrets("ANTHROPIC_API_KEY", "FSF_WHIZ_TOKEN");
  process.env.FSF_FAKE_GH_API = JSON.stringify({
    "repos/{owner}/{repo}/rules/branches/main": [{ type: "pull_request", ruleset_id: 9 }],
    "repos/{owner}/{repo}/rulesets/9": { bypass_actors: [{ actor_type: "RepositoryRole", actor_id: 5 }] },
  });
  const r = whizCheck({ cwd: "." });
  assert.deepEqual(failing(r), ["sem-bypass"]);
  assert.match(r.checks.find((c) => c.id === "sem-bypass").atual, /RepositoryRole#5/);
});

test("proteção clássica: vale com enforce_admins; sem ele, administradores pulam", () => {
  secrets("ANTHROPIC_API_KEY", "FSF_WHIZ_TOKEN");
  process.env.FSF_FAKE_GH_API = JSON.stringify({
    "repos/{owner}/{repo}/rules/branches/main": [],
    "repos/{owner}/{repo}/branches/main/protection": { required_pull_request_reviews: {}, enforce_admins: { enabled: false } },
  });
  assert.deepEqual(failing(whizCheck({ cwd: "." })), ["sem-bypass"]);
});

test("merge automático desligado: só informa, sem checks extras", () => {
  secrets("ANTHROPIC_API_KEY", "FSF_WHIZ_TOKEN");
  process.env.FSF_FAKE_GH_API = JSON.stringify({
    "repos/{owner}/{repo}/rules/branches/main": [{ type: "pull_request", ruleset_id: 7 }],
    "repos/{owner}/{repo}/rulesets/7": { bypass_actors: [] },
  });
  delete process.env.FSF_FAKE_GH_VARIABLES;
  const r = whizCheck({ cwd: "." });
  assert.equal(r.automerge, false);
  assert.equal(r.allOk, true);
  assert.match(r.checks.find((c) => c.id === "merge-automatico").atual, /desligado/);
  assert.ok(!r.checks.some((c) => c.id === "ci-obrigatorio"));
});

test("merge automático ligado: exige o token do Mr. Whiz; o CI obrigatório na main só informa (o Release PR não roda CI)", () => {
  secrets("ANTHROPIC_API_KEY");
  process.env.FSF_FAKE_GH_VARIABLES = JSON.stringify([{ name: "FSF_AUTOMERGE", value: "dev" }]);
  process.env.FSF_FAKE_GH_API = JSON.stringify({
    "repos/{owner}/{repo}/rules/branches/main": [{ type: "pull_request", ruleset_id: 7 }],
    "repos/{owner}/{repo}/rulesets/7": { bypass_actors: [] },
  });
  let r = whizCheck({ cwd: "." });
  assert.equal(r.automerge, true);
  assert.deepEqual(failing(r), ["token-whiz", "merge-automatico-token"]);
  assert.match(r.checks.find((c) => c.id === "ci-obrigatorio").comoCorrigir, /Release PR/);

  secrets("ANTHROPIC_API_KEY", "FSF_WHIZ_TOKEN");
  process.env.FSF_FAKE_GH_API = JSON.stringify({
    "repos/{owner}/{repo}/rules/branches/main": [{ type: "pull_request", ruleset_id: 7 }, { type: "required_status_checks", ruleset_id: 7 }],
    "repos/{owner}/{repo}/rulesets/7": { bypass_actors: [] },
  });
  r = whizCheck({ cwd: "." });
  assert.equal(r.allOk, true, JSON.stringify(r.checks));
  delete process.env.FSF_FAKE_GH_VARIABLES;
});

test("spec pelo Mr. Whiz: ligada por padrão; FSF_WHIZ_SPEC=manual desliga (só informa)", () => {
  secrets("ANTHROPIC_API_KEY", "FSF_WHIZ_TOKEN");
  process.env.FSF_FAKE_GH_API = JSON.stringify({
    "repos/{owner}/{repo}/rules/branches/main": [{ type: "pull_request", ruleset_id: 7 }],
    "repos/{owner}/{repo}/rulesets/7": { bypass_actors: [] },
  });
  let r = whizCheck({ cwd: "." });
  assert.equal(r.specAutomatica, true);
  assert.match(r.checks.find((c) => c.id === "spec-automatica").atual, /ligada.*merge do PR da spec é seu/);
  process.env.FSF_FAKE_GH_VARIABLES = JSON.stringify([{ name: "FSF_WHIZ_SPEC", value: "manual" }]);
  r = whizCheck({ cwd: "." });
  assert.equal(r.specAutomatica, false);
  assert.equal(r.allOk, true);
  assert.match(r.checks.find((c) => c.id === "spec-automatica").atual, /desligada/);
});

test("secret e variável com o nome antigo (esteira): o check manda recriar com o nome novo", () => {
  secrets("ANTHROPIC_API_KEY", "ESTEIRA_PILOTO_TOKEN");
  process.env.FSF_FAKE_GH_VARIABLES = JSON.stringify([{ name: "ESTEIRA_AUTOMERGE", value: "dev" }]);
  process.env.FSF_FAKE_GH_API = JSON.stringify({ "repos/{owner}/{repo}/rules/branches/main": [] });
  const c = whizCheck({ cwd: "." }).checks.find((x) => x.id === "nomes-antigos");
  assert.equal(c.ok, false);
  assert.match(c.comoCorrigir, /ESTEIRA_PILOTO_TOKEN → FSF_WHIZ_TOKEN/);
  assert.match(c.comoCorrigir, /ESTEIRA_AUTOMERGE → FSF_AUTOMERGE/);
});
