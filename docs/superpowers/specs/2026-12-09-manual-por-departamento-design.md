# Manual do HS.OS por departamento (item 4.8 do cartão 2880 · PK-40 · cartão 2830) — FEITO 09/12/2026

**Problema.** O que o colaborador achava como "Documentação" em Configurações era o
documento técnico herdado do dn.os (tabela de edge functions, buckets do Supabase,
"signed URL de 6 horas") — não descreve mais o sistema e enganava. E ninguém tinha
onde aprender a usar o Guardi além do "oi" (achado 01-44 da análise de 23/11).

**O que saiu.**
- Aba **Manual** em Configurações (grupo "Você", todo mundo), também em `/manual`:
  primeira semana (5 dias, cada um com um pedido para experimentar), pedidos prontos
  por setor com **o setor da pessoa primeiro** (`profiles.departamento`), um bloco
  "Para todo mundo" e dicas.
- **"Levar ao Guardi"** põe o pedido no campo da conversa com o Guardi da pessoa,
  pelo mesmo handoff do Encaminhar (`guardarParaOGuardi`, agora com `puro`: sem a
  citação "Encaminhada de", somado ao rascunho). Nada é enviado sozinho. Sem Guardi,
  só "Copiar". O que está `[entre colchetes]` é destacado — é o que trocar.
- A **Documentação técnica** ficou só para o administrador (grupo "Sistema"); o link
  antigo `?tab=documentation` leva o colaborador ao Manual.

**De onde vem o conteúdo.** `frontend/src/lib/manual.ts`, escrito a partir do
catálogo da tela Capacidade (`backend/app/capacidade_assuntos.py`) — só pede o que o
Guardi faz. O manual não promete acesso: aponta para a "Capacidade", que pergunta a
cada sistema o que o login da pessoa permite.

**Fica de fora / a fazer.** Consultoria (1 pessoa) não tem bloco próprio — vê "Para
todo mundo". Marketing ficou curto: a internet do Guardi só está ligada no erick-bot.
Validar os pedidos com os coordenadores de cada setor e ajustar o texto (o risco do
achado 01-44: "documentação que envelhece igual a código" — ao tirar uma consulta do
Guardi, tirar o pedido do manual).
