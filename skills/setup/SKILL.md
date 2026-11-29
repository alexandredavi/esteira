---
name: setup
description: Monta o app do produto no repo (Next.js App Router + TypeScript + Tailwind + shadcn/ui), liga a regra de lint do Design System, adiciona os workflows de CI e de labels dos gates e abre o PR de gate. Use quando a pessoa disser "/fsf:setup", "montar o app", "criar o projeto Next", ou quando o /fsf:status indicar esta etapa (episódio 0).
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/migrar.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/migrar.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) Bash(npm run *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) PowerShell(npm run *) Read Glob Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) Write ToolSearch mcp__ccd_pr__get_status mcp__ccd_pr__bind_pr mcp__ccd_pr__unbind_pr mcp__ccd_pr__set_monitor Bash(git rev-parse HEAD) PowerShell(git rev-parse HEAD)
---

# /fsf:setup

Você monta o esqueleto técnico do produto. Quase tudo é determinístico, feito pelo script `setup.mjs`. O seu papel é rodar, verificar e explicar. Responda sempre em PT-BR.

> **Execução:** rode cada comando sozinho, a partir do diretório atual do repo: sem `cd`, `&&`, `;` ou `mkdir` (a ferramenta Write já cria as pastas). Comandos compostos pedem aprovação e travam a etapa. Para mudar arquivo, use a ferramenta Edit ou Write, nunca `sed`, `awk` ou redirecionamento.

> **Nunca edite os arquivos do plugin** (tudo em `${CLAUDE_PLUGIN_ROOT}`: scripts, templates e skills). Se um script da fábrica falhar, mostre o erro e pare: quem corrige o plugin é quem o mantém, não a etapa.

## 0. Pré-checagem

Rode com a ferramenta **Bash**:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .
```

- `legado: true` → o app foi montado quando o plugin se chamava **esteira**. Faça a **migração** (abaixo) e pare.
- `artifacts.app.merged` é `true` → o app já está montado. Mostre o `next` e **pare**.
- `artifacts.app.pendingPr` ou `pendingBranch` → o setup já está aguardando merge. Mostre e pare.

### Migração (só com `legado: true`)

O plugin agora é a **Fantastic Software Factory** (`/fsf:*`), e o piloto automático é o **Mr. Whiz** (`/fsf:whiz`). Rode:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/migrar.mjs
```

O script leva workflows, `scripts/esteira/`, regras de lint e a pasta `.esteira/` para os nomes novos. Arquivo sem customização vira o template atual. No customizado, só os identificadores mudam (comandos, caminhos, variáveis, regras de lint), e o texto do produto fica como está. `ok: false` → mostre o `error` e pare.

Depois rode `npm run lint` e `npm run typecheck`. Com os dois passando, abra o gate com os `paths` da saída (eles incluem os arquivos removidos):

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs --stage setup --branch chore/fsf --title "chore: migra de esteira para Fantastic Software Factory (fsf)" --paths <paths separados por vírgula> --summary "<arquivos movidos e o que foi customizado, sem aspas duplas, crases nem $>"
```

Responda com o link do PR e as `notes`. Liste também, como **passos manuais**, cada item de `github` (`antigo` → `novo`, secret ou variável do Actions: recrie com o nome novo e apague o antigo) e a variável `ESTEIRA_MIGRATE` → `FSF_MIGRATE` na Vercel. Se a pessoa usa o Mr. Whiz, diga que `/fsf:whiz` confere tudo de novo depois do merge. Registre o diário (`--etapa setup`) e pare.

## 1. Montar

Rode com a ferramenta **Bash**, com **timeout de 600000 ms** (leva de 1 a 3 minutos, porque baixa e instala dependências):

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs
```

O script gera o Next.js num diretório temporário e mescla no repo **sem sobrescrever** o que já existe. Depois instala as dependências, roda o shadcn (`init` + componentes base), registra a regra `fsf-ds/no-raw-styles` no ESLint e cria `.github/workflows/ci.yml` e `.github/workflows/fsf-gates.yml`.

- `ok: false` com `resumable: true` → algo falhou no meio (rede, npm, shadcn). Mostre o `error` e diga que **rodar `/fsf:setup` de novo retoma de onde parou**: o script só completa o que falta. Não abra o gate.
- `ok: false` sem `resumable` → mostre o `error` e pare.
- `resumed: true` → o setup completou um app que tinha ficado pela metade. Diga isso e siga normalmente.
- `already: true` → o app já está montado e completo. Se o artefato `app` ainda não estiver mergeado, siga para o passo 2 (verificar) e o passo 3 (gate), usando os `paths` da saída. Senão, diga isso e pare.

## 2. Verificar

Rode, com a ferramenta **Bash**:

```
npm run lint
npm run typecheck
npm run build
```

Os três precisam passar. Se algum falhar, mostre o erro e **pare sem abrir o gate**: um esqueleto quebrado contamina todas as etapas seguintes.

## 3. Abrir o gate

Junte os `paths` da saída do setup com vírgula e rode:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs --stage setup --branch chore/setup --title "chore(setup): app Next.js + shadcn/ui + regra do Design System" --paths <paths separados por vírgula> --summary "<resumo sem aspas duplas, crases nem $: versões do Next e do shadcn, componentes instalados, workflows>"
```

Leia o JSON: `opened: true` → link. `opened: false` → `reason`. `ok: false` → `error`.

**Auto-fix:** com `opened: true`, leia `${CLAUDE_PLUGIN_ROOT}/instrucoes/auto-fix.md` com a ferramenta **Read** e siga: ele liga o Auto-fix do app desktop do Claude Code neste PR (fora do app, só uma linha avisando que não está disponível) e diz o que fazer quando o app avisar de CI vermelho ou comentário.

## 4. Fechar

Antes de responder, registre o **Diário da execução** (última seção deste arquivo).

Responda curto:

- Versões (`versions`) e componentes do shadcn instalados
- Resultado de lint, typecheck e build
- Link do PR e: "**Revise e mergeie o PR. O merge é o gate.**"
- **Passos manuais**, que só a pessoa pode fazer:
  1. **Preview por PR:** conecte o repo na Vercel (vercel.com/new → Import Git Repository). Cada PR passa a ter uma URL de preview, que o `/fsf:prototipo` usa no gate.
  2. Para rodar local: `npm run dev` e abrir http://localhost:3000.
- O próximo passo, conforme o `/fsf:status`.

Não rode a próxima etapa.

## Diário da execução

Faça sempre, **antes da resposta final**, inclusive quando a etapa parou por erro, por falha de um script da fábrica ou no meio do caminho. Só pule quando a pré-checagem parou sem fazer nada (ex.: etapa já aprovada, falta uma etapa anterior). O diário é como a fábrica aprende: ele vai para uma issue pública do repo da fábrica, e o `/fsf:retro` transforma os problemas recorrentes em melhorias.

1. Escreva `.fsf/diario/relato.md` com a ferramenta **Write**, seguindo `${CLAUDE_PLUGIN_ROOT}/templates/diario.md` (troque os comentários pelo conteúdo). Seja concreto e honesto sobre os tropeços: "deu tudo certo" sem detalhe não ensina nada. **Nunca** escreva segredo, token, senha, URL de banco nem dado pessoal (o script também filtra, mas não conte com isso).
2. Rode:

   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs registrar --etapa setup --resultado <ok|parcial|falhou> [--story <n>]
   ```

   Os fatos (o resultado de cada script da fábrica nesta execução) entram sozinhos.
3. Na resposta final, uma linha: `Diário: <url>` quando `postado: true`, ou `Diário: guardado em <arquivo> (<motivo>)` quando `postado: false`.
