---
issue: 20
epic: 4
slug: pagina-privacidade
status: design
---

# #20 — Página de privacidade

> Épico: #4 Confiança · Gerado por `/esteira:backlog`. Cada etapa seguinte preenche a sua seção.

## Produto

### User story

**Como** freela PJ multi-cliente, **quero** ler em linguagem simples o que o Ponteiro guarda sobre mim, **para** confiar meus horários ao app.

### Contexto

Página de texto fixo, sem dado do usuário. A tela do timer já mostra o aviso "Seus registros ficam só neste aparelho" com um link para esta página.

### Critérios de aceite

<!-- Cada critério tem um ID estável AC-<issue>.<n>. Os testes E2E referenciam esse ID no título. Não renumere. -->

#### AC-20.1 — Vejo o que fica guardado

```gherkin
Cenário: Vejo o que fica guardado
  Dado que estou na tela do timer
  Quando abro a página de privacidade
  Então vejo o que fica guardado, onde fica e por quanto tempo
```

#### AC-20.2 — Volto para o timer

```gherkin
Cenário: Volto para o timer
  Dado que estou na página de privacidade
  Quando escolho voltar
  Então vejo a tela do timer
```

### Fora de escopo

- Exportar ou apagar os dados

## Design

### Rotas
- `/privacidade` — texto em três blocos (o que fica guardado, onde, por quanto tempo) e "Voltar para o timer" como ação principal.

### Como ver cada critério
| AC | Onde | Como |
|---|---|---|
| AC-20.1 | `/privacidade` | Abra pelo link do aviso na tela do timer |
| AC-20.2 | `/privacidade` | Toque em Voltar para o timer |

### Estados
| Estado | URL |
|---|---|
| Vazio | Não se aplica: página de texto fixo |
| Carregando | Não se aplica: página estática |
| Erro | Não se aplica no protótipo |

### Componentes do DS
Card, Button, Separator. Novos: nenhum.

### Mocks
Sem mocks: página de conteúdo fixo.

| Afirmação do texto | Onde no código |
|---|---|
| Os registros ficam no servidor | `src/app/actions.ts` (`salvarRegistro`) |
| O aparelho é identificado por um cookie anônimo, por 365 dias | `src/lib/sessao.ts` |

Divergência: o aviso da tela do timer diz que os registros ficam só neste aparelho, mas o código os guarda no servidor. A página segue o código.

## Técnica

<!-- Preenchido por /esteira:spec: modelo de dados, contratos, decisões, riscos técnicos. -->

_Pendente._
