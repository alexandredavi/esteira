**Produto:** `cwd` · sem branch padrão (repo sem commits) · GitHub: repo sem remoto ou `gh` sem login

| Etapa | Estado |
|---|---|
| App (setup) | ⬜ pendente |
| Discovery | ⬜ pendente |
| PRD | ⬜ pendente |
| Backlog | 0 épicos, 0 stories, sem specs ⬜ |
| Design System | ⬜ pendente |
| Stories | nenhuma ainda |

**Próximo passo:** `/esteira:setup` — o `package.json` ainda não existe no branch padrão.

- O repo está vazio: não há commits, branch padrão nem remoto. O script não conseguiu ler issues ou PRs.
- Antes de gerar PRs de gate, rode `gh auth login` e crie o repo no GitHub com o remoto. O `/esteira:setup` abre um PR de gate, e sem GitHub os gates ficam só em branches locais.
- O script saiu com código 1, mas a falha foi só a gravação do estado do shell (`Read-only file system` no sandbox). O JSON veio completo.

Não rodei nada além da leitura. O comando seguinte fica com você.