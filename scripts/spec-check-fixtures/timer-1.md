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

Hoje `/timer` roda só com mocks. Para existir de verdade, entram o banco (Drizzle + Postgres) com as tabelas mínimas de clientes e projetos, o timer ativo e os registros; as regras de iniciar e parar em `src/lib/domain/timer.ts`; duas server actions em `src/app/timer/actions.ts`; e a leitura da página `/timer` por server components em `<Suspense>`. Só existe um timer ativo por vez. Parar é um único comando SQL (sem transação).

### Modelo de dados
| Tabela | Coluna | Tipo | Regras |
|---|---|---|---|
| `clientes` (nova, mínimo; o cadastro completo é de outra story) | `id` | uuid | PK, default `gen_random_uuid()` |
| | `nome` | text | not null |
| `projetos` (nova, mínimo; o cadastro completo é de outra story) | `id` | uuid | PK |
| | `cliente_id` | uuid | not null, FK → `clientes.id`, índice |
| | `nome` | text | not null |
| | `valor_hora_centavos` | integer | not null, check `>= 0` (centavos) |
| `timer_ativo` (nova) | `id` | smallint | PK, check `id = 1` (garante no máximo um timer ativo) |
| | `projeto_id` | uuid | not null, FK → `projetos.id` |
| | `descricao` | text | null, máx. 200 caracteres (check) |
| | `inicio` | timestamptz | not null, UTC |
| `registros` (nova) | `id` | uuid | PK |
| | `projeto_id` | uuid | not null, FK → `projetos.id`, índice composto `(inicio)` |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null |
| | `fim` | timestamptz | not null, check `fim > inicio` |
| | `minutos` | integer | not null, check `>= 1` (garante que nada com menos de 1 min é gravado) |
| | `origem` | text | not null, check `in ('timer','manual')`; esta story grava só `timer` |
| | `valor_hora_centavos` | integer | not null, cópia do valor vigente do projeto no momento de parar |

### Regras de negócio
- `iniciarTimer(db, { projetoId, descricao }, agora)` em `src/lib/domain/timer.ts` — insere em `timer_ativo` com `inicio = agora`; projeto inexistente ou já existe timer ativo vira erro de domínio (sem sobrescrever) (AC-10.1)
- `obterTimerAtivo(db)` em `src/lib/domain/timer.ts` — devolve projeto, cliente, descrição e `inicio` do timer ativo, ou `null`; o cronômetro do navegador conta a partir de `inicio` e começa em 00:00:00 (AC-10.1)
- `pararTimer(db, agora)` em `src/lib/domain/timer.ts` — um único comando SQL: CTE `DELETE FROM timer_ativo RETURNING …` seguida de `INSERT INTO registros … SELECT … WHERE minutos >= 1`, com `minutos = floor((agora - inicio) / 60 s)`, `origem = 'timer'` e `valor_hora_centavos` copiado do projeto. Devolve `{ registro }` ou `{ descartado: true }` (o timer é apagado nos dois casos) (AC-10.2, AC-10.3)
- `listarRegistrosDeHoje(db, agora)` em `src/lib/domain/timer.ts` — registros cujo `inicio` cai no dia de `agora` em `America/Sao_Paulo` (limites calculados em UTC), do mais recente ao mais antigo (AC-10.2)
- `listarProjetosParaTimer(db)` em `src/lib/domain/timer.ts` — projetos com o nome do cliente, em ordem alfabética; lista vazia aciona o convite (AC-10.4)

### Contratos
- **Leitura:** `obterTimerAtivo`, `listarProjetosParaTimer` e `listarRegistrosDeHoje` → server components de `src/app/timer/page.tsx`, cada um dentro de `<Suspense>`. Sem projetos, a página mostra o convite para cadastrar cliente e projeto (AC-10.4).
- **Server action** `iniciarTimerAction({ projetoId, descricao? })` → `{ ok: true }` e revalida `/timer` · erros: "Escolha um projeto para iniciar.", "Já existe um timer rodando. Pare o atual antes de iniciar outro.", "Não encontramos esse projeto."
- **Server action** `pararTimerAction()` → `{ registro }` ou `{ descartado: true }` e revalida `/timer`; no descarte a tela mostra o aviso "Registros com menos de 1 minuto são descartados." · erros: "Não há timer rodando."

### Troca dos mocks
| Mock do protótipo | Vira |
|---|---|
| clientes e projetos em `src/lib/mocks/tempo.ts` | `listarProjetosParaTimer(db)` sobre `clientes` e `projetos` |
| timer em andamento (`?estado=rodando`) | `obterTimerAtivo(db)` |
| registros de hoje | `listarRegistrosDeHoje(db, agora)` |
| botão Iniciar/Parar com estado local | `iniciarTimerAction` e `pararTimerAction` |
| `?estado=vazio`, `carregando`, `erro` | estados reais (tabela abaixo); os parâmetros `estado` saem da rota |

### Estados reais
| Estado | Como aparece com dados reais |
|---|---|
| Vazio | `listarProjetosParaTimer` devolve 0 linhas: convite para cadastrar um cliente e um projeto. Sem registros hoje: lista com texto de vazio, sem tabela |
| Carregando | `<Skeleton>` como fallback de cada `<Suspense>` da página |
| Erro | `src/app/timer/error.tsx` para falha de leitura; mensagens das actions em `Alert` |

### Plano de testes
| AC | Teste de aceite (`e2e/10-timer-iniciar-parar.spec.ts`) | Como preparar o "Dado" | Unidade (Vitest) |
|---|---|---|---|
| AC-10.1 | `AC-10.1 inicia o timer num projeto`: inicia e vê 00:00:00 com projeto e cliente | Pela própria UI, cadastrando cliente Padaria Sol e projeto Site Institucional (ou pelo cadastro mínimo da story de projetos, se já existir). Se o cadastro ainda não existir na UI, ver Decisões. `page.clock` para o cronômetro do navegador | `iniciarTimer` grava `inicio`; recusa segundo timer; recusa projeto inexistente |
| AC-10.2 | `AC-10.2 para o timer e gera o registro`: inicia, espera pouco mais de 1 min reais e para; vê registro de 1 min hoje no projeto | Pela UI. O `page.clock` não alcança o servidor, então o teste usa a hora real e o registro esperado é de 1 min | `pararTimer` com `inicio` 45 min antes de `agora` fixo → registro de 45 min, `origem = 'timer'`, valor/hora copiado; `listarRegistrosDeHoje` respeita a virada do dia em `America/Sao_Paulo` |
| AC-10.3 | `AC-10.3 descarta registro com menos de 1 minuto`: inicia, para na hora; sem registro novo e com o aviso | Pela UI, hora real (passam poucos segundos) | `pararTimer` com 30 s → `{ descartado: true }`, `registros` vazio e `timer_ativo` apagado; 59 s descarta e 60 s grava |
| AC-10.4 | `AC-10.4 sem projetos cadastrados`: abre `/timer` e vê o convite | Banco zerado, sem nenhuma preparação | `listarProjetosParaTimer` devolve lista vazia |

### Decisões e riscos
- Um timer ativo por vez, garantido por `timer_ativo.id = 1` com check — o PRD não foi mergeado ainda, então assumimos o uso individual do discovery (um freela, vários clientes); em caso de contradição o PRD manda.
- Sem login nesta story: nenhuma coluna de dono. Se o PRD exigir contas, vira migração em outra story — risco registrado.
- `clientes` e `projetos` têm só o mínimo para o timer; a story de cadastro os estende (não renomeia colunas). Os testes de aceite preparam os dados pela UI de cadastro; enquanto ela não existir, a página de teste usa o mesmo caminho de domínio via uma server action de cadastro da própria story de projetos, nunca acesso direto ao banco.
- `minutos` é truncado (`floor`) e o registro guarda `inicio` e `fim`, então o valor pode ser recalculado.
- Parar é uma única instrução SQL (CTE), porque o Neon via HTTP não tem transação; `agora` entra como parâmetro para o teste de unidade fixar o horário.
- AC-10.2 de 45 min não cabe num teste de aceite (o relógio do servidor é real): o de aceite verifica o fluxo com 1 min real (cerca de 1 min de execução) e o valor de 45 min fica no teste de unidade.
- "Responde em até 1 s": cada action é uma ou duas consultas indexadas, sem chamadas externas.
