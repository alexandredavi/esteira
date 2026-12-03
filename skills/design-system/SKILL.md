---
name: design-system
description: Etapa de Design System da fábrica. A partir do discovery aprovado, define a identidade visual (direção de arte, assinatura, cores em tokens oklch claro/escuro, tipografia, raio), aplica no tema do shadcn em globals.css, verifica o contraste WCAG, gera a vitrine /design e docs/design/README.md, faz a autocrítica visual contra o guia anti-genérico, e abre o PR de gate. Use quando a pessoa disser "/fsf:design-system", "criar o design system", "definir a identidade visual", ou quando o /fsf:status indicar esta etapa.
argument-hint: "[orientação de marca, opcional — ex.: 'verde, sóbrio, cantos retos']"
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/contrast.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) Bash(npm run *) Bash(npx shadcn@4.23.1 view *) Bash(npx shadcn@4.23.1 search *) Bash(npx shadcn@4.23.1 info *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/contrast.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs *) PowerShell(npm run *) PowerShell(npx shadcn@4.23.1 view *) PowerShell(npx shadcn@4.23.1 search *) PowerShell(npx shadcn@4.23.1 info *) Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/capturas.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/capturas.mjs *) Read Write Edit Glob Grep AskUserQuestion Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) PowerShell(node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs *) ToolSearch mcp__ccd_pr__get_status mcp__ccd_pr__bind_pr mcp__ccd_pr__unbind_pr mcp__ccd_pr__set_monitor Bash(git rev-parse HEAD) PowerShell(git rev-parse HEAD) Bash(npm ci) PowerShell(npm ci) Bash(npx playwright install chromium) PowerShell(npx playwright install chromium) Bash(CI=1 npm run test:e2e)
---

# /fsf:design-system

Você define o Design System do produto em cima do shadcn/ui: **só os valores dos tokens mudam**, e a estrutura gerada pelo shadcn fica intacta. O resultado é aprovado por **um PR**. Responda sempre em PT-BR.

Orientação de marca: `$ARGUMENTS`

> **Execução:** rode cada comando sozinho, a partir do diretório atual do repo: sem `cd`, `&&`, `;` ou `mkdir` (a ferramenta Write já cria as pastas). Comandos compostos pedem aprovação e travam a etapa. Para mudar arquivo, use a ferramenta Edit ou Write, nunca `sed`, `awk` ou redirecionamento.

> **Nunca edite os arquivos do plugin** (tudo em `${CLAUDE_PLUGIN_ROOT}`: scripts, templates e skills). Se um script da fábrica falhar, mostre o erro e pare: quem corrige o plugin é quem o mantém, não a etapa.

## 0. Pré-checagem

Rode com a ferramenta **Bash**, nesta ordem:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs .
node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs .
```

- `sync` com `blocking: true` → mostre o `reason` e pergunte antes de seguir.
- `artifacts.app.merged` é `false` → falta o app. Mostre o `next` (`/fsf:setup`) e **pare**.
- `artifacts.discovery.merged` é `false` → a identidade depende do discovery. Mostre o `next` e pare.
- `artifacts.designSystem.merged` é `true` → já aprovado. Mostre o `next` e pare.
- `artifacts.designSystem.pendingPr` → pergunte se é para revisar. Para revisar: `node ${CLAUDE_PLUGIN_ROOT}/scripts/sync.mjs . --to design/system`, ajuste e rode os passos 6 e 7 de novo.

Leia com a ferramenta **Read**: `docs/product/discovery.md`, `components.json` (o campo `tailwind.css` diz onde está o `globals.css`, normalmente `src/app/globals.css`), o próprio `globals.css` e `src/app/layout.tsx`. Liste `src/components/ui/`.

## 1. Proposta (uma rodada)

Leia antes `${CLAUDE_PLUGIN_ROOT}/skills/design-system/anti-generico.md` com **Read**. O DS não pode ser "o shadcn padrão com outra cor": a proposta precisa de uma direção própria, que nasce do discovery.

A partir da persona, do problema, da proposta de valor e do nome no discovery, monte uma proposta com:

1. **Personalidade**: 3 adjetivos. Cada um vira **uma regra que dá para conferir na tela** (ex.: "Preciso → horas e valores sempre em números tabulares, alinhados à direita").
2. **Direção de arte**: uma **referência** (1 ou 2 linguagens visuais concretas, de preferência de fora do nicho, ex.: "painel de horários de estação de trem", "caderno de anotações de campo") e uma **anti-referência** ("nunca parece …"). Inspiração, não cópia: nada de logotipo, nome ou tela de outro produto.
3. **Assinatura**: **um** elemento visual que é só deste produto e nasce do domínio (no time tracker: o tempo correndo, grande, em números tabulares). Diga como ele usa os tokens e a escala do Tailwind.
4. **Cor primária**: 3 opções, cada uma com nome, valor `oklch(L C H)` e o porquê ligado ao discovery. Recomende uma. Matiz entre 250 e 310 (roxo/índigo) só com motivo do discovery (clichê G1).
5. **Tipografia**: 2 opções do Google Fonts (via `next/font/google`), legíveis em PT-BR e com números tabulares. Recomende uma. Inter, Geist e Roboto só com motivo (G10). Diga a escala: o título tem pelo menos o dobro do tamanho do corpo (G11). Uma segunda família para títulos ou para a assinatura (ex.: uma mono) é opcional.
6. **Raio** (`--radius`): 0.375rem (sóbrio), 0.625rem (padrão) ou 0.875rem (amigável).
7. **Densidade**: compacta ou confortável.

Faça **uma única rodada** com AskUserQuestion, com a sua recomendação primeiro, para que "sim" aceite tudo. **Sem como perguntar**: siga com as recomendações e registre isso na seção Identidade do README.

## 2. Tokens

Edite **só os valores** das variáveis em `:root` e `.dark` no `globals.css`. Não renomeie, não remova e não mexa em `@theme inline` (salvo a fonte de títulos, abaixo).

- Derive do primário: `--primary`, `--primary-foreground`, `--ring`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--sidebar-ring` e `--chart-1…5` (uma rampa do primário ou cores análogas, com luminosidades bem distintas).
- Neutros (`--background`, `--foreground`, `--card`, `--muted`, `--border`…): pode puxar um pouco o matiz do primário (croma ≤ 0.02) para dar personalidade.
- No `.dark`, ajuste o primário para ficar legível num fundo escuro (L mais alto) e inverta os `-foreground`.
- Mantenha `oklch(...)`. Cores com alfa (`/ 10%`) só em `--border`, `--input` e `--sidebar-border` do escuro, como o shadcn já faz.

## 3. Contraste (obrigatório)

Rode:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/contrast.mjs
```

`ok: false` → ajuste os tokens dos pares em `failures` (normalmente escurecendo o `-foreground` ou o fundo) e rode de novo, até `ok: true`. **Não abra o gate com contraste reprovado.** Atenção: o tema padrão do shadcn já reprova `muted-foreground` sobre `muted` no claro (4.33:1).

## 4. Fonte, idioma e metadados

Em `src/app/layout.tsx`:

- Troque a fonte pela escolhida, via `next/font/google`, com `variable: "--font-sans"` (e `subsets: ["latin"]`).
- Fonte de títulos diferente (opcional): carregue a segunda família com `variable: "--font-display"`, aplique as duas variáveis no `<html>` e, no `@theme inline` do `globals.css`, troque `--font-heading: var(--font-sans);` por `--font-heading: var(--font-display);`.
- Fonte mono para a assinatura (opcional): carregue com `variable: "--font-mono"` e aplique no `<html>`; a classe `font-mono` passa a usá-la.
- `lang="pt-BR"`. Em `metadata`, `title` é o nome do produto e `description` é a proposta de valor em uma frase.

## 5. Vitrine e documentação

1. Leia `${CLAUDE_PLUGIN_ROOT}/templates/app/design-page.tsx` com **Read** e escreva em `src/app/design/page.tsx`, trocando `{{nome_do_produto}}` e `{{descricao_da_assinatura}}` (uma frase: o que é a assinatura e por quê). Troque cada marcador do objeto `TEXTO` (`{{titulo_de_pagina}}`, `{{valor_do_dominio}}`, `{{placeholder_do_campo}}` e os outros) por um texto do domínio do produto: o título de uma tela que o produto vai ter, um valor quebrado e plausível (G16), um placeholder com um exemplo real. Nada de "Título de página", "Digite algo" ou número redondo (G14). No fim, confira com **Grep** em `src/app/design/page.tsx`: nenhum `{{` pode sobrar. Troque também o conteúdo do componente `Assinatura` pelo elemento de assinatura de verdade, com dados realistas do domínio. Não acrescente estilos crus. Para montar a assinatura com componentes do shadcn, confira a API antes no código instalado (`src/components/ui/<nome>.tsx`, com **Read**). Duas consultas ajudam (Bash, timeout de 120000 ms): `npx shadcn@4.23.1 info --json` lista os componentes instalados, e `npx shadcn@4.23.1 view <nome>-example` mostra exemplos de uso (saída longa).
2. Leia `${CLAUDE_PLUGIN_ROOT}/templates/design-system.md` com **Read** e escreva `docs/design/README.md`: preencha todas as seções, troque os `{{…}}`, **remova os comentários `<!-- -->`** e copie a tabela de contraste do passo 3.

**`node_modules` deste diretório**: antes do primeiro `npm run`, tente ler `node_modules/next/package.json` com **Read**. Se não existir (comum num git worktree), rode `npm ci` com a ferramenta Bash e timeout de 600000 ms. Lint e typecheck até passam usando o `node_modules` de um diretório pai, mas o `next build` (Turbopack) falha com "Could not find the Next.js package". Se o `npm ci` falhar ou não puder rodar (sem `package-lock.json`, sem rede, comando negado), siga a regra de "comando negado pelo ambiente", abaixo.

Verifique com a ferramenta **Bash**:

```
npm run lint
npm run typecheck
npm run build
```

Os três precisam passar. Se o produto já tem testes (raro nesta etapa, mas acontece ao revisar o DS depois de outras stories), rode também o que o CI roda, depois do `build` e com timeout de 600000 ms: `npm run test --if-present` e, se existir `playwright.config.ts`, `npx playwright install chromium` e `CI=1 npm run test:e2e` (o `CI=1` faz o Playwright usar `next start`, como no CI). Mudar `globals.css` ou o layout pode quebrar um teste de aceite: corrija o DS, não o teste.

**Comando negado pelo ambiente** (permissão recusada, sem `node_modules`, sem rede): **não pare no meio.** Termine a vitrine e o `docs/design/README.md` (passo 5), faça a autocrítica lendo o código da vitrine (passo 6, sem captura) e registre o diário. Diga claramente, no fechamento, no README e no diário, o que **não foi verificado**. Não abra o gate (passo 7) sem os três verdes: diga o que falta para a pessoa rodar.

## 6. Autocrítica visual

Lint e build não veem se o DS ficou genérico. Olhe a vitrine:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/capturas.mjs --rotas design
```

O script sobe o app já buildado, tira as capturas (desktop e celular) e devolve os caminhos dos PNGs. **Abra cada PNG com a ferramenta Read** e confira contra o guia anti-genérico (G1–G17), as regras da personalidade e a assinatura. Corrija o que cair num clichê, rode `npm run build` e tire as capturas de novo (no máximo duas rodadas). Registre na seção "Autocrítica visual" do README uma linha por achado e o que mudou.

`ok: false` (ex.: nenhum Chrome ou Edge na máquina) → diga isso, faça a autocrítica lendo o código da vitrine e escreva no README que não houve captura.

## 7. Abrir o gate

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs --stage design-system --branch design/system --title "chore(design): Design System do <Nome>" --paths <globals.css>,src/app/layout.tsx,src/app/design,docs/design --summary "<resumo sem aspas duplas, crases nem $: personalidade, direção de arte, assinatura, primária, fonte, raio, contraste aprovado e autocrítica visual>"
```

`<globals.css>` é o caminho do `components.json` (ex.: `src/app/globals.css`). Leia o JSON: `opened: true` → link. `opened: false` → `reason`. `ok: false` → `error`.

**Auto-fix:** com `opened: true`, leia `${CLAUDE_PLUGIN_ROOT}/instrucoes/auto-fix.md` com a ferramenta **Read** e siga: ele liga o Auto-fix do app desktop do Claude Code neste PR (fora do app, só uma linha avisando que não está disponível) e diz o que fazer quando o app avisar de CI vermelho ou comentário.

## 8. Fechar

Antes de responder, registre o **Diário da execução** (última seção deste arquivo).

Responda curto:

- Personalidade (3 adjetivos), direção de arte, assinatura, primária (nome e oklch), fonte e raio
- Autocrítica visual: o que foi achado e mudado
- Contraste: menor razão no claro e no escuro
- Como ver: a rota `/design` no preview do PR ou em `npm run dev`
- Link do PR e: "**Revise e mergeie o PR. O merge é o gate.** Depois, rode `/fsf:prototipo`."

Não rode a próxima etapa.

## Diário da execução

Faça sempre, **antes da resposta final**, inclusive quando a etapa parou por erro, por falha de um script da fábrica ou no meio do caminho. Só pule quando a pré-checagem parou sem fazer nada (ex.: etapa já aprovada, falta uma etapa anterior). O diário é como a fábrica aprende: ele vai para uma issue pública do repo da fábrica, e o `/fsf:retro` transforma os problemas recorrentes em melhorias.

1. Escreva `.fsf/diario/relato.md` com a ferramenta **Write**, seguindo `${CLAUDE_PLUGIN_ROOT}/templates/diario.md` (troque os comentários pelo conteúdo). Seja concreto e honesto sobre os tropeços: "deu tudo certo" sem detalhe não ensina nada. **Nunca** escreva segredo, token, senha, URL de banco nem dado pessoal (o script também filtra, mas não conte com isso).
2. Rode:

   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/diario.mjs registrar --etapa design-system --resultado <ok|parcial|falhou> [--story <n>]
   ```

   Os fatos (o resultado de cada script da fábrica nesta execução) entram sozinhos.
3. Na resposta final, uma linha: `Diário: <url>` quando `postado: true`, ou `Diário: guardado em <arquivo> (<motivo>)` quando `postado: false`.
