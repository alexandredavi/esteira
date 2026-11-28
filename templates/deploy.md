# Deploy — {{nome_do_produto}}

> Runbook gerado por `/esteira:deploy`. Vale para todo o ciclo: preview por PR, produção na `main`, migrações e rollback.

## Como funciona

| Quando | O que acontece | Banco |
|---|---|---|
| Abre ou atualiza um PR | A Vercel publica um **preview** com URL própria (comentário no PR) | Branch do Neon criado para o preview (integração Neon) |
| PR fechado (merge ou não) | O workflow `esteira-neon-limpeza` apaga o branch `preview/<branch>` do Neon | O branch do preview some |
| Merge na `main` | A Vercel publica em **produção** | Banco principal do Neon |
| Todo build na Vercel | `scripts/esteira/migrate.mjs` aplica as migrações de `drizzle/` antes do `next build` | Só se `ESTEIRA_MIGRATE=1` naquele ambiente |
| CI (GitHub Actions) | Lint, tipos, unidade, build, rastreabilidade e aceite com banco em memória | Nenhum banco remoto |

## Configuração (uma vez)

1. **Vercel:** vercel.com/new → *Import Git Repository* → este repo. Framework: Next.js (detectado). Não mude o build command: ele já é `npm run build`, que migra e builda.
2. **Neon:** no projeto da Vercel, *Storage* → *Neon* → criar o banco. Marque **criar um branch do banco para cada preview**. A integração define `DATABASE_URL` em Production e Preview.
3. **Migração:** em *Settings → Environment Variables*, crie `ESTEIRA_MIGRATE=1`:
   - em **Production**, sempre;
   - em **Preview**, **só** se o passo 2 cria um branch por preview. Senão, deixe desligado: o preview estaria apontando para o banco de produção.
4. **Limpeza dos previews:** a integração só apaga o branch do Neon quando a Vercel apaga o deploy, e a Vercel guarda os 20 últimos previews. Sem limpeza, o plano gratuito chega ao limite de branches depois de alguns PRs ("Branch limit reached") e os previews param. Em *Settings → Secrets and variables → Actions* do GitHub:
   - variável `NEON_PROJECT_ID` = o *Neon ID* do banco (Vercel → *Storage* → o banco);
   - secret `NEON_API_KEY` = uma chave criada no Neon (*Account settings → API keys*).
5. Faça um redeploy da `main` e confira o log do build: `[esteira] migrações aplicadas`.

## Rollback

- **Código:** no painel da Vercel, *Deployments* → o deploy anterior → *Instant Rollback*. É imediato e não refaz o build.
- **Atenção:** depois de um Instant Rollback, a Vercel **para de promover sozinha** os deploys novos da `main` para produção. Quando o PR com a correção for mergeado, use **Undo Rollback** (ou *Promote* no deploy novo) para produção voltar a acompanhar a `main`.
- **Banco:** as migrações da esteira são **só aditivas** (tabelas e colunas novas; coluna nova é nullable ou tem DEFAULT). Por isso o código anterior continua funcionando com o banco novo, e o rollback de código não exige rollback de banco.
- Se uma migração estiver errada: corrija com **uma nova migração** num PR (nunca edite a que já rodou).

## Diagnóstico

- `/esteira:deploy status` mostra o **último** deploy de produção (depois de um rollback, pode não ser o que está no ar) e o preview de cada PR aberto.
- Preview falhou sem log de build, com "One or more integration resources failed to provision": o Neon chegou ao limite de branches. Confira o passo 4 da configuração e apague os branches `preview/*` antigos (Neon → *Branches*, ou apague os deploys de preview antigos na Vercel, o que apaga os branches deles).
- Build falhou com `[esteira] migração falhou`: o deploy não sobe, e a versão anterior continua no ar. Leia o erro no log da Vercel.
