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
A rota `/timer` passa a ler clientes, projetos, o timer ativo e os registros de hoje do Postgres (PGlite em dev/teste, Neon em produção). Iniciar e parar viram server actions que chamam funções puras de domínio. Parar é um único comando SQL (CTE) que remove o timer ativo e, se durou 1 minuto ou mais, cria o registro com origem `timer` e o valor/hora vigente. Os mocks de `src/lib/mocks/tempo.ts` saem de cena.

### Modelo de dados
| Tabela | Coluna | Tipo | Regras |
|---|---|---|---|
| `clientes` (existente na prática, mínimo definido aqui caso a story de cadastro ainda não o tenha criado) | `id` | uuid | PK, default `gen_random_uuid()` |
| | `nome` | text | not null |
| `projetos` (existente, mínimo) | `id` | uuid | PK |
| | `nome` | text | not null |
| | `cliente_id` | uuid | not null, FK → `clientes.id` |
| | `valor_hora_centavos` | integer | not null, check `>= 0` |
| `timer_ativo` (nova) | `id` | integer | PK, check `id = 1`: no máximo um timer rodando (produto de uma pessoa só, sem login no MVP) |
| | `projeto_id` | uuid | not null, FK → `projetos.id` |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null (UTC) |
| `registros` (nova) | `id` | uuid | PK |
| | `projeto_id` | uuid | not null, FK → `projetos.id` |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null |
| | `fim` | timestamptz | not null, check `fim > inicio` |
| | `minutos` | integer | not null, check `>= 1` |
| | `valor_hora_centavos` | integer | not null: valor vigente copiado do projeto no momento de parar |
| | `origem` | text | not null, check `origem in ('timer','manual')`; esta story grava só `timer` |

Índice em `registros (inicio)` para a lista de hoje. Tipos em `src/lib/types/tempo.ts` passam a ser derivados do schema (`$inferSelect`).

### Regras de negócio
- `iniciarTimer(db, { projetoId, descricao, agora })` em `src/lib/domain/timer.ts` — insere em `timer_ativo` com `id = 1`; se já há timer rodando, não sobrescreve e devolve erro; projeto inexistente devolve erro (AC-10.1).
- `pararTimer(db, { agora })` em `src/lib/domain/timer.ts` — um único comando SQL: `WITH parado AS (DELETE FROM timer_ativo RETURNING …), novo AS (INSERT INTO registros … SELECT … FROM parado JOIN projetos … WHERE floor(extract(epoch FROM agora - inicio) / 60) >= 1 RETURNING …) SELECT …`. Minutos = duração em segundos dividida por 60, arredondada para baixo. Devolve `{ resultado: 'registrado', registro }`, `{ resultado: 'descartado' }` ou `{ resultado: 'sem-timer' }`. Sem transação, e o DELETE e o INSERT são atômicos (AC-10.2, AC-10.3).
- `obterTimerAtivo(db)` em `src/lib/domain/timer.ts` — timer ativo com projeto e cliente, ou `null` (AC-10.1).
- `listarRegistrosDeHoje(db, { agora })` em `src/lib/domain/timer.ts` — registros cujo `inicio`, convertido para `America/Sao_Paulo`, cai no mesmo dia de `agora` nesse fuso, do mais recente ao mais antigo (AC-10.2).
- `listarProjetosParaTimer(db)` em `src/lib/domain/timer.ts` — projetos com cliente, ordenados por cliente e nome; lista vazia dispara o convite (AC-10.4).

### Contratos
- **Leitura:** `obterTimerAtivo` + `listarProjetosParaTimer` + `listarRegistrosDeHoje` → server components de `src/app/timer/page.tsx`, dentro de `<Suspense>`. O cronômetro é um client component que recebe `inicio` (ISO) e calcula o tempo decorrido no navegador, nunca abaixo de 00:00:00.
- **Server action** `iniciarTimerAction({ projetoId, descricao })` em `src/app/timer/actions.ts` → timer ativo · erros: "Escolha um projeto para iniciar.", "Já existe um timer rodando.", "Projeto não encontrado."
- **Server action** `pararTimerAction()` → `registrado` (mostra o registro na lista) ou `descartado` (Alert: "Registros com menos de 1 minuto são descartados.") · erros: "Não há timer rodando."
- Após cada action, invalidar o cache da rota `/timer` com a API de Cache Components do Next instalado (conferir em `AGENTS.md`/docs do Next antes de usar).
- Descrição: máximo de 200 caracteres, validada na action ("A descrição pode ter até 200 caracteres.").

### Troca dos mocks
| Mock do protótipo | Vira |
|---|---|
| clientes e projetos (com valor/hora) em `src/lib/mocks/tempo.ts` | `listarProjetosParaTimer(db)` |
| timer rodando (`?estado=rodando`) | `obterTimerAtivo(db)` |
| registros de hoje | `listarRegistrosDeHoje(db, { agora })` |
| Iniciar/Parar locais | `iniciarTimerAction` / `pararTimerAction` |
| `?estado=vazio|carregando|erro` | só no protótipo: removidos do `/timer` real; os estados vêm dos dados, do Suspense e do `error.tsx` |

### Estados reais
| Estado | Como aparece com dados reais |
|---|---|
| Vazio | `listarProjetosParaTimer` sem linhas → convite para cadastrar um cliente e um projeto, sem formulário de timer (AC-10.4). Sem registros hoje → texto "Nenhum registro hoje". |
| Carregando | Fallback do `<Suspense>` com `Skeleton` do formulário, do cronômetro e da lista |
| Erro | `src/app/timer/error.tsx` com Alert e botão "Tentar de novo"; erros das actions aparecem em Alert no formulário |

### Plano de testes
| AC | Teste de aceite (`e2e/10-timer-iniciar-parar.spec.ts`) | Como preparar o "Dado" | Unidade (Vitest) |
|---|---|---|---|
| AC-10.1 | `AC-10.1 Inicia o timer num projeto`: escolhe o projeto, toca em Iniciar, vê 00:00:00 correndo, o projeto e o cliente | Cadastrar o cliente Padaria Sol e o projeto Site Institucional pela UI da story de cadastro | `iniciarTimer` grava `timer_ativo`; rejeita segundo timer e projeto inexistente; `obterTimerAtivo` traz projeto e cliente |
| AC-10.2 | `AC-10.2 Para o timer e gera o registro`: inicia, espera pouco mais de 1 min reais, para e vê o registro "1 min" no projeto, na data de hoje | Cadastro pela UI + iniciar pela UI. O servidor usa a hora real, e `page.clock` não o alcança | `pararTimer` com `agora = inicio + 45 min` gera registro de 45 min, `origem = timer`, valor/hora copiado; `listarRegistrosDeHoje` respeita o dia em `America/Sao_Paulo` (23h30 local de ontem fica fora) |
| AC-10.3 | `AC-10.3 Descarta registro com menos de 1 minuto`: inicia, para na hora, vê o Alert de descarte e a lista de hoje sem registro novo | Cadastro pela UI + iniciar pela UI | `pararTimer` com 30 s devolve `descartado`, não cria registro e remove o timer; 59 s descarta e 60 s registra |
| AC-10.4 | `AC-10.4 Sem projetos cadastrados`: abre `/timer` num banco zerado e vê o convite para cadastrar | Nenhuma: o banco zerado já é o "Dado" | `listarProjetosParaTimer` devolve lista vazia sem dados |

### Decisões e riscos
- Um único timer ativo, via `timer_ativo` com `id = 1` — o PRD não existe ainda no branch padrão e o produto é de uma pessoa só; se vier multiusuário, a PK vira `usuario_id`.
- Parar em um único comando SQL (CTE) — o Neon via HTTP não tem `db.transaction()`.
- Minutos arredondados para baixo — 59 s é descartado e 60 s vira 1 min, coerente com "menos de 1 minuto".
- Registro de hoje pelo `inicio` em `America/Sao_Paulo` — registros que cruzam a meia-noite ficam no dia em que começaram.
- Valor/hora copiado para o registro ao parar — mudar o valor do projeto depois não reescreve o histórico.
- AC-10.2 no E2E usa 1 min reais, não 45 min — o relógio do Playwright não chega ao servidor; os 45 min ficam no teste de unidade com horário fixo. O teste precisa de timeout maior (~90 s).
- **Risco: dependência de cadastro.** Não há outra spec em `docs/specs` e a spec deste story não define cadastro de cliente/projeto. Os testes de aceite preparam o "Dado" pela UI de cadastro, que precisa estar mergeada antes do `/esteira:dev 10`. Se não estiver, o dev para e avisa em vez de criar acesso direto ao banco nos testes. As tabelas `clientes` e `projetos` acima são o mínimo e devem ser reconciliadas com a story de cadastro.
- Faltam `AGENTS.md`, `docs/product/prd.md`, as rotas e os mocks do protótipo no repo local; o desenho se baseia na spec e em `src/lib/types/tempo.ts`. Reconferir quando o PRD e o protótipo estiverem no branch padrão.
