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
O `/timer` deixa de usar mocks e passa a ler e gravar no Postgres. Entram quatro tabelas (as de cliente e projeto no mínimo necessário), um timer ativo por vez e o registro gerado ao parar. Toda regra fica em `src/lib/domain/tempo.ts`, com o `db` por parâmetro e a hora (`agora`) também por parâmetro, para testar com horário fixo. Parar é um único comando SQL (CTE), porque não há transação no Neon HTTP.

### Modelo de dados
| Tabela | Coluna | Tipo | Regras |
|---|---|---|---|
| `clientes` (nova) | `id` | uuid | PK, default `gen_random_uuid()` |
| | `nome` | text | not null |
| | `criado_em` | timestamptz | not null, default `now()` |
| `projetos` (nova) | `id` | uuid | PK, default `gen_random_uuid()` |
| | `cliente_id` | uuid | not null, FK → `clientes.id`; índice |
| | `nome` | text | not null |
| | `valor_hora_centavos` | integer | not null, check `>= 0` |
| `timer_ativo` (nova) | `id` | smallint | PK, default 1, check `id = 1` (no máximo um timer rodando) |
| | `projeto_id` | uuid | not null, FK → `projetos.id` |
| | `descricao` | text | null, até 200 caracteres |
| | `inicio` | timestamptz | not null (UTC) |
| `registros` (nova) | `id` | uuid | PK, default `gen_random_uuid()` |
| | `projeto_id` | uuid | not null, FK → `projetos.id`; índice |
| | `descricao` | text | null |
| | `inicio`, `fim` | timestamptz | not null, check `fim > inicio` |
| | `minutos` | integer | not null, check `>= 1` (menos de 1 min nunca é gravado) |
| | `valor_hora_centavos` | integer | not null (valor vigente copiado do projeto ao parar) |
| | `origem` | text | not null, default `timer`, check em (`timer`, `manual`) |
| | `data` | date | not null, dia de `inicio` em `America/Sao_Paulo`; índice |

Migração só aditiva (tabelas novas).

### Regras de negócio
- `iniciarTimer(db, { projetoId, descricao }, agora)` em `src/lib/domain/tempo.ts` — grava o timer ativo com `inicio = agora`; recusa projeto inexistente e timer já rodando (um `INSERT … ON CONFLICT DO NOTHING`); descrição aparada, vazia vira null (AC-10.1)
- `pararTimer(db, agora)` em `src/lib/domain/tempo.ts` — um único SQL: CTE `DELETE FROM timer_ativo RETURNING …` seguida de `INSERT INTO registros … SELECT … WHERE minutos >= 1`. `minutos = floor((agora − inicio) / 60 s)`; copia `valor_hora_centavos` do projeto, `origem = 'timer'` e `data` em São Paulo. Com menos de 1 minuto apaga o timer e não cria registro, devolvendo `descartado` (AC-10.2, AC-10.3)
- `obterTimerAtivo(db)` em `src/lib/domain/tempo.ts` — timer rodando com nome do projeto e do cliente, ou null (AC-10.1)
- `listarProjetosComCliente(db)` em `src/lib/domain/tempo.ts` — projetos ordenados por cliente e nome, com o nome do cliente; lista vazia aciona o convite (AC-10.4)
- `listarRegistrosDoDia(db, agora)` em `src/lib/domain/tempo.ts` — registros cujo `data` é o dia de `agora` em São Paulo, do mais recente ao mais antigo (AC-10.2)

Formato de resultado do domínio: `{ ok: true, … } | { ok: false, erro: string }`, com `erro` já em PT-BR.

### Contratos
- **Leitura:** `listarProjetosComCliente`, `obterTimerAtivo` e `listarRegistrosDoDia` → `src/app/timer/page.tsx`, em server component dentro de `<Suspense>`, repassados a `src/components/timer/*`. A página envia também a hora do servidor (ms) para o cronômetro corrigir a diferença de relógio.
- **Server action** `iniciarTimerAction({ projetoId, descricao })` em `src/app/timer/actions.ts` → `{ ok: true }` · erros: "Escolha um projeto para iniciar.", "Já existe um timer rodando.", "A descrição pode ter até 200 caracteres."
- **Server action** `pararTimerAction()` → `{ ok: true, registro }` ou `{ ok: true, descartado: true }` · erros: "Nenhum timer rodando." A tela mostra o aviso "Registros com menos de 1 minuto são descartados." quando `descartado`.
- As duas actions chamam `getDb()` e `new Date()`, e fazem `revalidatePath("/timer")` no sucesso.

### Troca dos mocks
| Mock do protótipo | Vira |
|---|---|
| `src/lib/mocks/tempo.ts` (clientes e projetos) | `listarProjetosComCliente(db)` |
| `src/lib/mocks/tempo.ts` (registros de hoje) | `listarRegistrosDoDia(db, agora)` |
| `/timer?estado=rodando` | `obterTimerAtivo(db)` |
| `/timer?estado=vazio` | lista de projetos vazia |
| `/timer?estado=carregando` e `?estado=erro` | fallback do `<Suspense>` e `src/app/timer/error.tsx`; o parâmetro `estado` sai |
| tipos `Cliente`, `Projeto`, `Registro` em `src/lib/types/tempo.ts` | passam a ser o formato devolvido pelo domínio; `Registro` ganha `valorHoraCentavos` e `origem` |

### Estados reais
| Estado | Como aparece com dados reais |
|---|---|
| Vazio | `listarProjetosComCliente` devolve `[]`: convite para cadastrar cliente e projeto, sem botão Iniciar |
| Carregando | `Skeleton` do DS como fallback do `<Suspense>` |
| Erro | `src/app/timer/error.tsx` (falha de leitura); `Alert` com a mensagem da action (falha de escrita) |

### Plano de testes
| AC | Teste de aceite (`e2e/10-timer-iniciar-parar.spec.ts`) | Como preparar o "Dado" | Unidade (Vitest) |
|---|---|---|---|
| AC-10.1 | Inicia o timer e vê o cronômetro em 00:00:0x, o projeto e o cliente | Cadastra o cliente Padaria Sol e o projeto Site Institucional pela UI de cadastro | `describe("iniciarTimer")`, `describe("obterTimerAtivo")` |
| AC-10.2 | Inicia, espera 61 s reais e para: registro de 1 min hoje no projeto | Mesmo cadastro. O `page.clock` não alcança o servidor, então o aceite usa a hora real | `describe("pararTimer")` com `agora = inicio + 45 min` → 45 min; `describe("listarRegistrosDoDia")` |
| AC-10.3 | Inicia e para na hora: aviso de descarte e lista de hoje sem registro | Mesmo cadastro | `describe("pararTimer")` com `agora = inicio + 30 s` → descartado, nenhum registro |
| AC-10.4 | Abre `/timer` sem nada cadastrado: vê o convite | Banco zerado, nenhum passo | `describe("listarProjetosComCliente")` com lista vazia |

### Decisões e riscos
- Dependência: esta story precisa de clientes e projetos cadastrados. Aqui só se define o mínimo dessas tabelas; o cadastro é de outra story. Se ela ainda não estiver mergeada quando o dev começar, o dev para e avisa, em vez de inventar a tela de cadastro aqui. O convite do AC-10.4 aponta para a rota de cadastro dessa story.
- Um timer ativo por vez, em linha única (`id = 1`) — o PRD não define contas de usuário (o `prd.md` ainda não está no branch padrão). Se vier autenticação, a chave passa a ser o usuário, em migração aditiva.
- O registro vai para o dia em que o timer começou, em São Paulo — evita partir um registro que atravessa a meia-noite, que é raro.
- Aceite do AC-10.2 espera 61 s reais — como o servidor decide a duração, não há atalho sem acesso ao banco. Os 45 min do critério são provados na unidade, com horário fixo.
- A duração é decidida só no servidor — a tela mostra o cronômetro a partir de `inicio` e da hora do servidor, e nunca envia o tempo.
- Parar sem timer rodando é erro tratado ("Nenhum timer rodando."), por exemplo com duas abas abertas.
- Risco: o protótipo citado (`src/app/timer`, `src/lib/mocks/tempo.ts`) não estava no repo na hora da spec. Só `src/lib/types/tempo.ts` existe. O dev confere o protótipo antes de trocar os mocks.
