"""O rastro do erro que chegou a alguém — a fonte da aba Erros (item 4.7, 09/12/2026).

⚠️ **Até aqui nenhum erro de pedido deixava rastro no banco.** Das 3.480
mensagens de `conversations` nos 30 dias antes de 08/12/2026, nenhuma era um
erro: o `/reply` devolvia `status="erro"` para a tela e o motivo morria ali. A
aba Erros do DN.OS não tinha de onde ler aqui. O que se tranca:

- cada caminho de erro do `colher_resposta` deixa uma linha, e o caminho bom não;
- o coletor, que tenta de novo quando o gateway falha, NÃO grava a falha
  transitória (só a tela, que desiste no primeiro erro);
- `registrar` nunca levanta — rastrear não pode derrubar a entrega;
- o 500 grava a rota e a referência, nunca a mensagem da exceção;
- o resumo de segunda cobre a semana fechada e só sai a partir das 08:00.
"""
import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from app import erros_de_pedido as ep
from app.erros import _agente_da_rota, instalar_tratamento_de_erros
from app.gateway.client import ErroGateway
from app.routers import conversations as c

UID = "6f1c2c8e-8a3e-4b8e-9a51-0d4f2d1e7a10"
CFG = SimpleNamespace(url="ws://x", token="t", configurado=True)


class Gateway:
    def __init__(self, wait=None, historico=None, falha=None):
        self.wait, self.historico, self.falha = wait, historico or [], falha

    async def chamar(self, metodo, params):
        if self.falha and metodo == self.falha:
            raise ErroGateway("Connection refused")
        if metodo == "agent.wait":
            return self.wait
        if metodo == "chat.history":
            return {"messages": self.historico}
        raise AssertionError(metodo)


class Conn:
    @asynccontextmanager
    async def transaction(self):
        yield

    async def execute(self, sql, *a):
        pass

    async def fetchrow(self, sql, *a):
        if "INSERT" in sql:
            return {"id": "m1", "agent_id": "nina", "role": "agent", "content": a[2],
                    "media": None, "created_at": "2026-12-09T12:00:00.000Z"}
        return None

    async def fetchval(self, sql, *a):
        return True


@pytest.fixture
def ambiente(monkeypatch):
    estado = SimpleNamespace(gateway=None, rastros=[])

    @asynccontextmanager
    async def sessao(**_):
        yield Conn()

    async def seguir(run_id, _uid):
        return {"run_id": run_id, "message_id": None}

    monkeypatch.setattr(c, "sessao", sessao)
    monkeypatch.setattr(c, "_seguir_run", seguir)
    monkeypatch.setattr(c, "obter_cliente_de_espera", lambda *_: estado.gateway)
    monkeypatch.setattr(c, "obter_cliente", lambda *_: estado.gateway)
    monkeypatch.setattr(c, "_audio_se_nova", lambda *a: None)
    monkeypatch.setattr(c.hub, "publicar", lambda *a: None)
    monkeypatch.setattr(c.erros_de_pedido, "disparar",
                        lambda recurso, motivo, **kw: estado.rastros.append((recurso, motivo, kw)))
    return estado


def _colher(run_id="hsos-run-1", **kw):
    return asyncio.run(c.colher_resposta(CFG, "nina", run_id, "agent:nina:x", 10, UID, **kw))


def test_resposta_boa_nao_deixa_rastro(ambiente):
    ambiente.gateway = Gateway({"status": "ok"}, [
        {"role": "assistant", "content": "Olá!", "__openclaw": {"seq": 12}}])
    assert _colher().status == "pronta"
    assert ambiente.rastros == []


def test_sem_texto_deixa_rastro_com_o_run(ambiente):
    """O "O agente terminou sem produzir texto" era o erro mais comum do chat e só
    existia na bolha de quem perguntou."""
    ambiente.gateway = Gateway({"status": "ok"}, [
        {"role": "user", "content": "oi", "__openclaw": {"seq": 11}}])
    assert _colher().status == "erro"
    assert ambiente.rastros == [("chat", "sem_texto",
                                 {"agent_id": "nina", "user_id": UID, "detalhe": None,
                                  "run_id": "hsos-run-1"})]


def test_gateway_fora_na_tela_deixa_rastro(ambiente):
    ambiente.gateway = Gateway(falha="agent.wait")
    assert _colher().status == "erro"
    assert [(r, m) for r, m, _ in ambiente.rastros] == [("chat", "gateway")]
    assert "Connection refused" in ambiente.rastros[0][2]["detalhe"]


def test_coletor_nao_grava_a_falha_transitoria(ambiente):
    """O coletor conta a tentativa e tenta de novo (desiste na 3ª): gravar aqui
    poria na aba um erro que ninguém viu."""
    ambiente.gateway = Gateway(falha="agent.wait")
    with pytest.raises(ErroGateway):
        _colher(levantar_erro_gateway=True)
    assert ambiente.rastros == []


def test_falha_do_provedor_gravada_como_resposta_deixa_rastro_com_a_classe(ambiente):
    """Desde a PK-13 a falha do provedor chega como resposta ("⚠️ Não consegui…").
    Para a pessoa é erro, e o motivo é a classe — saldo, limite, acesso."""
    ambiente.gateway = Gateway({"status": "ok"}, [
        {"role": "assistant", "content": "The AI service reported a billing problem.",
         "__openclaw": {"seq": 12}}])
    r = _colher()
    assert r.status == "pronta" and "sem crédito" in r.message.content
    assert [(r_, m) for r_, m, _ in ambiente.rastros] == [("chat", "billing")]


def test_varredura_vai_como_varredura(ambiente):
    ambiente.gateway = Gateway(falha="chat.history", wait={"status": "ok"})
    _colher(run_id="hsos-varredura-abc")
    assert [(r, m) for r, m, _ in ambiente.rastros] == [("varredura", "gateway")]


# ── registrar ────────────────────────────────────────────────────────────────

def test_registrar_nunca_levanta():
    """Sem a 057 aplicada (ou com o banco fora) o chat segue igual."""
    @asynccontextmanager
    async def quebrada(**_):
        raise RuntimeError('relation "erros_de_pedido" does not exist')
        yield  # noqa: unreachable — contextmanager precisa do yield

    asyncio.run(ep.registrar("chat", "gateway", sessao_fn=quebrada))


def test_registrar_corta_o_detalhe_e_deduplica_por_run():
    gravado = []

    class C:
        async def execute(self, sql, *a):
            gravado.append((sql, a))

    @asynccontextmanager
    async def s(**_):
        yield C()

    asyncio.run(ep.registrar("chat", "gateway", detalhe="x" * 900, run_id="r1", sessao_fn=s))
    sql, args = gravado[0]
    assert "ON CONFLICT (run_id, motivo)" in sql
    assert len(args[4]) == 500 and args[6] == "r1"


def test_recurso_desconhecido_vira_servidor():
    gravado = []

    class C:
        async def execute(self, sql, *a):
            gravado.append(a)

    @asynccontextmanager
    async def s(**_):
        yield C()

    asyncio.run(ep.registrar("inventado", "x", sessao_fn=s))
    assert gravado[0][2] == "servidor"


# ── 500 ──────────────────────────────────────────────────────────────────────

def test_500_grava_rota_e_referencia_sem_a_mensagem(monkeypatch):
    """A mensagem da exceção pode carregar nome de tabela e valor recebido —
    fica no log, não na tabela que a tela lista."""
    rastros = []
    monkeypatch.setattr(ep, "disparar", lambda r, m, **kw: rastros.append((r, m, kw)))
    app = FastAPI()

    @app.post("/conversations/{agente}/send")
    async def explode(agente: str):
        raise RuntimeError("segredo 123 no valor recebido")

    instalar_tratamento_de_erros(app, origens=["https://x"])
    resp = TestClient(app).post("/conversations/nina/send")
    assert resp.status_code == 500
    (recurso, motivo, kw), = rastros
    assert (recurso, motivo, kw["agent_id"]) == ("servidor", "erro_interno", "nina")
    assert kw["detalhe"] == "POST /conversations/nina/send"
    assert kw["referencia"] in resp.json()["detail"]
    assert "segredo" not in str(kw)


def test_agente_da_rota():
    assert _agente_da_rota("/conversations/iris/reply") == "iris"
    assert _agente_da_rota("/api/conversations/iris") == "iris"
    assert _agente_da_rota("/channels/abc/messages") is None
    assert _agente_da_rota("/") is None


# ── leitura ──────────────────────────────────────────────────────────────────

def _l(motivo, agente, recurso, user, hora):
    return {"motivo": motivo, "agent_id": agente, "recurso": recurso, "user_id": user,
            "quando": datetime(2026, 12, 9, hora, tzinfo=timezone.utc)}


def test_agrupar_junta_motivo_agente_recurso_e_conta_pessoas():
    linhas = [  # do mais recente para o mais antigo, como vem do SQL
        _l("sem_texto", "nina", "chat", "a", 15),
        _l("billing", "iris", "chat", "a", 14),
        _l("sem_texto", "nina", "chat", "b", 13),
        _l("sem_texto", "nina", "chat", "a", 12),
        _l("sem_texto", "nina", "canal", None, 11),
    ]
    g = ep.agrupar(linhas)
    assert [(x["motivo"], x["recurso"], x["vezes"], x["pessoas"]) for x in g] == [
        ("sem_texto", "chat", 3, 2), ("billing", "chat", 1, 1), ("sem_texto", "canal", 1, 0)]
    assert g[0]["ultima"].hour == 15
    assert g[0]["rotulo"] == ep.MOTIVOS["sem_texto"]


def test_todo_motivo_gravado_tem_rotulo():
    """Motivo sem rótulo aparece na tela como chave crua (`sem_resposta`)."""
    from app.gateway.falhas import _FALHAS
    for classe, _, _ in _FALHAS:
        assert classe in ep.MOTIVOS, classe


# ── resumo semanal ───────────────────────────────────────────────────────────

def _brt(dia, hora, minuto=0):
    from app.fuso import BRASILIA
    return datetime(2026, 12, dia, hora, minuto, tzinfo=BRASILIA)


def test_resumo_so_na_segunda_a_partir_das_oito():
    assert ep.semana_do_resumo(_brt(14, 7, 59)) is None     # segunda, cedo
    assert ep.semana_do_resumo(_brt(15, 9)) is None         # terça
    inicio, fim = ep.semana_do_resumo(_brt(14, 8))
    assert (inicio.day, fim.day, fim.hour) == (7, 14, 0)


def test_texto_do_resumo():
    vazio = {"resumo": {"erros": 0, "pedidos": 120, "pessoas": 0},
             "anterior": {"erros": 3, "pedidos": 100}, "grupos": []}
    assert ep.texto_do_resumo(vazio)[0] == "Semana sem erros"
    cheio = {"resumo": {"erros": 6, "pedidos": 200, "pessoas": 2},
             "anterior": {"erros": 3, "pedidos": 100},
             "grupos": [{"rotulo": "Provedor de IA sem crédito", "nome": "Iris",
                         "agente": "iris", "recurso": "chat", "vezes": 4}]}
    assunto, detalhe = ep.texto_do_resumo(cheio)
    assert assunto == "Semana: 6 erros"
    assert "3,0%" in detalhe and "Iris, chat: 4×" in detalhe


def test_resumo_reservado_por_outro_worker_nao_manda():
    class C:
        async def fetchval(self, sql, *a):
            assert "ON CONFLICT (key) DO NOTHING" in sql
            return None  # o outro worker inseriu antes

    @asynccontextmanager
    async def s(**_):
        yield C()

    assert asyncio.run(ep.resumo_semanal(_brt(14, 8, 10), sessao_fn=s)) is False
