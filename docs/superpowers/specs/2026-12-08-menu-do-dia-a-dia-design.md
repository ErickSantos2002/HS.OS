# Menu do dia a dia, "Mais" e Sistemas HS (PK-45) — itens 4.1 e 4.2 do cartão 2880

**Trilho** (`AppSidebar.tsx`): só o do dia. Colaborador: Chat, Escritório, Agenda (se tem
Guardi), Conhecimento, Artefatos Vivos, Super agentes. Admin: Chat, Escritório, Agenda,
Pendências, Super agentes, Conhecimento, Artefatos Vivos.

**Mais**: menu que abre de lado, em grupos. Colaborador: Tasks, Arenas. Admin: Agentes
(Skills, Conectores, Analytics) · Ferramentas (Tasks, Automações, Arenas, War room) ·
Sistema (Configurações). Acende quando a página aberta está nele (`paginaNoMais`).
Arenas/Tasks/Automações saem de vez no item 5.1 (PK-46).

**Sistemas HS**: `lib/suite-hs.ts`, dez links de `*.healthsafetytech.com` em aba nova com
`noopener`, copiados da lista da CentralHS. Só links — cada sistema tem login próprio.

Trancas: Escritório logo depois do Chat e Agenda logo depois do Escritório (testes
antigos), trilho com no máximo 7 links, URLs só da HS em https.
