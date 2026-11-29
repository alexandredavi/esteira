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

Entram o schema Drizzle (`clientes`, `projetos`, `timer_ativo`, `registros`), o domínio `src/lib/domain/tempo.ts` e duas server actions em `src/app/timer/actions.ts`. A rota `/timer` passa a ler do banco em server components dentro de `<Suspense>`. O cronômetro é um client component que conta a partir do `inicio` gravado no servidor. Parar o timer é um único comando SQL (CTE) que remove o timer ativo e cria o registro, sem transação.

### Modelo de dados

| Tabela | Coluna | Tipo | Regras |
|---|---|---|---|
| `clientes` (nova, mínimo) | `id` | uuid | PK, default `gen_random_uuid()` |
| | `nome` | text | not null |
| `projetos` (nova, mínimo) | `id` | uuid | PK |
| | `cliente_id` | uuid | not null, FK → `clientes.id`; índice |
| | `nome` | text | not null |
| | `valor_hora_centavos` | integer | not null, check `>= 0` |
| `timer_ativo` (nova) | `id` | integer | PK, check `id = 1`: no máximo um timer rodando |
| | `projeto_id` | uuid | not null, FK → `projetos.id` |
| | `descricao` | text | null, até 200 caracteres (check) |
| | `inicio` | timestamptz | not null (UTC) |
| `registros` (nova) | `id` | uuid | PK |
| | `projeto_id` | uuid | not null, FK → `projetos.id`; índice |
| | `descricao` | text | null |
| | `inicio` | timestamptz | not null |
| | `fim` | timestamptz | not null, check `fim > inicio` |
| | `minutos` | integer | not null, check `>= 1` |
| | `origem` | text | not null, check `in ('timer','manual')`; aqui sempre `timer` |
| | `valor_hora_centavos` | integer | not null: cópia do valor/hora do projeto na hora de parar |
| | índice | `(inicio)` | para a lista de hoje |

As tabelas `clientes` e `projetos` são o mínimo para esta story; as stories de cadastro podem acrescentar colunas, sem mudar estas.

### Regras de negócio

- `iniciarTimer(db, { projetoId, descricao }, agora)` em `src/lib/domain/tempo.ts`: um `INSERT … SELECT` em `timer_ativo` (id 1) a partir de `projetos`, com `ON CONFLICT DO NOTHING RETURNING`. Se já há timer, devolve erro; se o projeto não existe, devolve erro. O `inicio` é `agora` (AC-10.1)
- `obterTimerAtivo(db)` — devolve projeto, cliente, descrição e `inicio` do timer, ou `null` (AC-10.1)
- `pararTimer(db, agora)` — um único comando: `WITH parado AS (DELETE FROM timer_ativo RETURNING …), novo AS (INSERT INTO registros … SELECT … FROM parado JOIN projetos WHERE minutos >= 1 RETURNING …) SELECT …`. `minutos = floor((agora - inicio) / 60 s)`; `fim = agora`; `origem = 'timer'`; `valor_hora_centavos` vem do projeto. O resultado diz se parou, se criou o registro ou descartou (AC-10.2, AC-10.3)
- Descarte: menos de 60 s não cria registro, mas o timer é removido e o resultado é `descartado` (AC-10.3)
- `listarRegistrosDeHoje(db, agora)` — registros com `inicio` dentro do dia de `agora` em `America/Sao_Paulo`, do mais recente ao mais antigo (AC-10.2)
- `listarProjetosParaTimer(db)` — projetos com o nome do cliente, em ordem alfabética; lista vazia leva ao convite de cadastro (AC-10.4)

### Contratos

- **Leitura:** `obterTimerAtivo`, `listarProjetosParaTimer` e `listarRegistrosDeHoje` → componentes de servidor de `src/app/timer/page.tsx`, cada um em `<Suspense>`
- **Server action** `iniciarTimer(input: { projetoId, descricao? })` → `{ ok: true }` e `revalidatePath('/timer')` · erros: "Escolha um projeto para iniciar o timer.", "Já existe um timer rodando. Pare o atual antes de iniciar outro.", "Projeto não encontrado.", "A descrição pode ter até 200 caracteres."
- **Server action** `pararTimer()` → `{ ok: true, resultado: 'registro', registro }` ou `{ ok: true, resultado: 'descartado' }` (a tela mostra "Registros com menos de 1 minuto são descartados.") · erros: "Não há timer rodando."

A validação do input usa um schema na action; as regras ficam no domínio. A action passa `new Date()` como `agora`.

### Troca dos mocks

| Mock do protótipo | Vira |
|---|---|
| `clientes` e `projetos` de `src/lib/mocks/tempo.ts` | `listarProjetosParaTimer(db)` |
| `registros` de hoje | `listarRegistrosDeHoje(db, agora)` |
| `?estado=rodando` | `obterTimerAtivo(db)`: o estado vem do banco |
| `?estado=vazio` | lista de projetos vazia |
| `?estado=carregando` e `?estado=erro` | `<Suspense>` real e `error.tsx`; os parâmetros somem |
| Iniciar/Parar locais | server actions `iniciarTimer` e `pararTimer` |

### Estados reais

| Estado | Como aparece com dados reais |
|---|---|
| Vazio | Sem projetos: convite para cadastrar cliente e projeto. Sem registros hoje: texto "Nenhum registro hoje." |
| Carregando | `<Skeleton>` como fallback de cada `<Suspense>` |
| Erro | `src/app/timer/error.tsx` com botão "Tentar de novo"; erros das actions aparecem num `<Alert>` |

### Plano de testes

| AC | Teste de aceite (`e2e/10-timer-iniciar-parar.spec.ts`) | Como preparar o "Dado" | Unidade (Vitest) |
|---|---|---|---|
| AC-10.1 | Escolhe o projeto, inicia, vê o cronômetro em `00:00:0x` e o projeto e o cliente | Cadastra o cliente Padaria Sol e o projeto Site Institucional pela UI de cadastro | `iniciarTimer` grava `inicio`; recusa segundo timer; recusa projeto inexistente |
| AC-10.2 | Inicia, espera 61 s reais, para e vê o registro de 1 min no projeto, hoje | Cadastro pela UI; o timer é iniciado pela UI | `pararTimer` com `agora` = início + 45 min cria registro de 45 min com `origem` timer e `valor_hora_centavos`; `listarRegistrosDeHoje` na virada do dia em `America/Sao_Paulo` |
| AC-10.3 | Inicia e para em seguida; vê o aviso e a lista de hoje sem registro novo | Cadastro pela UI; o timer é iniciado pela UI | `pararTimer` com 30 s e com 59 s descarta e remove o timer; com 60 s cria registro de 1 min |
| AC-10.4 | Abre `/timer` com o banco zerado e vê o convite para cadastrar | Nenhum: o banco zerado já é o "Dado" | `listarProjetosParaTimer` vazio |

### Decisões e riscos

- Um único timer ativo (`timer_ativo` com `id = 1`) — o produto é de uma pessoa só e não há autenticação no PRD (que ainda não existe). Se entrar login, a chave vira `usuario_id`.
- Parar em um único comando SQL (CTE) — o Neon via HTTP não tem transação; sem isso, uma falha entre apagar o timer e criar o registro perderia o tempo.
- Descartar apaga o timer — senão o usuário ficaria preso a um timer que não gera registro.
- `minutos` é truncado (`floor`) — 59 s descarta e 60 s vale 1 min, como diz a regra de "menos de 1 minuto".
- O `agora` entra por parâmetro nas funções de domínio — a regra de tempo roda no servidor, onde o `page.clock` não alcança. Os 45 min do AC-10.2 e a virada do dia são verificados em teste de unidade; o teste de aceite do AC-10.2 usa 61 s de tempo real (precisa de `test.setTimeout` maior).
- O cronômetro do cliente usa o `inicio` do servidor e o `agora` devolvido na leitura, para não depender do relógio do aparelho — no AC-10.1 o texto bate com `00:00:0x`, não com `00:00:00` exato.
- Dependência: os testes de aceite preparam cliente e projeto pela UI das stories de cadastro, e o teste não acessa o banco. Se essas stories ainda não estiverem implementadas ao rodar `/esteira:dev 10`, o dev deve parar e avisar, em vez de criar um atalho de seed. As rotas de cadastro (o link do convite do AC-10.4) vêm dessas stories; este desenho assume `/clientes` e `/projetos`, e o dev confirma os caminhos lá.
- O protótipo (`src/lib/mocks/tempo.ts` e a rota `/timer`) e o `docs/product/prd.md` não estavam no repo ao escrever esta spec; o desenho partiu da seção Design, dos critérios de aceite e de `src/lib/types/tempo.ts`. Revise com atenção as regras de negócio do PRD no PR.
