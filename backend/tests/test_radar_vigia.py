"""Vigia do Radar (spec 2026-12-07-radar-vigia-design.md) — o módulo puro e o
que ele grava.

O que custaria caro errar em silêncio:
- vigia que "sempre fala" treina o Nicholson a não ler, e no dia que importar
  ninguém vê — por isso o diário só fala com algo que pede ação, e o silêncio
  tem de ser `NO_REPLY` explícito;
- silêncio que engole falha: run morto sem texto contado como "nada novo"
  deixaria o Radar mudo por semanas com o banco dizendo "mercado calmo";
- cópia ao Erick para quem o Radar não atende mais vazaria o vigia a quem
  saiu do acesso;
- sem o "já avisado", o Radar (que não lembra de ontem: a sessão é zerada)
  repetiria a mesma notícia todo dia.
"""
import asyncio
from datetime import date

from app.varredura import radar_vigia as rv

ERICK = "77071556-7a52-41d5-805a-cbbd3923da45"
NICHOLSON = "83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c"
OUTRO = "11111111-1111-1111-1111-111111111111"
DESDE = date(2026, 12, 4)


def test_config_ausente_e_desligada():
    assert rv.config(None).ativo is False
    assert rv.config({"ativo": True, "destino": "x"}).destino is None
    assert rv.config({"ativo": True, "destino": "x"}).ativo is False  # sem destino não roda
    c = rv.config('{"ativo": true, "destino": "%s", "copias": ["%s", "lixo"]}' % (NICHOLSON, ERICK))
    assert c.ativo and c.destino == NICHOLSON and c.copias == (ERICK,)


def test_segunda_e_semanal():
    assert rv.tipo_do_dia(date(2026, 12, 7)) == "radar_semanal"   # segunda
    assert rv.tipo_do_dia(date(2026, 12, 8)) == "radar_diario"


def test_avisados_mais_recente_primeiro_e_teto():
    t = ["A" * 2900, "B" * 2900, "C" * 2900]
    s = rv.formatar_avisados(t)
    assert len(s) <= 6000
    assert s.index("A") < s.index("B")
    assert "C" * 100 not in s
    assert rv.formatar_avisados([]) == ""


def test_mensagem_diaria_manda_no_reply_e_sem_licitacao():
    m = rv.mensagem("radar_diario", "", DESDE, "Nicholson")
    assert m.startswith(rv.CABECALHO_DIARIO)
    assert "NO_REPLY" in m and "8 buscas" in m and "TeleWorld" in m
    assert "licitação" in m.lower() and "fora" in m.lower()  # só para dizer que está fora


def test_mensagem_semanal_sempre_entrega():
    m = rv.mensagem("radar_semanal", "", DESDE, "Nicholson")
    assert m.startswith(rv.CABECALHO_SEMANAL)
    assert "NO_REPLY" not in m
    assert "2.500" in m and "15 buscas" in m


def test_mensagem_leva_ja_avisado():
    m = rv.mensagem("radar_diario", "X-AVISO", DESDE, "Nicholson")
    assert "X-AVISO" in m and "não repita" in m.lower()
    assert "não repita" not in rv.mensagem("radar_diario", "", DESDE, "Nicholson").lower()


# ── Banco falso ──────────────────────────────────────────────────────────────

class Conn:
    def __init__(self, chave=None, atendidos=(ERICK, NICHOLSON), linha=True):
        self.chave = chave if chave is not None else {
            "ativo": True, "destino": NICHOLSON, "copias": [ERICK, OUTRO]}
        self.atendidos, self.linha = set(atendidos), linha
        self.log = []

    async def fetchval(self, sql, *a):
        if sql == rv.SQL_CONFIG:
            return self.chave
        if sql == rv.SQL_NOME:
            return "Nicholson Pimentel"
        if sql == rv.SQL_ATENDIDO_PELO_RADAR:
            return a[0] in self.atendidos
        if sql == rv.SQL_SILENCIO:
            self.log.append(("silencio", a))
            if not self.linha:
                return None
            return getattr(self, "status_gravado", a[1])
        raise AssertionError(sql)

    async def execute(self, sql, *a):
        self.log.append((sql, a))
        return "UPDATE 1"


def test_copia_so_a_quem_o_radar_atende():
    conn = Conn(atendidos=(ERICK, NICHOLSON))  # OUTRO está em `copias`, mas saiu do Radar
    n = asyncio.run(rv.ao_entregar(conn, "id-1", "Inmetro publicou X."))
    assert n == 1
    copias = [a for sql, a in conn.log if sql == rv.SQL_COPIA]
    assert len(copias) == 1
    agente, user, texto = copias[0]
    assert agente == "radar" and user == ERICK
    assert texto.startswith(f"{rv.LINHA_COPIA} Nicholson") and texto.endswith("Inmetro publicou X.")
    assert any(sql == rv.SQL_GUARDAR_TEXTO for sql, _ in conn.log)


def test_silencio_explicito_vira_nada_novo():
    avisos = []

    async def avisar(*a, **k):
        avisos.append(a)

    conn = Conn()
    st = asyncio.run(rv.ao_silencio(conn, "hsos-varredura-radar-1", explicito=True, avisar=avisar))
    assert st == "nada_novo" and not avisos
    assert conn.log[0][1][1] == "nada_novo"


def test_vazio_sem_no_reply_vira_erro_e_alerta():
    avisos = []

    async def avisar(*a, **k):
        avisos.append(a)

    conn = Conn()
    st = asyncio.run(rv.ao_silencio(conn, "hsos-varredura-radar-1", explicito=False, avisar=avisar))
    assert st == "erro"
    assert avisos and avisos[0][0] == "radar"


def test_silencio_sem_linha_rodando_nao_alerta():
    """Outro worker já fechou a linha: nada a fazer, nada a alertar."""
    avisos = []

    async def avisar(*a, **k):
        avisos.append(a)

    st = asyncio.run(rv.ao_silencio(Conn(linha=False), "r", explicito=False, avisar=avisar))
    assert st is None and not avisos


def test_semanal_com_no_reply_vira_erro_e_alerta():
    """O resumo da segunda sempre entrega: `NO_REPLY` nele é falha, não "semana
    calma". O banco decide pelo tipo (CASE no SQL) e o alerta segue o status
    gravado — senão a segunda sumiria sem aviso a ninguém."""
    assert "WHEN tipo = 'radar_semanal' THEN 'erro'" in " ".join(rv.SQL_SILENCIO.split())
    avisos = []

    async def avisar(*a, **k):
        avisos.append(a)

    conn = Conn()
    conn.status_gravado = "erro"   # o que o CASE grava para o semanal
    st = asyncio.run(rv.ao_silencio(conn, "r", explicito=True, avisar=avisar))
    assert st == "erro" and avisos


def test_vencidas_do_radar_alertam():
    """Coletor fora da janela (o Nicholson escreveu ao Radar no meio do vigia),
    turno que não abriu: sem alerta, dia quebrado e dia calmo ficam iguais."""
    avisos = []

    async def avisar(*a, **k):
        avisos.append(a)

    class C:
        async def fetch(self, sql, *a):
            assert sql == rv.SQL_FECHAR_VENCIDAS
            return [{"tipo": "radar_diario", "run_id": "hsos-varredura-radar-7"}]
    assert asyncio.run(rv.fechar_vencidas(C(), avisar=avisar)) == 1
    assert avisos and "radar_diario" in avisos[0][2]
    assert "status = 'sem_registro'" in rv.SQL_FECHAR_VENCIDAS


def test_dia_util_anterior():
    assert rv.dia_util_anterior(date(2026, 12, 8)) == date(2026, 12, 7)   # terça → segunda
    assert rv.dia_util_anterior(date(2026, 12, 7)) == date(2026, 12, 4)   # segunda → sexta
    assert rv.dia_util_anterior(date(2026, 12, 28)) == date(2026, 12, 24)  # Natal no meio


def test_mensagem_traz_a_data_e_corta_o_antigo():
    """No ensaio de 07/12 o Radar trouxe artigos de 27/10 como "novidade" com a
    instrução "desde o último dia útil": sem a data escrita, a regra vira
    opinião. E concluiu que um projeto de blitz criava dever ao empregador."""
    m = rv.mensagem("radar_diario", "", DESDE, "Nicholson")
    assert "04/12/2026" in m and "anterior a 04/12/2026" in m
    assert "projeto não é lei" in m.lower()


def test_mensagem_usa_o_nome_do_destino():
    """No ensaio com destino = Erick, o texto falava do Nicholson em 3ª pessoa."""
    m = rv.mensagem("radar_semanal", "X", DESDE, "Erick")
    assert "Nicholson" not in m and "Erick" in m


def test_semanal_corta_o_antigo_e_o_que_o_mapa_ja_diz():
    """Ensaio do semanal em 07/12: o guia da Vale de abril e vídeos da Mestria
    de dois meses vieram como "sinal novo", e "a Mestria passou a ter
    plataforma" saiu como descoberta — o mapa já dizia isso."""
    m = rv.mensagem("radar_semanal", "", date(2026, 11, 30), "Nicholson")
    assert "anterior a 30/11/2026 NÃO entra" in m
    assert "seu mapa já diz" in m


def test_desde_do_semanal_e_uma_semana():
    """Segunda 07/12: o dia útil anterior é sexta, e o "resumo da semana"
    cobriria três dias."""
    assert rv.desde_do_turno("radar_semanal", date(2026, 12, 7)) == date(2026, 11, 30)
    assert rv.desde_do_turno("radar_diario", date(2026, 12, 7)) == date(2026, 12, 4)


def test_primeira_entrega_se_apresenta():
    """Sem isto, o Nicholson só ouviria o vigia na segunda seguinte: o diário
    fica calado em dia sem novidade, que é o normal deste mercado. A primeira
    mensagem diz o que vem — e que dia sem mensagem quer dizer nada mudou,
    senão o silêncio parece defeito."""
    m = rv.mensagem("radar_semanal", "", DESDE, "Nicholson", primeira=True)
    assert "primeira mensagem do vigia" in m and "07:30" in m and "segunda" in m.lower()
    assert "primeira mensagem do vigia" not in rv.mensagem("radar_semanal", "", DESDE, "Nicholson")


def test_primeira_vez_olha_entrega_de_qualquer_tempo():
    """Não usa a janela de 14 dias do "já avisado": se usasse, o vigia se
    reapresentaria depois de duas semanas sem entrega."""
    sql = " ".join(rv.SQL_JA_RECEBEU.split())
    assert "status = 'entregue'" in sql and "interval" not in sql

    class Conn:
        def __init__(self, valor):
            self.valor = valor

        async def fetchval(self, sql, *a):
            assert sql == rv.SQL_JA_RECEBEU and a == (NICHOLSON,)
            return self.valor

    assert asyncio.run(rv.primeira_vez(Conn(False), NICHOLSON)) is True
    assert asyncio.run(rv.primeira_vez(Conn(True), NICHOLSON)) is False


def test_semanal_resume_o_que_ja_avisou_em_vez_de_calar():
    """O semanal de 14/12/2026 disse "nenhuma notícia nova de transporte" na
    semana em que o diário de 11/12 tinha avisado o acidente da Goinfra. Ele
    recebia o mesmo "não repita" do diário — e num resumo da semana isso apaga
    justamente o que a semana teve de mais importante. No semanal, o que foi
    avisado no período entra no resumo; o anterior, só com fato novo."""
    m = rv.mensagem("radar_semanal", "X-AVISO", DESDE, "Nicholson")
    assert "X-AVISO" in m
    assert "não repita" not in m.lower()
    assert "entra no resumo" in m and "04/12/2026" in m
    # o diário continua sem repetir
    assert "não repita" in rv.mensagem("radar_diario", "X-AVISO", DESDE, "Nicholson").lower()


def test_avisados_levam_a_data_de_entrega(monkeypatch):
    """Sem a data, o semanal não tem como saber qual aviso é da semana e qual
    é de antes — a janela do "já avisado" é de 14 dias. A data sai no horário
    de Brasília: 22:00 UTC de um dia já é o dia seguinte em UTC."""
    from datetime import datetime, timezone
    monkeypatch.setattr(rv, "decifrar", lambda t: t)

    class Conn:
        async def fetch(self, sql, *a):
            assert sql == rv.SQL_AVISADOS and a == (NICHOLSON,)
            return [{"resumo_cifrado": "Goinfra",
                     "entregue_em": datetime(2026, 12, 12, 1, 0, tzinfo=timezone.utc)}]

    assert asyncio.run(rv.avisados(Conn(), NICHOLSON)) == ["Entregue em 11/12/2026:\nGoinfra"]
    assert "entregue_em" in rv.SQL_AVISADOS.split("FROM")[0]


def test_data_relativa_nao_prova_o_periodo():
    """Os vídeos ETX200/ETX104 da Mestria apareciam no YouTube como "1mo ago" e
    "2mo ago" e entraram no semanal de 14/12 como novidade da semana — e o
    diário de 15/12 os repetiu como manchete, "nestas duas semanas". Data
    relativa não é data: sem data absoluta no período, o item não entra."""
    for tipo in ("radar_diario", "radar_semanal"):
        m = rv.mensagem(tipo, "", DESDE, "Nicholson")
        assert "1mo ago" in m and "data absoluta" in m


def test_recomendacao_e_para_o_time_da_hs():
    """O semanal de 14/12 recomendou "pedir ao time do Mestria" — o concorrente."""
    assert "time da Health & Safety" in rv.mensagem("radar_semanal", "", DESDE, "Nicholson")


# ── Data relativa: a trava do diário (22/12/2026, cartão #2926) ──────────────
#
# A regra escrita não bastou: em 17/12 o diário deu como manchete um vídeo
# "listado como 2w ago, sem data absoluta visível" — tratou a ressalva como se
# ela liberasse o item. O código agora segura o que a instrução deixou passar.

def test_reconhece_data_relativa_na_forma_da_listagem():
    for t in ('vídeo listado como "2w ago"', "publicado 1mo ago", "3 weeks ago",
              "Streamed 11 months ago", "sem data absoluta visível na listagem",
              "lista consultada hoje; datas relativas"):
        assert rv.data_relativa(t), t


def test_prosa_com_data_de_verdade_passa():
    """Segurar aviso bom é o outro jeito de errar: o vigia ficaria mudo."""
    for t in ("Portaria publicada em 03/12/2026, com efeitos a partir de 16/12.",
              "g1 Goiás, 10/12/2026 e 11/12/2026 (atualizada às 07h17 de hoje).",
              "A condenação saiu há 2 anos; o recurso foi julgado em 15/12/2026.",
              "Guia Prático rev. set/2026, consultado em 16/12/2026.", ""):
        assert not rv.data_relativa(t), t


class ConnReter:
    def __init__(self, tipo, rodando=True):
        self.tipo, self.rodando, self.retidos = tipo, rodando, 0

    async def fetchval(self, sql, *a):
        if sql == rv.SQL_TIPO_DO_RUN:
            return self.tipo
        assert sql == rv.SQL_RETER
        if not self.rodando:
            return None
        self.rodando = False
        self.retidos += 1
        return "erro"


def _reter(conn, texto):
    avisos = []

    async def avisar(*a, **k):
        avisos.append(a)

    return asyncio.run(rv.reter_sem_data(conn, "hsos-varredura-radar-9", texto, avisar=avisar)), avisos


def test_diario_com_data_relativa_e_retido_e_o_admin_recebe_o_texto():
    """O texto vai no alerta: se a trava errar, o aviso não se perde."""
    conn = ConnReter("radar_diario")
    retido, avisos = _reter(conn, 'Vídeo novo do concorrente ("2w ago").')
    assert retido and conn.retidos == 1
    assert len(avisos) == 1 and "Vídeo novo do concorrente" in avisos[0][2]


def test_segunda_leitura_do_mesmo_run_continua_retida_sem_novo_alerta():
    """Tela e coletor leem o mesmo run em workers diferentes: quem chega depois
    acha a linha já fechada, e nem por isso pode entregar."""
    retido, avisos = _reter(ConnReter("radar_diario", rodando=False), "2w ago")
    assert retido and not avisos


def test_semanal_nao_e_retido():
    """O resumo da segunda sempre entrega: uma linha ruim não apaga a semana."""
    conn = ConnReter("radar_semanal")
    assert _reter(conn, "2w ago") == (False, [])
    assert conn.retidos == 0


def test_diario_limpo_nao_consulta_nem_retem():
    assert _reter(None, "Portaria de 03/12/2026.") == (False, [])


def test_instrucao_diz_que_ressalva_nao_libera_o_item():
    for tipo in ("radar_diario", "radar_semanal"):
        assert "ressalva" in rv.mensagem(tipo, "", DESDE, "Nicholson")
    assert "só acompanhar" in rv.mensagem("radar_diario", "", DESDE, "Nicholson")


def test_semanal_confere_todos_os_avisos_e_deixa_fora_o_sem_data():
    """21/12: disse que o aviso de 17/12 era o único de concorrência (houve o de
    15/12), repetiu o item sem data e trouxe fatos de 09 e 11/12."""
    m = rv.mensagem("radar_semanal", "X-AVISO", DESDE, "Nicholson")
    assert "um por um" in m and "sem data absoluta" in m
    assert "votação" in m
