# Arquitetura

Os padrões em vigor no código deste produto. A spec técnica (`/esteira:spec`) lê este arquivo antes de desenhar e o atualiza no mesmo PR quando uma decisão cria ou muda um padrão. O dev implementa seguindo o que está aqui, e o review aponta o que foge dele.

Uma story que faz a mesma coisa de um jeito diferente cria dois padrões. Se o jeito novo for melhor, a spec troca a linha aqui e diz o que muda no código antigo.

## Camadas (impostas pelo lint: `esteira-arch/camadas`)

| Camada | Pasta | Pode importar | Não pode |
|---|---|---|---|
| Domínio | `src/lib/domain/<dominio>.ts` | `drizzle-orm`, `@/db/schema`, `import type { Db } from "@/db"`, outros módulos do domínio | `next`, `react`, `src/app`, `src/components`, `src/lib/mocks`, `getDb()` (o `db` chega por parâmetro) |
| Banco | `src/db/` | drivers (Neon, PGlite) | — |
| Rotas e actions | `src/app/<rota>/` (`page.tsx`, `actions.ts`, `error.tsx`) | `getDb()`, o domínio, telas | `drizzle-orm` e `@/db/schema` (consulta ao banco é do domínio) |
| Telas | `src/components/<area>/` | DS (`src/components/ui`), `actions.ts` de `src/app`, funções puras do domínio | `@/db`, qualquer outro arquivo de `src/app` |

`eslint-disable` não tem efeito em `src/` (fora de `src/components/ui`): se o lint barra, o código muda.

Testes de aceite (`e2e/`, lint `esteira-arch/aceite`): conferem o que o AC diz, no elemento de que ele fala (`toHaveText`, `toContainText`, `not.toContainText`, `toBeVisible`). Nada de `page.locator("body")` nem `expect(await x.innerText())`: comparar o texto inteiro quebra o teste com qualquer texto novo da tela.

## Regras da esteira

- **Sem transações**: o Neon via HTTP não tem `db.transaction()`. Operação atômica é um único comando SQL (CTE).
- **Migrações só aditivas**: coluna nova em tabela existente é nullable ou tem `DEFAULT`. O CI barra (`scripts/esteira/migracoes.mjs`).
- **Toda regra de negócio da spec tem teste de unidade**: a função listada em "Regras de negócio" existe no arquivo citado e tem um `describe("<funcao>")` no `.test.ts` ao lado. O CI barra (`npm run trace`).
- **Dinheiro** em centavos (inteiro). **Datas** em UTC no banco, exibidas em `America/Sao_Paulo`.
- **Mensagens** de erro e validação em PT-BR, no tom do DS.

## Padrões desta aplicação

Uma linha por padrão: o que é, onde está o exemplo e a spec que o criou. Ex.: formato de resultado das funções de domínio, como a action avisa a tela depois de escrever (`refresh()` ou `revalidatePath`), de onde vêm os tipos que a tela recebe, como a tela mostra erro de rota (`error.tsx`).

| Padrão | Como é | Exemplo | Desde |
|---|---|---|---|
| _Nenhum ainda: a primeira spec com dados preenche._ | | | |
