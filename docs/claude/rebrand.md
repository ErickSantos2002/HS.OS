# Rebrand dn.os → HS.OS — o que é dado e o que é hardcoded

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

Boa parte da marca **já é dinâmica**, vinda da tabela `branding` via `frontend/src/hooks/use-branding.ts`:
nome da empresa, cor primária (HSL, aplicada em CSS custom properties), logos claro/escuro, mark,
favicon, ícone do PWA. Trocar isso é dado, não código.

✅ **O rebrand do código fechou em 09/12/2026** (item 5.3 do cartão 2880). O que
ainda diz `dnos`/`dn.os`/`dn.ia` no front é **deliberado** — não "conserte":

| o quê | por quê fica |
|---|---|
| `nomeAntigo` em `lib/chaves-locais.ts` (`dnos_flag_`, `dnos-`, `dnos:`) | migra a chave guardada no navegador de quem já usava |
| `window.dnos = window.hsos` no `LiveArtifactViewer` | artefato vivo salvo no banco chama `window.dnos.query(...)` |
| `dnos_version` lido em `hsos-file.ts`/`UsersPage`/`ExportAgentButton` e escrito pelo `agent_export.py` | arquivo `.dnos` antigo ainda importa; o exportado ainda abre no DN.OS |
| `DB_NAME = "dnos-fs"` em `useFileSystem.ts` | renomear o IndexedDB apaga o que está no navegador |
| rota `/dnos` e `?tab=dnos` | link antigo |
| `DocumentationPage` + `dnos-documentation-yaml.ts` | a documentação herdada, só do admin, rotulada como tal |
| `dnos-escuro`, `dnos-claro`, `chat_dnos`, `apresentacao_mind`, `entregas-minds`, campos `mind*` e `__dnos*` em `lib/video/` | id gravado no projeto de vídeo; quem usa vê só o nome. O teste `estudio-marca` cobra o resto |
| `dnia-b`, `dnia-d`, `dnia-reels`, `fundo-dnia`, `marca-dnia` e o look `dnia`, em `nomesAntigos(...)` | abrem vídeo salvo antes da troca; não aparecem em lista |
| comentários e docstrings | contam de onde veio a decisão — história, não marca |

Saíram no 5.3: o favicon da dn.ia como logo padrão de conector (aparecia em todo
conector de banco), o template "Nexus CRM" (produto da dn.ia), os mocks com
e-mail `@dnia.ai`, os `SKILL.md` herdados em `public/skills/` e o nome
`vite_react_shadcn_ts` do pacote. Os agentes **não** se apresentam como dnOS:
nos 30 dias até 09/12, as 8 respostas que citam "DN.OS" falam da tarefa do Erick
sobre o remix.

**IDs de projeto Supabase de terceiros:** o do `manifest`
(`zozyfhisrbkqvdcsdbfp`) **já saiu**. Resta `kfhojzdcnpuntynodsff` em
`backend/supabase/functions/marketing-analytics-proxy/index.ts:4`, que é arquivo
de referência da portagem — não roda.

Nomes de agentes da instância original (`lia`, `rock`, `milo`, `kira`, `radar`, `sigma`, `rodrigo`)
ainda aparecem nos YAMLs de documentação. **Saíram do `use-agent-avatar.ts` em 10/08** — eram oito
ids fixos que o carregador sondava e que não existem aqui. A resolução do agente **líder/orquestrador** já foi corrigida para ser
dinâmica em vez de assumir "lia" — não reintroduza o hardcode.

⚠️ **Mas não é pela `agent_templates`, como este arquivo dizia até 31/08/2026.**
Quem responde é `agent_profiles.is_leader`, com índice único parcial garantindo
um líder por instalação (ver `agent_profiles_single_leader_idx` no `ROADMAP.md`).
A `agent_templates` tem **zero linhas e zero referências** — nem no backend nem
no front. É tabela herdada do remix, como a `agent_turns`; ler a documentação
antiga levaria alguém a procurar a resolução no lugar errado.
