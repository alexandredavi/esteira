# Guia anti-genérico da esteira

Interface feita por IA tende a sair igual: o shadcn padrão com outra cor, cards em grade, gradiente roxo e textos vagos. Funciona, passa no lint e não tem cara de produto nenhum. Este guia é a régua para não cair nisso. Ele vale para o `/esteira:design-system`, o `/esteira:prototipo` e o revisor.

Cada item é **verificável olhando a tela ou o código**. Um item só pode ser quebrado com um motivo escrito que venha do discovery (ex.: "roxo porque a marca do cliente já é roxa"), registrado no README do DS ou na seção Design da spec.

**Depois do DS aprovado**, uma escolha registrada no README do DS (fonte, escala, cor, raio) também vale como motivo: o merge do DS já foi o gate dessa decisão. O protótipo e o revisor seguem o DS e **não divergem dele para cumprir um G** (ex.: não aumentam o título se a escala do DS é 30px/16px). Se a escolha do DS parecer cair num clichê, registre isso como sugestão de revisão do DS, na Autocrítica visual da spec, sem mudar os tokens no protótipo.

## Clichês proibidos

### Cor e superfície

- **G1. Roxo/índigo por padrão.** Primária com matiz entre 250 e 310 (oklch) sem motivo no discovery.
- **G2. Gradiente como identidade.** Fundo, botão ou título em gradiente (`bg-gradient-*`, `bg-linear-*`, `from-*`/`to-*`).
- **G3. Vidro e brilho.** `backdrop-blur`, fundos translúcidos sobre imagem e sombras grandes (`shadow-xl`, `shadow-2xl`) como decoração.
- **G4. Tudo em card.** Card dentro de card, ou cada bloco da tela embrulhado num `Card` só para ter borda.

### Layout e hierarquia

- **G5. Grade de três iguais.** Três ou quatro cards lado a lado com ícone, título e uma frase, cada um com o mesmo peso.
- **G6. Hero de landing dentro do app.** Título enorme centralizado, subtítulo e dois botões, numa tela que é de uso e não de venda.
- **G7. KPIs de enfeite.** Faixa de cartões de métrica no topo que a story não pediu.
- **G8. Sem ação principal.** A tela não deixa claro o que fazer primeiro: vários botões primários, ou nenhum.
- **G9. Tudo centralizado e estreito**, ou tudo com o mesmo espaçamento, sem agrupar o que é relacionado.

### Tipografia e ícones

- **G10. Fonte padrão sem escolha.** Inter, Geist ou Roboto só porque vieram no template.
- **G11. Escala achatada.** Título e corpo quase do mesmo tamanho; um peso só em toda a tela.
- **G12. Emoji como ícone**, ou ícone decorativo em todo título e todo item de lista.
- **G13. Brilhos de IA**: ✨, "Novo!", "Powered by AI", badges que não dizem nada.

### Texto e dados

- **G14. Texto de template.** "Bem-vindo de volta!", "Aumente sua produtividade", "Comece agora", "Tudo o que você precisa em um só lugar", lorem ipsum, "Item 1", "Descrição aqui".
- **G15. Gente e empresa de mentira genérica.** John Doe, Fulano, Acme, "Usuário Teste", e-mails `teste@`.
- **G16. Números de mentira com cara de mentira.** Valores redondos (100, 1.000, R$ 500,00), todas as linhas iguais, todas as datas no mesmo dia.
- **G17. Exclamação e entusiasmo.** "Sucesso!", "Oba!", "Ops!" no lugar de dizer o que aconteceu e o que fazer.

## O que fazer no lugar

- **Assinatura.** Todo produto tem **um** elemento visual que é só dele e que nasce do domínio (no time tracker, o tempo correndo, grande, em números tabulares; num app de finanças, o saldo). Ele aparece na vitrine `/design` e nas telas onde faz sentido. Uma assinatura, não cinco.
- **Hierarquia.** Uma ação principal por tela, em `Button` padrão; o resto em `secondary`, `outline` ou `ghost`. Escala tipográfica com contraste: o título tem pelo menos o dobro do tamanho do corpo.
- **Personalidade que vira regra.** Cada adjetivo do DS se traduz numa regra que dá para conferir na tela. Ex.: "Preciso → horas e valores sempre em números tabulares e alinhados à direita"; "Calmo → no máximo um elemento em cor primária por área da tela".
- **Superfície com motivo.** Card só para o que é uma unidade (um registro, um item). Seção é espaçamento e título, não borda.
- **Texto do produto.** Frases curtas, no tom de voz do DS, que dizem o que acontece ("Timer parado em 01:12:08") e o próximo passo. Erro diz o que houve e como resolver.
- **Mocks de verdade.** Nomes brasileiros variados, empresas plausíveis do nicho da persona, valores quebrados (R$ 1.287,40), durações irregulares (00:47:12), datas espalhadas na semana.

## Como conferir

1. Tire as capturas com `node ${CLAUDE_PLUGIN_ROOT}/scripts/capturas.mjs` e **olhe cada uma** com a ferramenta Read.
2. Para cada item G1–G17, responda: aparece? Se aparece, corrija ou escreva o motivo.
3. Confira as regras da personalidade e a assinatura do README do DS.
4. Registre o resultado em uma linha por achado: `G5 — /timer — grade de 3 cards de resumo → virou uma linha de totais`.
