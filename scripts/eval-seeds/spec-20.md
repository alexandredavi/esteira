---
issue: 20
epic: 4
slug: pagina-privacidade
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

<!-- Preenchido por /esteira:prototipo: telas, estados (vazio, carregando, erro), componentes do DS usados, link do preview. -->

_Pendente._

## Técnica

<!-- Preenchido por /esteira:spec: modelo de dados, contratos, decisões, riscos técnicos. -->

_Pendente._
