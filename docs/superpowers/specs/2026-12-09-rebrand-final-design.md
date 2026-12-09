# Rebrand final (item 5.3 do cartão 2880) — FEITO 09/12/2026

**Medição antes de mexer.** As "~374 ocorrências" do CLAUDE.md eram de agosto; em
09/12 eram 134 no `frontend/src`, quase todas comentário ou compatibilidade. Os
agentes não se apresentam como dnOS (8 respostas em 30 dias citam "DN.OS", todas
sobre a tarefa do Erick do remix). Nenhum conector usa template da dn.ia
(`integrations.template_id` nulo nas 9 linhas).

**O que saiu (visível ou servido):**
- favicon de `dnia.ai` como logo padrão do `ConnectorLogo` → ícone `Plug`;
- template "Nexus CRM" (`brandDomain: dnia.ai`) e os domínios `dn.*` do mapa de logos;
- mocks de `lib/mock-data.ts` (e-mails `@dnia.ai`, sem importador; os tipos ficam);
- `public/skills/export-agent` e `public/skills/superagent-onboards` (SKILL.md do
  dn.os com Supabase/Lovable, sem referência no código, servidos publicamente);
- `"name": "vite_react_shadcn_ts"` → `hsos-frontend` (package.json e lock).

**O que fica, deliberado:** a tabela da seção "Rebrand" do CLAUDE.md — migração de
chaves locais, `window.dnos` dos artefatos salvos, `dnos_version` dos arquivos
exportados, IndexedDB `dnos-fs`, rota `/dnos`, a Documentação técnica herdada
(admin) e os comentários que contam a origem.
