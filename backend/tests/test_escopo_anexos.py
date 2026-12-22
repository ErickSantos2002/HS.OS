"""Tranca o escopo das entradas `hsos-anexos-<agente>`: cada um só a própria.

⚠️ **A URL de cada entrada carrega o HMAC do agente — é a identidade dele.**
Enxergar a `hsos-anexos-nina` é poder ler os anexos das conversas da `nina` e
mandar arquivo em nome dela. E o `alsoAllow` não protege nada disso: ele só
acrescenta. Quem exclui é o `deny`, e até 13/10/2026 ele só era recalculado
quando alguém publicava ou removia um banco pela tela, e pelo `escopo-mcp.py`
para os cinco agentes fixos. Agente criado pela tela nascia sem deny de MCP e
enxergava a entrada de todo mundo.

O cálculo é uma função pura (`escopo_mcp_do_agente`) usada pelo script que
publica as entradas e pela criação de agente — os dois caminhos que podem
deixar um agente sem deny.
"""
from app.escopo_mcp import nega
from app.routers.integracoes import escopo_mcp_do_agente

ANEXOS = {"toolFilter": {"include": ["ler_anexo", "enviar_arquivo"]}}
SERVIDORES = {
    "hsos-anexos-nina": ANEXOS,
    "hsos-anexos-bruce": ANEXOS,
    "banco-hsos": {"toolFilter": {"include": ["query"]}},
    "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}},
}


def test_agente_novo_sem_nada_nega_as_entradas_de_todos():
    """O caso que vazava: agente criado pela tela, sem conector nem deny."""
    t = escopo_mcp_do_agente("novo", {}, SERVIDORES)
    deny = set(t["deny"])
    assert nega(deny, "hsos-anexos-bruce__ler_anexo")
    assert nega(deny, "hsos-anexos-bruce__enviar_arquivo")
    assert nega(deny, "hsos-anexos-nina__ler_anexo")
    # sem entrada própria, não ganha nada no alsoAllow
    assert not any("hsos-anexos" in x for x in t.get("alsoAllow") or [])


def test_bruce_tem_a_propria_e_nega_a_da_nina():
    t = escopo_mcp_do_agente("bruce", {"alsoAllow": ["mcp__banco-hsos__query"]}, SERVIDORES)
    assert "mcp__hsos-anexos-bruce__ler_anexo" in t["alsoAllow"]
    assert "mcp__hsos-anexos-bruce__enviar_arquivo" in t["alsoAllow"]
    assert "mcp__banco-hsos__query" in t["alsoAllow"]
    assert not nega(t["deny"], "hsos-anexos-bruce__ler_anexo")
    assert nega(t["deny"], "hsos-anexos-nina__ler_anexo")
    assert nega(t["deny"], "hsos-anexos-nina__enviar_arquivo")
    assert not nega(t["deny"], "banco-hsos__query")


def test_entrada_de_outro_no_alsoallow_e_retirada():
    """Se alguém concedeu à mão a entrada de outro, o recálculo tira — senão o
    `deny` a negaria mas o `alsoAllow` continuaria mentindo na tela."""
    t = escopo_mcp_do_agente(
        "bruce", {"alsoAllow": ["mcp__hsos-anexos-nina__ler_anexo"]}, SERVIDORES)
    assert "mcp__hsos-anexos-nina__ler_anexo" not in t["alsoAllow"]
    assert nega(t["deny"], "hsos-anexos-nina__ler_anexo")


def test_preserva_as_travas_que_nao_sao_mcp_e_nunca_nega_o_alerta():
    t = escopo_mcp_do_agente(
        "novo", {"deny": ["sessions_send", "cron"], "profile": "coding"}, SERVIDORES)
    assert "sessions_send" in t["deny"] and "cron" in t["deny"]
    assert not any("alerta" in x for x in t["deny"])
    assert t["profile"] == "coding"


def test_nao_altera_o_dicionario_recebido():
    original = {"alsoAllow": ["mcp__banco-hsos__query"], "deny": ["cron"]}
    escopo_mcp_do_agente("bruce", original, SERVIDORES)
    assert original == {"alsoAllow": ["mcp__banco-hsos__query"], "deny": ["cron"]}


def test_isencao_do_alerta_e_pelo_nome_exato_nao_por_substring():
    """A isenção era `"alerta" not in s`: qualquer servidor com "alerta" no nome
    escapava do deny. Um agente de id `alerta-x` publicaria `hsos-anexos-alerta-x`
    — e a entrada dele, com o HMAC dele, ficaria visível a TODOS os outros, que
    passariam a ler os anexos e mandar arquivo em nome dele. Só o servidor
    `hsos-alerta` é infraestrutura; o resto é negado como qualquer conector."""
    servidores = {**SERVIDORES, "hsos-anexos-alerta-x": ANEXOS}
    t = escopo_mcp_do_agente("nina", {}, servidores)
    assert nega(t["deny"], "hsos-anexos-alerta-x__ler_anexo")
    assert nega(t["deny"], "hsos-anexos-alerta-x__enviar_arquivo")
    assert not nega(t["deny"], "hsos-alerta__avisar_administrador")


def test_ferramenta_restrita_entra_so_no_escopo_de_quem_pode():
    """A `relatorio_ponto` existia desde 13/10/2026 e o `bruce` nunca a teve.

    O `toolFilter.include` da entrada `hsos-anexos-bruce` listava só as duas
    ferramentas comuns, então o gateway filtrava a terceira antes de o agente
    vê-la. Por duas semanas a coordenadora de RH anexou os CSV do Flash, o
    `bruce` respondeu "não há ferramenta de cálculo de ponto no meu ambiente" —
    e calculou de cabeça: 21 eventos aprovados e 2 cancelados, quando o arquivo
    tinha 20 e 3. A restrição por agente vivia só no servidor (`tools/list`);
    o escopo do gateway não sabia dela.
    """
    from app.routers.integracoes import ferramentas_anexos
    assert "relatorio_ponto" in ferramentas_anexos("bruce")
    assert "relatorio_ponto" not in ferramentas_anexos("nina")

    servidores = {**SERVIDORES, "hsos-anexos-bruce": {
        "toolFilter": {"include": list(ferramentas_anexos("bruce"))}}}
    bruce = escopo_mcp_do_agente("bruce", {}, servidores)
    assert "mcp__hsos-anexos-bruce__relatorio_ponto" in bruce["alsoAllow"]
    assert not nega(bruce["deny"], "hsos-anexos-bruce__relatorio_ponto")

    nina = escopo_mcp_do_agente("nina", {}, servidores)
    assert "mcp__hsos-anexos-nina__relatorio_ponto" not in nina["alsoAllow"]
    assert nega(nina["deny"], "hsos-anexos-bruce__relatorio_ponto")


def test_especialista_nunca_ganha_internet():
    """O perfil `coding` traz `group:web`: ligar a busca no gateway para o
    piloto do Guardi daria `web_search` (e `web_fetch`) a nina, iris, atlas,
    flow e bruce. Decisão de 18/11/2026: especialistas sem internet."""
    t = escopo_mcp_do_agente("iris", {"deny": ["sessions_send"]}, SERVIDORES)
    assert {"web_search", "web_fetch", "x_search", "sessions_send"} <= set(t["deny"])


def test_guardi_com_internet_nao_perde_a_busca_no_escopo():
    """O `publicar-anexos-mcp.py` passa TODO agente por aqui, inclusive os
    Guardis (`minimal`). Negar `web_search` a eles desfaria o piloto."""
    t = escopo_mcp_do_agente("erick-bot", {"profile": "minimal", "alsoAllow": ["web_search"],
                                           "deny": ["web_fetch", "x_search"]}, SERVIDORES)
    assert "web_search" in t["alsoAllow"] and "web_search" not in t["deny"]
    assert {"web_fetch", "x_search"} <= set(t["deny"])
