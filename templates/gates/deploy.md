### Checklist do revisor

- [ ] O CI está verde (o build local só avisa "sem DATABASE_URL: migração pulada")
- [ ] O `build` do `package.json` é `node scripts/esteira/migrate.mjs && next build`
- [ ] Li o `docs/deploy.md`: a integração é a Neon-Managed (com a limpeza automática dos branches) e o `ESTEIRA_MIGRATE=1` vai em Production e Preview
- [ ] O GitHub apaga o branch no merge (*Automatically delete head branches*), senão os branches de preview do Neon não são apagados

**Depois do merge:** faça a configuração única na Vercel e no Neon (passo a passo no `docs/deploy.md`) e rode `/esteira:deploy status`.
