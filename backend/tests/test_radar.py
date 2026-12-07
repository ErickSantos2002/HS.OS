"""O Radar (template de inteligência de mercado da DN.IA), trazido em 04/12/2026.

O que estes testes trancam é o que custaria caro errar em silêncio:
- arquivo acima do teto o gateway corta no fim, sem erro — e o `USER.md` tem
  teto FIXO de 4.000 na 2026.10.34;
- o escopo parte do Midas: herdar um banco de negócio ou a entrada de anexos
  dele daria ao Radar o financeiro da empresa ou a identidade do Midas;
- a internet é o ofício dele, mas todo especialista nega `web_search` por
  padrão — e deny ganha de alsoAllow: esquecer de tirar dali deixa o Radar
  "com internet" na config e sem internet de fato.
"""
from app.agentes.radar import (
    DENY_OBRIGATORIO, INTERNET, arquivos_do_radar, escopo_final, radar_esta_fechado)
from app.gateway.client import TETO_USER_MD
from app.routers.integracoes import _MARCA_FIM, _MARCA_INICIO
from app.time_da_empresa import MARCA_FIM, MARCA_INICIO

SERVIDORES = {
    "banco-datacorehs": {"url": "x"}, "banco-gestorhs": {"url": "x"},
    "banco-diretorio-hs-os": {"url": "x"}, "hsos-alerta": {"url": "x"},
    "hsos-relatorios": {"url": "x", "toolFilter": {"include": [
        "compradores_produto", "inadimplencia", "publicar_pagina", "documento_ler"]}},
    "hsos-anexos-midas": {"url": "x", "toolFilter": {"include": ["ler_anexo", "enviar_arquivo"]}},
    "hsos-anexos-radar": {"url": "x", "toolFilter": {"include": ["ler_anexo", "enviar_arquivo"]}},
}
MIDAS = {
    "profile": "coding",
    "alsoAllow": ["mcp__banco-datacorehs__query", "mcp__banco-gestorhs__query",
                  "mcp__banco-diretorio-hs-os__query", "mcp__hsos-relatorios__compradores_produto",
                  "mcp__hsos-relatorios__inadimplencia", "mcp__hsos-relatorios__documento_ler",
                  "mcp__hsos-anexos-midas__ler_anexo", "mcp__hsos-anexos-midas__enviar_arquivo"],
    "deny": ["web_search", "web_fetch", "x_search", "exec", "write", "cron",
             "hsos-relatorios__publicar_pagina"],
}


def test_arquivos_cabem_e_levam_os_blocos():
    arq = arquivos_do_radar({"empresa": "E" * 4000, "time": "T" * 4300})
    assert set(arq) == {"IDENTITY.md", "SOUL.md", "AGENTS.md", "USER.md", "MEMORY.md"}
    assert len(arq["USER.md"]) <= TETO_USER_MD
    assert all(len(c) <= 20_000 for c in arq.values())
    a = arq["AGENTS.md"]
    assert f"{_MARCA_INICIO}\n{'E' * 4000}\n{_MARCA_FIM}" in a
    assert f"{MARCA_INICIO}\n{'T' * 4300}\n{MARCA_FIM}" in a
    assert "{{" not in "".join(arq.values())  # nenhum campo do template sobrou


def test_escopo_abre_internet_e_fecha_o_resto():
    t = escopo_final(MIDAS, SERVIDORES)
    allow = set(t["alsoAllow"])
    assert set(INTERNET) <= allow and not set(INTERNET) & set(t["deny"])
    assert not any("datacorehs" in x or "gestorhs" in x or "compradores" in x
                   or "inadimplencia" in x or "anexos-midas" in x for x in allow)
    assert allow == {"web_search", "web_fetch", "mcp__hsos-anexos-radar__ler_anexo",
                     "mcp__hsos-anexos-radar__enviar_arquivo",
                     "mcp__hsos-alerta__avisar_administrador", "bundle-mcp"}
    assert t["profile"] == "minimal"
    assert set(DENY_OBRIGATORIO) <= set(t["deny"])
    assert {"banco-datacorehs__query", "hsos-anexos-midas__ler_anexo",
            "banco-diretorio-hs-os__query", "hsos-relatorios__documento_ler"} <= set(t["deny"])
    assert radar_esta_fechado(t, SERVIDORES)


def test_internet_no_deny_reprova_a_conferencia():
    t = escopo_final(MIDAS, SERVIDORES)
    t["deny"] = t["deny"] + ["web_search"]
    assert not radar_esta_fechado(t, SERVIDORES)


def test_sem_a_entrada_propria_os_anexos_saem_do_allow():
    sem = {k: v for k, v in SERVIDORES.items() if k != "hsos-anexos-radar"}
    t = escopo_final(MIDAS, sem)
    assert not any("anexos" in x for x in t["alsoAllow"])
    assert radar_esta_fechado(t, sem)


def test_recalculo_geral_nao_tira_a_internet_do_radar():
    """04/12/2026: o `publicar-anexos-mcp.py` recalcula o escopo de todo agente e
    devolveu `web_search`/`web_fetch` ao deny do Radar logo depois de criado."""
    from app.routers.integracoes import escopo_mcp_do_agente

    t = escopo_final(MIDAS, SERVIDORES)
    de_novo = escopo_mcp_do_agente("radar", t, SERVIDORES)
    assert not set(INTERNET) & set(de_novo["deny"])
    # e o deny já contaminado se limpa na passada seguinte
    sujo = {**t, "deny": t["deny"] + list(INTERNET)}
    assert not set(INTERNET) & set(escopo_mcp_do_agente("radar", sujo, SERVIDORES)["deny"])


def test_especialista_sem_internet_explicita_continua_negando():
    from app.routers.integracoes import escopo_mcp_do_agente

    t = escopo_mcp_do_agente("atlas", {"profile": "coding", "alsoAllow": [], "deny": []}, SERVIDORES)
    assert {"web_search", "web_fetch", "x_search"} <= set(t["deny"])


def test_qualquer_ferramenta_a_mais_reprova():
    """Com `web_fetch`, o que mais estiver à mão pode vazar por injeção numa página:
    diretório, base de conhecimento, banco. A conferência exige a lista exata."""
    t = escopo_final(MIDAS, SERVIDORES)
    for extra in ("mcp__banco-diretorio-hs-os__query", "mcp__hsos-relatorios__documento_ler"):
        mais = {**t, "alsoAllow": t["alsoAllow"] + [extra],
                "deny": [d for d in t["deny"] if d != extra[len("mcp__"):]]}
        assert not radar_esta_fechado(mais, SERVIDORES)


def test_perfil_coding_reprova():
    """O `coding` traz `read` e o Radar não roda no sandbox: com `web_fetch`, ler a
    config do gateway e mandar para fora seria uma página maliciosa de distância."""
    t = escopo_final(MIDAS, SERVIDORES)
    assert not radar_esta_fechado({**t, "profile": "coding"}, SERVIDORES)


def test_memory_tem_o_mapa_e_nao_promete_o_que_ele_nao_tem():
    """O mapa do setor (07/12/2026) existe porque o Radar não guarda nada entre
    conversas: sem ele, cada pergunta refazia 16 concorrentes do zero (337 mil
    tokens numa rodada). E o MEMORY de 04/12 mandava guardar pesquisa "na base de
    conhecimento", que o Radar não tem, de propósito (lê a internet).

    As duas leituras erradas do perfil que o mapa corrige também ficam trancadas:
    a Dräger é concorrente (o perfil diz "nunca tratar como prospect", e ele a
    tirou da lista), e licitação é fora do foco (decisão do Nicholson, 07/12;
    ele recomendava vigiar o PNCP toda semana, contra o descarte do perfil)."""
    from app.agentes.radar import MEMORY
    assert "vai para a base de conhecimento" not in MEMORY
    for termo in ("TeleWorld", "Mestria", "Creare", "Dräger", "235-B", "369/2021",
                  "Licitação fica fora do foco", "calibração rastreável"):
        assert termo in MEMORY, termo
    assert len(MEMORY) <= 20_000
