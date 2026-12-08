# Configurações em grupos, com legenda (PK-45) — item 4.3 do cartão 2880

`SettingsPage.tsx`: as abas ganharam `grupo` e `legenda`.

- **Você** — Meu Perfil, Artefatos, Documentação, HS.OS
- **Empresa** (admin) — Empresa, Personalização, Usuários, Feedback
- **Sistema** (admin) — Conectores, Servidor (era "Gateway")

O rótulo do grupo só aparece quando há mais de um (o colaborador vê só "Você", sem
rótulo). A linha de legenda fica logo abaixo das abas e muda com a aba aberta. Os `id`
das abas não mudaram — `?tab=gateway` e os redirecionamentos legados continuam valendo.
