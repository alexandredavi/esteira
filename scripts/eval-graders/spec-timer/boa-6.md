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
Hoje `/timer` roda só com mocks. Esta story cria as tabelas de clientes, projetos, registros e do timer ativo, as regras de iniciar e parar o timer em `src/lib/domain/tempo.ts` e duas server actions. O cronômetro conta no navegador a partir do `inicio` gravado no servidor, então sobrevive a recarregar a página. Cadastro de clientes e projetos é de outra story: aqui entra só o mínimo dessas tabelas.

### Modelo de dados
| Tabela | Coluna | Tipo | Regras |
|---|---|---|---|
| `clientes` (nova) | `id` | uuid | PK, default aleatório |
| | `nome` | text | not null |
| `projetos` (nova) | `id` | uuid | PK |
| | `cliente_id` | uuid | not null, FK `clientes.id`; índice |
| | `nome` | text | not null |
| | `valor_hora_centavos` | integer | not null, check >= 0 |
| `registros` (nova) | `id` | uuid | PK |
| | `projeto_id` | uuid | not null, FK `projetos.id`; índice (`projeto_id`, `inicio`) |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null, UTC |
| | `fim` | timestamptz | not null, check `fim > inicio` |
| | `minutos` | integer | not null, check >= 1 |
| | `origem` | text | not null, check em (`timer`, `manual`); aqui sempre `timer` |
| | `valor_hora_centavos` | integer | not null; cópia do valor vigente do projeto ao parar |
| `timer_ativo` (nova) | `id` | integer | PK, check `id = 1` (garante no máximo um timer) |
| | `projeto_id` | uuid | not null, FK `projetos.id` |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null, UTC |

### Regras de negócio
- `iniciarTimer(db, { projetoId, descricao }, agora)` em `src/lib/domain/tempo.ts` — grava `timer_ativo` com `inicio = agora`; um único `INSERT … ON CONFLICT DO NOTHING`, e se já houver timer rodando devolve o existente, sem criar outro (AC-10.1)
- `obterTimerAtivo(db)` em `src/lib/domain/tempo.ts` — devolve o timer com projeto e cliente, ou nulo (AC-10.1)
- `pararTimer(db, agora)` em `src/lib/domain/tempo.ts` — um único comando SQL (CTE): `DELETE FROM timer_ativo RETURNING …`, depois `INSERT INTO registros … WHERE` duração >= 60 s, com `minutos = floor(segundos / 60)`, `origem = 'timer'` e `valor_hora_centavos` copiado do projeto. Devolve `{ registro }` ou `{ descartado: true }` (AC-10.2, AC-10.3)
- `listarRegistrosDeHoje(db, agora)` em `src/lib/domain/tempo.ts` — registros cujo `inicio` cai no dia corrente em `America/Sao_Paulo`, do mais recente ao mais antigo (AC-10.2)
- `listarProjetos(db)` em `src/lib/domain/tempo.ts` — projetos com o nome do cliente, ordenados por cliente e projeto; lista vazia mostra o convite (AC-10.4)

### Contratos
- **Leitura:** `listarProjetos`, `obterTimerAtivo` e `listarRegistrosDeHoje` → server components de `src/app/timer/page.tsx`, dentro de `<Suspense>`
- **Server action** `iniciarTimerAction({ projetoId, descricao? })` em `src/app/timer/actions.ts` → timer ativo · erros: "Escolha um projeto para iniciar.", "Esse projeto não existe mais."
- **Server action** `pararTimerAction()` → `{ registro }` ou `{ descartado: true }` · erros: "Não há timer rodando.". Com descarte, a tela mostra o aviso "Registros com menos de 1 minuto são descartados."

### Troca dos mocks
| Mock do protótipo | Vira |
|---|---|
| `clientes` e `projetos` de `src/lib/mocks/tempo.ts` | `listarProjetos(db)` (tabelas `clientes` e `projetos`) |
| registros de hoje | `listarRegistrosDeHoje(db, agora)` |
| `?estado=rodando` | `obterTimerAtivo(db)`; o estado real vem do banco |
| `?estado=vazio`, `?estado=carregando`, `?estado=erro` | removidos; viram os estados reais abaixo |
| Iniciar/Parar locais | `iniciarTimerAction` e `pararTimerAction` |

### Estados reais
| Estado | Como aparece com dados reais |
|---|---|
| Vazio | `listarProjetos` devolve lista vazia: convite para cadastrar um cliente e um projeto, sem o botão Iniciar. Sem registros hoje: texto de lista vazia |
| Carregando | Fallback do `<Suspense>` com `Skeleton` do cronômetro e da lista |
| Erro | `src/app/timer/error.tsx`; falha de action aparece num `Alert` com a mensagem em PT-BR |

### Plano de testes
| AC | Teste de aceite (`e2e/10-timer-iniciar-parar.spec.ts`) | Como preparar o "Dado" | Unidade (Vitest) |
|---|---|---|---|
| AC-10.1 | `AC-10.1 — Inicia o timer num projeto` | Pela UI: o projeto Site Institucional do cliente Padaria Sol precisa existir. Como o cadastro é de outra story, o teste usa o seed do banco de teste, carregado pelo setup do Playwright (não por acesso direto no teste) | `iniciarTimer` grava o início e um segundo início não cria outro timer |
| AC-10.2 | `AC-10.2 — Para o timer e gera o registro`: inicia, espera 61 s reais, para e vê o registro de 1 min hoje | Pela UI, com hora real: o servidor calcula o tempo e o `page.clock` não o alcança | `pararTimer` com `agora` fixo 45 min depois do início gera registro de 45 min, `origem = 'timer'` e valor/hora copiado |
| AC-10.3 | `AC-10.3 — Descarta registro com menos de 1 minuto`: inicia, para logo, vê o aviso e a lista sem registro | Pela UI, com hora real | `pararTimer` com 30 s devolve `descartado` e não insere; com 59 s descarta; com 60 s grava 1 min |
| AC-10.4 | `AC-10.4 — Sem projetos cadastrados`: abre `/timer` e vê o convite | Banco zerado antes do teste e sem seed | `listarProjetos` devolve vazio sem dados |

### Decisões e riscos
- Sem usuário/autenticação nesta story — o produto é de uso individual e o PRD ainda não define conta. `timer_ativo` com `id = 1` garante um timer só; se vier multiusuário, ganha `usuario_id` numa migração.
- Parar é um único SQL com CTE (sem transação, pois o Neon via HTTP não a tem) — assim o timer some e o registro nasce juntos, e parar duas vezes não duplica registro.
- `valor_hora_centavos` é copiado para o registro — mudanças futuras no valor do projeto não reescrevem o histórico.
- AC-10.2 não consegue reproduzir "rodando há 45 minutos" no teste de aceite (relógio do servidor): o E2E confere o fluxo com 1 min real, e os 45 min ficam no teste de unidade com horário fixo.
- O seed do projeto Site Institucional existe só no banco de teste, até a story de cadastro de projetos entregar a preparação pela UI; nessa hora o teste passa a cadastrar pela UI.
- Risco: o PRD (`docs/product/prd.md`) ainda não está no branch padrão e não foi lido; as regras vêm só da spec e do discovery.
- Risco: o protótipo (`src/app/timer`, `src/lib/mocks/tempo.ts`) e o `AGENTS.md` não estavam no repo local; só os tipos de `src/lib/types/tempo.ts` foram usados, e a tela real deve seguir a seção Design.

