"""O coletor de respostas: busca no gateway o que a tela fechada não buscou
(spec 2026-11-03, B2).

Sem ele, quem perguntava e fechava o app nunca tinha a resposta gravada — e,
portanto, nunca recebia o push dela. Conexão e `colher` falsos.
"""
import asyncio
from contextlib import asynccontextmanager
from types import SimpleNamespace

from app import coletor_respostas as k
from app.gateway.client import ErroGateway


def _sql():
    return " ".join(k.SQL_RESERVAR_RUNS.split())


def test_selecao_so_pega_run_sem_resposta_e_sem_seta():
    sql = _sql()
    assert "message_id IS NULL" in sql
    assert "redireciona_para IS NULL" in sql


def test_selecao_so_olha_os_ultimos_30_minutos():
    """É a mesma janela do `turno_em_curso`: run mais velho que isso não tem
    mais ninguém esperando, e buscar seria só custo no gateway."""
    assert "criado_em > now() - interval '30 minutes'" in _sql()


def test_selecao_ignora_run_com_tela_esperando():
    """Com a tela perguntando, ela mesma grava. Cada `/reply` segura até 20 s no
    `agent.wait` e só então a tela pergunta de novo — com limiar de 20 s o
    coletor entraria no meio de toda espera longa. Por isso 45 s desde a última
    pergunta, e 20 s desde o envio para não disputar o primeiro `/reply`."""
    sql = _sql()
    assert "a.tela_perguntou_em IS NULL OR a.tela_perguntou_em < now() - interval '45 seconds'" in sql
    assert "criado_em < now() - interval '20 seconds'" in sql


def test_reserva_entre_workers_e_atomica():
    """Os 2 workers rodam o coletor. A guarda de `coletando_em` tem que estar no
    UPDATE de fora (não só no SELECT): é ela que faz o segundo worker, que leu
    o mesmo run antes do commit do primeiro, sair sem nada. O `SKIP LOCKED`
    evita que um espere o outro."""
    sql = _sql()
    externo = sql.split("WHERE r.run_id IN")[1].split(")", 1)[1]
    assert "coletando_em IS NULL OR r.coletando_em < now() - interval '30 seconds'" in externo
    assert "FOR UPDATE SKIP LOCKED" in sql
    assert "RETURNING" in sql


class Conn:
    """Guarda o que a passada fez com cada run, por SQL."""

    def __init__(self, runs, tentativas_ja=0):
        self.runs = runs
        self.tentativas_ja = tentativas_ja
        self.soltos = []
        self.encerrados = []
        self.falhas = []

    async def fetch(self, sql, *a):
        return self.runs

    async def execute(self, sql, *a):
        if sql == k.SQL_SOLTAR:
            self.soltos.append(a[0])
        elif sql == k.SQL_ENCERRAR:
            self.encerrados.append(a[0])
        else:
            raise AssertionError(sql)

    async def fetchval(self, sql, *a):
        assert sql == k.SQL_FALHOU
        self.falhas.append(a[0])
        return self.tentativas_ja + 1


def _sessao(conn):
    @asynccontextmanager
    async def falsa(**_):
        yield conn
    return falsa


def _run(i):
    return {"run_id": f"r{i}", "agent_id": "nina", "session_key": "agent:nina:x",
            "seq_antes": 3, "user_id": "u"}


def test_sem_runs_nao_chama_o_gateway():
    chamado = []

    async def colher(*a, **kw):
        chamado.append(a)
    n = asyncio.run(k.passada(_sessao(Conn([])), colher, object()))
    assert n == 0 and chamado == []


def test_executando_solta_erro_encerra_pronta_nao_mexe():
    """`erro` encerra o run para o coletor — a tela também parava no primeiro.

    Antes o run com `erro` (agente respondeu só por ferramenta) voltava a cada
    30 s por meia hora. Se a pessoa perguntasse de novo nesse meio tempo, o
    `_texto_da_resposta` juntava tudo depois do `seq_antes` ANTIGO e a resposta
    da pergunta 2 era gravada sob o run 1 — e o `/reply` do run 2 gravava outra:
    bolha dobrada e push duplo."""
    respostas = {"r1": "executando", "r2": "erro", "r3": "pronta"}
    conn = Conn([_run(1), _run(2), _run(3)])

    async def colher(cfg, agent_id, run_id, chave, seq, uid, *, espera_ms,
                     levantar_erro_gateway):
        assert espera_ms == k._ESPERA_MS and levantar_erro_gateway is True
        return SimpleNamespace(status=respostas[run_id])

    assert asyncio.run(k.passada(_sessao(conn), colher, object())) == 3
    assert conn.soltos == ["r1"]
    assert conn.encerrados == ["r2"]


def test_run_encerrado_nao_e_reservado_de_novo():
    assert "coleta_encerrada_em IS NULL" in _sql().split("WHERE r.run_id IN")[1]


def test_falha_de_gateway_conta_tentativa_e_nao_encerra_de_cara():
    """Gateway fora por um minuto não pode fazer a resposta se perder: conta a
    tentativa, mantém a reserva (volta em 30 s) e só desiste na terceira — o
    `SQL_FALHOU` grava o encerramento quando o contador chega a 3."""
    conn = Conn([_run(1)])

    async def colher(*a, **kw):
        raise ErroGateway("conexão recusada")

    asyncio.run(k.passada(_sessao(conn), colher, object()))
    assert conn.falhas == ["r1"] and conn.soltos == [] and conn.encerrados == []
    assert "coleta_tentativas + 1 >= 3" in " ".join(k.SQL_FALHOU.split())


def test_excecao_inesperada_encerra_e_nao_para_os_outros():
    """Defeito nosso no meio da colheita não vira laço de meia hora."""
    conn = Conn([_run(1), _run(2)])
    vistos = []

    async def colher(cfg, agent_id, run_id, *a, **kw):
        vistos.append(run_id)
        if run_id == "r1":
            raise RuntimeError("bug")
        return SimpleNamespace(status="pronta")

    asyncio.run(k.passada(_sessao(conn), colher, object()))
    assert vistos == ["r1", "r2"]
    assert conn.encerrados == ["r1"] and conn.soltos == []


def test_passa_os_dados_do_run_para_o_miolo_do_reply():
    conn = Conn([_run(1)])
    recebido = []

    async def colher(cfg, agent_id, run_id, chave, seq, uid, **_):
        recebido.append((cfg, agent_id, run_id, chave, seq, uid))
        return SimpleNamespace(status="pronta")

    cfg = object()
    asyncio.run(k.passada(_sessao(conn), colher, cfg))
    assert recebido == [(cfg, "nina", "r1", "agent:nina:x", 3, "u")]


def test_so_colhe_o_ultimo_run_aberto_da_pessoa_com_o_agente():
    """A pergunta seguinte é fronteira: o run 1 nunca pode receber a resposta
    da pergunta 2. Run mais novo da mesma pessoa e agente tira o velho da fila."""
    sql = _sql()
    assert "NOT EXISTS (SELECT 1 FROM public.agent_runs n" in sql
    assert "n.user_id = a.user_id AND n.agent_id = a.agent_id AND n.criado_em > a.criado_em" in sql


def test_run_anterior_a_nova_conversa_nao_e_colhido():
    """Depois do "Nova conversa" o corte vale 0: colher o run velho gravaria a
    conversa nova inteira como resposta dele."""
    sql = _sql()
    assert "NOT EXISTS (SELECT 1 FROM public.conversation_resets cr" in sql
    assert "cr.user_id = a.user_id AND cr.agent_id = a.agent_id AND cr.created_at > a.criado_em" in sql


def test_quem_acabou_de_ser_colhido_vai_para_o_fim_da_fila():
    """Com `ORDER BY criado_em LIMIT 10` e a soltura zerando a reserva, os dez
    runs mais velhos ainda rodando voltavam primeiro em toda passada e o
    décimo primeiro — talvez já respondido — nunca era olhado. Soltar empurra
    a vez, e a fila ordena pela última colheita."""
    sql = _sql()
    assert "ORDER BY a.coletando_em NULLS FIRST, a.criado_em" in sql
    soltar = " ".join(k.SQL_SOLTAR.split())
    assert "coletando_em = now() - interval '20 seconds'" in soltar


class _ConnNaoLida(Conn):
    def __init__(self, runs, falha=False):
        super().__init__(runs)
        self.avisos = []
        self.falha = falha

    async def execute(self, sql, *a):
        if sql == k.SQL_NAO_LIDA:
            if self.falha:
                raise RuntimeError("banco fora")
            self.avisos.append(a)
            return
        return await super().execute(sql, *a)


def _pronta(conteudo="Bom dia, Welton. Cardápio…"):
    async def colher(*a, **kw):
        return SimpleNamespace(status="pronta", message=SimpleNamespace(id="m-1", content=conteudo))
    return colher


def test_resposta_colhida_em_segundo_plano_acende_nao_lida():
    """16/11/2026: o Welton recebeu o push do cardápio da varredura e, ao abrir
    o sistema, a conversa não estava como não lida. A não lida de agente só
    existia na memória da aba que fez a pergunta; resposta que o coletor grava
    (varredura, lembrete, quem perguntou e fechou) não acendia nada. O coletor
    agora cria a notificação do sininho com o `agent_id` — a tela já a conta
    e a apaga ao abrir a conversa."""
    conn = _ConnNaoLida([_run(1)])
    asyncio.run(k.passada(_sessao(conn), _pronta(), object()))
    assert len(conn.avisos) == 1
    user_id, agent_id, previa = conn.avisos[0]
    assert (user_id, agent_id) == ("u", "nina")
    assert previa.startswith("Bom dia, Welton")
    assert "NOT EXISTS" in k.SQL_NAO_LIDA  # a mesma mensagem não acende duas vezes
    # `notifications.message_id` é FK para `channel_messages`: mandar o id de
    # uma mensagem de agente fazia TODO insert falhar (16/11/2026).
    assert "message_id" not in k.SQL_NAO_LIDA


def test_falha_ao_acender_nao_lida_nao_derruba_o_coletor():
    conn = _ConnNaoLida([_run(1), _run(2)], falha=True)
    assert asyncio.run(k.passada(_sessao(conn), _pronta(), object())) == 2
    assert conn.encerrados == [] and conn.soltos == []


def test_pronta_sem_mensagem_nao_acende():
    conn = _ConnNaoLida([_run(1)])
    async def colher(*a, **kw):
        return SimpleNamespace(status="pronta")
    asyncio.run(k.passada(_sessao(conn), colher, object()))
    assert conn.avisos == []


# ── Pedido abandonado vai para a aba Erros — PK-16, 16/12/2026 ──────────────
#
# Quando o coletor desistia (terceira falha de gateway, ou defeito nosso no
# meio da colheita) o rastro era uma linha de log: a pessoa ficava sem resposta
# e nenhuma tela mostrava. O DN.OS fez o mesmo conserto em 26/11
# ("erros_com_abandonados"). O `erro` comum não entra aqui — quem o devolve, o
# `colher_resposta`, já gravou o motivo de verdade.


def _captura(monkeypatch):
    gravados = []
    monkeypatch.setattr(k.erros_de_pedido, "disparar",
                        lambda recurso, motivo, **kw: gravados.append((recurso, motivo, kw)))
    return gravados


def test_terceira_falha_de_gateway_registra_abandono(monkeypatch):
    gravados = _captura(monkeypatch)
    conn = Conn([_run(1)], tentativas_ja=2)

    async def colher(*a, **kw):
        raise ErroGateway("conexão recusada")

    asyncio.run(k.passada(_sessao(conn), colher, object()))
    [(recurso, motivo, kw)] = gravados
    assert (recurso, motivo) == ("chat", "abandonado")
    assert kw["run_id"] == "r1" and kw["agent_id"] == "nina" and kw["user_id"] == "u"
    assert "conexão recusada" in kw["detalhe"]


def test_falha_que_ainda_vai_tentar_de_novo_nao_registra(monkeypatch):
    gravados = _captura(monkeypatch)
    conn = Conn([_run(1)], tentativas_ja=0)

    async def colher(*a, **kw):
        raise ErroGateway("conexão recusada")

    asyncio.run(k.passada(_sessao(conn), colher, object()))
    assert gravados == []


def test_excecao_nossa_registra_abandono(monkeypatch):
    gravados = _captura(monkeypatch)
    conn = Conn([_run(1)])

    async def colher(*a, **kw):
        raise RuntimeError("bug")

    asyncio.run(k.passada(_sessao(conn), colher, object()))
    assert [(r, m) for r, m, _ in gravados] == [("chat", "abandonado")]


def test_erro_comum_nao_registra_de_novo(monkeypatch):
    gravados = _captura(monkeypatch)
    conn = Conn([_run(1)])

    async def colher(*a, **kw):
        return SimpleNamespace(status="erro", detalhe="sem texto")

    asyncio.run(k.passada(_sessao(conn), colher, object()))
    assert gravados == []


def test_abandono_de_varredura_sai_como_varredura(monkeypatch):
    gravados = _captura(monkeypatch)
    run = _run(1) | {"run_id": "hsos-varredura-abc"}
    conn = Conn([run])

    async def colher(*a, **kw):
        raise RuntimeError("bug")

    asyncio.run(k.passada(_sessao(conn), colher, object()))
    assert gravados[0][0] == "varredura"


def test_abandonado_tem_rotulo_em_portugues():
    from app import erros_de_pedido
    assert erros_de_pedido.rotulo("abandonado") != "abandonado"
