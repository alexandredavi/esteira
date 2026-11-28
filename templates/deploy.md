# Deploy — {{nome_do_produto}}

> Runbook gerado por `/esteira:deploy`. Vale para todo o ciclo: preview por PR, produção na `main`, migrações e rollback.

## Como funciona

| Quando | O que acontece | Banco |
|---|---|---|
| Abre ou atualiza um PR | A Vercel publica um **preview** com URL própria (comentário no PR) | Branch `preview/<branch>` do Neon, criado pela integração Neon |
| Merge do PR (o GitHub apaga o branch) | No próximo preview, a integração Neon apaga os branches `preview/*` cujo branch do Git não existe mais | O branch do preview some |
| Merge na `main` | A Vercel publica em **produção** | Banco principal do Neon |
| Todo build na Vercel | `scripts/esteira/migrate.mjs` aplica as migrações de `drizzle/` antes do `next build` | Só se `ESTEIRA_MIGRATE=1` naquele ambiente |
| CI (GitHub Actions) | Lint, tipos, unidade, build, rastreabilidade e aceite com banco em memória | Nenhum banco remoto |

## Configuração (uma vez)

A integração é a **Neon-Managed** (sua conta do Neon ligada à Vercel), não o banco criado pelo *Storage* da Vercel: só ela apaga sozinha o branch do banco de um PR que terminou. Na outra, o branch só some quando a Vercel apaga o deploy, e o plano gratuito do Neon (10 branches por projeto) acaba depois de alguns PRs ("Branch limit reached").

1. **Vercel:** vercel.com/new → *Import Git Repository* → este repo. Framework: Next.js (detectado). Não mude o build command: ele já é `npm run build`, que migra e builda.
2. **Neon:** crie a conta em neon.com (confirme o e-mail) e um projeto para o produto. No console do Neon: *Integrations* → *Vercel* → *Add* → *Install from Vercel Marketplace* → **Link Existing Neon Account**. Escolha o projeto da Vercel, o projeto do Neon, o branch de produção (o padrão), o banco e o role, e:
   - ligue **Automatically delete obsolete Neon branches**;
   - deixe **desligado** o branch do ambiente de desenvolvimento: o dev local usa o banco em memória. Se ligar, ele cria um branch `vercel-dev`, que ocupa uma vaga do plano.

   A integração cria um branch `preview/<branch>` para cada preview e define `DATABASE_URL` em Production (e em Development, se marcado). Se o projeto da Vercel já tem um banco criado pelo *Storage*, desconecte esse banco antes: as duas integrações não convivem no mesmo projeto.
3. **Migração:** em *Settings → Environment Variables*, crie `ESTEIRA_MIGRATE=1` em **Production** e em **Preview**. No Preview, a migração roda no branch do Neon daquele PR, nunca no banco de produção. Nunca crie uma `DATABASE_URL` à mão no Preview.
4. **GitHub:** em *Settings → General*, ligue **Automatically delete head branches**. A integração Neon só apaga o branch do preview quando o branch do Git some. Se fechar um PR sem merge, apague o branch dele também (botão *Delete branch* no PR).
5. Faça um redeploy da `main` e confira o log do build: `[esteira] migrações aplicadas`. No primeiro PR, confira `[esteira] migrando (preview)` no log e o branch `preview/<branch>` no Neon (*Branches*).

## Rollback

- **Código:** no painel da Vercel, *Deployments* → o deploy anterior → *Instant Rollback*. É imediato e não refaz o build.
- **Atenção:** depois de um Instant Rollback, a Vercel **para de promover sozinha** os deploys novos da `main` para produção. Quando o PR com a correção for mergeado, use **Undo Rollback** (ou *Promote* no deploy novo) para produção voltar a acompanhar a `main`.
- **Banco:** as migrações da esteira são **só aditivas** (tabelas e colunas novas; coluna nova é nullable ou tem DEFAULT). Por isso o código anterior continua funcionando com o banco novo, e o rollback de código não exige rollback de banco.
- Se uma migração estiver errada: corrija com **uma nova migração** num PR (nunca edite a que já rodou).

## Diagnóstico

- `/esteira:deploy status` mostra o **último** deploy de produção (depois de um rollback, pode não ser o que está no ar) e o preview de cada PR aberto.
- Preview falhou sem log de build, com "One or more integration resources failed to provision" ou "Branch limit reached": o Neon chegou ao limite de branches. A integração apaga os `preview/*` sem branch no Git **no próximo preview**; se ainda faltar vaga, confira o passo 4 (branch do Git apagado depois do merge ou do fechamento) e apague à mão, no Neon (*Branches*), os `preview/*` de PRs que já terminaram. Nunca renomeie um branch `preview/*` nem crie um branch filho dele: a limpeza automática deixa de funcionar.
- Preview sem `[esteira] migrando (preview)` no log: a integração não entregou a `DATABASE_URL` do branch para aquele build, e o preview roda com o banco em memória (nada chega à produção). Confira o passo 2 e faça um redeploy do preview.
- Build falhou com `[esteira] migração falhou`: o deploy não sobe, e a versão anterior continua no ar. Leia o erro no log da Vercel.
