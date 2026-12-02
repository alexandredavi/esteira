#!/usr/bin/env node
// Repositório do produto: git local e repo no GitHub, criados só depois que o discovery deu nome ao produto.
// O repo leva o nome do produto, não o da pasta (que costuma ser provisório).
//
// node repo.mjs estado [--cwd repo]
//   → { ok, git, commits, origin, nome, slug, precisaCriar, github, donos? }
//     precisaCriar: não há remoto origin. donos (login e organizações) só vem com o gh logado.
// node repo.mjs criar --dono <login|org> --visibilidade privado|publico [--nome "<Nome>"] [--cwd repo]
//   → git init (se preciso) + primeiro commit no main (.gitignore com .fsf/) + gh repo create <dono>/<slug>
//     + push do main. Não mexe no que já existe: com origin, devolve already: true.
//
// Sempre imprime JSON. Sem gh ou sem login, o git local fica pronto e o erro diz o que falta.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { defaultBranch, gh, git, nomeDoProduto, parseArgs, print, slug } from "./lib.mjs";

const jsonDe = (r) => { try { return r.ok ? JSON.parse(r.out || "null") : null; } catch { return null; } };
const mesmoCaminho = (a, b) => resolve(a).replace(/\\/g, "/").toLowerCase() === resolve(b).replace(/\\/g, "/").toLowerCase();

// Repositório git cuja raiz é esta pasta (uma pasta dentro de outro repo não conta como repo do produto).
function gitProprio(cwd) {
  const top = git(cwd, "rev-parse", "--show-toplevel");
  if (!top.ok) return { git: false };
  return mesmoCaminho(top.out, cwd) ? { git: true } : { git: false, dentroDe: top.out };
}

// gh instalado e logado: null; senão, o motivo.
function ghIndisponivel(cwd) {
  if (!gh(cwd, "--version").ok) return "gh não instalado (https://cli.github.com)";
  if (!gh(cwd, "auth", "status").ok) return "gh sem login: rode gh auth login";
  return null;
}

export function estado(cwd) {
  const g = gitProprio(cwd);
  const commits = g.git && git(cwd, "rev-parse", "--verify", "--quiet", "HEAD").ok;
  const remoto = g.git ? git(cwd, "remote", "get-url", "origin") : { ok: false };
  const origin = remoto.ok ? remoto.out : null;
  const nome = nomeDoProduto(cwd);
  const base = {
    ok: true, git: g.git, ...(g.dentroDe ? { dentroDe: g.dentroDe } : {}), commits, origin,
    nome, slug: nome ? slug(nome) : null, precisaCriar: !origin,
  };
  if (origin) return base;
  const motivo = ghIndisponivel(cwd);
  if (motivo) return { ...base, github: motivo };
  const login = jsonDe(gh(cwd, "api", "user"))?.login ?? null;
  const orgs = (jsonDe(gh(cwd, "api", "user/orgs")) ?? []).map((o) => o.login).filter(Boolean);
  return { ...base, github: "ok", donos: { login, orgs } };
}

function garantirFsfNoGitignore(cwd) {
  const gi = join(cwd, ".gitignore");
  const atual = existsSync(gi) ? readFileSync(gi, "utf8") : "";
  if (/^\/?\.fsf\/?\s*$/m.test(atual)) return;
  appendFileSync(gi, `${atual && !atual.endsWith("\n") ? "\n" : ""}# fábrica\n.fsf/\n`);
}

export function criar(cwd, { dono, visibilidade, nome } = {}) {
  nome = typeof nome === "string" && nome.trim() ? nome.trim() : nomeDoProduto(cwd);
  if (!nome) {
    return { ok: false, error: "Sem nome do produto: rode o /fsf:discovery antes (o nome sai do docs/product/discovery.md) ou passe --nome." };
  }
  if (typeof dono !== "string" || !dono.trim()) return { ok: false, error: "Obrigatório: --dono <login ou organização do GitHub>." };
  if (!["privado", "publico"].includes(visibilidade)) return { ok: false, error: "Obrigatório: --visibilidade privado ou publico." };
  const repo = `${dono.trim()}/${slug(nome)}`;
  const passos = [];

  // 1. git local nesta pasta.
  const g = gitProprio(cwd);
  if (g.dentroDe) return { ok: false, error: `Esta pasta está dentro de outro repositório git (${g.dentroDe}). Rode a fábrica numa pasta própria do produto.` };
  if (!g.git) {
    const init = git(cwd, "init", "-b", "main");
    if (!init.ok) return { ok: false, error: `git init falhou: ${init.err}` };
    passos.push("git init (branch main)");
  }

  // 2. Primeiro commit no branch padrão: só o .gitignore (com .fsf/, o diário local). Os artefatos entram pelos gates.
  if (!git(cwd, "rev-parse", "--verify", "--quiet", "HEAD").ok) {
    garantirFsfNoGitignore(cwd);
    const add = git(cwd, "add", "--", ".gitignore");
    if (!add.ok) return { ok: false, error: `git add falhou: ${add.err}`, passos };
    const c = git(cwd, "commit", "-m", `chore: início do repositório do ${nome}`, "--", ".gitignore");
    if (!c.ok) return { ok: false, error: `git commit falhou: ${c.err}. Configure git config user.name e user.email e rode de novo.`, passos };
    passos.push("primeiro commit (.gitignore)");
  }
  const base = defaultBranch(cwd);
  if (!git(cwd, "rev-parse", "--verify", "--quiet", `refs/heads/${base}`).ok) {
    return { ok: false, error: `O branch ${base} não existe neste repositório: crie-o antes de ligar o GitHub.`, passos };
  }

  // 3. Remoto: se já existe, não cria nada.
  const remoto = git(cwd, "remote", "get-url", "origin");
  if (remoto.ok) return { ok: true, already: true, origin: remoto.out, base, passos };

  const motivo = ghIndisponivel(cwd);
  if (motivo) return { ok: false, error: `${motivo}. O git local está pronto; o repositório no GitHub fica para depois.`, local: true, passos };
  if (gh(cwd, "repo", "view", repo, "--json", "nameWithOwner").ok) {
    return { ok: false, exists: true, repo, error: `O repositório ${repo} já existe no GitHub. Escolha outro dono, ou ligue esse repo à mão (git remote add origin) se ele é deste produto.`, passos };
  }

  const create = gh(cwd, "repo", "create", repo, visibilidade === "privado" ? "--private" : "--public", "--source", ".", "--remote", "origin");
  if (!create.ok) return { ok: false, error: `gh repo create falhou: ${create.err}`, passos };
  passos.push(`gh repo create ${repo} (${visibilidade})`);
  if (!git(cwd, "remote", "get-url", "origin").ok) return { ok: false, error: "O repositório foi criado, mas o remoto origin não foi ligado.", repo, passos };

  // 4. O main vai primeiro: é ele que vira o branch padrão no GitHub e a base dos PRs de gate.
  const push = git(cwd, "push", "-u", "origin", base);
  if (!push.ok) return { ok: false, error: `git push falhou: ${push.err}`, repo, passos };
  git(cwd, "remote", "set-head", "origin", base);
  passos.push(`push do ${base}`);

  const url = /https?:\/\/\S+/.exec(create.out)?.[0] ?? `https://github.com/${repo}`;
  return { ok: true, created: true, repo, url, visibilidade, base, passos };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = parseArgs(process.argv.slice(2));
  const cwd = resolve(typeof args.cwd === "string" ? args.cwd : process.cwd());
  const cmd = args._[0];
  let result;
  if (cmd === "estado") result = estado(cwd);
  else if (cmd === "criar") result = criar(cwd, { dono: args.dono, visibilidade: args.visibilidade, nome: args.nome });
  else result = { ok: false, error: "Uso: node repo.mjs estado | criar --dono <login|org> --visibilidade privado|publico [--nome <Nome>]" };
  print(result, result.ok ? 0 : 1);
}
