### Checklist do revisor

- [ ] O CI está verde: lint (com as regras do DS e das camadas), tipos, testes de unidade, build, **migrações só aditivas**, **rastreabilidade** (ACs e regras de negócio) e **testes de aceite**
- [ ] A implementação segue a seção Técnica da spec (ou as divergências estão em "Notas de implementação")
- [ ] O código segue os padrões de `docs/arquitetura.md`, e um padrão novo ou trocado está lá
- [ ] As regras de negócio têm testes de unidade que testam a regra, e cada AC tem um teste de aceite com o ID no título
- [ ] A migração em `drizzle/` corresponde ao schema
- [ ] Os mocks do protótipo que ficaram sem uso foram removidos
- [ ] Os achados Importantes do review viraram issue (ou foram corrigidos neste PR)
- [ ] Abri o preview e percorri a story

**Ao mergear:** a issue é fechada (`Closes #…`) e a story vai para *Done*.
