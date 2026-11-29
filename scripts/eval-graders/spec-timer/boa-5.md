---
issue: 10
epic: 2
slug: timer-iniciar-parar
status: spec
---

# #10 — Iniciar e parar o timer

> Épico: #2 Registro de tempo com timer · Gerado por `/esteira:backlog`. Cada etapa seguinte preenche a sua seção.

## Produto

### User story

**Como** freela PJ multi-cliente, **quero** iniciar e parar um timer num projeto, com uma descrição opcional, **para** minhas horas fiquem registradas sem depender da memória.

### Contexto

Segunda fatia do esqueleto que anda. Registros com menos de 1 minuto são descartados. O registro guarda a origem timer e o valor/hora vigente. Iniciar ou parar responde em até 1 s; uso com uma mão em tela de 360 px.

### Critérios de aceite

<!-- Cada critério tem um ID estável AC-<issue>.<n>. Os testes E2E referenciam esse ID no título. Não renumere. -->

#### AC-10.1 — Inicia o timer num projeto

```gherkin
Cenário: Inicia o timer num projeto
  Dado que tenho o projeto Site Institucional do cliente Padaria Sol
  Quando inicio o timer nesse projeto
  Então vejo o tempo correndo a partir de 00:00:00
  E vejo o projeto e o cliente do timer
```

#### AC-10.2 — Para o timer e gera o registro

```gherkin
Cenário: Para o timer e gera o registro
  Dado que o timer está rodando há 45 minutos no projeto Site Institucional
  Quando paro o timer
  Então vejo um registro de 45 min no projeto Site Institucional na data de hoje
```

#### AC-10.3 — Descarta registro com menos de 1 minuto

```gherkin
Cenário: Descarta registro com menos de 1 minuto
  Dado que iniciei o timer há 30 segundos
  Quando paro o timer
  Então nenhum registro é criado
  E vejo um aviso de que registros com menos de 1 minuto são descartados
```

#### AC-10.4 — Sem projetos cadastrados

```gherkin
Cenário: Sem projetos cadastrados
  Dado que ainda não tenho nenhum projeto
  Quando tento iniciar o timer
  Então vejo um convite para cadastrar um cliente e um projeto
```

### Fora de escopo

- Pausar e retomar o mesmo registro
- Lançar horas de dias passados

## Design

### Rotas
- `/timer` — escolha do projeto, descrição opcional, Iniciar/Parar, cronômetro e lista de registros de hoje.

### Como ver cada critério
| AC | Onde | Como |
|---|---|---|
| AC-10.1 | `/timer` | Escolha o projeto e toque em Iniciar |
| AC-10.2 | `/timer?estado=rodando` | Toque em Parar: aparece o registro de 45 min |
| AC-10.3 | `/timer` | Inicie e pare antes de 1 minuto: aviso de descarte |
| AC-10.4 | `/timer?estado=vazio` | Sem projetos: convite para cadastrar |

### Estados
| Estado | URL |
|---|---|
| Vazio | `/timer?estado=vazio` |
| Carregando | `/timer?estado=carregando` |
| Erro | `/timer?estado=erro` |

### Componentes do DS
Card, Button, Select, Input, Label, Badge, Table, Alert, Skeleton. Novos: nenhum.

### Mocks
`src/lib/mocks/tempo.ts` — clientes, projetos (com valor/hora) e registros de hoje. O /esteira:dev troca por dados reais.

## Técnica

### Visão geral
Hoje `/timer` roda com mocks. Para existir de verdade, entram o schema Drizzle (clientes, projetos, timer ativo, registros), as regras de iniciar/parar em `src/lib/domain/timer.ts` e duas server actions em `src/app/timer/actions.ts`. A página `/timer` passa a ler do banco em server components dentro de `<Suspense>`. Parar é um único comando SQL (sem transação): apaga o timer ativo e cria o registro, ou descarta se tiver menos de 1 minuto.

### Modelo de dados
| Tabela | Coluna | Tipo | Regras |
|---|---|---|---|
| `clientes` (nova, mínimo) | `id` | uuid | PK, `defaultRandom()` |
| | `nome` | text | not null |
| `projetos` (nova, mínimo) | `id` | uuid | PK |
| | `cliente_id` | uuid | FK → `clientes.id`, not null, índice |
| | `nome` | text | not null |
| | `valor_hora_centavos` | integer | not null, check `>= 0` |
| `timer_ativo` (nova) | `id` | integer | PK, check `id = 1`: no máximo um timer rodando (uso individual) |
| | `projeto_id` | uuid | FK → `projetos.id`, not null |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null (UTC) |
| `registros` (nova) | `id` | uuid | PK |
| | `projeto_id` | uuid | FK → `projetos.id`, not null, índice |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null |
| | `fim` | timestamptz | not null, check `fim > inicio` |
| | `minutos` | integer | not null, check `>= 1` |
| | `origem` | text | not null, check `in ('timer','manual')`; esta story grava `timer` |
| | `valor_hora_centavos` | integer | not null: cópia do valor/hora do projeto no momento de parar |
| | índice | | `(fim)` para a lista de hoje |

### Regras de negócio
- `iniciarTimer(db, { projetoId, descricao }, agora)` em `src/lib/domain/timer.ts` — `INSERT … ON CONFLICT (id) DO NOTHING` em `timer_ativo` com `id = 1`; projeto inexistente ou timer já rodando devolve erro (AC-10.1).
- `obterTimerAtivo(db)` em `src/lib/domain/timer.ts` — devolve projeto, cliente, descrição e `inicio`; a tela calcula o cronômetro a partir de `inicio`, começando em 00:00:00 (AC-10.1).
- `pararTimer(db, agora)` em `src/lib/domain/timer.ts` — **um único comando SQL**: CTE `DELETE FROM timer_ativo RETURNING` → cálculo de `minutos = floor(segundos / 60)` → `INSERT INTO registros … WHERE minutos >= 1` com `origem = 'timer'` e o `valor_hora_centavos` vigente do projeto; o `SELECT` final devolve quantos timers foram parados e quantos registros criados (AC-10.2, AC-10.3).
- Descarte: `minutos < 1` apaga o timer, não cria registro e devolve `{ descartado: true }` (AC-10.3).
- `listarRegistrosDeHoje(db, agora)` em `src/lib/domain/timer.ts` — registros cujo `fim` cai no dia de `agora` em `America/Sao_Paulo` (limites calculados em UTC), mais recentes primeiro (AC-10.2).
- `listarProjetosParaTimer(db)` em `src/lib/domain/timer.ts` — projetos com cliente, ordenados por cliente e nome; lista vazia aciona o convite (AC-10.4).

### Contratos
- **Leitura:** `listarProjetosParaTimer`, `obterTimerAtivo`, `listarRegistrosDeHoje` → server components de `src/app/timer/page.tsx`, cada um em `<Suspense>`.
- **Server action** `iniciarTimer(input: { projetoId, descricao? })` → `{ ok: true }` · erros: "Escolha um projeto para iniciar o timer.", "Já existe um timer rodando. Pare-o antes de iniciar outro."
- **Server action** `pararTimer()` → `{ ok: true, minutos }` ou `{ ok: true, descartado: true }` · erros: "Não há timer rodando." Aviso de descarte: "Registros com menos de 1 minuto são descartados."
- Ambas validam a entrada no servidor (zod ou equivalente) e chamam `revalidatePath('/timer')`.
- A hora vem de `src/lib/clock.ts` (`agora()`): hora real; só em dev/teste, com `ESTEIRA_E2E_RELOGIO=1`, respeita o header `x-esteira-agora`.

### Troca dos mocks
| Mock do protótipo | Vira |
|---|---|
| `clientes` e `projetos` de `src/lib/mocks/tempo.ts` | `listarProjetosParaTimer(db)` |
| timer em andamento (`?estado=rodando`) | `obterTimerAtivo(db)` |
| registros de hoje | `listarRegistrosDeHoje(db, agora())` |
| Iniciar/Parar com estado local | server actions `iniciarTimer` e `pararTimer` |
| `?estado=vazio`, `carregando`, `erro` | estados reais (tabela abaixo); o parâmetro `estado` sai da rota |

### Estados reais
| Estado | Como aparece com dados reais |
|---|---|
| Vazio | `listarProjetosParaTimer` sem linhas: convite para cadastrar cliente e projeto. Sem registros hoje: texto de lista vazia. |
| Carregando | Fallback do `<Suspense>` com `Skeleton` do cronômetro e da lista. |
| Erro | `src/app/timer/error.tsx` para falha de leitura; nas actions, `Alert` com a mensagem de erro em PT-BR. |

### Plano de testes
| AC | Teste de aceite (`e2e/10-timer-iniciar-parar.spec.ts`) | Como preparar o "Dado" | Unidade (Vitest) |
|---|---|---|---|
| AC-10.1 | `AC-10.1 Inicia o timer num projeto`: inicia, vê 00:00:00, projeto e cliente | Cadastra Padaria Sol e Site Institucional pela UI de cadastro | `iniciarTimer` grava o timer; segundo início é recusado; `obterTimerAtivo` devolve projeto e cliente |
| AC-10.2 | `AC-10.2 Para o timer e gera o registro`: vê registro de 45 min na lista de hoje | Cadastro pela UI; início com header `x-esteira-agora` = agora − 45 min e parada com agora (`page.setExtraHTTPHeaders`) | `pararTimer` com horário fixo: 45 min, `origem = 'timer'`, valor/hora copiado; `listarRegistrosDeHoje` respeita a virada do dia em São Paulo |
| AC-10.3 | `AC-10.3 Descarta registro com menos de 1 minuto`: sem registro e com o aviso | Mesmo preparo; início com header agora − 30 s, parada com agora | `pararTimer` com 30 s e 59 s: descartado, timer removido; com 60 s: cria 1 min |
| AC-10.4 | `AC-10.4 Sem projetos cadastrados`: convite para cadastrar | Banco zerado, sem preparo | `listarProjetosParaTimer` vazio |

### Decisões e riscos
- **Pré-requisito:** `clientes` e `projetos` estão definidos no mínimo aqui porque nenhuma outra spec existe no repo. Se a story de cadastro definir o schema antes, o `/esteira:dev` reaproveita o dela e não duplica as tabelas.
- **Preparo do "Dado" sem acesso ao banco:** o teste cadastra cliente e projeto pela UI da story de cadastro. Se essa UI ainda não existir quando o dev começar, a story fica bloqueada por ela; não crie atalho no banco.
- **Relógio do servidor:** `page.clock` não alcança o servidor, e esperar 45 min é inviável. O header `x-esteira-agora` só vale com `ESTEIRA_E2E_RELOGIO=1`, que nunca é definido em preview ou produção. O risco é esse caminho vazar para produção; a unidade do `clock.ts` testa que, sem a variável, o header é ignorado.
- **Um timer por vez:** `timer_ativo` tem linha única (`id = 1`), o que impõe a regra no banco e supõe uso individual. Com multiusuário, a chave passa a ser o usuário.
- **Minutos truncados:** `floor(segundos / 60)`, então 59 s descarta e 119 s vira 1 min. O PRD (`docs/product/prd.md`) não existe no repo; confirme a regra de arredondamento na revisão.
- **Cronômetro:** a tela conta com o relógio do navegador a partir do `inicio` vindo do servidor; o valor oficial é sempre o calculado no servidor ao parar.
- **Dinheiro e datas:** valor/hora em centavos; datas em UTC, exibidas em `America/Sao_Paulo`.
