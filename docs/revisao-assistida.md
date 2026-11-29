# Revisão assistida nos gates

**Decisão:** o merge de cada gate continua sendo da pessoa. A esteira passa a entregar, em cada PR de gate, o que facilita essa decisão:

1. **Verificação determinística:** um script confere o que dá para conferir por máquina no checklist da etapa (`templates/gates/<etapa>.md`). O resultado aparece no PR.
2. **Parecer da IA:** uma sessão sem contexto de quem escreveu percorre o checklist com evidência. Ela não refaz o que o script já conferiu: julga o que ele não alcança e separa **o que só a pessoa decide**.
3. **A decisão:** a pessoa lê o parecer, olha o que ele aponta e mergeia ou pede ajuste.

A primeira versão deste desenho previa **gates que se aprovam sozinhos**: auto-merge com CI verde e revisão automática aprovada. O Alexandre corrigiu o rumo: quer revisar as etapas na mão e contar com o julgamento da IA para decidir mais rápido. O auto-merge saiu da proposta. O que sobrou dele está em [Fora desta proposta](#fora-desta-proposta).

**Atualização (2026-11-29, piloto v8):** o Alexandre decidiu tirar o review manual do PR de código e deixar a IA seguir nessa etapa. O merge automático voltou **só para o gate de código**, opcional: com a variável `ESTEIRA_AUTOMERGE=dev`, o piloto mergeia o PR da story quando o review não aponta bloqueio e o CI está verde. A spec e as outras etapas continuam com o merge humano. Detalhes em [Merge automático do PR de código](#merge-automático-do-pr-de-código).

**Atualização (piloto v9):** a spec também roda no piloto, depois do merge do protótipo, e o parecer do gate de spec sai no mesmo job. O merge do PR da spec continua da pessoa: o piloto não tem passo de merge na etapa `spec`, nem com `ESTEIRA_AUTOMERGE=dev`. As escolhas que a spec fez sem consulta levam a marca `(escolha do piloto)`, e o parecer lista todas em "O que só você decide". `ESTEIRA_PILOTO_SPEC=manual` desliga.

## O formato do parecer

Vale para todas as etapas. O checklist da etapa é a fonte única: o que o revisor humano já lia é o que o parecer percorre.

| Bloco | O que traz |
|---|---|
| Item × parecer × evidência | Um ✅, ⚠️ ou ❌ por item do checklist, com o trecho ou o arquivo e a linha. Item que o script confere: só cita o resultado |
| O que só você decide | No máximo 3: escolhas de produto ou trade-offs que mudam o que a pessoa vai ver ou pagar, cada um com uma pergunta e uma recomendação |
| Recomendação | "mergear" ou "ajustar antes", com a lista. **Nunca "aprovado"**: a decisão é da pessoa |

## Por etapa

**Máquina** é o que um script confere sempre do mesmo jeito. **Parecer** é o que a IA julga com evidência. **Fica com você** é a decisão que nenhum dos dois toma.

| Etapa | Máquina (✅ já existe · 🔨 a construir) | Parecer da IA | Fica com você |
|---|---|---|---|
| setup | ✅ CI do produto verde (lint, tipos, build); README e `docs/` preservados (`setup.mjs`) | Não precisa: é configuração | Olhar o CI |
| discovery | 🔨 `discovery-check`: seções do template preenchidas, sem placeholder, **toda alternativa com fonte** (o critério do eval `discovery-ideia`), ideia original guardada sem as instruções da sessão | As premissas são verificáveis? Falta um concorrente óbvio? O nome colide com algo? | A aposta: problema, público e nome. É o seu produto |
| PRD | 🔨 `prd-check`: toda capacidade `CAP-n` com métrica, toda premissa do discovery tratada ou descartada | As capacidades resolvem o problema do discovery? Algo do escopo é caro demais para o que entrega? | Escopo e o que fica de fora |
| backlog | ✅ `backlog.mjs` já valida o plano (CAP, slugs, Gherkin, tipos, títulos duplicados). 🔨 Toda `CAP-n` com épico (o grader `um-epico-por-cap`), toda story com caminho feliz, erro e vazio | As stories estão finas? A primeira é o esqueleto que anda? | A ordem das issues, que é a prioridade |
| design system | ✅ `contrast.mjs` (todos os pares AA), regra `esteira-ds`, build, `capturas.mjs` (HTTP e console), README sem placeholder. 🔨 Os itens do G1–G17 que dá para ver no código (fonte padrão sem motivo, roxo ou índigo sem motivo) | As capturas contra o G1–G17: a identidade é própria ou genérica? Hoje só a autocrítica de quem fez olha isso | O gosto: a identidade visual é sua |
| protótipo | ✅ Regra `esteira-ds`, build, `capturas.mjs`. 🔨 `prototipo-check`: toda AC no mapa "AC → onde ver", com uma rota e um estado que respondem 200 sem erro de console | Cada AC aparece na tela como o Gherkin descreve? O G1–G17 nas capturas de cada estado | Abrir o preview e usar: é aqui que você sente o produto |
| **spec** | ✅ **`spec-check.mjs` (passo 1, abaixo)** | ✅ **`/esteira:review <PR>` (passo 1)**: coerência com as outras specs, contradição com os ACs, cobertura da troca dos mocks, decisões justificadas | As escolhas de produto que a spec fez (arredondar, descartar, limitar) |
| dev + testes | ✅ CI: lint, tipos, unidade, build, Playwright, rastreabilidade (`npm run trace`). PR #17: camadas (`esteira-arch`) e migrações | ✅ O `/esteira:review` já existe e já é o parecer (Bloqueia, Importante, Menor). 🔨 Falta o bloco "O que só você decide" e ligar o "Conferido e ok" ao checklist `templates/gates/dev.md` | Usar o preview. Os achados Importantes: corrigir agora ou virar issue |
| review | — | É o parecer da etapa de dev | O merge do PR da story |
| deploy | ✅ `deploy-status.mjs` (o status "Vercel" pelo SHA, produção), `release-check.mjs` (squash com o título do PR) | Pouco a julgar: é configuração | Contas, OAuth e variáveis da Vercel e do Neon pedem login no navegador. **E o merge na `main` vai para produção** |
| release | ✅ release-please gera o changelog a partir dos títulos dos PRs | O changelog bate com as stories mergeadas? Entrou algo inesperado? | Quando lançar a versão |
| retro | ✅ Cada correção vem com uma prova (teste ou grader que falharia antes) | Já é a IA que propõe | Sempre o merge: a retro muda a própria esteira a partir de um diário público |

### Por que nenhuma etapa fica sem a pessoa

- **Discovery, PRD, DS e protótipo** pedem gosto e intenção, que nenhum script verifica. O parecer encurta a leitura, mas a decisão de produto é de quem é dono do produto.
- **Spec e backlog** são as etapas em que a máquina mais ajuda. O que sobra para a pessoa são poucas decisões de produto escondidas na técnica, e o parecer as destaca.
- **Dev** já tem CI, rastreabilidade e review. O merge dele publica em produção (a Vercel promove a `main`), então é o gate de maior impacto.
- **Release e retro** são raros e baratos de ler. A retro mexe na própria esteira a partir de um diário que qualquer pessoa vê.

## Passos

| Passo | O que entra | Custo |
|---|---|---|
| **1 (este PR)** | `scripts/spec-check.mjs`. O gate de spec põe a verificação no corpo do PR e, numa revisão de um PR já aberto, num comentário. A skill de spec roda a verificação antes de abrir o gate e corrige o que reprovar. O `/esteira:review` reconhece o PR de spec (`<!-- esteira:gate stage=spec -->`) e publica o parecer como comentário | Zero na verificação; o parecer é sob demanda, numa sessão nova |
| 2 | Parecer automático: o workflow `esteira-parecer` no produto roda `/esteira:review <PR>` com o `claude-code-action` quando abre ou muda um PR com marcador de gate. **Desligado por padrão**, ligado por etapa numa variável do repositório (`ESTEIRA_PARECER=spec`). Usa o `github.token` para comentar, sem o token pessoal | Por PR, como um review: US$ 0,97 a 1,07 nas medições do log |
| 3 | Verificadores das outras etapas, na ordem do que mais poupa leitura: `prototipo-check`, a cobertura do backlog, `discovery-check`, `prd-check` | Zero |
| 4 | Parecer em todas as etapas, no formato acima; o review de dev ganha o bloco "O que só você decide" | Como o passo 2 |

## Travas mantidas

- `main` com PR obrigatório e sem bypass (`piloto-check.mjs`).
- Nada de check sintético: o resultado do `spec-check` vai no texto do PR, não como status. Quando virar check (passo 2 ou depois), só um workflow que rodou a verificação escreve o resultado.
- O token pessoal (`ESTEIRA_PILOTO_TOKEN`) só nos passos que precisam dele. O parecer não precisa: comentar num PR é com o `github.token`.
- O piloto continua sem mergear e sem aprovar. Um teste (`spec-check.test.mjs`) impede que as skills de spec, review, dev, testes e piloto liberem `gh pr merge`, `--approve` ou `gh api`.

## Riscos

- **Viés de automação.** Com um parecer cheio de ✅, a tendência é carimbar. Por isso o parecer sempre separa "o que só você decide" e nunca diz "aprovado".
- **O parecer pode errar com confiança.** A evidência obrigatória (trecho, arquivo e linha) é o que deixa conferir em segundos. Parecer sem evidência é defeito da skill e vai para o diário.
- **Falso ❌ do script.** Um item reprovado não bloqueia nada: aparece no PR e a pessoa decide. A skill de spec explica no resumo quando a reprovação é uma escolha.
- **A conferir:** a regra "PR obrigatório com 0 aprovações" impede o push direto, mas talvez não impeça quem tem o token de **mergear** um PR pela API. Se impedir, o gate humano hoje é garantido por instrução, não por máquina. Vale confirmar antes de ligar o passo 2.

## Merge automático do PR de código

| Trava | Onde |
|---|---|
| Desligado por padrão; liga com a variável do repo `ESTEIRA_AUTOMERGE=dev` | `esteira-piloto.yml` v8 (`if` do passo de merge) |
| O modelo nunca recebe `gh pr merge`: o merge é um passo de shell que só lê o veredito e o CI | `ensure.test.mjs` ("piloto v8"), `spec-check.test.mjs` (skills) |
| Veredito de máquina: o review termina com `<!-- esteira:review sha=<commit> bloqueia=<sim|nao> -->`. Só vale o review publicado **naquele job** (depois do início do passo de review) e para o commit atual | Passo de merge (`submittedAt >= início`, marcador com o `headRefOid`) |
| CI do commit verde, conferido de novo pelo passo; `--match-head-commit` impede mergear um commit que chegou depois do review | Passo de merge |
| Label `esteira:segurar` segura o PR; PR em rascunho não é mergeado | Passo de merge |
| Merge com o `ESTEIRA_PILOTO_TOKEN`: pelo `GITHUB_TOKEN`, o merge não dispararia o `esteira-gates`, o CI da `main` nem o release-please | `piloto-check` (`merge-automatico-token`) |
| Exigir o CI no ruleset da `main` seria a segunda trava, mas travaria o Release PR (aberto pelo `GITHUB_TOKEN`, sem CI). Fica opcional e só informado | `piloto-check` (`ci-obrigatorio`, informativo) |

**Riscos aceitos:** o merge do PR da story publica em produção sem uma pessoa olhar o preview. O review é do mesmo modelo que escreveu o código (o contexto é independente, a família do modelo não), e o código revisado pode tentar influenciar o review (injeção de prompt no diff). O CI, a rastreabilidade, as camadas e as migrações só aditivas são as travas que não dependem do julgamento do modelo. O rollback é o Instant Rollback da Vercel (`/esteira:deploy`).

## Fora desta proposta

- **Auto-merge dos gates de documento** (o desenho inicial: discovery, PRD, backlog, spec…), descartado pelo pedido do Alexandre. O do PR de código voltou no piloto v8 (acima). Se o dos documentos um dia voltar: o check precisa rodar o verificador do branch padrão (não o do PR), ser exigido pelo ruleset com a origem fixada no GitHub Actions, e o auto-merge precisa ser ligado com o token da pessoa, porque um merge feito pelo `GITHUB_TOKEN` não dispara o `esteira-gates`.
- **Evals:** o PR #19 traz `scripts/autonomia.test.mjs`, que impede critério de eval que dependa de uma pessoa. É complementar: lá é a nota do eval, aqui é a decisão de merge.
