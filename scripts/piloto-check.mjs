#!/usr/bin/env node
// Confere o que o piloto automático precisa para rodar com segurança (sem mudar nada).
//
// node piloto-check.mjs [--cwd repo]
// → JSON { ok, repo, allOk, checks: [{ id, ok, atual, comoCorrigir }] }
//
// - Credencial do Claude: secret ANTHROPIC_API_KEY ou CLAUDE_CODE_OAUTH_TOKEN.
// - ESTEIRA_PILOTO_TOKEN (recomendado): sem ele o CI do PR do piloto não aparece nos checks.
// - main exige PR, sem bypass: o piloto trabalha com um token de escrita; a garantia de que ele não
//   pula o gate (o merge) é a main não aceitar push direto de ninguém.
// - Merge automático (variável ESTEIRA_AUTOMERGE=dev): mostra se está ligado. Ligado, exige o
//   ESTEIRA_PILOTO_TOKEN (o merge pelo GITHUB_TOKEN não dispara o esteira-gates nem o release-please) e informa
//   se a main exige o CI. Isso é só informativo: o Release PR, aberto pelo GITHUB_TOKEN, não roda CI, e um check
//   obrigatório travaria o merge dele.

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gh, parseArgs, print } from "./lib.mjs";

const json = (r) => { try { return r.ok ? JSON.parse(r.out || "null") : null; } catch { return null; } };

export function pilotoCheck(opts = {}) {
  const cwd = resolve(opts.cwd ?? process.cwd());
  const repo = json(gh(cwd, "repo", "view", "--json", "nameWithOwner,defaultBranchRef"));
  if (!repo) return { ok: false, error: "GitHub indisponível (sem remoto ou gh sem login)." };
  const main = repo.defaultBranchRef?.name ?? "main";

  const secrets = (json(gh(cwd, "secret", "list", "--json", "name")) ?? []).map((s) => s.name);
  const variables = json(gh(cwd, "variable", "list", "--json", "name,value")) ?? [];
  const automerge = variables.some((v) => v.name === "ESTEIRA_AUTOMERGE" && String(v.value).trim() === "dev");
  const specManual = variables.some((v) => v.name === "ESTEIRA_PILOTO_SPEC" && String(v.value).trim() === "manual");
  const hasClaude = secrets.includes("ANTHROPIC_API_KEY") || secrets.includes("CLAUDE_CODE_OAUTH_TOKEN");

  // Ruleset (rules/branches) ou proteção clássica, ambas com "pull request obrigatório".
  const rules = json(gh(cwd, "api", `repos/{owner}/{repo}/rules/branches/${main}`)) ?? [];
  const prRule = Array.isArray(rules) ? rules.find((r) => r.type === "pull_request") : null;
  let protectedByPr = Boolean(prRule);
  const ciRequired = Array.isArray(rules) && rules.some((r) => r.type === "required_status_checks");
  let bypass = [];
  if (prRule?.ruleset_id) {
    const rs = json(gh(cwd, "api", `repos/{owner}/{repo}/rulesets/${prRule.ruleset_id}`));
    bypass = (rs?.bypass_actors ?? []).map((b) => `${b.actor_type}${b.actor_id ? `#${b.actor_id}` : ""}`);
  }
  if (!protectedByPr) {
    const classic = json(gh(cwd, "api", `repos/{owner}/{repo}/branches/${main}/protection`));
    if (classic?.required_pull_request_reviews) {
      protectedByPr = true;
      if (!classic.enforce_admins?.enabled) bypass = ["administradores (enforce_admins desligado)"];
    }
  }

  const checks = [
    {
      id: "credencial-claude",
      ok: hasClaude,
      atual: hasClaude ? "presente" : "faltando",
      comoCorrigir: "Crie o secret ANTHROPIC_API_KEY (API key com limite de gasto) ou CLAUDE_CODE_OAUTH_TOKEN (claude setup-token) em Settings → Secrets and variables → Actions.",
    },
    {
      id: "token-piloto",
      ok: secrets.includes("ESTEIRA_PILOTO_TOKEN"),
      atual: secrets.includes("ESTEIRA_PILOTO_TOKEN") ? "presente" : "faltando (o CI do PR do piloto não aparece nos checks)",
      comoCorrigir: "Crie um token fine-grained só neste repo, com Contents, Pull requests e Issues em Read and write (sem Workflows), e salve como o secret ESTEIRA_PILOTO_TOKEN.",
    },
    {
      id: "main-exige-pr",
      ok: protectedByPr,
      atual: protectedByPr ? "exige PR" : "aceita push direto",
      comoCorrigir: `Settings → Rules → Rulesets → New branch ruleset: alvo ${main} (branch padrão), regra "Require a pull request before merging" (0 aprovações basta), sem bypass. Sem isso, o token do piloto consegue dar push direto na ${main} e pular o gate humano.`,
    },
    {
      id: "sem-bypass",
      ok: protectedByPr && bypass.length === 0,
      atual: !protectedByPr ? "—" : bypass.length ? `bypass: ${bypass.join(", ")}` : "ninguém pula a regra",
      comoCorrigir: "Remova os bypass do ruleset da main (ou ligue 'Do not allow bypassing'/'Include administrators'). O token do piloto é de uma pessoa: se ela pode pular a regra, o piloto também pode.",
    },
    {
      id: "merge-automatico",
      ok: true,
      atual: automerge ? "ligado (ESTEIRA_AUTOMERGE=dev): o piloto mergeia o PR da story sem bloqueio no review e com o CI verde" : "desligado: o merge do PR da story é seu",
      comoCorrigir: "Para ligar: Settings → Secrets and variables → Actions → Variables → New repository variable ESTEIRA_AUTOMERGE = dev. Para desligar, apague a variável. A label esteira:segurar num PR impede o merge dele.",
    },
    {
      id: "spec-automatica",
      // Informativo: com o piloto v9, o merge do protótipo dispara a spec no Actions. O merge do PR da spec é sempre da pessoa.
      ok: true,
      atual: specManual ? "desligada (ESTEIRA_PILOTO_SPEC=manual): rode /esteira:spec à mão" : "ligada: o merge do protótipo dispara a spec e o parecer no Actions; o merge do PR da spec é seu",
      comoCorrigir: "Para desligar: Settings → Secrets and variables → Actions → Variables → New repository variable ESTEIRA_PILOTO_SPEC = manual. Para ligar de novo, apague a variável. Para rodar à mão: Run workflow no esteira-piloto com a story e etapa spec (ou /esteira:piloto <n> spec).",
    },
  ];
  if (automerge) {
    checks.push(
      {
        id: "merge-automatico-token",
        ok: secrets.includes("ESTEIRA_PILOTO_TOKEN"),
        atual: secrets.includes("ESTEIRA_PILOTO_TOKEN") ? "presente" : "faltando: o piloto não mergeia",
        comoCorrigir: "O merge automático usa o ESTEIRA_PILOTO_TOKEN: um merge feito pelo GITHUB_TOKEN não dispara o esteira-gates, o CI da main nem o release-please. Crie o token (veja token-piloto) ou apague a variável ESTEIRA_AUTOMERGE.",
      },
      {
        id: "ci-obrigatorio",
        // Informativo: exigir o CI no ruleset trava o Release PR (aberto pelo GITHUB_TOKEN, não roda CI).
        ok: true,
        atual: ciRequired ? "a main exige checks de status (confira se o Release PR roda CI)" : "a main não exige o CI: a trava é o passo de merge do piloto, que confere o CI do commit",
        comoCorrigir: `Opcional. "Require status checks to pass" no ruleset da ${main} é uma segunda trava, mas o Release PR do release-please, aberto pelo GITHUB_TOKEN, não roda CI e ficaria sem poder ser mergeado. Só ligue se o release-please abrir o PR com um token que dispare o CI.`,
      },
    );
  }
  return { ok: true, repo: repo.nameWithOwner, automerge, specAutomatica: !specManual, allOk: checks.every((c) => c.ok), checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = pilotoCheck(parseArgs(process.argv.slice(2)));
  print(result, result.ok ? 0 : 1);
}
