// repo.mjs: o repositório do produto nasce depois do discovery, com o nome do produto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criar, estado } from "./repo.mjs";
import { openGate } from "./gate.mjs";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

// Pasta do produto sem git, com o discovery já escrito; um repo bare faz o papel do GitHub.
function pasta({ discovery = "# Discovery — Tempo Certo\n" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "fsf-repo-"));
  const dir = join(root, "pasta-provisoria");
  mkdirSync(join(dir, "docs/product"), { recursive: true });
  if (discovery) writeFileSync(join(dir, "docs/product/discovery.md"), discovery);
  const bare = join(root, "origin.git");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  process.env.FSF_FAKE_GH = join(root, "gh.log");
  process.env.FSF_FAKE_GH_REMOTE = bare;
  process.env.FSF_FAKE_GH_API = JSON.stringify({ user: { login: "ana" }, "user/orgs": [{ login: "acme" }] });
  delete process.env.FSF_FAKE_GH_REPO_EXISTS;
  // Identidade do git só para o commit dos testes (a máquina do CI não tem uma global).
  process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = "t";
  process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = "t@example.com";
  return { dir, bare, log: join(root, "gh.log") };
}
const chamadasGh = (log) => (existsSync(log) ? readFileSync(log, "utf8") : "").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));

test("estado de uma pasta sem git: precisa criar, com o nome do produto e os donos possíveis", () => {
  const { dir } = pasta();
  const e = estado(dir);
  assert.equal(e.git, false);
  assert.equal(e.precisaCriar, true);
  assert.equal(e.nome, "Tempo Certo");
  assert.equal(e.slug, "tempo-certo");
  assert.equal(e.github, "ok");
  assert.deepEqual(e.donos, { login: "ana", orgs: ["acme"] });
});

test("criar sem discovery é erro: o nome do produto ainda não existe", () => {
  const { dir } = pasta({ discovery: null });
  const r = criar(dir, { dono: "ana", visibilidade: "privado" });
  assert.equal(r.ok, false);
  assert.match(r.error, /\/fsf:discovery/);
});

test("criar exige dono e visibilidade (a skill pergunta; nada é presumido)", () => {
  const { dir } = pasta();
  assert.match(criar(dir, { visibilidade: "privado" }).error, /--dono/);
  assert.match(criar(dir, { dono: "ana" }).error, /--visibilidade/);
  assert.match(criar(dir, { dono: "ana", visibilidade: "private" }).error, /--visibilidade/);
});

test("criar: git init, primeiro commit no main, repo com o nome do produto (não o da pasta) e push do main", () => {
  const { dir, bare, log } = pasta();
  const r = criar(dir, { dono: "ana", visibilidade: "privado" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.repo, "ana/tempo-certo");
  assert.equal(r.base, "main");
  const create = chamadasGh(log).find((a) => a[0] === "repo" && a[1] === "create");
  assert.deepEqual(create, ["repo", "create", "ana/tempo-certo", "--private", "--source", ".", "--remote", "origin"]);
  assert.equal(git(dir, "branch", "--show-current"), "main");
  assert.match(readFileSync(join(dir, ".gitignore"), "utf8"), /^\.fsf\/$/m);
  assert.equal(git(bare, "log", "--format=%s", "main"), "chore: início do repositório do Tempo Certo");
  // O discovery não entra no main: ele vai pelo PR de gate.
  assert.equal(git(dir, "ls-tree", "-r", "--name-only", "main"), ".gitignore");
  assert.equal(estado(dir).precisaCriar, false);
});

test("depois do criar, o gate do discovery abre o PR a partir do main", () => {
  const { dir, bare } = pasta();
  criar(dir, { dono: "ana", visibilidade: "publico" });
  const g = openGate({ cwd: dir, stage: "discovery", branch: "docs/discovery", title: "docs(discovery): Tempo Certo", paths: "docs/product/discovery.md" });
  assert.equal(g.ok, true, g.error);
  assert.equal(g.opened, true);
  assert.equal(g.baseBranch, "main");
  assert.equal(git(bare, "rev-parse", "--verify", "docs/discovery~1"), git(bare, "rev-parse", "main"));
});

test("repo já existe no GitHub: não cria nem liga nada", () => {
  const { dir, log } = pasta();
  process.env.FSF_FAKE_GH_REPO_EXISTS = "1";
  const r = criar(dir, { dono: "ana", visibilidade: "privado" });
  delete process.env.FSF_FAKE_GH_REPO_EXISTS;
  assert.equal(r.ok, false);
  assert.equal(r.exists, true);
  assert.ok(!chamadasGh(log).some((a) => a[0] === "repo" && a[1] === "create"));
  assert.equal(estado(dir).origin, null);
});

test("com origin já ligado, criar não faz nada (already)", () => {
  const { dir, bare, log } = pasta();
  git(dir, "init", "-q", "-b", "main");
  git(dir, "remote", "add", "origin", bare);
  const r = criar(dir, { dono: "ana", visibilidade: "privado" });
  assert.equal(r.ok, true);
  assert.equal(r.already, true);
  assert.ok(!chamadasGh(log).some((a) => a[0] === "repo" && a[1] === "create"));
});
