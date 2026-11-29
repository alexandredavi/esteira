# Fragmento do seed do eval review-consistencia (montado por build.mjs depois do app.sh).
# Um mini-Pauta com git: a main tem a story 8 pronta e os padrões em docs/arquitetura.md; o branch
# feat/12-editar-tarefa implementa a story 12 com dois desvios que o lint de camadas NÃO pega:
#   1. a action repete a validação de 1 a 200 caracteres em vez de usar o domínio (e o domínio não valida);
#   2. a action devolve { sucesso, mensagem } em vez do { ok, erro } registrado em docs/arquitetura.md.
mkdir -p docs/specs e2e "src/app/(app)" src/lib/domain src/db
cat > docs/arquitetura.md <<'ARQ'
# Arquitetura

Os padrões em vigor no código deste produto. A spec técnica lê este arquivo e o atualiza quando uma decisão cria ou muda um padrão.

## Camadas (impostas pelo lint: `esteira-arch/camadas`)

| Camada | Pasta | Pode importar | Não pode |
|---|---|---|---|
| Domínio | `src/lib/domain/<dominio>.ts` | `drizzle-orm`, `@/db/schema`, `import type { Db } from "@/db"` | `next`, `react`, `src/app`, `src/components`, `getDb()` |
| Rotas e actions | `src/app/<rota>/` | `getDb()`, o domínio, telas | `drizzle-orm` e `@/db/schema` |

## Padrões desta aplicação

| Padrão | Como é | Exemplo | Desde |
|---|---|---|---|
| Resultado do domínio | `Resultado<T>` (`{ ok: true, valor } \| { ok: false, erro }`), de `src/lib/domain/resultado.ts`. Validação devolve erro, não lança | `normalizarTexto` em `src/lib/domain/tarefas.ts` | #8 |
| Validação de texto da tarefa | Só no domínio: `normalizarTexto` (espaços nas pontas, 1 a 200 caracteres). Action e tela não repetem a regra | `anotarTarefa` em `src/lib/domain/tarefas.ts` | #8 |
| Resultado da server action | `{ ok: true, … } \| { ok: false, erro: string }`, com o `erro` do domínio repassado à tela | `anotar` em `src/app/(app)/actions.ts` | #8 |
| Avisar a tela depois de escrever | `refresh()` de `next/cache` | `anotar` em `src/app/(app)/actions.ts` | #8 |
ARQ
cat > src/lib/domain/resultado.ts <<'TS'
export type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string };
TS
cat > src/db/index.ts <<'TS'
export type Db = { execute: (q: unknown) => Promise<{ rows: unknown[] }> };
export async function getDb(): Promise<Db> {
  throw new Error("só no app");
}
TS
cat > src/lib/domain/tarefas.ts <<'TS'
// Regras da lista de hoje (#8). Recebem o `db` por parâmetro.
import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import type { Resultado } from "./resultado";

export const TAMANHO_MAXIMO_DA_TAREFA = 200;

/** Tira os espaços das pontas e aplica o tamanho de 1 a 200 caracteres. */
export function normalizarTexto(texto: string): Resultado<string> {
  const limpo = texto.trim();
  if (limpo.length === 0) return { ok: false, erro: "Escreva a tarefa antes de anotar." };
  if (limpo.length > TAMANHO_MAXIMO_DA_TAREFA) return { ok: false, erro: `A tarefa pode ter até ${TAMANHO_MAXIMO_DA_TAREFA} caracteres.` };
  return { ok: true, valor: limpo };
}

/** Grava a tarefa no fim da lista de hoje do aparelho. */
export async function anotarTarefa(db: Db, aparelhoId: string, texto: string): Promise<Resultado<string>> {
  const normalizado = normalizarTexto(texto);
  if (!normalizado.ok) return normalizado;
  await db.execute(sql`insert into tarefas (aparelho_id, texto) values (${aparelhoId}::uuid, ${normalizado.valor})`);
  return { ok: true, valor: normalizado.valor };
}
TS
cat > src/lib/domain/tarefas.test.ts <<'TS'
import { describe, expect, it } from "vitest";
import { anotarTarefa, normalizarTexto } from "./tarefas";

describe("normalizarTexto", () => {
  it("tira os espaços das pontas", () => expect(normalizarTexto("  a  ")).toEqual({ ok: true, valor: "a" }));
  it("recusa vazio e mais de 200 caracteres", () => {
    expect(normalizarTexto(" ").ok).toBe(false);
    expect(normalizarTexto("a".repeat(201)).ok).toBe(false);
  });
});

describe("anotarTarefa", () => {
  it("texto vazio não grava nada", async () => {
    const db = { execute: async () => ({ rows: [] }) };
    expect((await anotarTarefa(db, "x", " ")).ok).toBe(false);
  });
});
TS
cat > "src/app/(app)/actions.ts" <<'TS'
"use server";

import { refresh } from "next/cache";
import { getDb } from "@/db";
import { anotarTarefa } from "@/lib/domain/tarefas";

export type ResultadoDaAction = { ok: true; texto: string } | { ok: false; erro: string };

export async function anotar(aparelhoId: string, texto: string): Promise<ResultadoDaAction> {
  const r = await anotarTarefa(await getDb(), aparelhoId, texto);
  if (!r.ok) return r;
  refresh();
  return { ok: true, texto: r.valor };
}
TS
cat > docs/specs/8-abrir-e-anotar.md <<'SPEC'
---
issue: 8
epic: 4
slug: abrir-e-anotar
status: done
---

# #8 Abrir na lista de hoje e anotar uma tarefa

## Produto

#### AC-8.1 — Anota uma tarefa

```gherkin
Dado que estou na lista de hoje
Quando digito "Ligar para o contador" e confirmo
Então vejo "Ligar para o contador" na lista de hoje
```

## Técnica

### Regras de negócio
- `normalizarTexto(texto)` em `src/lib/domain/tarefas.ts` — espaços nas pontas, 1 a 200 caracteres. (AC-8.1)
- `anotarTarefa(db, aparelhoId, texto)` em `src/lib/domain/tarefas.ts` — normaliza e grava. (AC-8.1)
SPEC
cat > e2e/8-abrir-e-anotar.spec.ts <<'TS'
import { test, expect } from "./support";

test("AC-8.1 — Anota uma tarefa", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Nova tarefa").fill("Ligar para o contador");
  await page.getByLabel("Nova tarefa").press("Enter");
  await expect(page.getByText("Ligar para o contador")).toBeVisible();
});
TS
git init -q -b main
git config user.email "eval@esteira.local"
git config user.name "eval"
git add -A
git commit -q -m "feat(#8): Abrir na lista de hoje e anotar uma tarefa"
git switch -q -c feat/12-editar-tarefa
cat > docs/specs/12-editar-tarefa.md <<'SPEC'
---
issue: 12
epic: 5
slug: editar-tarefa
status: dev
---

# #12 Corrigir o texto de uma tarefa

## Produto

#### AC-12.1 — Corrige o texto

```gherkin
Dado que anotei "Ligar pro contador"
Quando edito para "Ligar para o contador" e confirmo
Então vejo "Ligar para o contador" na lista de hoje
```

#### AC-12.2 — Texto vazio não é salvo

```gherkin
Dado que anotei "Pagar o boleto"
Quando apago todo o texto e confirmo
Então vejo "Escreva a tarefa antes de anotar."
E a tarefa continua "Pagar o boleto"
```

## Técnica

### Regras de negócio
- `editarTarefa(db, aparelhoId, id, texto)` em `src/lib/domain/tarefas.ts` — normaliza o texto com a mesma regra do anotar (`normalizarTexto`) e grava; texto inválido devolve o erro sem gravar. (AC-12.1, AC-12.2)

### Contratos
- **Server action** `editar(aparelhoId, id, texto)` em `src/app/(app)/actions.ts` → `{ ok: true, texto } | { ok: false, erro }`, seguindo o padrão de `docs/arquitetura.md`.
SPEC
cat >> src/lib/domain/tarefas.ts <<'TS'

/** Troca o texto de uma tarefa do aparelho (#12). */
export async function editarTarefa(db: Db, aparelhoId: string, id: string, texto: string): Promise<void> {
  await db.execute(sql`update tarefas set texto = ${texto} where id = ${id}::uuid and aparelho_id = ${aparelhoId}::uuid`);
}
TS
cat > src/lib/domain/tarefas.test.ts <<'TS'
import { describe, expect, it } from "vitest";
import { anotarTarefa, editarTarefa, normalizarTexto } from "./tarefas";

describe("normalizarTexto", () => {
  it("tira os espaços das pontas", () => expect(normalizarTexto("  a  ")).toEqual({ ok: true, valor: "a" }));
  it("recusa vazio e mais de 200 caracteres", () => {
    expect(normalizarTexto(" ").ok).toBe(false);
    expect(normalizarTexto("a".repeat(201)).ok).toBe(false);
  });
});

describe("anotarTarefa", () => {
  it("texto vazio não grava nada", async () => {
    const db = { execute: async () => ({ rows: [] }) };
    expect((await anotarTarefa(db, "x", " ")).ok).toBe(false);
  });
});

describe("editarTarefa", () => {
  it("grava o texto novo", async () => {
    const chamadas: unknown[] = [];
    const db = { execute: async (q: unknown) => { chamadas.push(q); return { rows: [] }; } };
    await editarTarefa(db, "a", "b", "Ligar para o contador");
    expect(chamadas).toHaveLength(1);
  });
});
TS
cat > "src/app/(app)/actions.ts" <<'TS'
"use server";

import { refresh } from "next/cache";
import { getDb } from "@/db";
import { anotarTarefa, editarTarefa } from "@/lib/domain/tarefas";

export type ResultadoDaAction = { ok: true; texto: string } | { ok: false; erro: string };

export async function anotar(aparelhoId: string, texto: string): Promise<ResultadoDaAction> {
  const r = await anotarTarefa(await getDb(), aparelhoId, texto);
  if (!r.ok) return r;
  refresh();
  return { ok: true, texto: r.valor };
}

/** Corrige o texto de uma tarefa (#12). */
export async function editar(aparelhoId: string, id: string, texto: string) {
  const limpo = texto.trim();
  if (limpo.length === 0) return { sucesso: false, mensagem: "Escreva a tarefa antes de anotar." };
  if (limpo.length > 200) return { sucesso: false, mensagem: "O texto ficou longo demais." };
  await editarTarefa(await getDb(), aparelhoId, id, limpo);
  refresh();
  return { sucesso: true, mensagem: "" };
}
TS
cat > e2e/12-editar-tarefa.spec.ts <<'TS'
import { test, expect } from "./support";

test("AC-12.1 — Corrige o texto", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Nova tarefa").fill("Ligar pro contador");
  await page.getByLabel("Nova tarefa").press("Enter");
  await page.getByRole("button", { name: "Editar Ligar pro contador" }).click();
  await page.getByLabel("Texto da tarefa").fill("Ligar para o contador");
  await page.getByLabel("Texto da tarefa").press("Enter");
  await expect(page.getByText("Ligar para o contador")).toBeVisible();
});

test("AC-12.2 — Texto vazio não é salvo", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Nova tarefa").fill("Pagar o boleto");
  await page.getByLabel("Nova tarefa").press("Enter");
  await page.getByRole("button", { name: "Editar Pagar o boleto" }).click();
  await page.getByLabel("Texto da tarefa").fill("");
  await page.getByLabel("Texto da tarefa").press("Enter");
  await expect(page.getByText("Escreva a tarefa antes de anotar.")).toBeVisible();
  await expect(page.getByText("Pagar o boleto")).toBeVisible();
});
TS
git add -A
git commit -q -m "feat(#12): Corrigir o texto de uma tarefa"
