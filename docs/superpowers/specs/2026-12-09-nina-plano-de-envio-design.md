# Nina com mãos — o "Plano de envio" (o Oráculo que o Nicholson pediu)

09/12/2026. Cartão TaskHS #2895. Desenho conversado com o Erick nesta data.

## Por quê

Em 28/11/2026 o Nicholson pediu ao Midas: *"Solicite a erick que crie o oraculo,
ele fala e pede a todos os agentes, ele envia email e ele fala e envia dm e entre
canais, ele cria canais, ele tem permissao de admin, coloque como exemplo essa
situacao que encontramos aqui, nesse momento eu enviaria dm e enviaria email para
as pessoas direto do oraculo."* A situação era o levantamento das 29
oportunidades de serviço paradas no HSGrowth, que precisava chegar à Ellen, à
Leti e ao André pedindo rastreamento. O pedido ficou um alerta sem volta.

O que ele quer: **agir na hora sobre o que um agente descobriu**, sem trocar de
tela e sem fazer à mão. "Admin" não é poder amplo — o Erick esclareceu que, mesmo
administrador, o Nicholson não criaria canal, porque teria de fazê-lo na mão. O
valor é o agente fazer.

## Decisões do Erick (09/12)

- **Não criar um agente novo: a Nina ganha as mãos.** Ela já é o ponto de
  contato dele e a única que aciona os outros agentes (`agentToAgent.allow` =
  atlas, bruce, flow, midas, nina, radar; só ela sem `sessions_send` negado).
  Depois de pronto, avisar o Nicholson de que o "Oráculo" virou a Nina.
- **E-mail sai da caixa do próprio Nicholson, com a assinatura dele.**
- **DM vai pelo Guardi** da pessoa (o Recado pelo Guardi, de 08/12), não como
  mensagem direta Nicholson ↔ pessoa.
- **Canais: criar e escrever, sem admin amplo.**
- **Um cartão único por pedido** ("Plano de envio"), com os itens marcáveis e
  **Enviar tudo** — não um cartão por ação.

## Objetivos

- O Nicholson pede à Nina, numa frase, algo como "manda DM e e-mail para a
  Ellen, a Leti e o André cobrando o rastreamento, e abre um canal com os três".
- A Nina monta **um** Plano de envio: cada item é um recado pelo Guardi, um
  e-mail da caixa dele, a criação de um canal ou uma mensagem num canal.
- Na conversa dele com a Nina aparece um cartão com todos os itens, cada um com
  o destino e o texto exatos, marcados por padrão; ele desmarca o que não quer e
  clica **Enviar tudo** (ou **Cancelar**). Nada sai sem esse clique.
- Depois do clique, o cartão mostra o resultado **item a item** (enviado, falhou
  e por quê) — uma falha não desfaz nem bloqueia os outros.

## Não-objetivos (v1)

- Agente novo chamado Oráculo.
- Poder de administrador para a Nina ou para o Nicholson (usuários, agentes,
  configurações) — só as quatro ações acima.
- DM direta Nicholson ↔ pessoa em nome dele.
- Editar texto dentro do cartão: cancela e pede outra versão à Nina.
- Plano de envio para outros remetentes além do Nicholson (o Erick segue com o
  `preparar_recado` nos especialistas e o e-mail no `erick-bot`).
- Anexo em e-mail ou recado do plano; e-mail para fora da empresa fica como o
  e-mail do Guardi já trata (o validador de endereços decide).
- A Nina responder no canal que criou (ela não é membro; ver Canais).

## Anti-objetivos (falha mesmo funcionando)

- Qualquer item que sai sem o clique do Nicholson.
- Remetente decidido pelo que o modelo diz: quem pede vem do crachá do turno,
  como no Recado e no e-mail.
- O cartão mostrar uma coisa e enviar outra (texto, destinatários, membros do
  canal): o envio executa o que foi gravado, e o e-mail confere o hash do
  rascunho como já faz hoje.
- A caixa do Nicholson usada fora de um turno dele (cron, briefing, o Erick
  conversando com a Nina, retomada de pedido).
- A Nina passar a ser tratada como Guardi em algum canto do sistema
  (varredura, listas, "não entra em canal") por causa do e-mail.
- `AGENTS.md` da Nina estourar o teto e ser cortado em silêncio.

## Abordagens consideradas

1. **A Nina ganha as mãos (escolhida).** Um único ponto de contato, com a
   conversa e o contexto que ele já tem; reaproveita e-mail, recado e o
   `agentToAgent` existentes. Custa ~1.500 dos ~5.400 caracteres livres no
   `AGENTS.md` (34.568 de 40.000 em 09/12) e algumas ferramentas a mais.
2. **Agente novo, o Oráculo.** Literal ao pedido, mas teria de acionar os
   agentes — ou vira uma segunda Nina, ou repassa a ela, e o contexto se perde
   no meio; dois lugares para pedir a mesma coisa.
3. **Liberar na tela** criar canal e escrever para o Nicholson. Descartada: ele
   não faria à mão — o valor é o agente fazer.

Dentro da 1, **cartão único** (escolha do Erick) em vez de um cartão por ação:
no exemplo seriam seis cliques.

## O desenho

### Uma ferramenta, um servidor

- Servidor MCP `hsos-plano-nina`, rota `POST /mcp/plano/{agent_id}/{assinatura}`
  (novo `app/routers/mcp_plano.py`), molde de `mcp_recado`: header
  `GUARDRAILS_API_TOKEN` (`exige_segredo`) + HMAC na URL com
  `ANEXOS_MCP_SEGREDO` e domínio `"plano:" + id`; JSON-RPC à mão.
- **Só a Nina** recebe a entrada (lista fixa, como o Recado). O deny
  recalculado (`_deny_de_mcp`) nega a todos os outros.
- Uma ferramenta, `preparar_plano_de_envio`, com `titulo` (uma linha) e
  `itens` (1 a 20), cada um de um tipo:
  - `recado` — `destinatarios` (nomes ou e-mails), `assunto`, `texto`,
    `pede_resposta`. Mesmas regras do `preparar_recado`.
  - `email` — `para`, `cc` (opcional), `assunto`, `corpo`. Corpo escapado e
    assinatura dele, como no `email_preparar`. **`para`/`cc` aceitam nome de
    pessoa ou endereço** (ver "Quem é quem").
  - `canal_criar` — `nome`, `descricao` (opcional), `membros` (**só pessoas**,
    por nome ou e-mail — decisão do Erick, 09/12), `primeira_mensagem`
    (opcional).
  - `canal_escrever` — `canal` (nome ou id), `texto`.

### Quem é quem — um resolvedor para os três tipos

*(Decisão do Claude no builder check, 09/12.)* A Nina não tem de onde tirar o
e-mail da Ellen, e endereço deduzido pelo modelo saindo da caixa do CEO é
exatamente o "dado deduzido com a confiança de um fato". Por isso **o servidor
resolve nomes nos três tipos** (`recado`, `email`, `canal_criar`), com o mesmo
resolvedor:

- nome completo, primeiro nome ou e-mail exato, sem acento e sem caixa, entre
  os usuários **ativos** do HS.OS (`profiles`); no `recado`, só entre quem tem
  Guardi, como hoje;
- ambíguo ou não encontrado = item irresolvível, com candidatos ("Ellen: Ellen
  Domingos ou Ellen Lima?") — entra no "tudo ou nada";
- no `email`, um **endereço literal** que não é de ninguém cadastrado continua
  aceito (o `validar_enderecos` confere o formato), mas aparece no cartão
  marcado **"fora do cadastro"** para o Nicholson ver antes de clicar;
- `dados` do item grava o resolvido (nome + endereço), que é o que o cartão
  mostra e o que o envio usa.
- Retorno à Nina: "Preparado — aparece para o Nicholson como um cartão; nada sai
  até ele clicar em Enviar tudo." Nunca diga que enviou.
- **Tudo ou nada na preparação:** se algum item não resolve (nome ambíguo,
  canal inexistente, endereço inválido), nada é gravado e a ferramenta devolve
  a lista dos problemas com candidatos, para a Nina perguntar. Um plano nunca
  nasce pela metade.
- A Nina **perde o `preparar_recado`**: duas ferramentas que fazem recado
  confundem o modelo. Recado da Nina passa a ser sempre pelo plano (um plano de
  um item é válido).

### Quem pede (crachá, obrigatório)

- O plugin `hsos-cracha` passa a carimbar também `hsos-plano-*`
  (`ALVO = /^(?:mcp__)?hsos-(?:email|bot|recado|plano)-/`).
- Mesma regra do Recado, sem dedução por `agent_runs`: crachá válido de sessão
  de pessoa; `run` com a forma do envio da tela (`run_de_pessoa`) **e**
  existente em `agent_runs` com `user_id` = a pessoa do crachá. Turno
  automático na mesma sessão (briefing, retomada, volta de recado) = recusa.
- A pessoa do crachá tem de ser **o dono do e-mail da Nina** (o Nicholson —
  ver abaixo). Qualquer outra pessoa conversando com a Nina recebe recusa
  nomeada ("o Plano de envio é do Nicholson").

### E-mail da caixa dele

- **Campo novo `agent_profiles.email_dono_id`** (migração 059), separado do
  `dono_id`. Motivo: em vários lugares `dono_id IS NOT NULL` quer dizer "é
  Guardi" (`_bots_pessoais_entre` recusa Guardi em canal, a varredura, as
  listas); reaproveitá-lo faria a Nina virar Guardi. Para os Guardis
  existentes, `email_dono_id` é preenchido igual ao `dono_id`, e o `mcp_email`
  e `contas.bot_com_email_do` passam a ler `email_dono_id` — um único
  significado para "de quem é a caixa que este agente usa".
- Nina: `email_dono_id` = Nicholson, `email_ligado = true`.
- **"Conectar e-mail"** em Configurações → Perfil passa a aparecer para quem é
  `email_dono_id` de algum agente com e-mail ligado (hoje só Guardi). O
  Nicholson conecta a conta Microsoft uma vez e cadastra a assinatura lá
  mesmo — passo dele, fora do código.
- Item `email` do plano: na preparação, o servidor cria o **rascunho no
  Outlook dele** pelo mesmo caminho do `email_preparar` (grava
  `email_pendentes`, mas **sem** cartão próprio — o item aponta para o
  pendente). No envio, cada e-mail passa pela mesma lógica do
  `POST /email/pendentes/{id}/enviar`: relê o rascunho e confere o hash
  guardado na preparação. Rascunho apagado ou mudado no Outlook = item falha
  com o motivo; os outros seguem.
- A Nina **não** ganha as outras ferramentas de e-mail (ler caixa, listar,
  marcar) no v1 — só preparar dentro do plano. Ler a caixa do CEO é outro
  assunto e outra conversa.

### Recado pelo Guardi

- Item `recado` reusa `app/recados.py`: resolução entre usuários ativos com
  Guardi, recusa de ambíguo com candidatos, o remetente não é destinatário de
  si mesmo. Na preparação grava `recados` (pendente) **sem** cartão próprio.
- No envio, cada item chama o mesmo `recados.enviar` (destinos, mensagem na
  conversa do Guardi, turno mudo, volta com "Responder a Nicholson" quando
  `pede_resposta`). A volta cai na conversa Nicholson × Nina, como hoje.

### Canais

- **Criar** (`canal_criar`): no envio, cria pelo mesmo caminho transacional do
  `POST /channels` (extraído para uma função usada pelos dois), com
  `created_by` = Nicholson, ele como primeiro membro, os `membros` resolvidos
  e **tipo privado**, **sem agente nenhum** (decisão do Erick: os especialistas
  são do Nicholson; agente no canal fica para depois, se ele sentir falta).
  Membro desativado recusa. ⚠️ A função extraída roda como `service_role` no
  caminho do plano: como `authenticated` ela esbarra na policy da 015 ("só admin
  cria canal") e o Nicholson é `colaborador`.
  É a **única** porta pela qual um não-administrador cria canal: a rota da tela
  continua `exige_papel("administrador")` (decisão de 01/09/2026 intacta).
- **Escrever** (`canal_escrever`): só em canal do qual o **Nicholson é
  membro** e que **não é DM** (`type <> 'dm'`), resolvido na preparação (nome
  ambíguo, canal fora dele ou DM = item recusado; a recusa de DM diz que
  mensagem a uma pessoa vai por recado). *(Decisão do Claude no builder check:
  postar como agente dentro da DM Nicholson ↔ pessoa seria a "DM em nome dele"
  que o Erick trocou pelo Recado.)* Se o canal tem `so_alguns_escrevem`, o Nicholson tem de ser
  escritor.
- **A mensagem sai como a Nina**, `author_type = 'agent'`, terminando com
  `— a pedido do Nicholson`, e notifica os membros humanos como a resposta de
  agente já faz. A Nina **não** entra como membro do canal: os colaboradores
  não têm acesso a ela (`allowed_user_ids` = Nicholson e Erick) e o trigger da
  014 recusaria o par. Consequência: mencionar a Nina no canal não a aciona —
  aceitável no v1.
- `primeira_mensagem` do `canal_criar` sai do mesmo jeito, logo depois de criar.

### O cartão

- Tabelas novas (migração 059, `service_role`, RLS ligada):
  - `planos_envio`: `id, agent_id, remetente_id, titulo, status
    (pendente|enviado|cancelado|vencido), criado_em, decidido_em, mensagem_id`.
  - `planos_envio_itens`: `id, plano_id, ordem, tipo, dados jsonb` (o que o
    cartão mostra: destinos resolvidos, assunto, texto, membros), `ref_id`
    (o `recados.id` ou `email_pendentes.id`, quando houver), `marcado`,
    `status (pendente|enviado|pulado|erro)`, `erro`.
- A preparação grava o plano e uma mensagem da Nina na conversa
  Nicholson × Nina com `media [{type: "plano_envio", id}]`.
- `GET /planos/{id}` — só o remetente (404 aos outros).
- `POST /planos/{id}/enviar` `{itens: [ids marcados]}` — só o remetente;
  condicional a `pendente` (409 se não); vale 24 h (depois `vencido`). Marca o
  plano `enviado` numa transação curta e executa os itens **em ordem, um a um**,
  cada um com o próprio resultado gravado; desmarcados viram `pulado`. ⚠️ A
  chamada à Microsoft fica fora de transação, como no envio de e-mail de hoje
  (o rollback desfazia o `erro`). Devolve o resultado por item.
- `POST /planos/{id}/cancelar` — só o remetente, condicional a `pendente`;
  cancela também os recados pendentes e descarta os rascunhos do plano.
- Front: `CartaoPlanoEnvio` (desktop `ChatPage` e celular `Midia`), molde do
  `CartaoRecadoAprovacao`/`CartaoAprovacaoEmail`: título; um bloco por item com
  ícone do tipo, destino(s) e texto completo (recolhível se longo), caixa de
  marcar; rodapé com **Enviar tudo** (conta quantos marcados) e **Cancelar**.
  Depois do envio, cada bloco mostra ✅ / ⚠️ com o motivo.

```
┌ Plano de envio — Cobrança do rastreamento (29 oportunidades) ┐
│ ☑ 📨 Recado → Ellen, Leti, André  (pede resposta)             │
│      "Pessoal, levantei 29 oportunidades de serviço paradas…" │
│ ☑ ✉️  E-mail de nicholson.pimentel@… → ellen@…, leti@…, andre@ │
│      Assunto: Rastreamento das oportunidades paradas          │
│ ☑ #  Criar canal privado "rastreamento-servicos"              │
│      Membros: Nicholson, Ellen, Leti, André                   │
│      1ª mensagem: "Canal para acompanharmos…"                 │
│                           [ Cancelar ]  [ Enviar tudo (3) ]   │
└───────────────────────────────────────────────────────────────┘
```

### A Nina

- `AGENTS.md`: ponteiro curto (~500 caracteres) — "pedido do Nicholson para
  mandar, avisar, cobrar, enviar e-mail, abrir ou escrever em canal =
  `preparar_plano_de_envio`, um plano por pedido; nunca diga que enviou".
  **Medir o teto antes de gravar** (`teto_do_agente`).
- Se precisar de mais instrução (como escrever cada tipo), vai numa skill com
  o ponteiro no `AGENTS.md` apontando para ela.
- A conferência é **perguntar à Nina**, não reler o arquivo.

## Pré-requisitos (do Recado, ainda pendentes em 09/12)

1. Plugin `hsos-cracha` na VPS com o `ALVO` novo — agora com `recado` **e**
   `plano`. Escrita no gateway: mostrar o diff e confirmar com o Erick.
2. A premissa do Recado ainda não conferida: o `run` do crachá é o `run_id` de
   `agent_runs`. Se não for, o plano recusa sempre — conferir antes de
   construir em cima.

## Operação (em ordem)

1. Migração 059 (o Claude aplica com o script admin e confere o efeito).
2. Deploy do backend e do front (no fim do dia, agrupado).
3. Plugin do crachá (pré-requisito 1).
4. Publicar `hsos-plano-nina` e tirar o `hsos-recado-nina` dela; recalcular o
   escopo — ensaio ao Erick antes do `--aplicar`.
5. Ponteiro no `AGENTS.md` da Nina; conferir perguntando.
6. O Nicholson conecta o e-mail e cadastra a assinatura (Configurações →
   Perfil). Antes disso, item de e-mail recusa com "o Nicholson ainda não
   conectou o e-mail".
7. Teste real pelo Erick: o plano recusa na conversa dele com a Nina (não é o
   dono); depois, com o Nicholson, um plano pequeno para alguém da TI.
8. Mensagem ao Nicholson: o Oráculo virou a Nina, com o exemplo das 29
   oportunidades. Texto vai para o clipboard do Erick.

## O que fica com quem constrói

- Nomes exatos de colunas e rotas, textos do cartão, a forma do erro de item
  irresolvível, onde moram as regras puras (`app/planos.py`).
- Como extrair o miolo do `POST /channels` e do `email_preparar` para funções
  compartilhadas sem mudar o comportamento das rotas atuais.
- Testes no padrão do repo (docstring com o que o defeito custaria): remetente
  pelo crachá; recusa a quem não é o dono do e-mail; recusa em run automático;
  plano com item irresolvível não grava nada; segundo clique 409; item
  desmarcado não sai; falha de um item não desfaz os outros; e-mail com
  rascunho mudado falha pelo hash; canal só onde o Nicholson é membro; criar
  canal pela rota da tela continua só admin; a Nina com `email_dono_id` não é
  tratada como Guardi; deny nega `hsos-plano-*` a todo agente que não é a Nina.
- Entrada no changelog (novidade, minor).

## Adendo (09/12/2026, noite) — a Nina também LÊ a caixa do Nicholson

Pedido do Erick depois da entrega: a mensagem ao Nicholson ia prometer que a
Nina analisa os últimos e-mails, e ela não lia. Decisão:

- `email_caixas`, `email_listar` e `email_ler` entram no **mesmo**
  `hsos-plano-nina` (`FERRAMENTAS_PLANO` em `integracoes.py`), com a **mesma**
  `_autorizar` do plano: crachá, run `hsos-<uuid>` da pessoa em `agent_runs`,
  pessoa = `email_dono_id`. Na conversa do Erick, ou em turno automático, recusa.
- O código de leitura é o dos Guardis (`mcp_email._rodar`, via `caixa_do_dono`).
- **Só leitura**: `email_marcar_lido`, `email_preparar` e `email_enviar_para_mim`
  não existem neste servidor — responder passa pelo Plano de envio.
- Não precisou de servidor, segredo nem crachá novos: o plugin já carimba `hsos-plano-*`.
- Isto reverte, conscientemente, o ruling da revisão de segurança ("a Nina não
  ganha leitura de e-mail"): o risco era ler a caixa na conversa errada, e a trava
  do crachá cobre exatamente isso — melhor que a dedução por turno dos Guardis.
