---
name: deploy
description: Etapa de deploy da esteira. Instala a migração do banco no build da Vercel e o runbook docs/deploy.md, guia a configuração única (Vercel + integração Neon-Managed com branch por preview e limpeza automática + ESTEIRA_MIGRATE por ambiente) e mostra o estado dos deploys (produção e preview de cada PR) e como fazer rollback. Use quando a pessoa disser "/esteira:deploy", "configurar o deploy", "como está o deploy", "fazer rollback", ou no episódio de deploy.
argument-hint: "[status | rollback] — padrão: instalar/verificar"
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/deploy-status.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) Bash(npm run *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/deploy-status.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) PowerShell(npm run *) Read Edit Glob Grep Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) Write ToolSearch mcp__ccd_pr__get_status mcp__ccd_pr__bind_pr mcp__ccd_pr__unbind_pr mcp__ccd_pr__set_monitor Bash(git rev-parse HEAD) PowerShell(git rev-parse HEAD) Bash(npm ci) PowerShell(npm ci)
---

# /esteira:deploy

Você deixa o produto publicável: **preview por PR**, **produção na `main`**, migrações automáticas e rollback seguro. A infraestrutura (Vercel e Neon) é configurada **pela pessoa**, nos painéis: você instala o que fica no repo, guia o resto e confere o resultado. Responda sempre em PT-BR.

Pedido: `$ARGUMENTS`

> **Execução:** rode cada comando sozinho, a partir do diretório atual do repo: sem `cd`, `&&`, `;` ou `mkdir`. Para mudar arquivo, use a ferramenta Edit.

> **Nunca edite os arquivos do plugin** (tudo em `${CLAUDE_PLUGIN_ROOT}`: scripts, templates e skills). Se um script da esteira falhar, mostre o erro e pare: quem corrige o plugin é quem o mantém, não a etapa.

## `status` — só mostrar

Rode `node ${CLAUDE_PLUGIN_ROOT}/scripts/deploy-status.mjs` e mostre:

| Ambiente | Estado | URL | Commit |
|---|---|---|---|
| Produção (último deploy) | … | … | … |
| PR #n (preview) | … | … | — |

Mais as `notes`. Pare aqui.

## `rollback` — voltar a versão de produção

O rollback é no painel da Vercel e **é a pessoa que faz**: *Deployments* → o deploy anterior que estava bom → *Instant Rollback*. Você não tem acesso à Vercel e não deve tentar. Mostre o `production` do `deploy-status.mjs` para ela saber de qual commit está voltando e explique:

- As migrações da esteira são **só aditivas**, então o código anterior funciona com o banco novo. Não há rollback de banco.
- A correção definitiva entra por um PR novo, que passa pela esteira.
- **Depois de um Instant Rollback, a Vercel para de promover sozinha** os deploys novos da `main`. Quando a correção for mergeada, a pessoa precisa clicar em **Undo Rollback** (ou *Promote* no deploy novo). Senão a correção não vai para o ar.
- O `production` do `deploy-status.mjs` é o **último** deploy de produção, não necessariamente o que está no ar depois de um rollback.

Pare aqui.

## Padrão — instalar e verificar

### 1. Pré-checagem

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs .
node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .
```

`artifacts.app.merged` é `false` → falta o `/esteira:setup`. Diga isso e pare. `sync` com `blocking: true` → pergunte.

**`node_modules` deste diretório**: tente ler `node_modules/next/package.json` com **Read**. Se não existir (comum num git worktree), rode `npm ci` com a ferramenta Bash e timeout de 600000 ms antes do `npm run build`: o `next build` (Turbopack) falha com "Could not find the Next.js package" quando só existe o `node_modules` de um diretório pai. Se o `npm ci` falhar ou não puder rodar (sem `package-lock.json`, sem rede, comando negado), **não pare**: siga a etapa e trate como "comando negado pelo ambiente" na verificação.

### 2. Instalar no repo

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/ensure.mjs deploy
```

Isso instala `scripts/esteira/migrate.mjs`, muda o `build` para `node scripts/esteira/migrate.mjs && next build` e cria `docs/deploy.md`. No `docs/deploy.md`, troque `{{nome_do_produto}}` pelo nome do produto (do discovery). Confira que nada quebrou: `npm run build`, que localmente só avisa "sem DATABASE_URL: migração pulada" e builda.

Se `changed` não estiver vazio, abra o gate:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs --stage deploy --branch chore/deploy --allow-missing --title "chore(deploy): migração no build da Vercel e runbook" --paths scripts/esteira/migrate.mjs,package.json,docs/deploy.md --summary "<resumo sem aspas duplas, crases nem $>"
```

**Auto-fix:** com `opened: true`, leia `${CLAUDE_PLUGIN_ROOT}/instrucoes/auto-fix.md` com a ferramenta **Read** e siga: ele liga o Auto-fix do app desktop do Claude Code neste PR (fora do app, só uma linha avisando que não está disponível) e diz o que fazer quando o app avisar de CI vermelho ou comentário.

### 3. Configuração única (a pessoa faz)

Mostre os passos de "Configuração (uma vez)" do `docs/deploy.md`, **numerados e curtos**, e destaque o mais importante:

> A integração é a **Neon-Managed** (no console do Neon: *Integrations* → *Vercel* → *Link Existing Neon Account*), com **Automatically delete obsolete Neon branches** ligado. Não o banco criado pelo *Storage* da Vercel: nele, o branch de cada PR só é apagado quando a Vercel apaga o deploy, e o plano gratuito do Neon (10 branches) acaba depois de alguns PRs ("Branch limit reached").

E o segundo mais importante:

> `ESTEIRA_MIGRATE=1` no **Preview** só porque cada preview tem o seu branch do Neon. Nunca uma `DATABASE_URL` criada à mão no Preview: o build de um PR migraria o banco de **produção**.

Nada disso precisa de chave do Neon no GitHub: a limpeza é da própria integração, quando o branch do Git é apagado (*Automatically delete head branches* no GitHub).

Você não cria conta, não conecta integração, não cria chave e não mexe em variável de ambiente nem em configuração do repo. Isso é da pessoa, nos painéis da Vercel, do Neon e do GitHub.

### 4. Verificar

Rode `node ${CLAUDE_PLUGIN_ROOT}/scripts/deploy-status.mjs` e mostre a tabela do modo `status`.

- `vercel: "não conectada"` → a configuração ainda não foi feita. Diga que é só rodar `/esteira:deploy status` depois de importar o repo na Vercel.
- Preview com `state: "failure"` → peça o log do build na Vercel. Se aparecer `[esteira] migração falhou`, o problema é a migração.
- `buildMigrates: false` → o passo 2 não foi mergeado ainda.
- `apagaBranchNoMerge: false` → mostre o passo 4 da configuração do `docs/deploy.md`: sem ele, a integração Neon não apaga os branches dos previews.
- Preview com "One or more integration resources failed to provision" ou "Branch limit reached" → o Neon chegou ao limite de branches. Veja o Diagnóstico do `docs/deploy.md`.

### 5. Fechar

Responda curto: o que foi instalado (e o link do PR, se houver), o checklist da configuração com o que já está feito e o que falta, e a tabela dos deploys.

Não rode a próxima etapa.

## Diário da execução

Faça sempre, **antes da resposta final**, inclusive quando a etapa parou por erro, por falha de um script da esteira ou no meio do caminho. Só pule quando a pré-checagem parou sem fazer nada (ex.: etapa já aprovada, falta uma etapa anterior). O diário é como a esteira aprende: ele vai para uma issue pública do repo da esteira, e o `/esteira:retro` transforma os problemas recorrentes em melhorias.

1. Escreva `.esteira/diario/relato.md` com a ferramenta **Write**, seguindo `${CLAUDE_PLUGIN_ROOT}/templates/diario.md` (troque os comentários pelo conteúdo). Seja concreto e honesto sobre os tropeços: "deu tudo certo" sem detalhe não ensina nada. **Nunca** escreva segredo, token, senha, URL de banco nem dado pessoal (o script também filtra, mas não conte com isso).
2. Rode:

   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs registrar --etapa deploy --resultado <ok|parcial|falhou> [--story <n>]
   ```

   Os fatos (o resultado de cada script da esteira nesta execução) entram sozinhos.
3. Na resposta final, uma linha: `Diário: <url>` quando `postado: true`, ou `Diário: guardado em <arquivo> (<motivo>)` quando `postado: false`.
