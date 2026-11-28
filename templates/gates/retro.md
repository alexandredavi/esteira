### Checklist do revisor

- [ ] Cada correção ataca um problema que apareceu no diário (veja a evidência no `docs/building-log.md`)
- [ ] Cada correção tem prova: um teste de script ou um grader de eval que falharia antes
- [ ] Nenhuma correção afrouxa um gate, uma checagem de segurança, a rastreabilidade, o contraste ou a regra do DS só para o problema sumir
- [ ] A versão do plugin subiu (patch) em `.claude-plugin/plugin.json`
- [ ] O CI passou (`npm test`, `claude plugin validate --strict` e os evals, quando há credencial)

**Depois do merge:** atualize o plugin nos produtos. As próximas entradas do diário trazem a versão nova, e o próximo `/esteira:retro` mostra se o problema sumiu.
