### Checklist do revisor

- [ ] Existe o secret `ANTHROPIC_API_KEY` (com limite de gasto) ou `CLAUDE_CODE_OAUTH_TOKEN` em *Settings → Secrets and variables → Actions*
- [ ] O `fsf-gates.yml` dispara o Mr. Whiz quando uma spec é aprovada, com a permissão `actions: write`
- [ ] O `ci.yml` aceita `workflow_dispatch` (o PR aberto pelo Mr. Whiz não dispara o CI sozinho)
- [ ] Entendi que o Mr. Whiz **não mergeia**: ele para no comentário de review
- [ ] Entendi que o diário de cada execução do Mr. Whiz fica no artifact `fsf-diario` (e no resumo do job), para o `/fsf:retro`

**Depois do merge:** a próxima spec aprovada dispara o Mr. Whiz. Acompanhe com `/fsf:whiz status`.
