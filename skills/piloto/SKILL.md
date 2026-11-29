---
name: piloto
description: Piloto automático da esteira (episódio 12). Instala no produto um workflow do GitHub Actions que, quando o protótipo de uma story é aprovado, escreve a spec técnica e dá o parecer no PR da spec (o merge dele continua da pessoa), e, quando a spec é aprovada, roda sozinho /esteira:dev → /esteira:testes → /esteira:review, cada etapa numa sessão nova do Claude Code, e para no comentário de review do PR. Com a variável ESTEIRA_AUTOMERGE=dev, o próprio piloto mergeia o PR quando o review não aponta bloqueio e o CI está verde. Também dispara o piloto (dev, spec ou só o review de novo) para uma story à mão e mostra as execuções. Use quando a pessoa disser "/esteira:piloto", "ligar o piloto automático", "rodar a story #N no Actions", ou no episódio 12.
argument-hint: "[número da story para disparar | <número> review | status] — padrão: instalar/verificar"
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/piloto-check.mjs *) Bash(gh workflow run esteira-piloto.yml *) Bash(gh run list *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/piloto-check.mjs *) PowerShell(gh workflow run esteira-piloto.yml *) PowerShell(gh run list *) Read Glob Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) Write ToolSearch mcp__ccd_pr__get_status mcp__ccd_pr__bind_pr mcp__ccd_pr__unbind_pr mcp__ccd_pr__set_monitor Bash(git rev-parse HEAD) PowerShell(git rev-parse HEAD)
---

# /esteira:piloto

Você liga (ou dispara) o piloto automático. Depois que o protótipo de uma story é aprovado, o GitHub Actions escreve a spec técnica e dá o parecer no PR dela; **o merge do PR da spec é sempre da pessoa** (é o gate, e o piloto nunca o mergeia). Depois que a spec é aprovada, o Actions faz dev, testes de aceite e review sozinho. Cada etapa roda numa **sessão nova** do Claude Code. **O review do PR de código é do piloto**: ninguém precisa rodar o `/esteira:review` à mão. O merge é da pessoa ou, com o merge automático ligado (`ESTEIRA_AUTOMERGE=dev`), do próprio piloto. Responda sempre em PT-BR.

Pedido: `$ARGUMENTS`

> **Execução:** rode cada comando sozinho, a partir do diretório atual do repo: sem `cd`, `&&`, `;` ou `mkdir`.

> **Nunca edite os arquivos do plugin** (tudo em `${CLAUDE_PLUGIN_ROOT}`). Se um script da esteira falhar, mostre o erro e pare.

## `status` — ver as execuções

Rode `gh run list --workflow esteira-piloto.yml --limit 5` e mostre uma tabela: story (do título), estado, há quanto tempo e link. Pare aqui.

## `<número> review` — revisar de novo o PR da story

Depois de uma correção no PR (um "Bloqueia" corrigido, ou o PR mudou depois do review), o review roda de novo no Actions, numa sessão sem contexto de quem escreveu, e com o merge automático ligado ele mergeia. Vale também para o PR da spec: o parecer é refeito, e o merge continua da pessoa.

1. `node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .`: a story precisa estar `in-review` (PR de código) ou `spec-review` (PR da spec) em `stories[]`, com `pr`. Se não estiver, diga o estágio dela e pare.
2. `in-review`: `gh workflow run esteira-piloto.yml -f story=<número> -f somente_review=true`. `spec-review`: `gh workflow run esteira-piloto.yml -f story=<número> -f etapa=spec -f somente_review=true`.
3. `gh run list --workflow esteira-piloto.yml --limit 1`: mostre o link da execução.

Pare aqui.

## `<número> spec` — escrever a spec no Actions

Para quando o piloto não rodou a spec sozinho (merge do protótipo antes do piloto v9, `ESTEIRA_PILOTO_SPEC=manual`, ou uma falha).

1. `node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .`: a story precisa estar `design-approved` em `stories[]`, ou ter `status: design` em `specs[]`. Se não estiver, diga qual etapa falta (ou que a spec já passou) e pare.
   `node ${CLAUDE_PLUGIN_ROOT}/scripts/piloto-check.mjs .`: se `main-exige-pr` ou `sem-bypass` falharem, **não dispare**. Explique o risco e o `comoCorrigir`.
2. `gh workflow run esteira-piloto.yml -f story=<número> -f etapa=spec`
3. `gh run list --workflow esteira-piloto.yml --limit 1`: mostre o link da execução e diga que o PR da spec chega com o parecer, esperando o merge da pessoa.

Pare aqui.

## `<número>` — disparar o dev para uma story

1. `node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .`: a story precisa estar `ready-for-dev` em `stories[]`, ou ter `status: spec` em `specs[]`. Se não estiver, diga qual etapa falta e pare.
   `node ${CLAUDE_PLUGIN_ROOT}/scripts/piloto-check.mjs .`: se `main-exige-pr` ou `sem-bypass` falharem, **não dispare**. Explique o risco e o `comoCorrigir`.
2. `gh workflow run esteira-piloto.yml -f story=<número>`
3. `gh run list --workflow esteira-piloto.yml --limit 1`: mostre o link da execução.

Pare aqui.

## Padrão — instalar e verificar

### 1. Pré-checagem

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs .
node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .
```

- `github` diferente de `"ok"` → o piloto roda no GitHub Actions: sem GitHub não há piloto. Diga isso e pare.
- `artifacts.app.merged` é `false` → falta o `/esteira:setup`. Pare.

### 2. Instalar

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs piloto
```

Instala `.github/workflows/esteira-piloto.yml` e atualiza o `esteira-gates.yml` (passa a disparar o piloto quando um protótipo é aprovado, na etapa spec, e quando uma spec é aprovada, na etapa dev) e o `ci.yml` (aceita `workflow_dispatch`, porque o PR aberto pelo piloto não dispara o CI sozinho). Workflows customizados **não** são sobrescritos: os `notes` dizem o que acrescentar à mão. Se um `note` diz que o workflow do produto é **mais novo que o deste plugin**, pare: mostre o aviso e peça para a pessoa atualizar o plugin e reiniciar a sessão. Não siga com os scripts de outro lugar.

Se `changed` não estiver vazio, abra o gate:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs --stage piloto --branch chore/piloto --allow-missing --title "chore(piloto): piloto automático no GitHub Actions" --paths .github/workflows --summary "<resumo sem aspas duplas, crases nem $>"
```

**Auto-fix:** com `opened: true`, leia `${CLAUDE_PLUGIN_ROOT}/instrucoes/auto-fix.md` com a ferramenta **Read** e siga: ele liga o Auto-fix do app desktop do Claude Code neste PR (fora do app, só uma linha avisando que não está disponível) e diz o que fazer quando o app avisar de CI vermelho ou comentário.

### 3. Conferir (a pessoa configura)

Rode `node ${CLAUDE_PLUGIN_ROOT}/scripts/piloto-check.mjs .`. Ele confere, sem mudar nada: a credencial do Claude, o token do piloto (só os **nomes** dos secrets) e se a **main exige PR, sem bypass**. Mostre cada check com `ok: false` e o `comoCorrigir`.

**A main exigir PR é obrigatório antes de ligar o piloto.** O modelo trabalha com um token de escrita durante o dev e os testes. O que garante tecnicamente que ele não pula o gate humano (o merge) é a main não aceitar push direto de ninguém. Se `main-exige-pr` ou `sem-bypass` falharem, diga isso com clareza e recomende não disparar o piloto até a pessoa criar o ruleset.

**Merge automático (opcional).** O check `merge-automatico` diz se está ligado. Ligado, o piloto mergeia o PR da story **sem a pessoa**, e o merge publica em produção (a Vercel promove a `main`). O passo de merge é shell, sem modelo, e só mergeia quando:

1. o review publicado **naquele job**, para o commit atual do PR, termina com `<!-- esteira:review sha=<commit> bloqueia=nao -->`;
2. o CI desse commit terminou verde;
3. o PR está aberto, não é rascunho e não tem a label `esteira:segurar`.

Para ligar, **a pessoa** cria a variável `ESTEIRA_AUTOMERGE` = `dev` em *Settings → Secrets and variables → Actions → Variables*. Você não cria nem muda variável. Ligado, o `piloto-check` cobra mais dois checks: `merge-automatico-token` (o merge usa o `ESTEIRA_PILOTO_TOKEN`; um merge pelo `GITHUB_TOKEN` não dispara o `esteira-gates`, o CI da `main` nem o release-please) e informa `ci-obrigatorio` (se o ruleset da `main` exige o CI). Não recomende ligar o CI obrigatório sem mais nada: o Release PR, aberto pelo `GITHUB_TOKEN`, não roda CI e ficaria travado. A trava do CI é o próprio passo de merge, que confere o CI do commit. Para segurar um PR, a label `esteira:segurar`. Para desligar, apagar a variável. A spec continua com o merge humano: o merge automático vale só para o PR de código.

**Spec pelo piloto (ligada por padrão).** O check `spec-automatica` diz se está ligada. Quando o PR do protótipo é mergeado, o piloto roda `/esteira:spec` no Actions, abre o PR `docs/spec-<n>-…` e roda o `/esteira:review` nele (o parecer de gate de spec). **O piloto nunca mergeia o PR da spec**, nem com `ESTEIRA_AUTOMERGE=dev`: o passo de merge só existe na etapa dev. Sem ninguém para consultar, a spec segue as recomendações e marca cada escolha com `(escolha do piloto)` em "Decisões e riscos"; o parecer lista todas, para a pessoa decidir no merge. Para desligar, **a pessoa** cria a variável `ESTEIRA_PILOTO_SPEC` = `manual` (a spec volta a ser `/esteira:spec` à mão). Para rodar à mão: `/esteira:piloto <n> spec`, ou *Run workflow* com a story e a etapa `spec`.

Os secrets: **A pessoa** cria os secrets em *Settings → Secrets and variables → Actions*; você nunca pede, lê nem grava chave ou token.

**a) Token do piloto: `ESTEIRA_PILOTO_TOKEN` (recomendado).** Com ele, o push e o PR do piloto saem como a pessoa, e o **CI normal do PR roda e aparece nos checks**. Sem ele, o PR é aberto pelo bot do Actions, que não dispara o CI do PR; o piloto dispara o CI à mão, mas o resultado só aparece no Actions, não nos checks do PR. Para criar:

1. github.com/settings/personal-access-tokens/new → *Fine-grained token*, com validade curta (ex.: 90 dias).
2. *Repository access*: **só este repo**.
3. *Permissions*: Contents, Pull requests e Issues em **Read and write**. **Não** dê Workflows: o piloto não precisa, e um workflow novo poderia ler os secrets do repo.
4. Salve como o secret `ESTEIRA_PILOTO_TOKEN`.

**b) Credencial do Claude: uma das duas.**

- **`ANTHROPIC_API_KEY`**: uma API key do console da Anthropic, **com limite de gasto** configurado. Cada story custa, em ordem de grandeza, de US$ 3 a 6 (dev, testes e review). A spec e o parecer, quando o piloto os roda, são um custo à parte, menor.
- **`CLAUDE_CODE_OAUTH_TOKEN`**: usa a assinatura do Claude. Gere com `claude setup-token` no terminal.

Depois: *Settings → Secrets and variables → Actions → New repository secret*.

### 4. Fechar

Responda curto:

- O que foi instalado (e o link do PR)
- O resultado do `piloto-check`: credencial, token e a proteção da main
- Como funciona:
  1. o merge do PR do protótipo aplica `design:approved` e dispara o piloto na etapa spec: ele escreve a spec, abre o PR e dá o parecer. **O merge do PR da spec é seu** (com `ESTEIRA_PILOTO_SPEC=manual`, a spec é à mão);
  2. o merge do PR da spec aplica `ready-for-dev` e dispara o piloto na etapa dev: ele roda dev, testes e review;
  3. o PR fica com o review comentado, esperando o **seu merge** ou, com `ESTEIRA_AUTOMERGE=dev`, o piloto mergeia sozinho (sem bloqueio no review e com o CI verde).
  4. Com "Bloqueia": corrija no PR com `/esteira:dev <story>` e peça o review de novo com `/esteira:piloto <story> review`.
- Como acompanhar: `/esteira:piloto status`. Para disparar à mão: `/esteira:piloto <story>` (dev) ou `/esteira:piloto <story> spec`.

Não dispare o piloto sem a pessoa pedir.

## Diário da execução

Faça sempre, **antes da resposta final**, inclusive quando a etapa parou por erro, por falha de um script da esteira ou no meio do caminho. Só pule quando a pré-checagem parou sem fazer nada (ex.: etapa já aprovada, falta uma etapa anterior). O diário é como a esteira aprende: ele vai para uma issue pública do repo da esteira, e o `/esteira:retro` transforma os problemas recorrentes em melhorias.

1. Escreva `.esteira/diario/relato.md` com a ferramenta **Write**, seguindo `${CLAUDE_PLUGIN_ROOT}/templates/diario.md` (troque os comentários pelo conteúdo). Seja concreto e honesto sobre os tropeços: "deu tudo certo" sem detalhe não ensina nada. **Nunca** escreva segredo, token, senha, URL de banco nem dado pessoal (o script também filtra, mas não conte com isso).
2. Rode:

   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs registrar --etapa piloto --resultado <ok|parcial|falhou> [--story <n>]
   ```

   Os fatos (o resultado de cada script da esteira nesta execução) entram sozinhos.
3. Na resposta final, uma linha: `Diário: <url>` quando `postado: true`, ou `Diário: guardado em <arquivo> (<motivo>)` quando `postado: false`.
