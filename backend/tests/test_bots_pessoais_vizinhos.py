"""O resto do sistema não tropeça nos 23 bots pessoais.

⚠️ **Três vizinhos que, sem cuidado, desfariam o isolamento ou a orquestradora:**

- o **roster** da `nina` lista todo `agent_profiles` — com 23 bots, o `AGENTS.md`
  dela (a ~500 caracteres do teto de 20.000) seria cortado em silêncio;
- o **canal**: um bot posto num canal passa a responder a quem está nele, e a
  regra é que só o administrador conversa com as cascas;
- o **`publicar-anexos-mcp.py`** pega o `agents.list` inteiro e daria a cada bot
  uma entrada `hsos-anexos-<bot>` — ferramenta de arquivo num agente que
  nasceu sem nenhuma — e, ao reescrever o `tools` de todos, não pode tirar o
  perfil `minimal` nem a trava `gateway` do bot.
"""
import asyncio
import importlib.util
import pathlib

from app.escopo_mcp import nega
from app.bots_pessoais import tools_do_bot
from app.routers import agents as ag
from app.routers import channels as ch

SCRIPT = pathlib.Path(__file__).resolve().parents[2] / "scripts" / "publicar-anexos-mcp.py"
_spec = importlib.util.spec_from_file_location("publicar_anexos_mcp_viz", SCRIPT)
pub = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pub)


class ConnFalsa:
    def __init__(self, linhas=None):
        self.sql, self.linhas = [], linhas or []

    async def fetch(self, sql, *a):
        self.sql.append(sql)
        return self.linhas

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


def test_roster_exclui_bot(monkeypatch):
    conn = ConnFalsa()
    monkeypatch.setattr(ag, "sessao", lambda **k: conn)
    asyncio.run(ag._atualizar_roster_do_lider("nina"))
    assert any("dono_id IS NULL" in s for s in conn.sql)


def test_canal_reconhece_bot_pessoal():
    conn = ConnFalsa(linhas=[{"agent_id": "andre-bot"}])
    achados = asyncio.run(ch._bots_pessoais_entre(conn, ["andre-bot", "iris"]))
    assert achados == ["andre-bot"]
    assert "dono_id IS NOT NULL" in conn.sql[0]
    assert asyncio.run(ch._bots_pessoais_entre(ConnFalsa(), [])) == []


def test_criar_e_adicionar_a_canal_chamam_a_guarda():
    """As duas portas de entrada em canal passam pela guarda."""
    import inspect
    # Desde 09/12 a rota delega a `criar_canal` (o Plano de envio usa a mesma).
    assert "criar_canal(" in inspect.getsource(ch.criar)
    assert "_bots_pessoais_entre" in inspect.getsource(ch.criar_canal)
    assert "_bots_pessoais_entre" in inspect.getsource(ch.adicionar_membros)


MODELO = {"url": "https://hsosapi.exemplo.com/mcp/relatorios",
          "headers": {"Authorization": "Bearer abc"}, "toolFilter": {"include": ["x"]}}


def test_anexos_pula_bot_e_mantem_a_trava():
    servidores = {"hsos-relatorios": MODELO,
                  "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}}}
    bot = {"id": "andre-bot", "tools": tools_do_bot(servidores)}
    conf = {"mcp": {"servers": servidores},
            "agents": {"list": [{"id": "nina", "tools": {}}, bot]}}
    patch, novos = pub.montar_patch(conf, "segredo")
    assert "hsos-anexos-nina" in novos
    assert "hsos-anexos-andre-bot" not in novos
    t = next(a for a in patch["agents"]["list"] if a["id"] == "andre-bot")["tools"]
    assert t["profile"] == "minimal"
    assert "gateway" in t["deny"]
    assert nega(t["deny"], "hsos-anexos-nina__ler_anexo")
    assert not any("andre-bot" in x for x in t["alsoAllow"])


def test_publicar_banco_recusa_bot_pessoal():
    """Na tela de Conectores o admin marca agentes; um "Andre-bot" marcado por
    engano passaria a ler o banco inteiro — e com `bundle-mcp` nada o seguraria,
    porque o deny é recalculado para excluir o que está no `alsoAllow`."""
    import inspect
    from app.routers import integracoes as integ
    fonte = inspect.getsource(integ.publicar_banco)
    assert "_bots_pessoais_entre" in fonte
    assert fonte.index("_bots_pessoais_entre") < fonte.index("config_do_gateway")



def _publicador_de_bots():
    caminho = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "publicar-bots-mcp.py"
    spec = importlib.util.spec_from_file_location("publicar_bots_mcp_viz", caminho)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_guardi_sai_sem_skill_nenhuma():
    """PK-17 (07/12/2026): sem lista, o Guardi herdava as 30 skills elegíveis do
    gateway — as financeiras do Midas, `ponto-flash`, `criar-agente`. `[]` é
    "nenhuma" no OpenClaw; omitir é "todas". O especialista não é tocado."""
    bots = _publicador_de_bots()
    servidores = {"hsos-relatorios": MODELO,
                  "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}}}
    conf = {"mcp": {"servers": servidores},
            "agents": {"list": [{"id": "nina", "tools": {}, "skills": ["criar-agente"]},
                                {"id": "andre-bot", "tools": {}}]}}
    patch, novos = bots.montar_patch(conf, "segredo", "token", {"andre-bot"}, set())
    lista = {a["id"]: a for a in patch["agents"]["list"]}
    assert lista["andre-bot"]["skills"] == []
    assert lista["nina"]["skills"] == ["criar-agente"]
    # a conferência na config relida recusa o Guardi sem a lista
    relida = {"mcp": {"servers": {**servidores, **novos}}, "agents": {"list": list(lista.values())}}
    assert bots.conferir(relida, novos, {"andre-bot"}, set()) is True
    del lista["andre-bot"]["skills"]
    assert bots.conferir(relida, novos, {"andre-bot"}, set()) is False
