"""O `deny` por servidor (`servidor__*`) no lugar do nome a nome.

**O que custou:** em 22/12/2026 o heap do gateway recém-reiniciado tinha 922 MB,
e mais da metade era a nossa config repetida — 43.061 entradas de `deny` para
1.601 nomes, ~112 cópias da lista na memória. O gateway copia a config inteira
a cada resposta de agente, e o `deny` cresce com Guardis × ferramentas.

O risco da troca é de segurança, não de tamanho: um `deny` que não casa não dá
erro (14/08/2026: a `iris` seguiu vendo dez bancos com o deny "aplicado"), e
cada `hsos-bot-<id>` é a identidade de uma pessoa. Por isso a maioria destes
testes compara o que os dois formatos NEGAM, não o texto deles.
"""
import importlib.util
from pathlib import Path

import pytest

from app.agentes import midas_escopo, radar
from app.bots_pessoais import bot_esta_fechado, tools_do_bot
from app.escopo_mcp import ferramentas_declaradas, nega, por_servidor
from app.routers.integracoes import FERRAMENTAS_WEB, SERVIDOR_ALERTA, _deny_de_mcp, escopo_mcp_do_agente


def _s(*ferramentas):
    return {"url": "x", "toolFilter": {"include": list(ferramentas)}}


SERVIDORES = {
    "banco-hsos": _s("query"),
    "banco-sem-filtro": {"url": "x"},
    "hsos-alerta": _s("avisar_administrador"),
    "hsos-relatorios": _s("inadimplencia", "publicar_pagina", "documento_ler"),
    "hsos-anexos-nina": _s("ler_anexo", "enviar_arquivo"),
    "hsos-anexos-midas": _s("ler_anexo", "enviar_arquivo"),
    "hsos-anexos-radar": _s("ler_anexo", "enviar_arquivo"),
    "hsos-bot-ana-bot": _s("agenda_criar", "tarefas_listar"),
    "hsos-bot-ana-bot2": _s("agenda_criar", "tarefas_listar"),
}
COM_FILTRO = {k: v for k, v in SERVIDORES.items() if k != "banco-sem-filtro"}
JA_CURTO = ["hsos-bot-ana-bot__*"]
JA_LONGO = ["hsos-bot-ana-bot__agenda_criar"]


# ── a comparação ─────────────────────────────────────────────────────────────

def test_nega_casa_como_o_gateway():
    """`compileGlobPattern` da 2026.10.34: expressão ancorada nas duas pontas."""
    assert nega(["a__x"], "a__x") and not nega(["a__x"], "a__xy")
    assert nega(["a__*"], "a__x") and not nega(["a__*"], "a")
    assert not nega(["hsos-bot-ana-bot__*"], "hsos-bot-ana-bot2__agenda_criar")
    assert not nega(["b.nco__*"], "banco__query")  # ponto não é curinga


def test_formato_e_reconhecido_pelo_deny_vivo():
    assert por_servidor(["cron", "banco-hsos__*"])
    assert not por_servidor(["cron", "banco-hsos__query"])
    assert not por_servidor([]) and not por_servidor(None)


# ── o cálculo ────────────────────────────────────────────────────────────────

def test_servidor_sem_nada_meu_vira_uma_entrada():
    deny = _deny_de_mcp(["mcp__banco-hsos__query"], JA_CURTO, SERVIDORES)
    assert "hsos-relatorios__*" in deny
    assert not [d for d in deny if d.startswith("hsos-relatorios__") and d != "hsos-relatorios__*"]
    assert not nega(deny, "banco-hsos__query")


def test_servidor_com_parte_minha_continua_nome_a_nome():
    """Com `servidor__*` o deny ganharia do alsoAllow e tiraria a própria."""
    deny = _deny_de_mcp(["mcp__hsos-relatorios__inadimplencia"], JA_CURTO, SERVIDORES)
    assert "hsos-relatorios__*" not in deny
    assert {"hsos-relatorios__publicar_pagina", "hsos-relatorios__documento_ler"} <= set(deny)
    assert not nega(deny, "hsos-relatorios__inadimplencia")


def test_ferramenta_minha_fora_do_include_nao_e_engolida_pelo_curinga():
    """O `include` pode estar atrasado em relação ao alsoAllow (a
    `relatorio_ponto` do bruce, 28/10/2026): nome a nome ela não era negada."""
    deny = _deny_de_mcp(["mcp__banco-hsos__nova"], JA_CURTO, SERVIDORES)
    assert not nega(deny, "banco-hsos__nova") and nega(deny, "banco-hsos__query")


def test_alerta_nunca_e_negado_nem_por_curinga_de_vizinho():
    deny = _deny_de_mcp([], JA_CURTO, {**SERVIDORES, "hsos-alerta-x": _s("ler")})
    assert not nega(deny, f"{SERVIDOR_ALERTA}__avisar_administrador")
    assert nega(deny, "hsos-alerta-x__ler")


def test_servidor_cujo_nome_estende_outro_nao_perde_a_propria():
    """`a__*` alcançaria `a__b__ler`. Nesse caso `a` fica nome a nome."""
    s = {"a": _s("ler"), "a__b": _s("ler")}
    deny = _deny_de_mcp(["mcp__a__b__ler"], JA_CURTO, s)
    assert not nega(deny, "a__b__ler") and nega(deny, "a__ler")


def test_travas_que_nao_sao_mcp_sobrevivem():
    deny = _deny_de_mcp([], ["gateway", "cron", "exec", *JA_CURTO], SERVIDORES)
    assert {"gateway", "cron", "exec"} <= set(deny)


def test_quem_esta_nome_a_nome_continua_no_recalculo():
    """Trocar o formato é ato do script, com conferência; o recálculo só mantém."""
    deny = _deny_de_mcp([], ["cron", *JA_LONGO], SERVIDORES)
    assert not por_servidor(deny)
    assert "hsos-relatorios__inadimplencia" in deny


@pytest.mark.parametrize("allow", [
    [], ["mcp__banco-hsos__query"], ["mcp__hsos-relatorios__inadimplencia"],
    ["mcp__hsos-bot-ana-bot__agenda_criar", "mcp__hsos-bot-ana-bot__tarefas_listar"],
])
def test_os_dois_formatos_negam_exatamente_o_mesmo(allow):
    longo = _deny_de_mcp(allow, ["cron", *JA_LONGO], SERVIDORES)
    curto = _deny_de_mcp(allow, ["cron", *JA_CURTO], SERVIDORES)
    assert por_servidor(curto) and not por_servidor(longo)
    for f in ferramentas_declaradas(SERVIDORES) | {"cron", f"{SERVIDOR_ALERTA}__avisar_administrador"}:
        assert nega(longo, f) == nega(curto, f), f


def test_23_guardis_cabem_em_poucas_entradas():
    s = {f"hsos-bot-p{i}-bot": _s(*[f"f{j}" for j in range(40)]) for i in range(23)}
    assert len(_deny_de_mcp([], JA_CURTO, s)) == 23


def test_recalculo_do_escopo_mantem_o_formato_e_as_identidades():
    t = escopo_mcp_do_agente("nina", {"profile": "coding", "alsoAllow": [], "deny": JA_CURTO}, SERVIDORES)
    assert por_servidor(t["deny"])
    assert nega(t["deny"], "hsos-anexos-midas__ler_anexo")
    assert not nega(t["deny"], "hsos-anexos-nina__ler_anexo")
    assert set(FERRAMENTAS_WEB) <= set(t["deny"])


# ── as conferências de "está fechado" ────────────────────────────────────────

def test_guardi_fechado_e_reconhecido_nos_dois_formatos():
    """Comparado só com o formato longo, todo Guardi migrado pareceria aberto e
    o próximo "criar" o regravaria no formato antigo."""
    curto = tools_do_bot(COM_FILTRO, "ana-bot", por_servidor=True)
    assert por_servidor(curto["deny"])
    assert bot_esta_fechado(curto, COM_FILTRO, "ana-bot")
    assert bot_esta_fechado(tools_do_bot(COM_FILTRO, "ana-bot"), COM_FILTRO, "ana-bot")
    furado = {**curto, "deny": [d for d in curto["deny"] if d != "banco-hsos__*"]}
    assert not bot_esta_fechado(furado, COM_FILTRO, "ana-bot")


def test_midas_e_radar_fechados_no_formato_curto():
    iris = {"profile": "coding", "alsoAllow": ["mcp__hsos-anexos-midas__ler_anexo"], "deny": JA_CURTO}
    s = {**SERVIDORES, **{b.removeprefix("mcp__").rsplit("__", 1)[0]: _s("query")
                          for b in midas_escopo.BANCOS_NOVOS}}
    m = midas_escopo.escopo_final(iris, s)
    assert por_servidor(m["deny"]) and midas_escopo.midas_esta_fechado(m, s)
    aberto = {**m, "deny": [d for d in m["deny"] if d != "hsos-anexos-nina__*"]}
    assert not midas_escopo.midas_esta_fechado(aberto, s)
    r = radar.escopo_final(m, s)
    assert por_servidor(r["deny"]) and radar.radar_esta_fechado(r, s)
    aberto = {**r, "deny": [d for d in r["deny"] if d != "hsos-anexos-nina__*"]}
    assert not radar.radar_esta_fechado(aberto, s)


# ── a migração ───────────────────────────────────────────────────────────────

def _script(nome):
    caminho = Path(__file__).parents[2] / "scripts" / nome
    spec = importlib.util.spec_from_file_location(nome.replace("-", "_")[:-3], caminho)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _conf():
    def ag(allow, perfil="coding", extra=()):
        return {"tools": {"profile": perfil, "alsoAllow": allow,
                          "deny": _deny_de_mcp(allow, ["cron", *JA_LONGO, *extra], SERVIDORES)}}
    return {"mcp": {"servers": SERVIDORES}, "agents": {"entries": {
        "nina": ag(["mcp__hsos-anexos-nina__ler_anexo", "mcp__hsos-anexos-nina__enviar_arquivo"]),
        "ana-bot": ag(["mcp__hsos-bot-ana-bot__agenda_criar"], "minimal", ("gateway",)),
    }}}


def test_migrar_mexe_so_no_agente_pedido():
    m, conf = _script("deny-por-servidor.py"), _conf()
    novos = m.migrar(conf, ["ana-bot"])
    assert set(novos) == {"ana-bot"}
    assert por_servidor(novos["ana-bot"]) and "gateway" in novos["ana-bot"]
    assert not por_servidor(conf["agents"]["entries"]["ana-bot"]["tools"]["deny"])  # puro


def test_migrar_e_voltar_devolve_o_mesmo_conjunto():
    m, conf = _script("deny-por-servidor.py"), _conf()
    antes = {k: set(v["tools"]["deny"]) for k, v in conf["agents"]["entries"].items()}
    for i, d in m.migrar(conf, ["nina", "ana-bot"]).items():
        conf["agents"]["entries"][i]["tools"]["deny"] = d
    assert {k: set(d) for k, d in m.migrar(conf, ["nina", "ana-bot"], voltar=True).items()} == antes


def test_migrar_recusa_se_a_troca_mudar_o_que_e_negado():
    """Deny posto à mão que o cálculo não conhece sumiria sem aviso."""
    m, conf = _script("deny-por-servidor.py"), _conf()
    conf["agents"]["entries"]["nina"]["tools"]["deny"].append("ferramenta_rara")
    with pytest.raises(ValueError, match="nina.*ferramenta_rara"):
        m.migrar(conf, ["nina"])


def test_migrar_recusa_agente_que_nao_existe():
    with pytest.raises(ValueError, match="fulano"):
        _script("deny-por-servidor.py").migrar(_conf(), ["fulano"])


def test_publicar_anexos_confere_no_formato_curto():
    """A conferência procurava o nome exato e daria falha num patch que pegou."""
    m = _script("publicar-anexos-mcp.py")
    s = {k: SERVIDORES[k] for k in ("hsos-anexos-nina", "hsos-anexos-midas")}
    conf = {"mcp": {"servers": s}, "agents": {"entries": {
        a: {"tools": escopo_mcp_do_agente(a, {"deny": JA_CURTO}, s)} for a in ("nina", "midas")}}}
    assert m.conferir_escopo(conf, {})
    conf["agents"]["entries"]["nina"]["tools"]["deny"] = ["cron"]
    assert not m.conferir_escopo(conf, {})


def test_refazer_um_guardi_migrado_nao_volta_ao_nome_a_nome():
    """O "criar" sobre um Guardi vivo que ficou aberto o refecha — no formato
    que ele tem. Sem isto a migração se desfaria um Guardi por vez, calada."""
    import asyncio

    from app.routers.bots_pessoais import criar_bot
    from tests.test_bots_pessoais_criacao import ANDRE, Falso, _tools

    f = Falso(linhas={"andre-bot": {"agent_id": "andre-bot", "dono_id": ANDRE["id"]}},
              agentes=[{"id": "nina", "tools": {}},
                       {"id": "andre-bot", "tools": {"profile": "coding", "deny": JA_CURTO}}])
    asyncio.run(criar_bot(ANDRE["id"], f))
    deny = _tools(f, "andre-bot")["deny"]
    assert por_servidor(deny) and "hsos-bot-ana-bot__*" not in deny  # recalculado de fato


# ── O formato por servidor é o padrão (22/12/2026, depois da migração dos 28) ──


def test_guardi_novo_nasce_por_servidor():
    """Os scripts do recado e do plano chamam `tools_do_bot` sem dizer o formato:
    com nome a nome de padrão, a primeira publicação desfazia a migração e
    devolvia ~60 KB por Guardi à config que o gateway copia a cada resposta."""
    servidores = {"hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}},
                  "banco-x": {"toolFilter": {"include": ["query", "schema"]}}}
    t = tools_do_bot(servidores)
    assert "banco-x__*" in t["deny"] and "banco-x__query" not in t["deny"]
    assert bot_esta_fechado(t, servidores)


def test_agente_sem_deny_de_mcp_ganha_o_formato_por_servidor():
    servidores = {"banco-x": {"toolFilter": {"include": ["query"]}}}
    assert _deny_de_mcp([], [], servidores) == ["banco-x__*"]
    assert _deny_de_mcp([], ["exec"], servidores)[0] == "banco-x__*"


def test_quem_foi_voltado_para_nome_a_nome_continua_assim():
    """O `--voltar` é a saída de emergência: um recálculo não pode desfazê-lo."""
    servidores = {"banco-x": {"toolFilter": {"include": ["query"]}}}
    assert _deny_de_mcp([], ["banco-x__query"], servidores) == ["banco-x__query"]
