"""A publicação das entradas `hsos-email-<bot>` no gateway.

⚠️ Declarar um servidor MCP o entrega a TODO agente de perfil `coding` — os
cinco especialistas. Sem recalcular o deny de todos no MESMO patch, a `nina`
passaria a ter `email_listar` na caixa do Erick (e, no turno dele com o
`erick-bot`, o servidor aceitaria). É o Foco 1 do plano.
"""
import importlib.util
import pathlib

from app.escopo_mcp import nega
from app.bots_pessoais import tools_do_bot
from app.email.regras import FERRAMENTAS_EMAIL

_spec = importlib.util.spec_from_file_location(
    "publicar_bots_mcp", pathlib.Path(__file__).resolve().parents[1] / "scripts" / "publicar-bots-mcp.py")
pub = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pub)

MODELO = {"url": "https://hsosapi.x.com/mcp/relatorios", "headers": {"Authorization": "x"},
          "toolFilter": {"include": ["publicar_pagina"]}}
SERV = {"hsos-relatorios": MODELO, "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}}}


def _conf():
    return {"mcp": {"servers": dict(SERV)}, "agents": {"list": [
        {"id": "nina", "tools": {"alsoAllow": ["mcp__hsos-relatorios__publicar_pagina"]}},
        {"id": "erick-bot", "tools": tools_do_bot(SERV)},
        {"id": "andre-bot", "tools": tools_do_bot(SERV)},
    ]}}


def test_entrada_so_para_bot_com_email_e_deny_em_todos():
    patch, novos = pub.montar_patch(_conf(), "seg", "tok", bots={"erick-bot", "andre-bot"},
                                    com_email={"erick-bot"})
    assert {n for n in novos if n.startswith("hsos-email-")} == {"hsos-email-erick-bot"}
    e = novos["hsos-email-erick-bot"]
    assert "/mcp/email/erick-bot/" in e["url"] and e["toolFilter"]["include"] == list(FERRAMENTAS_EMAIL)
    assert e["headers"] == {"Authorization": "Bearer tok"}
    lista = {a["id"]: a["tools"] for a in patch["agents"]["list"]}
    alheias = {f"hsos-email-erick-bot__{f}" for f in FERRAMENTAS_EMAIL}
    assert all(nega(lista["nina"]["deny"], f_) for f_ in alheias)
    assert all(nega(lista["andre-bot"]["deny"], f_) for f_ in alheias)
    assert {f"mcp__hsos-email-erick-bot__{f}" for f in FERRAMENTAS_EMAIL} <= set(lista["erick-bot"]["alsoAllow"])
    assert pub.conferir(patch_aplicado(patch), novos, {"erick-bot", "andre-bot"}, {"erick-bot"})


def patch_aplicado(patch):
    c = _conf()
    c["mcp"]["servers"].update(patch["mcp"]["servers"])
    c["agents"] = patch["agents"]
    return c


def test_url_nao_e_a_assinatura_do_anexos():
    from app.routers.mcp_anexos import assinatura_do_agente
    _, novos = pub.montar_patch(_conf(), "seg", "tok", bots={"erick-bot"}, com_email={"erick-bot"})
    assert assinatura_do_agente("seg", "erick-bot") not in novos["hsos-email-erick-bot"]["url"]


def test_entrada_hsos_bot_e_negada_aos_outros():
    from app.email.regras import FERRAMENTAS_BOT
    patch, novos = pub.montar_patch(_conf(), "seg", "tok", bots={"erick-bot", "andre-bot"},
                                    com_email=set())
    assert "/mcp/bot/erick-bot/" in novos["hsos-bot-erick-bot"]["url"]
    lista = {a["id"]: a["tools"] for a in patch["agents"]["list"]}
    alheias = {f"hsos-bot-erick-bot__{f}" for f in FERRAMENTAS_BOT}
    assert all(nega(lista["nina"]["deny"], f_) for f_ in alheias) and all(nega(lista["andre-bot"]["deny"], f_) for f_ in alheias)
    assert {f"mcp__hsos-bot-erick-bot__{f}" for f in FERRAMENTAS_BOT} <= set(lista["erick-bot"]["alsoAllow"])


def test_segredo_vazio_recusa():
    """Sem ANEXOS_MCP_SEGREDO a assinatura sai de segredo vazio: a entrada é
    publicada e toda chamada dá 404 (o servidor recusa segredo vazio)."""
    import pytest
    with pytest.raises(ValueError, match="ANEXOS_MCP_SEGREDO"):
        pub.montar_patch(_conf(), "", "tok", bots={"erick-bot"}, com_email={"erick-bot"})


def test_todo_bot_ganha_a_propria_entrada_de_anexos():
    """09/11/2026: o `publicar-anexos-mcp.py` pula perfil `minimal`, e o Guardi
    ficava sem `ler_anexo` — o vendedor mandava o PDF da proposta e ele não
    abria. A entrada sai daqui, uma por bot, e cada um nega a dos outros."""
    from app.routers.integracoes import ferramentas_anexos
    from app.routers.mcp_anexos import assinatura_do_agente
    patch, novos = pub.montar_patch(_conf(), "seg", "tok", bots={"erick-bot", "andre-bot"},
                                    com_email=set())
    assert {"hsos-anexos-erick-bot", "hsos-anexos-andre-bot"} <= set(novos)
    e = novos["hsos-anexos-erick-bot"]
    assert e["url"].endswith(f"/mcp/anexos/erick-bot/{assinatura_do_agente('seg', 'erick-bot')}")
    assert e["toolFilter"]["include"] == list(ferramentas_anexos("erick-bot"))
    lista = {a["id"]: a["tools"] for a in patch["agents"]["list"]}
    assert "mcp__hsos-anexos-erick-bot__ler_anexo" in lista["erick-bot"]["alsoAllow"]
    assert nega(lista["erick-bot"]["deny"], "hsos-anexos-andre-bot__ler_anexo")
    assert nega(lista["nina"]["deny"], "hsos-anexos-erick-bot__ler_anexo")
    assert pub.conferir(patch_aplicado(patch), novos, {"erick-bot", "andre-bot"}, set())


def test_hsos_bot_publicado_para_bot_sem_sistemas():
    """A agenda mora no `hsos-bot-<id>`: publicado só para quem tem sistema
    ligado, o Guardi dos outros nunca ganharia `agenda_criar`."""
    from app.email.regras import FERRAMENTAS_BOT
    patch, novos = pub.montar_patch(_conf(), "seg", "tok", bots={"erick-bot", "andre-bot"},
                                    com_email=set())
    assert {"hsos-bot-erick-bot", "hsos-bot-andre-bot"} <= set(novos)
    assert novos["hsos-bot-andre-bot"]["toolFilter"]["include"] == list(FERRAMENTAS_BOT)
    lista = {a["id"]: a["tools"] for a in patch["agents"]["list"]}
    assert "mcp__hsos-bot-andre-bot__agenda_criar" in lista["andre-bot"]["alsoAllow"]
    assert nega(lista["andre-bot"]["deny"], "hsos-bot-erick-bot__agenda_criar")
    assert nega(lista["nina"]["deny"], "hsos-bot-andre-bot__agenda_criar")
    assert pub.conferir(patch_aplicado(patch), novos, {"erick-bot", "andre-bot"}, set())


def test_internet_so_no_guardi_com_a_flag_e_nunca_nos_especialistas():
    """Spec 2026-11-18: o mesmo patch libera `web_search` ao piloto, nega aos
    outros Guardis e nega as três ferramentas web à `nina` — que ganharia
    todas pelo perfil `coding` assim que a busca fosse ligada no gateway."""
    bots = {"erick-bot", "andre-bot"}
    patch, novos = pub.montar_patch(_conf(), "seg", "tok", bots=bots, com_email=set(),
                                    com_internet={"erick-bot"})
    lista = {a["id"]: a["tools"] for a in patch["agents"]["list"]}
    assert "web_search" in lista["erick-bot"]["alsoAllow"]
    assert "web_search" in lista["andre-bot"]["deny"]
    assert {"web_search", "web_fetch", "x_search"} <= set(lista["nina"]["deny"])
    aplicado = patch_aplicado(patch)
    assert pub.conferir(aplicado, novos, bots, set(), {"erick-bot"})
    # A releitura recusa especialista que escapou com a busca.
    nina = next(a for a in aplicado["agents"]["list"] if a["id"] == "nina")
    nina["tools"]["deny"].remove("web_search")
    assert not pub.conferir(aplicado, novos, bots, set(), {"erick-bot"})
