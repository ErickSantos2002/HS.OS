"""O consumo gravado não era o consumo real. Ver o cartão #2820.

O coletor somava a diferença do `totalTokens` do `sessions.list`, tomando por
acumulado um campo que é o contexto do último turno. Medido em 14–21/12/2026:
9,1 M de tokens de entrada no painel contra 10,4 M no gateway, e zero de cache
contra 134 M. Antes disso, em 24/08/2026, o mesmo desenho parou de registrar
qualquer agente cuja conversa fosse limpa.

Agora cada conversa entra por quarto de hora, com o `sessionId` na identidade.
"""
import asyncio
import re
from datetime import date, datetime, timezone

from app import coletor_uso as cu

UID = "77071556-7a52-41d5-805a-cbbd3923da45"
SID = "d31d2c0b-a3ab-406a-b9d0-4de81c170819"


def quarto(indice=68, entrada=1000, cache=4000, saida=100, dia="2026-12-22", custo=0.9):
    return {"date": dia, "quarterIndex": indice, "input": entrada, "output": saida,
            "cacheRead": cache, "cacheWrite": 0,
            "totalTokens": entrada + cache + saida, "totalCost": custo}


def conversa(chave=f"agent:nina:hsos-{UID}", quartos=None, modelo="deepseek-chat", **extra):
    return {"key": chave, "sessionId": SID, "agentId": "nina", "model": modelo, **extra,
            "usage": {
                "utcQuarterHourTokenUsage": [quarto()] if quartos is None else quartos,
                "dailyModelUsage": [{"date": "2026-12-22", "model": modelo, "tokens": 5100}],
                "modelUsage": [{"model": modelo, "totals": {"totalTokens": 5100}}]}}


def test_uma_linha_por_quarto_de_hora_no_instante_certo():
    linhas = cu._linhas("nina", conversa(quartos=[quarto(68), quarto(69)]))
    assert [l["ts"] for l in linhas] == [
        datetime(2026, 12, 22, 17, 0, tzinfo=timezone.utc),
        datetime(2026, 12, 22, 17, 15, tzinfo=timezone.utc)]


def test_o_cache_e_registrado_e_faz_parte_da_entrada():
    """A tela calcula "servido por cache" como cache ÷ entrada: se a entrada
    não incluir o cache, a taxa passa de 100%."""
    l = cu._linhas("nina", conversa())[0]
    assert (l["entrada"], l["cache"], l["saida"], l["total"]) == (5000, 4000, 100, 5100)


def test_o_custo_sai_da_tabela_publica_e_nao_do_gateway():
    l = cu._linhas("nina", conversa())[0]
    assert float(l["custo"]) == round((1000 * .15 + 4000 * .003 + 100 * .6) / 1e6, 6)


def test_modelo_sem_preco_usa_o_custo_do_gateway():
    assert float(cu._linhas("nina", conversa(modelo="outro"))[0]["custo"]) == 0.9


def test_modelo_sem_preco_em_lugar_nenhum_fica_nulo():
    """Zero diria "foi de graça"; nulo faz a tela avisar."""
    l = cu._linhas("nina", conversa(modelo="outro", quartos=[quarto(custo=0)]))[0]
    assert l["custo"] is None


def test_conversa_limpa_mantem_a_identidade():
    """O "Limpar" troca a chave pela do `sessionId`. Identidade pela chave
    contaria a conversa duas vezes."""
    antes = cu._linhas("nina", conversa())[0]
    depois = cu._linhas("nina", conversa(chave=f"agent:nina:{SID}"))[0]
    assert antes["external_id"] == depois["external_id"]
    assert depois["label"] == "Conversa encerrada"


def test_quem_conversou_e_o_tipo_saem_da_chave():
    dm = cu._linhas("nina", conversa())[0]
    assert (dm["especie"], dm["user_id"]) == ("dm", UID)
    cron = cu._linhas("nina", conversa(chave="agent:nina:cron:abc"))[0]
    assert (cron["especie"], cron["user_id"]) == ("cron", None)


def test_quarto_sem_consumo_e_conversa_sem_medida_nao_viram_linha():
    assert cu._linhas("nina", conversa(quartos=[quarto(entrada=0, cache=0, saida=0)])) == []
    assert cu._linhas("nina", {"key": "agent:nina:x", "sessionId": SID, "usage": None}) == []


def test_sufixo_fora_do_padrao_nao_vira_id_de_pessoa():
    """17/12/2026: `hsos-<uuid>-conf2963-bancos` virou `user_id` inválido, o
    INSERT estourou e o ciclo INTEIRO caiu por uma hora."""
    assert cu._dono_da_sessao(f"hsos-{UID}") == UID
    assert cu._dono_da_sessao(f"hsos-{UID}-conf2963-bancos") is None
    assert cu._dono_da_sessao("cron:abc") is None


def test_so_pergunta_dos_agentes_que_andaram():
    """Uma consulta por agente a cada 5 min pesa num gateway de 2 vCPU."""
    sessoes = [{"key": "agent:nina:a", "updatedAt": 20}, {"key": "agent:nina:b", "updatedAt": 50},
               {"key": "agent:midas:a", "updatedAt": 30}, {"key": "lixo", "updatedAt": 99}]
    assert cu._que_andaram(sessoes, {"nina": 50, "midas": 10}) == {"midas": 30}
    assert cu._que_andaram(sessoes, {}) == {"nina": 50, "midas": 30}


def test_desde_quando_buscar():
    hoje = date(2026, 12, 22)
    assert cu._desde(None, hoje) == date(2026, 11, 12)               # nunca medido: 40 dias
    assert cu._desde(date(2026, 12, 22), hoje) == date(2026, 12, 21)  # a virada do dia
    assert cu._desde(date(2026, 12, 15), hoje) == date(2026, 12, 14)  # ficou fora do ar


class _Conn:
    def __init__(self):
        self.gravadas = []

    async def fetchval(self, sql, *a):
        return True

    async def fetch(self, sql, *a):
        return []

    async def executemany(self, sql, linhas):
        self.sql = sql
        self.gravadas += linhas

    async def execute(self, *a):
        return "OK"


def _montar(monkeypatch, status="fresh", falha=()):
    conn, pedidos = _Conn(), []

    class Sessao:
        async def __aenter__(self):
            return conn

        async def __aexit__(self, *a):
            return False

    class Cliente:
        async def chamar(self, metodo, args):
            if metodo == "sessions.list":
                return {"sessions": [{"key": "agent:nina:x", "updatedAt": 5},
                                     {"key": "agent:midas:x", "updatedAt": 5}]}
            pedidos.append(args["agentId"])
            if args["agentId"] in falha:
                raise cu.ErroGateway("lento")
            return {"sessions": [conversa()], "cacheStatus": {"status": status}}

    async def carregar():
        return type("C", (), {"configurado": True, "url": "u", "token": "t"})()

    async def agentes(cliente, espera=None):
        return {"agents": [{"id": "nina"}, {"id": "midas"}]}

    monkeypatch.setattr(cu.cfg, "carregar", carregar)
    monkeypatch.setattr(cu, "obter_cliente", lambda u, t: Cliente())
    monkeypatch.setattr(cu, "agents_list_em_cache", agentes)
    monkeypatch.setattr(cu, "sessao", lambda **k: Sessao())
    monkeypatch.setattr(cu, "_visto", {})
    monkeypatch.setattr(cu, "_varrido_em", None)
    return conn, pedidos


def test_um_agente_que_falha_nao_derruba_os_outros_e_e_repetido(monkeypatch):
    conn, pedidos = _montar(monkeypatch, falha={"midas"})
    r = asyncio.run(cu.coletar_uma_vez())
    assert r["ok"] and len(conn.gravadas) == 1
    pedidos.clear()
    asyncio.run(cu.coletar_uma_vez())
    assert pedidos == ["midas"]      # a nina não andou; o midas ainda está devendo


def test_historico_incompleto_nao_vira_a_primeira_medida(monkeypatch):
    """Gravar um retrato pela metade faria o próximo ciclo buscar só de ontem
    para cá, e o buraco no passado ficaria para sempre."""
    conn, _ = _montar(monkeypatch, status="refreshing")
    asyncio.run(cu.coletar_uma_vez())
    assert conn.gravadas == []


def test_regravar_o_mesmo_quarto_atualiza_em_vez_de_somar(monkeypatch):
    conn, _ = _montar(monkeypatch)
    asyncio.run(cu.coletar_uma_vez())
    assert re.search(r"ON CONFLICT \(external_id\) DO UPDATE", conn.sql)
    assert "GREATEST" not in conn.sql and "+ EXCLUDED" not in conn.sql


def test_quem_soma_consumo_descarta_a_medida_antiga_do_mesmo_dia():
    """As duas medidas convivem na tabela: somar as duas dobraria o custo de
    novembro e dezembro."""
    import inspect
    from app import coletor_metricas
    from app.routers import agents, uso
    for alvo in (coletor_metricas._consumo_do_dia, coletor_metricas._mensagens_e_cache,
                 agents.consumo_do_agente, uso.eventos):
        assert "SEM_DOBRA" in inspect.getsource(alvo), alvo.__name__
