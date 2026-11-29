**Produto:** `cwd` · branch padrão: não definido (repo sem commits) · GitHub: repo sem remoto no GitHub ou `gh` sem login

| Etapa | Estado |
|---|---|
| App (setup) | ⬜ pendente |
| Discovery | ⬜ pendente |
| PRD | ⬜ pendente |
| Backlog | 0 épicos, 0 stories, sem specs ⬜ |
| Design System | ⬜ pendente |
| Stories | backlog 0 · protótipo em review 0 · protótipo aprovado 0 · spec em review 0 · prontas p/ dev 0 · em review 0 · concluídas 0 |

Não há stories para listar.

**Próximo passo:** `/esteira:setup`. O `package.json` ainda não existe no branch padrão.

Antes de rodar o setup, configure o GitHub:
1. Rode `gh auth login`.
2. Crie o repositório no GitHub.
3. Adicione o remoto com `git remote add origin <url>`.

Sem isso, os gates (PRs) e as issues não funcionam. O script também não consegue ler o estado dos PRs.

O comando saiu com código 1 só porque o shell não conseguiu gravar o arquivo de controle do diretório (sistema de arquivos somente leitura). O JSON do status veio completo.