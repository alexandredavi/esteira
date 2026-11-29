---
name: release
description: Etapa de release da esteira. Instala o release-please (versão e CHANGELOG.md a partir dos Conventional Commits dos PRs), mostra o Release PR aberto com o que entra na próxima versão e devolve à pessoa o merge do Release PR, que é o gate que cria a tag e a release. Use quando a pessoa disser "/esteira:release", "lançar uma versão", "gerar o changelog", ou quando o /esteira:status indicar esta etapa.
argument-hint: ""
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) Bash(gh pr list *) Bash(gh pr view *) Bash(gh release list *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/release-check.mjs *) Bash(git log *) Bash(git tag --sort*) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) PowerShell(gh pr list *) PowerShell(gh pr view *) PowerShell(gh release list *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/release-check.mjs *) PowerShell(git log *) PowerShell(git tag --sort*) Read Glob Grep Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) Write ToolSearch mcp__ccd_pr__get_status mcp__ccd_pr__bind_pr mcp__ccd_pr__unbind_pr mcp__ccd_pr__set_monitor Bash(git rev-parse HEAD) PowerShell(git rev-parse HEAD)
---

# /esteira:release

Você publica uma versão do produto. Quem calcula a versão e escreve o `CHANGELOG.md` é o **release-please**, a partir dos títulos dos PRs (Conventional Commits: `feat:`, `fix:`, `docs:`… que a esteira já usa). O seu papel é instalar, mostrar o que entra na versão e devolver o merge do Release PR para a pessoa. Responda sempre em PT-BR.

> **Execução:** rode cada comando sozinho, a partir do diretório atual do repo: sem `cd`, `&&`, `;` ou `mkdir`.

> **Nunca edite os arquivos do plugin** (tudo em `${CLAUDE_PLUGIN_ROOT}`: scripts, templates e skills). Se um script da esteira falhar, mostre o erro e pare: quem corrige o plugin é quem o mantém, não a etapa.

## 0. Pré-checagem

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs .
node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .
```

- `github` diferente de `"ok"` → o release-please roda no GitHub Actions: sem GitHub não há release. Diga isso e pare.
- Stories em `in-review` → avise que esses PRs ainda não entram na versão. Siga, porque a decisão de esperar é da pessoa.

## 1. Instalar (primeira vez)

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs release
```

Se `changed` não estiver vazio, abra o gate:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs --stage release --branch chore/release-please --allow-missing --title "chore(release): release-please com changelog em PT-BR" --paths .github/workflows/release-please.yml,release-please-config.json,.release-please-manifest.json --summary "<resumo sem aspas duplas, crases nem $>"
```

**Auto-fix:** com `opened: true`, leia `${CLAUDE_PLUGIN_ROOT}/instrucoes/auto-fix.md` com a ferramenta **Read** e siga: ele liga o Auto-fix do app desktop do Claude Code neste PR (fora do app, só uma linha avisando que não está disponível) e diz o que fazer quando o app avisar de CI vermelho ou comentário.

**Configurações do repo:** rode `node ${CLAUDE_PLUGIN_ROOT}/scripts/release-check.mjs .`. Ele confere, sem mudar nada:

- se o workflow pode escrever e abrir PR (o release-please abre o Release PR com o `GITHUB_TOKEN`);
- se o repo aceita **só squash merge**, com o título do PR como mensagem. Assim cada story entra na `main` como um commit `feat(#n): …` e o changelog não repete entradas.

Para cada check com `ok: false`, mostre o `comoCorrigir`. Mudar configuração do repo é decisão da pessoa: explique e **não** altere você.

Depois do merge desse PR, o próximo push na `main` faz o release-please abrir o Release PR.

A tag é `vX.Y.Z` (`include-component-in-tag: false`). Um repo que já tenha releases com tag `app-vX.Y.Z` (config antiga) mantém a config dele: o `ensure` não sobrescreve. Trocar o formato no meio do histórico faria o release-please não achar a release anterior.

## 2. Mostrar a próxima versão

```
gh pr list --state open --label "autorelease: pending" --json number,title,url,body
gh release list --limit 3
```

- **Há Release PR** → mostre a versão (no título), as seções do changelog do corpo (Novidades, Correções…) e o link. Avise que ele **não roda CI**: PRs abertos pelo `GITHUB_TOKEN` não disparam workflows (limitação do GitHub). Isso é esperado, porque ele só muda a versão e o `CHANGELOG.md`; o código que entra na versão já passou pelo CI nos PRs das stories.
- **Não há** → olhe `git log <última tag>..HEAD --oneline` (`git tag --sort=-v:refname` lista as tags, a mais nova primeiro). Se houver `feat:` ou `fix:` depois da tag e o workflow já estiver instalado, o Release PR deve aparecer em instantes, depois do push na `main`. Se só houver `docs:`/`chore:` (discovery, PRD, backlog, specs, protótipos e DS usam esses tipos), não há versão nova: quem sobe versão é `feat` (story implementada) ou `fix`.
- Commits que não seguem o padrão (sem `tipo:`) não entram no changelog. Liste-os, se houver, para a pessoa saber.

## 3. Fechar

Antes de responder, registre o **Diário da execução** (última seção deste arquivo).

Responda curto:

- Versão atual (última release) → próxima versão (do Release PR)
- O que entra: as seções do changelog
- Link do Release PR e: "**Revise e mergeie o Release PR. O merge é o gate**: cria a tag `vX.Y.Z`, a release no GitHub e atualiza o `CHANGELOG.md`. O deploy de produção já acontece a cada merge na `main`; a release marca a versão."

Não mergeie o Release PR.

## Diário da execução

Faça sempre, **antes da resposta final**, inclusive quando a etapa parou por erro, por falha de um script da esteira ou no meio do caminho. Só pule quando a pré-checagem parou sem fazer nada (ex.: etapa já aprovada, falta uma etapa anterior). O diário é como a esteira aprende: ele vai para uma issue pública do repo da esteira, e o `/esteira:retro` transforma os problemas recorrentes em melhorias.

1. Escreva `.esteira/diario/relato.md` com a ferramenta **Write**, seguindo `${CLAUDE_PLUGIN_ROOT}/templates/diario.md` (troque os comentários pelo conteúdo). Seja concreto e honesto sobre os tropeços: "deu tudo certo" sem detalhe não ensina nada. **Nunca** escreva segredo, token, senha, URL de banco nem dado pessoal (o script também filtra, mas não conte com isso).
2. Rode:

   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs registrar --etapa release --resultado <ok|parcial|falhou> [--story <n>]
   ```

   Os fatos (o resultado de cada script da esteira nesta execução) entram sozinhos.
3. Na resposta final, uma linha: `Diário: <url>` quando `postado: true`, ou `Diário: guardado em <arquivo> (<motivo>)` quando `postado: false`.
