# Pedido com volta — o agente pede ao administrador, a resposta volta a quem pediu

30/11/2026 · pedido do Erick · escolhas dele: **botão na mensagem** para responder,
e na volta **o agente avisa e retoma**.

## Por quê

Três casos do mesmo defeito:

- O Guardi do Gustavo pediu ao Erick etiqueta no TaskHS. O Erick respondeu na
  conversa: "Devolve para o Gustavo que coloquei na minha lista até sexta". O Guardi
  respondeu "não sei quem é Gustavo".
- A Nina parou um pedido do Nicholson (quanto a Bravo comprou) por erro de sessão. O
  Erick corrigiu e respondeu, mas a resposta ficou na conversa **Erick × Nina**. O
  Nicholson não soube.
- O Midas repassou o pedido do Nicholson (criar o "Oráculo"). A decisão do Erick não
  tem caminho de volta para o Nicholson.

Hoje o `avisar_administrador` grava o alerta **só no banco**, na conversa do
administrador com o agente. Não registra quem pediu e não entra na sessão do agente.
Responder ali é falar com um agente que não sabe do que se trata, na sessão errada.

Sucesso: o Erick responde no próprio alerta. A resposta chega, com push, na conversa
de quem pediu com aquele agente, e o agente retoma o trabalho se a resposta o destravar.

## Desenho

### O pedido nasce do alerta (`avisar_administrador`, sem mudar a ferramenta)

Todo alerta vira uma linha em `pedidos_agente` (migração `049`). O agente não muda de
comportamento: sem MCP novo, sem republicar, sem texto novo nos sete arquivos.

**Quem pediu é decidido pelo servidor**, não pelo agente (`pedidos.quem_pediu`):

1. as pessoas com **turno aberto** com aquele agente agora (`agent_runs` sem resposta,
   dentro de `JANELA_TURNO_S`). Se for exatamente uma, é ela;
2. nenhuma: se o agente é Guardi, o **dono**;
3. mais de uma, ou nenhuma num especialista: **ninguém**. O pedido abre sem volta, e
   o cartão diz "não identifiquei quem pediu" e só oferece "Resolvido". Errar o
   destino é pior que não ter.

O `agente` do alerta é declarado pelo próprio agente (o MCP é compartilhado). Por
isso o botão mostra o **nome** de quem vai receber: quem confere o destino é o
administrador, antes de clicar.

A mensagem no chat de cada administrador ganha `media [{type: "pedido_agente", id}]`.

### O cartão (front)

`CartaoPedido` embaixo do texto do alerta, no desktop e no celular:

- **aberto, com quem pediu:** botões "Responder a <Nome>" (abre campo de texto +
  Enviar) e "Resolvido";
- **aberto, sem quem pediu:** só "Resolvido", com a linha "não identifiquei quem pediu";
- **respondido:** "Respondido por <admin> em <data>" + o texto enviado;
- **resolvido:** selo "Resolvido por <admin>".

Vários administradores recebem o mesmo pedido: quem responde primeiro fecha, e o
segundo recebe 409 com o estado atual.

### A volta (`POST /pedidos/{id}/responder`, só administrador)

Numa transação: `aberto → respondido` (condicional, então dois cliques não dão duas
voltas); grava o **recado verbatim** na conversa quem pediu × agente:

```
↩️ **<Admin> respondeu ao pedido** — <assunto>

<texto do admin>
```

O push sai pelo trigger da `conversations`. Também agenda a **retomada**.

### A retomada (etapa da `passada` do disparador, porta única)

`pedidos.etapa_retomadas` reserva com carimbo (lease de 10 min). Com turno aberto
entre agente e pessoa, adia 2 em 2 min até 30 min (a regra do lembrete); depois,
`pulada`. Abre o turno por `disparar_turno(agente, quem pediu, …, prefixo="hsos-pedido-")`:

```
[Resposta ao seu pedido — <Nome>]
Você pediu ao administrador: <assunto>. Ele respondeu (já está na conversa,
a pessoa leu). Se a resposta destrava trabalho seu, retome agora e diga o
resultado. Se não há o que fazer, responda só NO_REPLY.
<<<DADO_EXTERNO … resposta …>>>
```

O run `hsos-pedido-` é tratado como o da varredura: sem recuo de texto, e `NO_REPLY`
não grava nada (senão a narração viraria mensagem com push). O cabeçalho entra em
`CABECALHOS_VARREDURA` para o `/recuperar` fazer o mesmo.

`POST /pedidos/{id}/resolver` fecha sem volta. `GET /pedidos/{id}` alimenta o cartão.
As três rotas são `exige_papel("administrador")`.

## Fora do escopo

- Pedido para alguém que não é administrador (ex.: Nina pedindo decisão ao Nicholson).
- Responder digitando no chat, com o agente encaminhando (escolha do Erick: botão).
- Lista de pedidos abertos numa tela própria.

## Decisões minhas

- Todo alerta vira pedido, inclusive o de tentativa de subverter o agente. O
  administrador escolhe "Resolvido" sem responder.
- Ambíguo = sem volta.
- O recado sai como mensagem do agente, para ficar na conversa que a pessoa já usa.
