# Saída do Supabase e o estado híbrido

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

Estado em 21/12/2026: o front não chama mais o Supabase. O que sobra é `frontend/src/integrations/supabase/` (`client.ts`, que lança se usado, e `types.ts`, ainda importado por tipo), o código arquivado em `frontend/src/_legado/` e as Edge Functions de referência em `backend/supabase/functions/` (`_portado/`, `_pausado/`, `_shared/`).

Sair do Supabase é substituir **cinco** subsistemas, não só o banco:

⚠️ **"Substituto pronto" e "a tela usa" são colunas diferentes**, e juntá-las já
escondeu telas quebradas em produção. O placar tem que separar as duas:

| Subsistema | Substituto | Front religado | Destino |
|---|---|---|---|
| Auth | ✅ | ✅ **completo** | JWT próprio (PyJWT + bcrypt) |
| Storage | ✅ | ✅ **completo** | Cloudflare R2 (`app/armazenamento.py`); `UPLOADS_DIR` aposentado em 13/10/2026 |
| Realtime (`postgres_changes`) | ✅ | ✅ **completo** | WebSocket + LISTEN/NOTIFY, `app/escuta_banco.py` |
| Edge Functions | ✅ **73 de 73** | ✅ sem pendências | routers FastAPI |
| Banco (via RLS, direto do browser) | ✅ ~145 rotas | ✅ **0 chamadas vivas** | endpoints FastAPI |

O **banco saiu inteiro** em 10/08/2026: das 185 chamadas `.from("…")` originais,
**zero** continuam vivas, nenhum arquivo chama `functions.invoke`, e o único
lugar que ainda menciona o Supabase fora de comentário é o próprio
`integrations/supabase/client.ts` — que existe só para lançar quando alguém o
usar. O front está limpo.
O **Realtime saiu inteiro**: a captura é por trigger + `pg_notify`, o backend
roteia por `channel_id`/`user_id`/`agent_id`, e nenhum arquivo abre mais
`supabase.channel(...)`. Ver `docs/PLANO-REALTIME.md`.

### Realtime: `Hub.publicar` e o tráfego de volta no `/ws`

⚠️ **`Hub.publicar` é SÍNCRONO e tem três argumentos: `(topico, tipo, dados)`.**
Chamar com dois — empacotando o `tipo` dentro do dicionário — levanta
`TypeError`, e dar `await` numa função que não é corrotina levanta outro. O
`mcp_alerta` fazia as duas coisas, dentro de um `try/except` que virava
`logger.warning`: **o push do alerta ao administrador nunca funcionou**, e o
sininho só acendia quando a pessoa recarregava a tela. Ficou assim por semanas
porque o registro no banco funcionava e ninguém conferia o efeito ao vivo.
Corrigido em 26/08/2026, encontrado ao testar o guardião de agendamentos, que usa
o mesmo caminho. Os outros doze chamadores sempre passaram os três.

O `/ws` também aceita tráfego **de volta**, para o que é efêmero e não deve
tocar o banco: hoje só o "fulano está digitando". O navegador manda
`{tipo: "digitando", topico: "canal:<id>"}` e o servidor republica no tópico —
depois de conferir que a conexão já assina esse tópico, o que só acontece para
membro do canal. O `userId` sai do token, nunca do payload.

O placar atualizado e a forma de medi-lo estão em `docs/ROADMAP.md`.

### O placar das Edge Functions

**`backend/supabase/` era um placar, e ele fechou em 11/08/2026.** Não há mais Edge Function
por portar: 65 viraram endpoints FastAPI e 8 foram arquivadas em `_pausado/` por decisão —
Arena, war room, voz e a `turn-reconciler`. A última tem o porquê escrito em
[`docs/DECISAO-RECONCILIADOR.md`](docs/DECISAO-RECONCILIADOR.md): ela existia para consertar
uma entrega que se perdia, e o nosso desenho **puxa** a resposta do gateway em vez de esperar
que a empurrem — o buraco que ela tapava não existe aqui.

### O estado híbrido (texto histórico — a ponta Supabase já saiu)

O sistema está no meio da travessia e **as duas arquiteturas convivem**:

```
                    ┌─► backend/app/  (FastAPI + Postgres próprio)   ← o alvo
React SPA (Vite) ───┤        └─► OpenClaw Gateway (WebSocket, via túnel SSH)
                    └─► Supabase      (o que ainda não foi portado)  ← em remoção
```

O que **já é nosso**: autenticação (com troca de senha), marca, perfis, gateway, agentes (ciclo
completo — criar, editar, sincronizar, verificar modelo, liderança, acesso, excluir, exportar,
arquivos do workspace), **conversa com agente**, **canais** (com resposta de agente),
**arquivos** (incluindo gerar PDF e DOCX), **integrações** e a infra de **tempo real**.
Automações, tarefas e arenas foram portadas e depois **aposentadas** (09/12/2026, sem uso:
0 linhas desde sempre); as tabelas seguem no banco até a migração de limpeza. O resto ainda chama o Supabase.

**Regra ao portar escrita que toca as duas pontas: gateway primeiro, banco depois.** `PATCH
/agents/{id}` escreve nome e modelo no gateway **antes** de tocar no banco e aborta com 502 se ele
recusar — nada muda em lugar nenhum. As edges herdadas faziam o contrário (gravavam no banco e
seguiam com um `openclaw_warning` que a UI ignorava), e com o gateway fora do ar o banco passava a
dizer um modelo enquanto o agente rodava outro. Campos que só existem no banco (persona, skills,
crons, acesso) continuam editáveis com o gateway fora — travá-los seria pior.

Telas não portadas **falham de forma visível e nomeada**, de propósito — some sem explicação é pior
do que aparecer quebrado. Dois mecanismos fazem isso, e ambos devem ser respeitados ao portar:

- `gatewayNaoPortado("<área>")` em `frontend/src/lib/gateway.ts` — marca caminhos que falavam com o
  gateway direto do navegador
- O Proxy em `frontend/src/integrations/supabase/client.ts` — sem as variáveis do Supabase, o client
  não é criado e lança no primeiro uso, em vez de derrubar a aplicação no boot

### Arquivos gerados — não editar à mão

- `frontend/src/integrations/supabase/types.ts` (~2950 linhas) — tipos do banco, regerados pelo Supabase CLI
- `frontend/src/integrations/supabase/client.ts` — tem o header "automatically generated"

`client.ts` tem uma particularidade real: um `fetch` customizado que remove o header `Authorization`
quando a chave é do formato novo e opaco (`sb_publishable_` / `sb_secret_`), mandando só `apikey`.
Não "simplifique" isso.
