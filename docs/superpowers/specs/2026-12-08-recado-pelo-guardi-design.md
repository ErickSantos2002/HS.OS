# Recado pelo Guardi — design

08/12/2026. Pedido do Erick, depois de o Nicholson pedir ao Midas (07/12 19:20)
"envie para eles esse questionamento" sobre a cobrança da TIC Trens e o Midas
responder, com razão, que não tinha como.

## Por quê

O Nicholson conversa com os agentes especialistas (Midas, Nina, Radar e os
demais) e, cada vez mais, pede que eles **mandem algo a alguém** da empresa.
Os colaboradores não falam com os especialistas: leem o próprio Guardi. "Se
eles não receberem isso do Midas, é como se eles não fossem avisados" (Erick,
30/11, sobre as Pendências do Financeiro). Hoje o pedido morre na conversa.

Precedente que funciona: o `financeiro_repasse` (spec
`2026-11-30-pendencias-do-financeiro-design.md`) grava o texto do Midas
**verbatim** como recado na conversa da pessoa com o Guardi dela (push pelo
trigger) e abre um turno mudo do Guardi para ele saber do assunto. Este recurso
generaliza isso para "sob pedido", com quem pediu identificado de verdade.

## Objetivos

- Quem tem permissão (hoje Nicholson e Erick) pede a um especialista "manda
  isso para a Ellen e o André"; o agente **prepara** o recado.
- Na conversa de quem pediu aparece um cartão: destinatários, texto exato,
  opção "Pedir resposta", [Enviar] [Cancelar]. Nada sai sem o clique.
- Enviado, cada destinatário recebe na conversa com o **próprio Guardi** o
  recado verbatim, com push; o Guardi recebe um turno mudo com o recado como
  dado, para responder se a pessoa perguntar depois.
- Com "Pedir resposta", o recado chega com o botão "Responder a <nome>"; a
  resposta volta verbatim à conversa de quem pediu com o agente que mandou, e
  o agente recebe um turno para saber (e retomar, se fizer sentido).

## Não-objetivos (v1)

- Guardi mandando recado (Guardi → Guardi). Só especialistas.
- Destinatário sem Guardi, gente de fora da empresa, canal ou grupo.
- Anexo no recado. Editar o texto no cartão (cancela e pede de novo).
- Mais de uma resposta por destinatário; conversa contínua pelo recado.

## Anti-objetivos (falha mesmo funcionando)

- Recado que sai sem o clique de quem pediu.
- Remetente decidido pelo que o agente diz (o MCP é chamado pelo modelo; o
  modelo pode ter lido uma página plantada — o Radar tem `web_fetch`).
- Guardi reescrevendo o recado (o texto chega exato, como no repasse).
- Turno mudo que vira mensagem ("Vou guardar isso…") ou que atropela uma
  conversa em curso da pessoa com o Guardi.
- Ferramenta nova aberta a agente que não deveria tê-la (o deny é fail-closed;
  continua sendo).

## Abordagens consideradas

1. **Cartão com Enviar + crachá (escolhida).** Ferramenta MCP por agente que só
   PREPARA; o envio é um clique de quem pediu, identificado pelo crachá do
   turno. Custa um cartão a mais; protege de destinatário errado ("eles"
   ambíguo) e de injeção. Mesmo padrão do e-mail do Guardi (`email_aprovacao`).
2. **Envio direto pela ferramenta.** Mais rápido; um erro de destinatário ou um
   texto plantado chega ao colaborador sem ninguém ver. Recusada pelo Erick.
3. **Pelo `avisar_administrador` com o Erick repassando.** Já existe, mas põe o
   Erick no meio de todo recado. Não escala e não é o que se pediu.

Decisões do Erick (08/12): cartão com Enviar; o Radar entra (só com cartão);
resposta **opcional por recado** — "às vezes ele quer enviar só por enviar, e às
vezes quer de volta uma resposta".

## O desenho

### Ferramenta e servidor

- Servidor MCP por agente `hsos-recado-<agent_id>`, rota
  `POST /mcp/recado/{agent_id}/{assinatura}` (novo `app/routers/mcp_recado.py`),
  mesmo molde de `mcp_email`/`mcp_bot`: header `GUARDRAILS_API_TOKEN`
  (`exige_segredo`) + HMAC na URL com `ANEXOS_MCP_SEGREDO` e domínio
  `"recado:"+id`; JSON-RPC à mão (`initialize`, `tools/list`, `tools/call`).
- Uma ferramenta, `preparar_recado`:
  - `destinatarios`: lista de nomes ou e-mails (1 a 10);
  - `assunto`: uma linha (≤ 200);
  - `texto`: o recado, escrito PARA o destinatário (≤ 4.000);
  - `pede_resposta`: booleano — o agente marca pelo pedido ("pergunta a eles",
    "me diz o que responderem" → true; "avisa", "manda" → false).
- Retorno ao agente: "Preparado — aparece para <remetente> como cartão; só sai
  quando ele clicar em Enviar." Não diga que enviou.

### Quem pede (crachá, obrigatório)

- O plugin `hsos-cracha` passa a carimbar também `hsos-recado-*`
  (`ALVO = /^(?:mcp__)?hsos-(?:email|bot|recado)-/`); a rota tira o `_cracha`
  com `ler_cracha` como as outras.
- **Sem crachá válido de sessão de pessoa = recusa** (não há dedução por
  `agent_runs` aqui).
- ⚠️ **Sessão de pessoa não basta** (achado do builder check): os turnos
  automáticos usam a MESMA chave `agent:<id>:hsos-<user>` — o setor do Midas e
  o vigia do Radar rodam na sessão do Erick; a retomada do pedido e a volta
  deste recurso, na do remetente. Por isso o `run` do crachá tem de ter a
  forma do envio da tela (`hsos-<uuid>`, sem palavra no meio) **e** existir em
  `agent_runs` com `user_id` = a pessoa do crachá. Run vazio, `hsos-varredura-`,
  `hsos-pedido-`, `hsos-lembrete-`, `hsos-recado-`: recusa. Isso também corta
  o recado em cadeia (a volta preparando outro recado). Conferir na
  construção que o `ctx.runId` do plugin é o `idempotencyKey` que gravamos —
  o CLAUDE.md diz que o gateway devolve `runId` igual a ele; se não for, a
  regra não se sustenta e é preciso parar e repensar.
- A pessoa do crachá tem de estar em `app_settings.recados.remetentes`
  (lista de user_id; nasce com Nicholson e Erick) **e** poder ver o agente
  (`_pode_ver`). O agente do crachá tem de ser o da URL.

### Destinatários

- Resolvidos pelo servidor entre usuários **ativos com Guardi**
  (`agent_profiles.dono_id`): e-mail exato, nome completo ou primeiro nome,
  sem acento e sem caixa.
- Nome que não casa ou casa com mais de um: a ferramenta devolve erro com os
  candidatos ("Ellen: Ellen Souza ou Ellen Lima?") para o agente perguntar.
  Nada é criado com destinatário ambíguo.
- O remetente não é destinatário de si mesmo (recusa).

### Banco (migração 053, `service_role`, RLS ligada)

- `recados`: `id, agent_id, remetente_id, assunto, texto, pede_resposta,
  status (pendente|enviado|cancelado|vencido), criado_em, decidido_em,
  mensagem_id` (o cartão na conversa do remetente).
- `recado_destinos`: `id, recado_id, destinatario_id, guardi_id,
  mensagem_id` (o recado na conversa do Guardi), `turno
  (agendado|feito|pulado|erro), turno_em, turno_desde, disparando_em,
  resposta, respondido_em, volta (agendada|feita|pulada|erro)`, mais os campos
  de lease/adiamento da volta (mesmo molde de `pedidos_agente`).

### Cartão de quem pediu

- `preparar_recado` grava `recados` (pendente) e uma mensagem do agente na
  conversa remetente × agente com `media [{type: "recado_aprovacao", id}]`.
- `GET /recados/{id}` (só o remetente; 404 aos outros) devolve destinatários,
  assunto, texto, `pede_resposta`, status.
- `POST /recados/{id}/enviar` `{pede_resposta}` — só o remetente; condicional a
  `pendente` (409 se não); vale 24 h (depois `vencido`). Na MESMA transação:
  status `enviado`; um `recado_destinos` por destinatário (Guardi relido agora:
  quem perdeu o Guardi ou o login no meio é pulado e aparece no cartão); o
  recado em cada conversa destinatário × Guardi:
  `📨 **Recado de <Remetente>** (via <Agente>) — <assunto>\n\n<texto>`
  com `media [{type: "recado", id: <destino>}]` quando pede resposta.
  Push pelo trigger de sempre.
- `POST /recados/{id}/cancelar` — só o remetente, condicional a `pendente`.
- Front: `CartaoRecadoAprovacao` (desktop `ChatPage`, celular `Midia`),
  molde do `CartaoAprovacaoEmail`.

### Turno mudo do Guardi

- Etapa nova na `passada` do disparador (`recados.etapa_turnos`, molde de
  `pedidos.etapa_retomadas`): reserva com lease, adia 2 min enquanto a pessoa
  tem turno aberto com o Guardi, `pulado` após 30 min (o recado já foi
  entregue; o turno é só contexto).
- Mensagem `[Recado de <Remetente> — <destinatário>]` com o recado em
  `como_dado_externo`, pedindo só `NO_REPLY` e dizendo o que fazer se a pessoa
  perguntar (e, se pede resposta, que ela responde pelo botão).
- ⚠️ **Em run `hsos-recado-` nenhuma ferramenta carimbada funciona**: as rotas
  `hsos-email-*`, `hsos-bot-*` e `hsos-recado-*` recusam quando o `run` do
  crachá começa com `hsos-recado-` (helper compartilhado, usado nas três).
  O turno mudo não precisa de ferramenta, e o texto dele foi escrito por um
  especialista que pode ter lido uma página plantada (o Radar tem `web_fetch`);
  o clique do remetente não pega instrução escondida. Decisão do Claude no
  builder check — o repasse do Midas não trava porque o texto vem do DataCore.
- Run com prefixo `hsos-recado-`: entra na tupla silenciosa do
  `colher_resposta` (sem recuo, vazio = silêncio) e o cabeçalho
  `[Recado de ` em `CABECALHOS_VARREDURA` (o `/recuperar` não traz nada).

### A volta (quando pede resposta)

- `CartaoRecado` na conversa do destinatário com "Responder a <Remetente>"
  (só o destinatário; uma resposta; 409 na segunda).
- `POST /recados/destinos/{id}/responder` `{texto}` — na MESMA transação:
  grava a resposta; insere na conversa remetente × agente
  `↩️ **<Destinatário> respondeu ao recado** — <assunto>\n\n<resposta>`
  (push pelo trigger); agenda a volta.
- **Uma volta por resposta** (decisão do Claude): cada destinatário que
  responde gera sua mensagem e seu turno — como no WhatsApp. O turno é mudo
  por padrão, então dez respostas são dez mensagens, não vinte.
- Volta = turno do agente na sessão do remetente (mesma etapa, mesmo lease e
  adiamento), resposta como dado externo, "retome se havia algo a fazer com
  isso; senão `NO_REPLY`" — o mesmo contrato da retomada do pedido com volta.

### Quais agentes

- **Lista fixa** (decisão do Claude, pela direção de 05/11 — os especialistas
  são do Nicholson): `midas`, `nina`, `atlas`, `flow`, `bruce` e `radar`.
  Agente criado depois pela tela não ganha a ferramenta. O `bruce` também
  atende a Lidisay; ela não está em `remetentes`, então não manda recado.
  Declarar `hsos-recado-<id>` e pôr as ferramentas no `alsoAllow` só deles; o
  deny recalculado (`_deny_de_mcp`) nega a todo o resto, Guardis inclusive.
- Ponteiro curto no `AGENTS.md` de cada um ("pedido para mandar algo a alguém
  da empresa = `preparar_recado`; nunca diga que enviou") — **medir o teto**
  antes de gravar. A conferência é perguntar ao agente, não reler o arquivo.

## Operação (em ordem)

1. Migração 053 (o Claude aplica com o script admin e confere o efeito).
2. Deploy do backend e do front.
3. Plugin do crachá com o `ALVO` novo na VPS do gateway — **escrita no gateway:
   mostrar a mudança e confirmar antes**.
4. Publicar as entradas `hsos-recado-*` e recalcular o escopo — o script
   mostra o ensaio ao Erick antes do `--aplicar`.
5. Ponteiros nos `AGENTS.md`; conferir perguntando.
6. Teste real: Erick pede ao Midas um recado para ele mesmo não vale (recusa);
   para alguém do time de TI, com e sem "pedir resposta".

## O que fica com quem constrói

- Nomes exatos de tabela/coluna, textos dos botões, a forma do erro de
  destinatário ambíguo, e onde ficam as regras puras (`app/recados.py`).
- Testes no padrão do repo (docstring com o que o defeito custaria):
  remetente pelo crachá e não pelo argumento; recusa sem crachá; recusa em
  run automático na sessão da pessoa; ferramenta recusada em run
  `hsos-recado-`; ambíguo não
  cria nada; segundo clique 409; turno mudo silencioso e adiado com turno
  aberto; volta só com `pede_resposta`; deny nega a ferramenta a Guardi.
- Entrada no changelog (novidade, minor).
