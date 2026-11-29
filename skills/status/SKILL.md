---
name: status
description: Mostra em que etapa da esteira está o produto (discovery, PRD, backlog, design system, protótipo, spec, dev, review, release) e qual é o próximo comando a rodar. Use quando a pessoa perguntar "status da esteira", "onde estamos", "qual o próximo passo", "o que falta", ou ao abrir uma sessão no repo do produto.
argument-hint: "[caminho-do-repo-do-produto]"
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) Read
---

# /esteira:status

Mostre o estado da esteira no repo do produto e o próximo passo. Esta skill **só lê**: não cria arquivos, issues, labels nem PRs.

> **Nunca edite os arquivos do plugin** (tudo em `${CLAUDE_PLUGIN_ROOT}`: scripts, templates e skills). Se um script da esteira falhar, mostre o erro e pare: quem corrige o plugin é quem o mantém, não a etapa.

## 1. Coletar

Rode exatamente este comando, com a ferramenta **Bash** (também funciona no Windows via Git Bash), sem prefixos nem `cd`:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs $ARGUMENTS .
```

(se `$ARGUMENTS` vier vazio, o `.` final aponta para o diretório atual). A saída é JSON com:

- `defaultBranch` / `comparedTo` — o branch padrão e a ref usada como "aprovado" (com remoto, `origin/<padrão>` depois de um `git fetch`)
- `artifacts.{app,discovery,prd,backlog,designSystem}` — `merged` (está no branch padrão; para o backlog, `docs/specs/`), `pendingPr` (PR de gate aberto) e `pendingBranch` (gate só local, sem GitHub)
- `github` — `"ok"` ou o motivo de não conseguir ler issues/PRs
- `summary` — contagem de épicos e stories por estágio
- `stories[]` — `number`, `title`, `stage` (`backlog` → `design-review` → `design-approved` → `spec-review` → `ready-for-dev` → `in-review` → `done`), `pr` (o PR de gate ou de dev aberto)
- `piloto` — `true` quando o piloto automático está instalado no branch padrão
- `automerge` — `true` quando, além disso, o merge automático do PR da story está ligado (`ESTEIRA_AUTOMERGE=dev`)
- `pilotoSpec` — `true` quando o piloto também escreve a spec depois do merge do protótipo (piloto v9, sem `ESTEIRA_PILOTO_SPEC=manual`)
- `stories[].review` (story em review) — o veredito do review da esteira para o commit atual do PR (`{ bloqueia }`), ou `null` se esse commit ainda não foi revisado
- `next` — `action` (`run` | `merge` | `wait` | `github`), `command`, `reason`. O próximo passo é sempre o `next.command`. Não confunda o comando `/esteira:setup` (a etapa que monta o app) com conectar o GitHub (`action: "github"`).

Não reinterprete o estado por conta própria: o script é a fonte da verdade. Se ele falhar, mostre o erro e pare.

## 2. Apresentar

Responda em PT-BR, curto, neste formato:

```
**Produto:** <nome do diretório> · branch padrão `<defaultBranch>` · GitHub: <ok | motivo>

| Etapa | Estado |
|---|---|
| App (setup) | ✅ mergeado / 🔶 PR #n (ou branch) aguardando merge / ⬜ pendente |
| Discovery | … |
| PRD | … |
| Backlog | <n> épicos, <n> stories + estado das specs (✅ / 🔶 PR #n / ⬜) |
| Design System | … |
| Stories | backlog <n> · protótipo em review <n> · protótipo aprovado <n> · spec em review <n> · prontas p/ dev <n> · em review <n> · concluídas <n> |

**Próximo passo:** `<next.command>` — <next.reason>
```

- `action: "merge"` → o próximo passo é **seu merge** (é o gate humano): no PR indicado (mostre o link) ou, sem GitHub, do `next.branch` no branch padrão. Depois do merge, o comando seguinte destrava.
- `action: "wait"` → **o piloto cuida desta etapa** no GitHub Actions: a spec e o parecer depois do merge do protótipo (com `pilotoSpec`), ou dev, testes e review depois do merge da spec (e o merge com `automerge`). Diga para acompanhar a aba Actions e o PR (`docs/spec-<n>-…` ou `feat/<n>-…`), e que o `next.command` é só para quando o piloto não rodou ou falhou: rodar os dois ao mesmo tempo duplica o trabalho. O PR da spec o piloto **nunca** mergeia: quando ele aparecer, o `next` vira `merge` e a decisão é da pessoa.
- Story em review com o piloto instalado: **não há review manual**. O review é do piloto (`/esteira:piloto <n> review` para rodar de novo depois de uma correção). `action: "merge"` com `command: null` → o review liberou o PR e o merge é seu.
- `action: "github"` → não há comando: explique o que configurar (`gh auth login`, criar o repo no GitHub e o remoto) antes de seguir para o backlog.
- `action: "run"` com `github` diferente de `"ok"` (antes do backlog) → o próximo passo **continua** sendo o `next.command`. Setup, discovery e PRD funcionam sem GitHub: o gate vira um branch local. Acrescente uma linha avisando que o GitHub será necessário a partir do backlog. Não trate isso como erro nem como contradição.
- Se houver stories, liste até 5 abaixo da tabela com `#número título — estágio`, priorizando as que estão em review e prontas para dev.

Não rode o próximo comando automaticamente — só indique.
