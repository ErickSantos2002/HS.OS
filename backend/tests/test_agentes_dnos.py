"""Os agentes do DN.OS trazidos ao HS.OS (#2792, 22/12/2026).

O que estes testes trancam:
- ficha com campo do template ou nome de ferramenta que não existe aqui faz o
  agente prometer o que não tem;
- o escopo parte do perfil `minimal`: uma ferramenta interna a mais, num agente
  que lê a internet, é caminho de vazamento (o motivo da lista fechada do Radar);
- já existe uma `iris` (a antiga do financeiro, dormindo): reaproveitar o id
  devolveria à Íris da comunidade o workspace e o histórico dela;
- pausar é sair do gateway SEM apagar arquivos, e ligar sem gateway não pode
  deixar o cadastro dizendo "ativo".
"""
import asyncio

import pytest

from app.agentes import dnos, dnos_ciclo
from app.gateway.client import TETO_USER_MD, ErroGateway
from tests.test_radar import MIDAS, SERVIDORES

BLOCOS = {"empresa": "E" * 4000, "time": "T" * 4300}


def test_sao_dezenove_e_a_iris_antiga_nao_e_tocada():
    assert len(dnos.CATALOGO) == 19
    assert "radar" not in dnos.CATALOGO and "iris" not in dnos.CATALOGO
    assert dnos.CATALOGO["iris-comunidade"].nome == "Íris"
    pausados = {i for i, f in dnos.CATALOGO.items() if f.pausado_por}
    assert pausados == {"lia", "rock", "milo", "caio", "sigma", "theo", "vera", "duda", "cora"}


@pytest.mark.parametrize("aid", sorted(dnos.CATALOGO))
def test_ficha_completa_e_sem_sobra_do_template(aid):
    f = dnos.CATALOGO[aid]
    arq = dnos.arquivos(aid, BLOCOS)
    assert set(arq) == {"IDENTITY.md", "SOUL.md", "AGENTS.md", "USER.md", "MEMORY.md"}
    tudo = "".join(arq.values())
    for sobra in ("{{", "dnos-", "dn.os", "Composio", "sessions_send", "notify-orchestrator", "@@"):
        assert sobra not in tudo, sobra
    assert f.nome in arq["SOUL.md"] and f.nome in arq["AGENTS.md"]
    assert f"agent:{aid}:hsos-" in arq["USER.md"]
    assert len(arq["USER.md"]) <= TETO_USER_MD
    assert all(len(c) <= 20_000 for c in arq.values())
    assert "E" * 4000 in arq["AGENTS.md"] and "T" * 4300 in arq["AGENTS.md"]
    assert dnos.avatar(aid)[:4] == b"RIFF"
    assert f.especialidade and f.emoji


def test_escopo_e_so_pesquisa_e_alerta():
    t = dnos.escopo("kira", MIDAS, SERVIDORES)
    assert set(t["alsoAllow"]) == {"web_search", "bundle-mcp", "mcp__hsos-alerta__avisar_administrador"}
    assert t["profile"] == "minimal"
    assert {"web_fetch", "x_search", "exec", "write", "cron", "sessions_send"} <= set(t["deny"])
    assert "web_search" not in t["deny"]
    assert dnos.fechado("kira", t, SERVIDORES)


def test_ferramenta_a_mais_ou_deny_a_menos_reprova():
    t = dnos.escopo("kira", MIDAS, SERVIDORES)
    assert not dnos.fechado("kira", {**t, "alsoAllow": t["alsoAllow"] + ["web_fetch"]}, SERVIDORES)
    assert not dnos.fechado("kira", {**t, "deny": [d for d in t["deny"] if "datacorehs" not in d]}, SERVIDORES)
    assert not dnos.fechado("kira", {**t, "profile": "coding"}, SERVIDORES)


class _Falso:
    """Gateway e banco de mentira, com o efeito de verdade nas duas pontas."""

    def __init__(self, vivos=(), falha=None, workspace=None):
        self.agentes = {"midas": {"id": "midas", "tools": MIDAS}, "nina": {"id": "nina", "tools": {"deny": ["x"]}}}
        for v in vivos:
            self.agentes[v] = {"id": v, "workspace": workspace or dnos.workspace(v), "tools": {}}
        self.arquivos: dict = {}
        self.status = {i: "inactive" for i in dnos.CATALOGO}
        self.falha, self.patches, self.tirados = falha, 0, []

    async def config(self):
        return {"agents": {"list": list(self.agentes.values())}, "mcp": {"servers": SERVIDORES}}, "h"

    async def criar(self, aid, f):
        self.agentes[aid] = {"id": aid, "workspace": dnos.workspace(aid), "tools": {}}

    async def ler(self, aid, nome):
        return self.arquivos.get((aid, nome), "")

    async def gravar(self, aid, nome, texto):
        self.arquivos[(aid, nome)] = texto

    async def patch(self, escopos, conferir):
        self.patches += 1
        if self.falha == "patch":
            raise ErroGateway("recusado")
        for a, t in escopos.items():
            self.agentes[a]["tools"] = t
        assert conferir((await self.config())[0])

    async def tirar(self, aid):
        self.tirados.append(aid)
        self.agentes.pop(aid, None)

    async def marcar(self, ids, status):
        for i in ids:
            self.status[i] = status


def _roda(c):
    return asyncio.run(c)


def test_ligar_varios_faz_um_patch_so():
    """O gateway limita `config.patch` por minuto: um por agente levaria dez minutos."""
    d = _Falso()
    _roda(dnos_ciclo.ligar(["kira", "noah"], d))
    assert d.patches == 1
    assert d.status["kira"] == d.status["noah"] == "active" and d.status["rock"] == "inactive"
    assert d.arquivos[("kira", "AGENTS.md")] and dnos.fechado("noah", d.agentes["noah"]["tools"], SERVIDORES)
    assert d.agentes["nina"]["tools"] == {"deny": ["x"]}


def test_falha_no_escopo_tira_do_gateway_e_nao_marca_ativo():
    d = _Falso(falha="patch")
    with pytest.raises(ErroGateway):
        _roda(dnos_ciclo.ligar(["kira"], d))
    assert "kira" not in d.agentes and d.status["kira"] == "inactive"


def test_religar_nao_passa_por_cima_do_que_foi_editado():
    d = _Falso()
    _roda(dnos_ciclo.ligar(["kira"], d))
    d.arquivos[("kira", "AGENTS.md")] += "\nregra nova do Erick"
    d.arquivos[("kira", "MEMORY.md")] = "lembrança"
    _roda(dnos_ciclo.pausar("kira", d))
    assert d.tirados == ["kira"] and d.status["kira"] == "inactive"
    _roda(dnos_ciclo.ligar(["kira"], d))
    assert "regra nova do Erick" in d.arquivos[("kira", "AGENTS.md")]
    assert d.arquivos[("kira", "MEMORY.md")] == "lembrança"


def test_workspace_alheio_nao_e_adotado():
    d = _Falso(vivos=["kira"], workspace="/root/.openclaw/workspace-outro")
    with pytest.raises(ErroGateway, match="workspace"):
        _roda(dnos_ciclo.ligar(["kira"], d))
    assert "kira" in d.agentes and d.patches == 0


def test_o_botao_da_ficha_liga_e_pausa_de_verdade(monkeypatch):
    """Antes, `status` mudava só no banco: reativar deixava na lista um agente que
    não existia no gateway."""
    feito = []

    async def ligar(ids, deps=None):
        feito.append(("ligar", ids))

    async def pausar(aid, deps=None):
        feito.append(("pausar", aid))
    monkeypatch.setattr(dnos_ciclo, "ligar", ligar)
    monkeypatch.setattr(dnos_ciclo, "pausar", pausar)
    _roda(dnos_ciclo.ao_mudar_status("rock", "active"))
    _roda(dnos_ciclo.ao_mudar_status("rock", "inactive"))
    _roda(dnos_ciclo.ao_mudar_status("atlas", "inactive"))
    _roda(dnos_ciclo.ao_mudar_status("rock", None))
    assert feito == [("ligar", ["rock"]), ("pausar", "rock")]


def test_quem_nao_le_a_empresa_fica_fora_da_lista_dos_outros():
    """A Nina mandaria pergunta de número a quem não tem banco nenhum, e o bloco
    do time iria a mais para os 28 agentes, em todo turno."""
    import inspect

    from app import time_da_empresa
    from app.routers import agents
    assert "CATALOGO" in inspect.getsource(time_da_empresa.carregar)
    assert "CATALOGO" in inspect.getsource(agents._atualizar_roster_do_lider)
