"""Regressões da semana de 24 a 30/08/2026, medidas na conversa do CEO.

Ver `docs/ROADMAP-AGENTES-2026-08-31.md`. Os dois defeitos aqui já tinham sido
dados como corrigidos em 19/08 e voltaram — por isso viram teste, não só conserto.
"""
import asyncio

from app.routers import conversations as c


class ClienteFalso:
    """Devolve uma fatia fixa de `chat.history`, como o gateway faz."""

    def __init__(self, seqs):
        self._seqs = seqs

    async def chamar(self, metodo, params):
        assert metodo == "chat.history"
        return {"messages": [
            {"role": "assistant", "__openclaw": {"seq": s}} for s in self._seqs
        ]}


AVISO_DE_COMPACTACAO = (
    "⚠️ Auto-compaction could not recover this turn. I kept this conversation "
    "mapped to the current session. Please try again, use /compact, or use /new "
    "to start a fresh session."
)


def test_ultimo_seq_nao_regride_abaixo_do_piso_que_ja_conhecemos():
    """O gateway pode devolver uma fatia velha; o `seq` que já vimos não some.

    Medido em 19/08: sessão com 52 mensagens sem buracos e `chat.history`
    devolvendo a de `seq=41`. `_ultimo_seq` subestimava, o `/reply` gravava tudo
    com `seq >` aquele número, e vinham mensagens do turno anterior coladas na
    resposta — as 12 duplicatas de 24 a 30/08.
    """
    seq = asyncio.run(c._ultimo_seq(ClienteFalso([41]), "chave", piso=48))
    assert seq == 48


def test_ultimo_seq_prefere_o_gateway_quando_ele_esta_na_frente():
    seq = asyncio.run(c._ultimo_seq(ClienteFalso([50, 51, 52]), "chave", piso=48))
    assert seq == 52


def test_gateway_fora_do_ar_nao_zera_o_piso():
    """Sem isto, gateway instável faz o corte cair para 0 e o turno inteiro
    ser regravado como se fosse novo."""
    class Quebrado:
        async def chamar(self, metodo, params):
            raise c.ErroGateway("timeout")

    assert asyncio.run(c._ultimo_seq(Quebrado(), "chave", piso=48)) == 48


def test_nao_recupera_o_aviso_de_compactacao():
    """O `/reply` já se recusa a gravar este texto; o `/recuperar` o reimportava.

    É por isso que o CEO leu três vezes, em inglês, um pedido para rodar
    `/compact` — comando que não existe no HS.OS.
    """
    assert c._texto_a_recuperar(AVISO_DE_COMPACTACAO, []) is None


def test_recupera_resposta_de_verdade():
    texto = "Faturamento de agosto/2026 até 28/08: R$ 1.031.451,60."
    assert c._texto_a_recuperar(texto, []) == texto


def test_nao_recupera_o_que_ja_esta_gravado():
    texto = "Faturamento de agosto/2026 até 28/08: R$ 1.031.451,60."
    assert c._texto_a_recuperar(texto, [texto]) is None


def test_nao_recupera_texto_vazio():
    assert c._texto_a_recuperar("", []) is None


# ─────────────────────────────────────────────────────────────────────────────
# Itens 6 e 7 do roadmap: o monólogo interno e as bolhas de preâmbulo.
#
# O mecanismo é o `POST /webhook/resposta`: o agente empurra `content` como
# lista e cada item vira uma linha. O `_HEARTBEAT` só barra o que começa com
# emoji, então a narração em texto puro passava — 1,8 bolha por pergunta, e o
# CEO sendo chamado de "o CEO" na terceira pessoa, na cara dele.
#
# Os textos abaixo são reais, da conversa de 24 a 30/08/2026.
# ─────────────────────────────────────────────────────────────────────────────

BASTIDOR_PURO = (
    "O CEO pergunta sobre a origem dos leads de agosto. Vou verificar as "
    "colunas de origem/aquisição nos cards."
)

BASTIDOR_MAIS_RESPOSTA = (
    "O CEO pergunta quem está melhor no mês. Pelo quadro de hoje que já apurei "
    "(agosto, board Aquisição), o destaque é claro. Vou responder direto.\n\n"
    "Nicholson, o destaque do mês é o **Eduardo Luna**.\n\n"
    "Em agosto (01–27), contra julho: **15 negócios** fechados vs. 4."
)


def test_bastidor_puro_nao_sobra_nada():
    assert c._aparar_bastidor(BASTIDOR_PURO) == ""


def test_apara_o_prefixo_e_preserva_a_resposta():
    """Descartar a mensagem inteira seria errado: medido no corpus da semana,
    5 das 24 que começam com monólogo trazem a resposta no mesmo bloco."""
    saida = c._aparar_bastidor(BASTIDOR_MAIS_RESPOSTA)
    assert saida.startswith("Nicholson, o destaque do mês é o **Eduardo Luna**.")
    assert "15 negócios" in saida
    assert "O CEO pergunta" not in saida


def test_resposta_limpa_passa_intacta():
    texto = ("Faturamento de agosto/2026 — até 28/08\n\n"
             "Vendas R$ 776.442,30 · serviços R$ 213.956,30.")
    assert c._aparar_bastidor(texto) == texto


def test_so_apara_no_comeco():
    """`Vou` no meio da resposta é o agente dizendo o próximo passo a quem
    perguntou — isso é resposta, não bastidor."""
    texto = ("O total de agosto é R$ 990.398,60.\n\n"
             "Vou consultar setembro se você quiser.")
    assert c._aparar_bastidor(texto) == texto


def test_paragrafo_com_numero_nao_e_bastidor():
    texto = "Vou consultar o mês.\n\nTotal: R$ 1.031.451,60."
    assert c._aparar_bastidor(texto) == "Total: R$ 1.031.451,60."


# ─────────────────────────────────────────────────────────────────────────────
# ⚠️ **O bastidor entra pelo `/recuperar`, não pelo webhook.**
#
# Em 31/08/2026, sondando a produção: `POST /conversations/webhook/resposta`
# responde **503** — o `AGENT_REPLY_WEBHOOK_SECRET` não está em `integration_secrets`
# nem no ambiente, e o `exige_segredo` falha fechado. O webhook está morto, então
# filtrar lá não muda nada hoje.
#
# Quem escreve é o `/recuperar`: das 140 bolhas de agente da semana de 24/08, 74
# vieram sem `message_id` em `agent_runs` — e das 25 de bastidor, 20.
# ─────────────────────────────────────────────────────────────────────────────


def test_recuperar_apara_o_bastidor_antes_de_gravar():
    texto = BASTIDOR_MAIS_RESPOSTA
    assert c._texto_a_recuperar(texto, []).startswith("Nicholson, o destaque")


def test_recuperar_descarta_janela_que_e_so_bastidor():
    assert c._texto_a_recuperar(BASTIDOR_PURO, []) is None


def test_recuperar_compara_o_texto_JA_APARADO_com_o_que_existe():
    """A bolha do `/reply` chega aparada; a do `/recuperar` tem que ser comparada
    no mesmo estado, senão a contenção não casa e a resposta entra duas vezes."""
    ja_gravado = "Nicholson, o destaque do mês é o **Eduardo Luna**."
    assert c._texto_a_recuperar(BASTIDOR_MAIS_RESPOSTA, [ja_gravado]) is None


def test_recuperar_ainda_recusa_o_aviso_de_compactacao():
    assert c._texto_a_recuperar(AVISO_DE_COMPACTACAO, []) is None


def test_recuperar_devolve_resposta_limpa_intacta():
    texto = "Faturamento de agosto/2026: R$ 1.031.451,60."
    assert c._texto_a_recuperar(texto, []) == texto


# ── O piso que virou teto — 08/09/2026 ──────────────────────────────────────
#
# Terceira encarnação do mesmo defeito. As duas primeiras trataram o tamanho da
# janela do `chat.history` (`limit=1` → `limit=5`); a de 19/08 acrescentou o
# `piso` vindo do nosso `agent_runs`. O piso resolveu subestimar-para-zero e
# criou um problema novo: ele é `max(seq_antes)` dos runs anteriores, ou seja
# **o último valor que o gateway acertou**, e não sobe sozinho.
#
# Medido na conversa do CEO em 08/09/2026: numa sessão de 120+ mensagens o
# `seq_antes` congelou em 119 por três turnos seguidos (13:43, 13:44, 13:46) e
# o CEO recebeu duas respostas com o turno anterior colado na frente —
# 1.895 → 3.556 → 5.137 caracteres, cada uma contendo a anterior inteira.
#
# O conserto: o `/reply` já lê o histórico com `limit=40` e sabe qual foi o
# maior `seq` que ele consumiu. Guardar esse número faz o piso andar com a
# conversa em vez de esperar o gateway acertar de novo.


def test_maior_seq_le_o_topo_do_historico():
    msgs = [{"__openclaw": {"seq": s}} for s in (117, 118, 119, 124, 125)]
    assert c._maior_seq(msgs) == 125


def test_maior_seq_ignora_mensagem_sem_seq():
    msgs = [{"__openclaw": {"seq": 10}}, {"role": "user"}, {"__openclaw": {}}]
    assert c._maior_seq(msgs) == 10


def test_maior_seq_de_historico_vazio_e_zero():
    """Zero, não `None`: o valor vai para o `greatest()` do piso."""
    assert c._maior_seq([]) == 0


def test_o_piso_anda_com_o_que_o_reply_consumiu():
    """O caso de 08/09: o gateway devolve fatia velha e o piso tem que passar à frente.

    O `/reply` do turno anterior leu até `seq=125`. No turno seguinte o
    `chat.history` com `limit=5` devolve a fatia de 119 — a mesma que congelou a
    conversa do CEO. Com o piso vindo do que já consumimos, o corte é 125 e o
    turno anterior não volta colado.
    """
    consumido = c._maior_seq([{"__openclaw": {"seq": s}} for s in (123, 124, 125)])
    seq = asyncio.run(c._ultimo_seq(ClienteFalso([115, 116, 117, 118, 119]),
                                    "chave", piso=consumido))
    assert seq == 125, "o piso congelou em 119 e o turno anterior volta colado"


# ── Sessão renumerada — 09/09/2026 ──────────────────────────────────────────
#
# O gateway pode RESETAR uma sessão e recomeçar a numeração do 1. Quando isso
# acontece, o piso guardado em `agent_runs` fica no futuro: ele descreve uma
# sessão que já não existe.
#
# Medido em produção no mesmo dia: a sessão do CEO com a `nina` foi resetada às
# 09:18:27 (o `.jsonl` virou `.jsonl.reset.<iso>`), o `seq_antes` guardado era
# **11** e a sessão inteira passou a ter **2** mensagens. O `/reply` procurou
# `seq > 11`, não achou a resposta que estava em `seq=2`, e a tela mostrou
# "O agente terminou sem produzir texto" logo abaixo da resposta certa.
#
# ⚠️ **Não dá para tratar todo piso alto como renumeração** — piso alto é
# exatamente o que protege da fatia velha do `chat.history` (o defeito de 17/08
# e 24-30/08). O que separa os dois casos é **ver o começo**: se `seq=1` está na
# janela, estamos olhando a sessão inteira e o topo dela é o topo real. Se não
# está, a janela não alcançou o início e o piso continua valendo.


class ClienteDuasJanelas:
    """Uma fatia curta para `limit` pequeno e o histórico inteiro para o grande."""

    def __init__(self, curta, ampla):
        self._curta, self._ampla, self.chamadas = curta, ampla, 0

    async def chamar(self, metodo, params):
        assert metodo == "chat.history"
        self.chamadas += 1
        seqs = self._curta if params["limit"] <= c._JANELA_ULTIMO_SEQ else self._ampla
        return {"messages": [
            {"role": "assistant", "__openclaw": {"seq": s}} for s in seqs
        ]}


def test_sessao_renumerada_descarta_o_piso():
    """Os números da conversa do CEO: piso 11, sessão inteira indo até 2."""
    cli = ClienteDuasJanelas(curta=[1, 2], ampla=[1, 2])
    assert asyncio.run(c._ultimo_seq(cli, "chave", piso=11)) == 2


def test_fatia_velha_sem_o_comeco_mantem_o_piso():
    """Sem `seq=1` na janela não dá para afirmar que renumerou — o piso fica.

    É o caso de 24 a 30/08: sessão de 177 mensagens em que a janela devolve um
    trecho do meio. Tratar isso como renumeração traria o turno anterior colado.
    """
    cli = ClienteDuasJanelas(curta=[40, 41], ampla=[38, 39, 40, 41])
    assert asyncio.run(c._ultimo_seq(cli, "chave", piso=48)) == 48


def test_gateway_na_frente_nao_paga_a_segunda_leitura():
    """Quando o gateway já vem à frente do piso, não há suspeita a investigar."""
    cli = ClienteDuasJanelas(curta=[50, 51, 52], ampla=[1, 2])
    assert asyncio.run(c._ultimo_seq(cli, "chave", piso=48)) == 52
    assert cli.chamadas == 1, "leu duas vezes sem precisar"


# ── Reset diário NA HORA do envio — 30/10/2026 ───────────────────────────────
#
# O `_ultimo_seq` acima reconhece a renumeração quando ela já aconteceu ANTES do
# envio. O reset diário do gateway (04:00 UTC) é preguiçoso: a sessão velha
# continua legível até chegar a próxima mensagem, e é ESSA mensagem que dispara
# o recomeço. O envio lê o topo da sessão velha (o `seq_antes` sai certo para
# ela), a pergunta vira `seq=1` da nova, e o `/reply` procura acima do topo de
# uma sessão que já não existe.
#
# Custo medido: 7 primeiras perguntas do dia perdidas entre 26 e 30/10 — 4 da
# `nina`, e às 11:16 de 30/10 o CEO mandou "ola" para Bruce, Iris e Atlas, os
# três responderam em segundos no gateway, nada chegou à tela e a TV da War
# Room os mostrou "conversando com Nicholson" por mais de meia hora.


def _hist(*seqs):
    return [{"role": "assistant", "__openclaw": {"seq": s}} for s in seqs]


def test_reply_reconhece_reset_que_aconteceu_no_proprio_envio():
    """Números do `bruce` em 30/10: `seq_antes` 10, sessão nova com 1 e 2."""
    assert c._corte_da_resposta(_hist(1, 2), 10) == 0


def test_reply_na_mesma_sessao_mantem_o_corte():
    assert c._corte_da_resposta(_hist(9, 10, 11, 12), 10) == 10
    # Janela de 40 que alcança o começo de uma sessão curta: continua a mesma.
    assert c._corte_da_resposta(_hist(1, 2, 3, 4), 2) == 2


def test_reply_sem_texto_novo_nao_regrava_a_sessao_inteira():
    """Topo IGUAL ao corte é run que não produziu nada na mesma sessão, não
    reset: zerar o corte aqui gravaria a conversa toda como resposta."""
    assert c._corte_da_resposta(_hist(1, 2, 3, 4), 4) == 4


def test_reply_fatia_sem_o_comeco_nao_e_reset():
    assert c._corte_da_resposta(_hist(30, 31), 40) == 40


# ── Topo abaixo do corte, sem `seq=1` — 09 e 10/12/2026 ─────────────────────
#
# O `seq` do `chat.history` é a POSIÇÃO da mensagem no ramo ativo da sessão,
# não um contador que só cresce (conferido no sqlite da 10.34: pergunta das
# 13:32 = posição 359). Em 09/12 o envio das 10:46 do `gustavo-bot` gravou
# `seq_antes` 406 numa sessão cujas mensagens seguintes nasceram com 272, 303,
# 359… — e por três horas cada `/reply` procurou acima de 406, não achou nada e
# disse "O agente terminou sem produzir texto". Doze vezes seguidas ao Gustavo;
# a `suelen-bot` teve o mesmo em 10/12 (piso 395). Ele só não ficou sem
# resposta porque o `/recuperar` gravava a bolha quando a tela reabria.
#
# Sem `seq=1` não dá para chamar de reset, e o teste acima continua valendo
# para quem não sabe QUANDO enviou. Quem sabe (o `/reply`) corta pela própria
# pergunta: a mensagem do usuário que chegou depois do envio.


def _pergunta(seq, ms):
    return {"role": "user", "content": "e aí?",
            "__openclaw": {"seq": seq, "recordTimestampMs": ms}}


def _resposta(seq, ms):
    return {"role": "assistant", "content": "resposta",
            "__openclaw": {"seq": seq, "recordTimestampMs": ms}}


def test_topo_abaixo_do_corte_corta_pela_pergunta_que_mandamos():
    """Números do Gustavo às 13:32 de 09/12: piso 406, pergunta na 359."""
    janela = [_resposta(357, 1_000), _pergunta(359, 5_000), _resposta(363, 9_000)]
    assert c._corte_da_resposta(janela, 406, enviado_ms=5_500) == 359


def test_topo_abaixo_do_corte_sem_pergunta_nova_mantem_o_corte():
    """Fatia velha: nenhuma pergunta depois do envio — regravar a fatia seria
    colar resposta antiga na conversa, que é o defeito de 08/09."""
    janela = [_pergunta(30, 1_000), _resposta(31, 2_000)]
    assert c._corte_da_resposta(janela, 40, enviado_ms=60_000) == 40


def test_topo_abaixo_do_corte_pega_a_primeira_pergunta_depois_do_envio():
    """A pessoa mandou outra mensagem com o agente ainda trabalhando: o corte é
    a pergunta DESTE run, não a seguinte."""
    janela = [_pergunta(359, 5_000), _resposta(361, 7_000),
              _pergunta(362, 8_000), _resposta(363, 9_000)]
    assert c._corte_da_resposta(janela, 406, enviado_ms=5_500) == 359


def test_topo_acima_do_corte_ignora_o_horario():
    """Caminho normal: o horário não entra, o corte é o de sempre."""
    janela = [_pergunta(407, 5_000), _resposta(410, 9_000)]
    assert c._corte_da_resposta(janela, 406, enviado_ms=5_500) == 406


def test_mensagem_sintetica_nao_vale_como_pergunta():
    """O lembrete "continue the openclaw runtime event" chega como `user` e não
    é a nossa pergunta."""
    sintetica = {"role": "user", "content": "Continue the OpenClaw runtime event.",
                 "__openclaw": {"seq": 370, "recordTimestampMs": 6_000}}
    janela = [_pergunta(359, 5_000), sintetica, _resposta(371, 9_000)]
    assert c._corte_da_resposta(janela, 406, enviado_ms=5_500) == 359


class ConnFalsa:
    """Registra o SQL e responde a busca por mensagem igual com `existente`."""

    def __init__(self, existente=None):
        self.existente = existente
        self.sql = []

    async def execute(self, sql, *args):
        self.sql.append(sql)

    async def fetchrow(self, sql, *args):
        self.sql.append(sql)
        if "INSERT" in sql:
            return {"id": "nova"}
        return self.existente


def test_reply_reaproveita_a_resposta_que_o_recuperar_ja_gravou():
    """A corrida de 24/08 na ordem inversa, medida em 29/09/2026 às 14h38.

    O CEO abriu a conversa com um run em curso. O `/recuperar` achou a resposta
    já pronta no gateway e a gravou (14:38:25); treze segundos depois o `/reply`
    do mesmo run gravou de novo (14:38:38). Mesmos 2.254 caracteres, duas bolhas.
    O `/recuperar` conferia se o `/reply` já tinha gravado; o `/reply` não
    conferia nada. Agora os dois passam pela mesma função.
    """
    conn = ConnFalsa(existente={"id": "do-recuperar"})
    linha, nova = asyncio.run(c._gravar_resposta(conn, "nina", "u", "texto"))
    assert linha["id"] == "do-recuperar" and nova is False
    assert not any("INSERT" in s for s in conn.sql)


def test_gravar_resposta_insere_quando_nao_ha_igual():
    conn = ConnFalsa(existente=None)
    linha, nova = asyncio.run(c._gravar_resposta(conn, "nina", "u", "texto"))
    assert linha["id"] == "nova" and nova is True


def test_gravar_resposta_trava_antes_de_conferir():
    """Conferir e gravar em instruções separadas só é seguro com a trava
    tomada antes — senão dois escritores conferem ao mesmo tempo, os dois não
    acham nada e os dois inserem."""
    conn = ConnFalsa()
    asyncio.run(c._gravar_resposta(conn, "nina", "u", "texto"))
    assert "pg_advisory_xact_lock" in conn.sql[0]


def test_sessao_vazia_depois_do_limpar_descarta_o_piso():
    """Medido em 30/09/2026 na simulação do CEO, logo depois de um "Limpar".

    O `/limpar` arquiva a sessão no gateway e ela recomeça vazia; o piso
    guardado em `agent_runs` era 44. A proteção de 09/09 contra sessão
    renumerada só reconhece o recomeço quando enxerga o `seq=1` — e numa sessão
    vazia não há `seq=1` nenhum. O envio saiu com corte 44, a resposta chegou
    com `seq` de 1 a 4, e a tela mostrou "O agente terminou sem produzir texto"
    para a primeira pergunta depois de limpar. A partir da segunda, funcionava.

    Histórico vazio não é fatia velha: fatia velha tem mensagens. Vazio é
    sessão nova, e nela não há turno anterior que possa colar na resposta.
    """
    assert asyncio.run(c._ultimo_seq(ClienteFalso([]), "chave", piso=44)) == 0


# ── Anexo no chat direto (13/10/2026) ────────────────────────────────────────
#
# A tela já anexava e mandava em `media` desde a herança do dn.os; o `/send`
# descartava. O agente respondia "não recebi arquivo nenhum". Agora vai uma
# linha por anexo, e o conteúdo é lido sob demanda pelo `ler_anexo`.
from app.anexos import Anexo


def _ax(id_, nome="ponto.xlsx", tamanho=2_411_724):
    return Anexo(id=id_, caminho=f"conversa/bruce/{id_}/{nome}", nome=nome,
                 mime="application/octet-stream", tamanho=tamanho,
                 contexto="conversa_agente", channel_id=None, agent_id="bruce",
                 dono_conversa="u")


def test_mensagem_sem_anexo_passa_intacta():
    assert c.mensagem_com_anexos("oi", []) == "oi"


def test_mensagem_com_anexo_ganha_uma_linha_por_arquivo_no_fim():
    texto = c.mensagem_com_anexos("segue o ponto", [_ax("a1"), _ax("a2", "b.pdf", 1024)])
    assert texto.startswith("segue o ponto\n\n")
    assert texto.endswith("[anexo: ponto.xlsx · 2,3 MB · planilha · id=a1]\n"
                          "[anexo: b.pdf · 1 KB · pdf · id=a2]")


def test_mensagem_com_anexo_diz_ao_agente_como_ler():
    """Sem a instrução, um modelo que nunca viu `ler_anexo` responde sobre o
    nome do arquivo em vez de abrir. A frase é curta de propósito."""
    assert "ler_anexo" in c.mensagem_com_anexos("x", [_ax("a1")])


def test_ids_validos_descarta_o_que_nao_e_uuid():
    """Id malformado no `media` estouraria o `$1::uuid[]` em 500."""
    u = "3f2b8c1e-5d4a-4b6e-9c7d-1a2b3c4d5e6f"
    assert c._ids_validos([{"id": "x"}, {"id": u}, "str", {}]) == [u]


# ── Turno em andamento não é resposta órfã — 13/10/2026 ─────────────────────
#
# A Lidisay mandou três planilhas ao `bruce` e a primeira bolha que ela viu foi
# **"I'll read the attached files."**, sozinha, em inglês. Não era resposta: era
# a narração que o modelo escreve antes de chamar a ferramenta.
#
# Quem gravou foi o `/recuperar`, que roda quando a tela abre — e a tela abriu
# com o agente ainda trabalhando. A janela tinha a narração e dois resultados de
# ferramenta; o corte por fronteira deixava zero texto depois da última
# ferramenta, e o recuo do `_texto_da_resposta` ("se o turno final não tem
# texto, junta tudo") devolvia justamente a narração. Treze bolhas assim em
# trinta dias, em quatro agentes — sempre o "I'll …" antes de uma ferramenta.

def _msg(seq, role, texto=None):
    m = {"role": role, "__openclaw": {"seq": seq, "recordTimestampMs": seq * 1000}}
    if texto is not None:
        m["content"] = [{"type": "text", "text": texto}]
    return m


EM_ANDAMENTO = [
    _msg(1, "user", "olha os arquivos"),
    _msg(2, "assistant", "I'll read the attached files."),
    _msg(3, "toolResult", "marcacoes.csv: 476 linhas"),
    _msg(4, "toolResult", "bancohoras.csv: 27 linhas"),
]


def test_turno_em_andamento_nao_e_recuperado():
    """O histórico real da sessão da Lidisay, no instante em que a tela abriu."""
    [(_, msgs)] = c._janelas_por_pergunta(EM_ANDAMENTO)
    assert not c._turno_terminou(msgs)


def test_turno_que_terminou_com_texto_e_recuperado():
    [(_, msgs)] = c._janelas_por_pergunta(EM_ANDAMENTO + [
        _msg(5, "assistant", "Li os três arquivos. Aqui está o que eles são."),
    ])
    assert c._turno_terminou(msgs)
    assert c._texto_da_resposta(msgs, 0) == "Li os três arquivos. Aqui está o que eles são."


def test_turno_que_terminou_so_com_ferramenta_nao_e_recuperado():
    """Sem texto final não há o que mostrar — e a narração não substitui a resposta."""
    [(_, msgs)] = c._janelas_por_pergunta(EM_ANDAMENTO + [
        _msg(5, "assistant", ""),
    ])
    assert not c._turno_terminou(msgs)


# ─── Visto na conversa com agente (spec 2026-10-14) ─────────────────────────

from datetime import datetime as _dt, timedelta as _td, timezone as _tz

_AGORA = _dt(2026, 10, 14, 12, 0, tzinfo=_tz.utc)


def _l(id_, role):
    return {"id": id_, "role": role}


def test_visto_do_agente_olha_o_que_vem_depois_na_pagina_invertida():
    """A página vem do mais novo para o mais antigo. Ler na ordem errada daria
    azul à pergunta que ainda espera e cinza à que já foi respondida."""
    pagina = [_l("a3", "agent"), _l("u2", "user"), _l("u1", "user")]
    assert c._recibos_do_agente(pagina, {}, _AGORA, False) == {"u2": "lida", "u1": "lida"}


def test_visto_do_agente_pergunta_em_espera_e_entregue():
    pagina = [_l("u2", "user"), _l("a1", "agent")]
    runs = {"u2": _AGORA - _td(minutes=1)}
    assert c._recibos_do_agente(pagina, runs, _AGORA, False) == {"u2": "entregue"}


def test_visto_do_agente_run_velho_sem_resposta_falhou():
    pagina = [_l("u2", "user")]
    runs = {"u2": _AGORA - _td(minutes=40)}
    assert c._recibos_do_agente(pagina, runs, _AGORA, False) == {"u2": "falhou"}


def test_visto_do_agente_resposta_fora_da_pagina_conta():
    """Paginando para trás, a resposta da pergunta mais nova da página pode estar
    na página seguinte (mais nova). Sem isso ela apareceria ⚠ ao rolar."""
    assert c._recibos_do_agente([_l("u5", "user")], {}, _AGORA, True) == {"u5": "lida"}


def test_envio_aceita_pergunta_id():
    assert c.EnvioIn(content="oi", pergunta_id="x").pergunta_id == "x"
    assert c.MensagemOut(id="1", agent_id="a", role="user", created_at="t").recibo is None


# ── Narração no mesmo bloco da ferramenta (10.34, achado em 08/12/2026) ──────

def _assistente(seq, *blocos):
    return {"role": "assistant", "content": list(blocos), "__openclaw": {"seq": seq}}


def _t(texto):
    return {"type": "text", "text": texto}


_CHAMADA = {"type": "toolCall", "id": "call_1", "name": "web_fetch", "arguments": "{}"}


def test_turno_com_ferramenta_em_curso_nao_terminou():
    """Na 10.34 a narração e a chamada de ferramenta vêm na MESMA mensagem
    (`["text", "toolCall"]`). Enquanto a ferramenta roda, ela é a última da
    janela — e o `_turno_terminou`, que só olhava "assistente com texto",
    dava o turno por acabado. Em 05/12/2026 o Nicholson recebeu assim três
    bolhas de bastidor do Radar ("Vou ler os documentos…", "Os PDFs são
    imagem escaneada…"), uma por abertura da tela, antes da resposta."""
    janela = [{"role": "user", "content": "e o detran rr?", "__openclaw": {"seq": 1}},
              _assistente(2, _t("Vou ler os documentos do processo."), _CHAMADA)]
    assert c._turno_terminou(janela) is False


def test_narracao_colada_na_ferramenta_e_bastidor():
    """Com o turno acabado, o `toolResult` já faz de fronteira e a narração
    colada na ferramenta fica de fora — trancado aqui na forma da 10.34, para
    ninguém "simplificar" o corte achando que `toolCall` só vem como papel."""
    janela = [{"role": "user", "content": "e o detran rr?", "__openclaw": {"seq": 1}},
              _assistente(2, _t("Vou ler os documentos do processo."), _CHAMADA),
              {"role": "toolResult", "content": "{}", "__openclaw": {"seq": 3}},
              _assistente(4, _t("Os PDFs são imagem escaneada."), _CHAMADA),
              {"role": "toolResult", "content": "{}", "__openclaw": {"seq": 5}},
              _assistente(6, _t("# Detran-RR — aquisição"))]
    assert c._turno_terminou(janela) is True
    assert c._texto_da_resposta(janela, 0) == "# Detran-RR — aquisição"
    assert c._texto_da_janela(janela) == "# Detran-RR — aquisição"


def test_janela_do_recuperar_guarda_a_pergunta_que_a_abre():
    """O `_eh_turno_de_varredura` reconhece a janela pela PRIMEIRA mensagem —
    a pergunta com o cabeçalho. Mas o `_janelas_por_pergunta` descartava essa
    mensagem ao fatiar, e a proteção nunca valeu em produção: o teste de
    16/11 passava a lista crua, não o que a rota monta. Em 08/12/2026 o
    `/recuperar` gravou na conversa do Erick com o Radar a reserva da 10.34,
    já traduzida ("⚠️ Terminei as consultas…"), de um vigia que tinha calado."""
    reserva = {"role": "assistant", "content": [{"type": "text", "text": (
        "The tool run finished, but no final summary was produced. "
        "I did not repeat any completed actions.")}],
        "idempotencyKey": "hsos-varredura-radar-1:settled-finalization-fallback",
        "__openclaw": {"seq": 5, "recordTimestampMs": 2000}}
    historico = [
        {"role": "user", "content": "[Vigia do Radar — diário]\n\nOlhe…",
         "__openclaw": {"seq": 1, "recordTimestampMs": 1000}},
        {"role": "toolResult", "content": "{}", "__openclaw": {"seq": 3, "recordTimestampMs": 1500}},
        reserva,
    ]
    [(fim, msgs)] = c._janelas_por_pergunta(historico)
    assert fim == 2000
    assert c._eh_turno_de_varredura(msgs)
    assert c._texto_da_janela(msgs) == ""


# ── Fala entre sessões e sentinelas nunca chegam à bolha — PK-16, 16/12/2026 ──
#
# A `nina` fala com os outros agentes por `sessions_send`. A mensagem chega à
# sessão de destino como `role: "user"` com `provenance.kind = "inter_session"`
# (campo conferido no `dist/` da 2026.10.34), e o agente responde a ELA. Se o
# destino for a sessão de uma pessoa (`agent:<x>:hsos-<pessoa>`) em vez da
# `:main`, o `/reply` e o `/recuperar` tratavam a conversa entre agentes como
# resposta à pessoa — foi o que a Malu leu no DN.OS. Aqui ninguém foi atingido
# até hoje (0 linhas em `conversations`); o conserto é antes de alguém ser.
#
# Não é fronteira, é FIM: o que vem depois dela é da outra conversa, inclusive
# a resposta do agente — que a 10.34 marca com a mesma proveniência.


def _de_outra_sessao(seq, texto="[Inter-session message] quantos cartões?", role="user"):
    return {"role": role, "content": texto,
            "provenance": {"kind": "inter_session", "sourceTool": "sessions_send"},
            "__openclaw": {"seq": seq, "recordTimestampMs": seq * 1000}}


def test_fala_de_outra_sessao_nao_entra_na_resposta():
    hist = [_msg(1, "user", "e os cartões?"), _msg(2, "assistant", "São 12 abertos."),
            _de_outra_sessao(3), _msg(4, "assistant", "Nina, são 12.")]
    assert c._texto_da_resposta(hist, 0) == "São 12 abertos."


def test_resposta_marcada_como_de_outra_sessao_fica_de_fora():
    hist = [_msg(1, "user", "oi"), _msg(2, "assistant", "Oi, chefe."),
            _de_outra_sessao(3, "Nina, são 12.", role="assistant")]
    assert c._texto_da_resposta(hist, 0) == "Oi, chefe."


def test_marca_no_texto_vale_sem_a_proveniencia():
    """Se um upgrade tirar o campo, o prefixo do texto ainda denuncia."""
    sem_campo = {"role": "user", "content": "[Inter-session message] quantos?",
                 "__openclaw": {"seq": 3, "recordTimestampMs": 3000}}
    hist = [_msg(1, "user", "oi"), _msg(2, "assistant", "Oi."), sem_campo,
            _msg(4, "assistant", "Nina, 12.")]
    assert c._texto_da_resposta(hist, 0) == "Oi."


def test_recuperar_descarta_a_janela_aberta_por_outra_sessao():
    hist = [_msg(1, "user", "oi"), _msg(2, "assistant", "Oi."),
            _de_outra_sessao(3), _msg(4, "assistant", "Nina, 12."),
            _msg(5, "user", "e agora?"), _msg(6, "assistant", "Agora 13.")]
    janelas = c._janelas_por_pergunta(hist)
    textos = [c._texto_da_janela(m) for _, m in janelas]
    assert textos == ["Oi.", "Agora 13."]


def test_pergunta_de_outra_sessao_nao_vale_como_a_nossa():
    janela = [_pergunta(359, 5_000),
              _de_outra_sessao(360) | {"__openclaw": {"seq": 360, "recordTimestampMs": 6_000}},
              _resposta(363, 9_000)]
    assert c._corte_da_resposta(janela, 406, enviado_ms=5_500) == 359


def test_sentinelas_nunca_chegam_a_pessoa():
    for s in ("HEARTBEAT_OK", "REPLY_SKIP", "ANNOUNCE_SKIP", "NO_REPLY"):
        hist = [_msg(1, "user", "oi"), _msg(2, "assistant", f"Feito, chefe.\n{s}")]
        assert c._texto_da_resposta(hist, 0) == "Feito, chefe.", s
        so = [_msg(1, "user", "oi"), _msg(2, "assistant", s)]
        assert c._texto_da_resposta(so, 0, recuo=False) == "", s
