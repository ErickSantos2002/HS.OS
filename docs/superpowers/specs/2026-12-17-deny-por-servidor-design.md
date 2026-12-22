# Deny por servidor — a config do gateway parar de crescer ao quadrado (cartão #2973)

**Estado (22/12/2026):** código pronto e testado (`app/escopo_mcp.py`,
`scripts/deny-por-servidor.py`); **nada aplicado no gateway**. O formato acompanha
o `deny` que cada agente já tem, em vez do parâmetro global previsto abaixo. Aplicar é escrita na config de TODOS os agentes
(`config.patch` → reload): só com o Erick confirmando, num horário de pouco uso.

> **Correção de 22/12/2026 — a hipótese abaixo não se sustentou.** Só 16 das 455
> falhas tiveram um travamento nos 20 s anteriores; o maior travamento foi de
> 4,9 s (o handshake espera 15 s); e em 21/12 houve 203 travamentos com zero
> falhas. A causa provável é o `config.get` da Vigia (12,7 MB a cada ronda, nos
> dois workers) num túnel lento: 248 de 254 blocos de falha começam com o timeout
> de 30 s de uma leitura. A vazão da rota naqueles dias não foi medida.
>
> **Não é o recesso que explica a parada:** entre 00h e 09h UTC de 17/12, com
> ~120 requisições por hora, caíam 11 a 14 conexões por hora; na manhã de 18/12,
> com ~4.300 por hora, nenhuma. Mas nada impede a rota de piorar de novo, e em
> 05/01/2027 a empresa volta com 10 a 18 mil requisições por hora.
>
> Este desenho continua valendo por outro motivo: encolhe a config e, com ela, o
> `config.get`. A proteção imediata está em `vigia_sessoes._reserva`,
> `client._descartar_conexao` e na compressão do túnel (`scripts/tunel-openclaw.sh`).

## O problema

Desde 16/12/2026 ~09:35 UTC, de 25% a 35% das reconexões da API ao gateway
estouram o handshake (`closed before connect … phase=ws_upgrade` no gateway;
`timed out during opening handshake` na API). Na tela, a lista de agentes
"sumia" (alívio em `f0a13ec`: a tela usa a última lista boa).

A hipótese mais forte, com os números de 10–17/12 do journal do gateway:

- 15/12 12:46 UTC — o ChamadosHS entrou nos Guardis (#2795): +8 ferramentas em
  cada um dos 23 servidores `hsos-bot-*`.
- O `deny` de cada agente é "tudo de `mcp.servers` menos o que é meu", **nome a
  nome** (`_deny_de_mcp`, `app/routers/integracoes.py`). Cresce com
  Guardis × ferramentas: ~67 KB por agente, `agents` = 1,98 MB dos 2,6 MB da
  config (era 1,78 MB em 15/12 00:01).
- `main-thread stall` no gateway: ~50/dia → ~147/dia a partir de 15/12.
  Falhas de handshake: 0 até 16/12, depois 111 e 170 por dia.

**Não provado:** a ligação direta entre um travamento e uma falha de handshake.
A conferência do conserto é a contagem cair.

## O que a doc do OpenClaw (2026.10.34, `docs/tools/multi-agent-sandbox-tools.md`) garante

- "Configured MCP tools use the same policy surface. Their full names are
  `<safe-server>__<safe-tool>`; **globs can target a server namespace**" —
  exemplo `deny: ["docs__delete_*"]`.
- "deny always wins"; "**An MCP server with no allowed tool is omitted.**"

## O desenho

Em `_deny_de_mcp`: servidor do qual o agente não tem NENHUMA ferramenta →
uma entrada `"<servidor>__*"`. Servidor com parte das ferramentas liberadas →
os nomes que faltam, como hoje. Preservados (`_DENY_PRESERVADO`,
`_DENY_NAO_MCP`, `SERVIDOR_ALERTA` nunca negado) sem mudança.

Efeito esperado: o `deny` de cada agente cai de ~1.000 nomes para ~30
entradas; a config, de ~2,6 MB para algumas centenas de KB; e adicionar
ferramenta a um Guardi deixa de mexer na config dos outros 28.

## Riscos e conferência

- ⚠️ **Deny que não casa não dá erro** (14/08: com prefixo `mcp__`, nada foi
  negado e a config "conferia"). Por isso: aplicar primeiro num agente só (o
  `erick-bot`) e conferir com `tools.effective` numa sessão quente que as
  ferramentas `hsos-bot-<outro>__*` sumiram e as próprias ficaram. Só então os
  outros 28.
- O curinga casa com servidor de nome parecido? `hsos-bot-ana-bot__*` não
  alcança `hsos-bot-ana-bot2__x` porque o `__` faz parte do padrão — teste
  trancando isso.
- Rollback: o `openclaw.json.last-good` e o `.bak.*` do gateway; e o cálculo
  antigo continua sendo um parâmetro da função até a conferência.

## Testes (antes do código)

- servidor sem nada meu → `servidor__*`, nenhum nome solto dele;
- servidor com parte minha → só os nomes que faltam;
- alerta nunca negado; preservados mantidos; internet com `alsoAllow` do Radar;
- tamanho: 23 Guardis × 40 ferramentas → `deny` com ≤ 40 entradas.

## Operação

Deploy → script de ensaio mostra o `deny` novo de cada agente e o tamanho da
config → `--aplicar` no `erick-bot` → `tools.effective` → os outros → contar
`closed before connect` e `main-thread stall` por hora no dia seguinte.
