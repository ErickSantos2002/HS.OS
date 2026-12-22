"""A criação do bot pessoal: gateway primeiro, fechado ou nada, e repetível.

⚠️ **São 23 de uma vez, com o gateway reiniciando a cada `config.patch`.** Uma
execução que pare no meio (túnel caiu, WS derrubado pelo reload) não pode
deixar agente no gateway sem linha no banco, nem linha apontando para agente
que não existe — e rodar de novo tem que ADOTAR o que ficou, não duplicar nem
falhar. É o que estes testes trancam.

⚠️ **E nenhum patch toca `tools.agentToAgent`.** O bot entra ali e passa a
poder acionar (e ser acionado por) qualquer especialista — inclusive os que
leem o banco inteiro da empresa.

Async com `asyncio.run`, sem plugin; gateway e banco são falsos em memória.
"""
import asyncio
import copy

from app.pessoas_chave import NICHOLSON_ID
from app.bots_pessoais import ALERTA, bot_esta_fechado, tools_do_bot
from app.routers.bots_pessoais import criar_bot

SERVIDORES = {
    "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}},
    "banco-hsos": {"toolFilter": {"include": ["query"]}},
}
ANDRE = {"id": "u-andre", "full_name": "André Luiz", "email": "servicos03@healthsafetytech.com",
         "departamento": "Serviços", "ativo": True}


class Falso:
    def __init__(self, perfis=None, linhas=None, agentes=None, falhar_patch=False):
        self.perfis = perfis if perfis is not None else {"u-andre": ANDRE}
        self.linhas = linhas or {}
        self.conf = {"mcp": {"servers": SERVIDORES},
                     "tools": {"agentToAgent": {"allow": ["nina"]}},
                     "agents": {"list": agentes or [{"id": "nina", "tools": {}}]}}
        self.falhar_patch = falhar_patch
        self.log, self.patches, self.desfeitos = [], [], []
        self.gravados: dict[str, str] = {}
        self.no_disco: dict[str, str] = {}
        self.versao_nova = False

    async def perfil(self, user_id):
        return self.perfis.get(user_id)

    async def linha(self, agent_id):
        return self.linhas.get(agent_id)

    async def bot_do_dono(self, user_id):
        return next((l["agent_id"] for l in self.linhas.values() if l.get("dono_id") == user_id), None)

    async def inserir(self, agent_id, dono, nome_bot):
        self.log.append("INSERT")
        self.linhas[agent_id] = {"agent_id": agent_id, "dono_id": dono["id"]}

    async def chamar(self, metodo, params):
        self.log.append(metodo)
        if metodo == "agents.files.set":
            self.gravados[params["name"]] = params["content"]
        if metodo == "agents.files.get":
            return {"file": {"content": self.no_disco.get(params["name"], "")}}
        if metodo == "agents.files.list":
            nomes = ["AGENTS.md", "SOUL.md", "USER.md", "MEMORY.md"] if self.versao_nova else [
                "AGENTS.md", "SOUL.md", "TOOLS.md", "IDENTITY.md", "USER.md", "HEARTBEAT.md", "MEMORY.md"]
            return {"files": [{"name": n} for n in nomes]}
        if metodo == "agents.create":
            self.conf["agents"]["list"].append({"id": params["name"], "workspace": params["workspace"]})
        return {}

    async def config(self):
        return copy.deepcopy(self.conf), "h"

    async def patch(self, patch, base_hash, conferir):
        self.log.append("config.patch")
        if self.falhar_patch:
            raise RuntimeError("rate limit do config.patch")
        self.patches.append(patch)
        self.conf = {**self.conf, **copy.deepcopy(patch)}
        assert conferir(self.conf)

    async def reativar(self, agent_id):
        self.log.append("REATIVAR")
        self.linhas[agent_id]["status"] = "active"

    async def desfazer(self, agent_id):
        self.desfeitos.append(agent_id)
        self.linhas.pop(agent_id, None)
        return True


def _tools(f, aid):
    return next(a for a in f.conf["agents"]["list"] if a["id"] == aid).get("tools") or {}


def test_cria_na_ordem_gateway_primeiro():
    f = Falso()
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "criado" and r["agent_id"] == "andre-bot"
    assert f.log[0] == "agents.create"
    assert f.log[1] == "INSERT"
    assert f.log[2] == "agents.files.list"  # pergunta se ainda há TOOLS.md
    assert f.log[3:10] == ["agents.files.set"] * 7
    assert f.log[10] == "config.patch"
    assert bot_esta_fechado(_tools(f, "andre-bot"), SERVIDORES)
    assert ALERTA in _tools(f, "andre-bot")["alsoAllow"]


def test_rodar_de_novo_nao_duplica():
    f = Falso()
    asyncio.run(criar_bot("u-andre", f))
    f.log.clear()
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "já existia"
    assert "agents.create" not in f.log and "config.patch" not in f.log


def test_adota_agente_que_ficou_sem_linha():
    """Execução anterior criou no gateway e caiu antes do INSERT."""
    f = Falso(agentes=[{"id": "nina", "tools": {}}, {"id": "andre-bot"}])
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "adotado"
    assert "agents.create" not in f.log
    assert f.linhas["andre-bot"]["dono_id"] == "u-andre"
    assert bot_esta_fechado(_tools(f, "andre-bot"), SERVIDORES)


def test_falha_no_escopo_desfaz():
    f = Falso(falhar_patch=True)
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "falhou"
    assert "rate limit" in r["motivo"]
    assert f.desfeitos == ["andre-bot"]
    assert "andre-bot" not in f.linhas


def test_nunca_mexe_em_agent_to_agent():
    f = Falso()
    asyncio.run(criar_bot("u-andre", f))
    for p in f.patches:
        assert "agentToAgent" not in (p.get("tools") or {})
    assert f.conf["tools"]["agentToAgent"]["allow"] == ["nina"]


def test_colisao_com_especialista():
    f = Falso(perfis={"u-nina": {**ANDRE, "id": "u-nina", "full_name": "Nina Souza"}},
              linhas={"nina-bot": {"agent_id": "nina-bot", "dono_id": None}})
    r = asyncio.run(criar_bot("u-nina", f))
    assert r["resultado"] == "falhou" and "colisão" in r["motivo"]
    assert f.log == [] and f.desfeitos == []


def test_inelegivel_nao_toca_em_nada():
    f = Falso(perfis={"u-andre": {**ANDRE, "ativo": False}})
    r = asyncio.run(criar_bot("u-andre", f))
    assert r == {"user_id": "u-andre", "agent_id": "andre-bot",
                 "resultado": "falhou", "motivo": "inativo"}
    assert f.log == []


def test_patch_leva_os_outros_agentes_intactos():
    """`agents.list` é array: o patch substitui a lista inteira."""
    nina = {"id": "nina", "tools": {"alsoAllow": ["x"], "deny": ["sessions_send"]}}
    f = Falso(agentes=[copy.deepcopy(nina)])
    asyncio.run(criar_bot("u-andre", f))
    lista = f.patches[-1]["agents"]["list"]
    assert next(a for a in lista if a["id"] == "nina") == nina


def test_config_insegura_recusa_antes_de_escrever():
    """Servidor sem filtro: nada é criado — e um bot que já existia não é
    desfeito por causa disso (rodar o lote de novo não apaga ninguém)."""
    f = Falso()
    f.conf["mcp"]["servers"] = {**SERVIDORES, "novo": {"url": "x"}}
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "falhou" and "novo" in r["motivo"]
    assert f.log == [] and f.desfeitos == []


def _bot_existente_aberto():
    """Bot já em uso (linha + gateway), com o escopo aberto — ex.: ganhou um
    banco por engano e o Erick roda o script para fechar de novo."""
    f = Falso(linhas={"andre-bot": {"agent_id": "andre-bot", "dono_id": "u-andre"}},
              agentes=[{"id": "nina", "tools": {}},
                       {"id": "andre-bot", "tools": {"profile": "coding"}}])
    return f


def test_refechar_bot_existente_nao_reescreve_arquivos():
    """MEMORY.md e o bloco da empresa no AGENTS.md são do bot vivo — não voltam
    ao template só porque o escopo precisou ser refeito."""
    f = _bot_existente_aberto()
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "adotado"
    assert "agents.files.set" not in f.log
    assert bot_esta_fechado(_tools(f, "andre-bot"), SERVIDORES)


def test_falha_ao_refechar_nunca_apaga_bot_existente():
    """Desfazer é só para o que ESTA chamada criou. Um timeout ao refechar um
    bot em uso não pode apagá-lo do gateway e do banco."""
    f = _bot_existente_aberto()
    f.falhar_patch = True
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "falhou"
    assert f.desfeitos == []
    assert "andre-bot" in f.linhas


def test_nicholson_fica_fora_tambem_pela_rota():
    """A exclusão é decisão (05/11/2026) e valia só no script: chamar a rota com
    o id dele criava o bot."""
    # Pelo id (27/11/2026): o e-mail dele vai mudar, e um e-mail novo não pode
    # fazer o bot dele nascer.
    nid = NICHOLSON_ID
    nich = {**ANDRE, "id": nid, "full_name": "Nicholson Pimentel", "email": "nicholson.p@healthsafetytech.com"}
    f = Falso(perfis={nid: nich})
    r = asyncio.run(criar_bot(nid, f))
    assert r["resultado"] == "falhou" and "especialistas" in r["motivo"]
    assert f.log == []


def test_agente_alheio_no_gateway_nao_e_adotado():
    """Agente `andre-bot` no gateway SEM linha e com outro workspace não é
    resto de execução nossa: adotá-lo sobrescreveria os arquivos de alguém."""
    f = Falso(agentes=[{"id": "nina", "tools": {}},
                       {"id": "andre-bot", "workspace": "/root/.openclaw/workspace-outro"}])
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "falhou" and "colisão" in r["motivo"]
    assert f.log == []


def test_pessoa_que_mudou_de_nome_mantem_o_bot():
    """O nome é editável pela pessoa. Com outro primeiro nome, o id calculado
    muda — mas o bot dela é o que já tem `dono_id` nela, não um novo."""
    f = Falso(perfis={"u-andre": {**ANDRE, "full_name": "Luiz André"}},
              linhas={"andre-bot": {"agent_id": "andre-bot", "dono_id": "u-andre"}},
              agentes=[{"id": "nina", "tools": {}},
                       {"id": "andre-bot", "tools": tools_do_bot(SERVIDORES)}])
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["agent_id"] == "andre-bot" and r["resultado"] == "já existia"
    assert "agents.create" not in f.log


def test_rerodar_nao_tira_o_email_do_bot():
    """Foco 5 do plano: rodar `criar-bots-pessoais --todos` de novo veria o
    `alsoAllow` com e-mail como "aberto" e o refecharia SEM o e-mail."""
    from app.email.regras import FERRAMENTAS_EMAIL
    servidores = {**SERVIDORES,
                  "hsos-email-andre-bot": {"toolFilter": {"include": list(FERRAMENTAS_EMAIL)}}}
    f = Falso(linhas={"andre-bot": {"agent_id": "andre-bot", "dono_id": "u-andre", "email_ligado": True}},
              agentes=[{"id": "nina", "tools": {}},
                       {"id": "andre-bot", "tools": tools_do_bot(servidores, "andre-bot", email=True)}])
    f.conf["mcp"]["servers"] = servidores
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "já existia" and "config.patch" not in f.log


def test_na_2026_10_o_tools_vai_dentro_do_agents():
    """Na 10.34 `agents.files.set TOOLS.md` é recusado (`unsupported file`):
    gravar os sete derrubaria a criação no meio, com o agente já no gateway."""
    f = Falso()
    f.versao_nova = True
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "criado"
    assert "TOOLS.md" not in f.gravados and "HEARTBEAT.md" not in f.gravados
    assert f.log.count("agents.files.set") == 5
    assert "## Ferramentas" in f.gravados["AGENTS.md"]
    assert "avisar_administrador" in f.gravados["AGENTS.md"]
    # PK-17: a frase da fase de casca não volta, nem fundida.
    assert "única ferramenta" not in f.gravados["AGENTS.md"]
    assert "Sem acesso a sistema" not in f.gravados["AGENTS.md"]


# ── Guardi que volta com a conta reativada (PK-15, 22/12/2026) ───────────────

def _desligado(**k):
    f = Falso(linhas={"andre-bot": {"agent_id": "andre-bot", "dono_id": "u-andre",
                                    "status": "inactive", "name": "Dedé"}}, **k)
    f.no_disco = {"SOUL.md": "Sou um **Guardi**"}
    return f


def test_guardi_que_volta_mantem_memoria_e_acesso():
    """O caminho da criação regravaria os sete arquivos (memória inclusive) e o
    INSERT devolveria o acesso a `admins_only`: o dono voltaria sem o Guardi."""
    f = _desligado()
    r = asyncio.run(criar_bot("u-andre", f))
    assert r["resultado"] == "adotado"
    assert list(f.gravados) == ["IDENTITY.md"] and "Dedé" in f.gravados["IDENTITY.md"]
    assert "INSERT" not in f.log and f.log[-1] == "REATIVAR"
    assert f.linhas["andre-bot"]["status"] == "active"
    assert bot_esta_fechado(_tools(f, "andre-bot"), SERVIDORES)


def test_volta_que_falha_nao_apaga_a_memoria_nem_a_linha():
    f = _desligado(falhar_patch=True)
    pedidos = []
    original = f.chamar

    async def chamar(metodo, params):
        pedidos.append((metodo, params))
        return await original(metodo, params)

    f.chamar = chamar
    assert asyncio.run(criar_bot("u-andre", f))["resultado"] == "falhou"
    assert f.desfeitos == [] and f.linhas["andre-bot"]["status"] == "inactive"
    assert pedidos[-1] == ("agents.delete", {"agentId": "andre-bot", "deleteFiles": False})


def test_volta_sem_workspace_recebe_o_template():
    f = _desligado()
    f.no_disco = {}
    asyncio.run(criar_bot("u-andre", f))
    assert "SOUL.md" in f.gravados and "MEMORY.md" in f.gravados
