# Criar o repositório do produto

Trecho comum do `/fsf:discovery` (no fim, antes do gate) e do `/fsf:setup` (na pré-checagem). O repositório só nasce depois que o discovery deu nome ao produto: ele leva o nome do produto, não o da pasta, que costuma ser provisório. Este trecho **nunca trava a etapa**: sem repositório no GitHub, o gate fica num branch local e a etapa segue.

## 1. Estado

Rode com a ferramenta **Bash**:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/repo.mjs estado
```

- `precisaCriar: false` → o repo já tem o remoto `origin`. Nada a fazer: volte para a etapa.
- `dentroDe` existe → a pasta está dentro de outro repositório git. Diga isso em uma linha e volte para a etapa sem criar nada.
- `nome` é `null` → ainda não há nome do produto (falta o discovery). Não crie nada: volte para a etapa.
- `github` diferente de `"ok"` (gh não instalado ou sem login) → diga o motivo em uma linha (ex.: "rode `gh auth login` e depois `/fsf:setup`, que oferece criar o repositório de novo") e volte para a etapa.

## 2. Perguntar

Só com `precisaCriar: true`, `nome` preenchido e `github: "ok"`. Pergunte numa chamada só de **AskUserQuestion**, com duas perguntas:

1. **Dono**: "Em qual conta do GitHub criar o repositório `<slug>` do <nome>?" Opções: `donos.login` (recomendado, primeiro), até duas de `donos.orgs`, e **Não criar agora** (o gate fica num branch local). A pessoa pode digitar outra organização em "Other".
2. **Visibilidade**: **Privado** (recomendado) ou **Público**. Diga na descrição que, num repo privado, o diário da fábrica fica local, e num público ele vai para a issue pública do repo da fábrica.

**Sem como perguntar** (modo não interativo, a ferramenta falhou, ou a variável `GITHUB_ACTIONS` existe): **não crie** o repositório. Criar um repo no GitHub em nome da pessoa precisa da resposta dela. Siga a etapa com o gate local e diga, no fechamento, uma linha: `Repositório: não criado (sem como perguntar o dono e a visibilidade); rode /fsf:setup numa sessão interativa para criar.`

Resposta **Não criar agora** → siga a etapa com o gate local, sem perguntar de novo.

## 3. Criar

Rode com a ferramenta **Bash**, com o dono e a visibilidade escolhidos (`privado` ou `publico`, sem acento):

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/repo.mjs criar --dono <dono> --visibilidade <privado|publico>
```

O script faz o `git init` (se preciso), um primeiro commit no `main` só com o `.gitignore`, cria o repo `<dono>/<slug>` com o `gh`, liga o remoto `origin` e empurra o `main`. Os artefatos da etapa **não** entram nesse commit: eles vão pelo PR de gate.

- `ok: true` → guarde o `url` para o fechamento (`Repositório: <url>`) e volte para a etapa: o gate abre o PR nele.
- `exists: true` → já existe um repo com esse nome nessa conta. Mostre o `error` e pergunte uma vez (AskUserQuestion) se a pessoa quer outro dono ou seguir sem GitHub. **Nunca** ligue o repo existente por conta própria. Sem como perguntar → siga sem GitHub.
- `ok: false` → mostre o `error` em uma linha e siga a etapa com o gate local.
