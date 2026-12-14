"""Guardi no ChamadosHS (14/12/2026): abrir e acompanhar chamados como o dono.

Spec `docs/superpowers/specs/2026-12-14-guardi-chamadoshs-design.md`, card #2795.
O contrato foi combinado com a sessão do ChamadosHS: o token de agente lá é
SEMPRE solicitante (o bot de um admin só vê o que o dono abriu), chamado de
outra pessoa é 404, e 400/409/422/428 trazem a regra legível em `detail`.

O que se tranca aqui:
- o cartão nunca promete o que lá vai ser recusado: texto curto, categoria na
  Qualidade (lá é 422 — a Qualidade não usa categoria), avaliar chamado que
  ainda não foi resolvido, comentar ou cancelar chamado já cancelado;
- o corpo que sai no clique é montado por lista fixa: `solicitante_id`,
  `urgencia` e `_exibir` nunca chegam ao ChamadosHS;
- o cancelar leva SEMPRE a `versao` lida antes do cartão (a Qualidade exige,
  e é ela que faz o clique tardio recusar em vez de cancelar outra coisa);
- 404 nunca vira "não existe": pode ser chamado de outra pessoa.
"""
import asyncio
import json

import httpx
import pytest

from app import chamadoshs as ch


# --- regras puras -----------------------------------------------------------------

def test_abrir_ti_monta_o_corpo_do_contrato():
    corpo = ch.corpo_abrir({"setor": "ti", "titulo": "  Impressora do 2º andar  ",
                            "descricao": "A impressora do 2º andar não imprime desde ontem.",
                            "categoria_id": 3, "prioridade": "alta"})
    assert corpo == {"setor_destino": "TI", "titulo": "Impressora do 2º andar",
                     "descricao": "A impressora do 2º andar não imprime desde ontem.",
                     "categoria_id": 3, "prioridade": "Alta"}


def test_abrir_sem_prioridade_nao_manda_o_campo():
    """Omitida lá vale Média — mandar "Média" por conta própria esconderia que a
    pessoa não escolheu."""
    corpo = ch.corpo_abrir({"setor": "TI", "titulo": "Sem acesso à VPN",
                            "descricao": "Não consigo conectar na VPN desde a manhã."})
    assert "prioridade" not in corpo and "categoria_id" not in corpo


def test_abrir_qualidade_sem_categoria_e_titulo_opcional():
    """A Qualidade não usa categoria: lá o campo, mesmo null, é 422 — que viria no
    clique, depois da confirmação. Título omitido é gerado lá da descrição; nunca
    mandar `null`."""
    corpo = ch.corpo_abrir({"setor": "Qualidade",
                            "descricao": "Preciso revisar o POP de recebimento de amostras."})
    assert corpo == {"setor_destino": "QUALIDADE",
                     "descricao": "Preciso revisar o POP de recebimento de amostras."}
    with pytest.raises(ValueError, match="categoria"):
        ch.corpo_abrir({"setor": "QUALIDADE", "categoria_id": 2,
                        "descricao": "Preciso revisar o POP de recebimento de amostras."})


def test_abrir_recusa_antes_do_cartao():
    """Os mínimos são os de lá (título 10, descrição 20). Recusar aqui diz o que
    falta enquanto a pessoa ainda está falando com o Guardi."""
    desc = "Descrição com mais de vinte caracteres."
    for ruim, trecho in (({"titulo": "Impressora", "descricao": desc}, "setor"),
                         ({"setor": "RH", "titulo": "Impressora quebrada", "descricao": desc}, "setor"),
                         ({"setor": "TI", "descricao": desc}, "título"),
                         ({"setor": "TI", "titulo": "curto", "descricao": desc}, "título"),
                         ({"setor": "TI", "titulo": "x" * 201, "descricao": desc}, "título"),
                         ({"setor": "TI", "titulo": "Impressora quebrada", "descricao": "curta"}, "descrição"),
                         ({"setor": "TI", "titulo": "Impressora quebrada", "descricao": desc,
                           "prioridade": "Urgentíssima"}, "prioridade"),
                         ({"setor": "TI", "titulo": "Impressora quebrada", "descricao": desc,
                           "categoria_id": "abc"}, "categoria"),
                         ({"setor": "QUALIDADE", "titulo": "curto", "descricao": desc}, "título")):
        with pytest.raises(ValueError, match=trecho):
            ch.corpo_abrir(ruim)


def test_abrir_ignora_campos_do_atendimento():
    """`solicitante_id`, `urgencia`, `status` e responsável são do atendimento —
    lá viram 400 para o assistente. Aqui nem entram no corpo."""
    corpo = ch.corpo_abrir({"setor": "TI", "titulo": "Impressora quebrada",
                            "descricao": "Descrição com mais de vinte caracteres.",
                            "solicitante_id": 9, "urgencia": "Urgente", "status": "Fechado",
                            "tecnico_responsavel_id": 3})
    assert set(corpo) == {"setor_destino", "titulo", "descricao"}


def test_id_so_inteiro_positivo():
    """O id vira um segmento do caminho: `1/../../usuarios` escaparia para outra
    rota com o token do dono."""
    assert ch.chamado_id(12) == 12 and ch.chamado_id("12") == 12
    for ruim in (None, 0, -1, True, "1/../x", "abc", 1.5):
        with pytest.raises(ValueError):
            ch.chamado_id(ruim)


def test_nota_e_comentario():
    assert ch.nota(5) == 5 and ch.nota("4") == 4
    for ruim in (0, 6, "x", True, None):
        with pytest.raises(ValueError):
            ch.nota(ruim)
    assert ch.comentario("  já reiniciei  ") == "já reiniciei"
    for ruim in ("", "   ", None, "x" * (ch.TETO_COMENTARIO + 1)):
        with pytest.raises(ValueError):
            ch.comentario(ruim)


def test_conferencias_do_chamado_lido():
    aberto = {"id": 7, "status": "Aberto", "cancelado": False}
    ch.conferir_nao_cancelado(aberto)
    with pytest.raises(ValueError, match="cancelado"):
        ch.conferir_nao_cancelado({**aberto, "cancelado": True})
    with pytest.raises(ValueError, match="resolvido ou fechado"):
        ch.conferir_avaliavel(aberto)
    ch.conferir_avaliavel({**aberto, "status": "Resolvido"})
    ch.conferir_avaliavel({**aberto, "status": "Fechado"})
    with pytest.raises(ValueError, match="cancelado"):
        ch.conferir_avaliavel({**aberto, "status": "Fechado", "cancelado": True})


def test_texto_externo_vira_uma_linha():
    """Título é texto de quem abriu (ou gerado lá) e entra no cartão que o dono
    confirma: com quebra de linha, um título forjado desenharia uma linha falsa."""
    r = ch.rotulo({"protocolo": "CH-2026-0042", "titulo": "Impressora\nPrioridade: Crítica" + "x" * 200})
    assert "\n" not in r and r.startswith("CH-2026-0042 · Impressora") and len(r) <= 120


def test_params_da_lista():
    """`skip`/`limit` são do ChamadosHS; o nosso `offset` vira `skip`."""
    assert ch.params_da_lista({"status": "em andamento", "setor": "ti", "offset": 30}) == (
        [("status", "Em Andamento"), ("setor_destino", "TI"), ("skip", "30"), ("limit", str(ch.PAGINA))], 30)
    assert ch.params_da_lista({}) == ([("skip", "0"), ("limit", str(ch.PAGINA))], 0)
    for ruim in ({"status": "Perdido"}, {"setor": "RH"}, {"offset": -1}, {"offset": "x"}):
        with pytest.raises(ValueError):
            ch.params_da_lista(ruim)


def test_texto_da_lista_com_link_e_proxima_pagina():
    base = "https://chamadoshs.exemplo"
    lista = [{"id": 9, "protocolo": "CH-9", "titulo": "VPN", "status": "Aberto", "setor_destino": "TI",
              "prioridade": "Média", "data_abertura": "2026-12-14T09:05:00"}]
    t = ch.texto_da_lista(lista, 0, base)
    assert "CH-9" in t and "Aberto" in t and f"{base}/chamados/9" in t and "14/12/2026 09:05" in t
    assert "proximo_offset" not in t
    cheia = lista * ch.PAGINA
    assert f"proximo_offset: {ch.PAGINA}" in ch.texto_da_lista(cheia, 0, base)
    assert "nenhum chamado" in ch.texto_da_lista([], 0, base).lower()


def test_texto_do_chamado_com_comentarios():
    """A API manda só o `usuario_id`: quem escreveu é "você" (o solicitante, que
    é sempre o dono) ou "atendimento". Sem nome, sem inventar."""
    c = {"id": 9, "protocolo": "CH-9", "titulo": "VPN", "descricao": "Não conecta.", "status": "Em Andamento",
         "setor_destino": "TI", "prioridade": "Alta", "solicitante_id": 4, "avaliacao": None,
         "solucao": None, "data_abertura": "2026-12-14T09:05:00", "versao": 3}
    coments = [{"usuario_id": 4, "comentario": "Ainda sem acesso", "created_at": "2026-12-14T10:00:00"},
               {"usuario_id": 8, "comentario": "Vou olhar o certificado", "created_at": "2026-12-14T10:30:00"}]
    t = ch.texto_do_chamado(c, coments, "https://x")
    assert "você: Ainda sem acesso" in t and "atendimento: Vou olhar o certificado" in t
    assert "https://x/chamados/9" in t and "Em Andamento" in t


# --- ferramentas e executores, com o ChamadosHS falso -------------------------------

from cryptography.hazmat.primitives import serialization as s  # noqa: E402
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey  # noqa: E402

from app import acoes  # noqa: E402
from app import agente_token as at  # noqa: E402
from app.email.regras import FERRAMENTAS_BOT  # noqa: E402
from app.routers import mcp_bot  # noqa: E402
from app.routers.mcp_bot import FERRAMENTAS  # noqa: E402
from app.sistemas import chamadoshs  # noqa: E402

_CTX = {"dono": "u1", "email": "ana@hs.com", "primeiro": "Ana", "sistemas": ["chamadoshs"],
        "email_ligado": False, "email_conectado": False}
_LEITURAS = ("chamadoshs_meus", "chamadoshs_chamado", "chamadoshs_categorias")
_ESCRITAS = ("chamadoshs_abrir", "chamadoshs_comentar", "chamadoshs_cancelar", "chamadoshs_avaliar")
_CHAMADO = {"id": 7, "protocolo": "CH-7", "titulo": "VPN não conecta", "descricao": "…", "status": "Aberto",
            "setor_destino": "QUALIDADE", "prioridade": "Média", "solicitante_id": 4, "cancelado": False,
            "avaliacao": None, "versao": 3, "data_abertura": "2026-12-14T09:05:00"}


@pytest.fixture
def chave(monkeypatch):
    k = Ed25519PrivateKey.generate()
    pem = k.private_bytes(s.Encoding.PEM, s.PrivateFormat.PKCS8, s.NoEncryption()).decode()
    monkeypatch.setattr(at.settings, "AGENTE_CHAVE_PRIVADA", pem)
    return k


@pytest.fixture
def lado(chave, monkeypatch):
    """ChamadosHS falso + `criar_pendente` capturado. Escrita antes do cartão é defeito."""
    estado = {"reqs": [], "pendentes": [], "chamados": {7: dict(_CHAMADO)},
              "categorias": [{"id": 3, "nome": "Impressoras", "descricao": "Impressão", "ativo": True}],
              "resposta": None}

    def h(req):
        estado["reqs"].append(req)
        if estado["resposta"]:
            return estado["resposta"](req)
        p = req.url.path.removeprefix("/api/v1")
        if req.method != "GET":
            return httpx.Response(500, json={"detail": "escrita antes do cartão"})
        if p == "/categorias/":
            return httpx.Response(200, json=estado["categorias"])
        if p == "/chamados/":
            return httpx.Response(200, json=list(estado["chamados"].values()))
        if p.startswith("/comentarios/chamado/"):
            return httpx.Response(200, json=[])
        if p.startswith("/chamados/"):
            c = estado["chamados"].get(int(p.rsplit("/", 1)[1]))
            return httpx.Response(200, json=c) if c else httpx.Response(404, json={"detail": "Chamado não encontrado"})
        return httpx.Response(404, json={"detail": "?"})
    monkeypatch.setattr(chamadoshs, "_transporte", httpx.MockTransport(h))
    monkeypatch.setattr(chamadoshs.settings, "CHAMADOSHS_API_URL", "https://api.exemplo/api/v1")
    monkeypatch.setattr(chamadoshs.settings, "CHAMADOSHS_URL", "https://front.exemplo")

    async def pendente(conn, dono, bot, sistema, acao, payload, resumo):
        estado["pendentes"].append((sistema, acao, payload, resumo))
        return "a1"
    monkeypatch.setattr(mcp_bot.acoes, "criar_pendente", pendente)
    return estado


def _ferramenta(nome, args, ctx=_CTX):
    return asyncio.run(mcp_bot._chamadoshs(object(), "ana-bot", nome, args, ctx))


def _executar(acao, p):
    return asyncio.run(acoes.EXECUTORES[("chamadoshs", acao)]("ana@hs.com", "ana-bot", p))


def test_ferramentas_no_guardi():
    """Fora de `FERRAMENTAS_BOT`, o `toolFilter.include` não as lista e o Guardi
    nunca as vê — mesmo com o servidor respondendo."""
    nomes = set(_LEITURAS) | set(_ESCRITAS)
    assert nomes <= set(FERRAMENTAS_BOT)
    assert nomes <= {f["name"] for f in FERRAMENTAS}
    assert {("chamadoshs", n) for n in _ESCRITAS} <= set(acoes.EXECUTORES)


def test_sem_chamadoshs_ligado_recusa_sem_rede(lado):
    ctx = {**_CTX, "sistemas": ["taskhs"]}
    for nome in _LEITURAS + _ESCRITAS:
        with pytest.raises(mcp_bot._Recusa):
            _ferramenta(nome, {"id": 7}, ctx)
    assert lado["reqs"] == [] and lado["pendentes"] == []


def test_token_vai_com_aud_chamadoshs_e_o_email_do_dono(lado, chave):
    _ferramenta("chamadoshs_meus", {})
    tok = lado["reqs"][0].headers["authorization"].removeprefix("Bearer ")
    import jwt
    pub = chave.public_key()
    dados = jwt.decode(tok, pub, algorithms=["EdDSA"], audience="chamadoshs")
    assert dados["sub"] == "ana@hs.com" and dados["act"] == {"sub": "ana-bot"} and dados["iss"] == "hsos"
    assert lado["reqs"][0].url.path == "/api/v1/chamados/"


def test_meus_filtra_pelo_contrato(lado):
    t = _ferramenta("chamadoshs_meus", {"status": "aberto", "setor": "qualidade"})
    q = dict(lado["reqs"][0].url.params)
    assert q["status"] == "Aberto" and q["setor_destino"] == "QUALIDADE" and q["limit"] == str(ch.PAGINA)
    assert "solicitante_id" not in q and "CH-7" in t and "https://front.exemplo/chamados/7" in t


def test_chamado_404_nunca_diz_que_nao_existe(lado):
    with pytest.raises(chamadoshs.ErroSistema) as e:
        _ferramenta("chamadoshs_chamado", {"id": 99})
    assert "entre os que" in str(e.value) and "não existe" not in str(e.value)


def test_abrir_grava_cartao_com_a_categoria_conferida(lado):
    t = _ferramenta("chamadoshs_abrir", {"setor": "TI", "titulo": "Impressora do 2º andar",
                                         "descricao": "Não imprime desde ontem, já reiniciei.",
                                         "categoria_id": 3, "prioridade": "Alta"})
    assert "Aguardando Ana confirmar" in t
    sistema, acao, payload, resumo = lado["pendentes"][0]
    assert (sistema, acao) == ("chamadoshs", "chamadoshs_abrir")
    assert payload["categoria_id"] == 3 and payload["_exibir"]["categoria"] == "Impressoras"
    assert "TI" in resumo and "Impressora do 2º andar" in resumo
    assert all(q.method == "GET" for q in lado["reqs"])


def test_abrir_com_categoria_inexistente_lista_as_validas(lado):
    with pytest.raises(ValueError, match="Impressoras"):
        _ferramenta("chamadoshs_abrir", {"setor": "TI", "titulo": "Impressora do 2º andar",
                                         "descricao": "Não imprime desde ontem, já reiniciei.",
                                         "categoria_id": 99})
    assert lado["pendentes"] == []


def test_abrir_qualidade_nao_le_categorias(lado):
    _ferramenta("chamadoshs_abrir", {"setor": "QUALIDADE",
                                     "descricao": "Revisar o POP de recebimento de amostras."})
    assert lado["reqs"] == []
    payload = lado["pendentes"][0][2]
    assert payload["setor_destino"] == "QUALIDADE" and "categoria_id" not in payload


def test_comentar_e_cancelar_leem_o_chamado_antes(lado):
    _ferramenta("chamadoshs_comentar", {"id": 7, "comentario": "Ainda sem acesso"})
    _ferramenta("chamadoshs_cancelar", {"id": 7})
    (_, a1, p1, r1), (_, a2, p2, r2) = lado["pendentes"]
    assert a1 == "chamadoshs_comentar" and p1["comentario"] == "Ainda sem acesso" and "CH-7" in r1
    assert a2 == "chamadoshs_cancelar" and p2["versao_esperada"] == 3 and "CH-7" in r2
    lado["chamados"][7]["cancelado"] = True
    for nome, args in (("chamadoshs_comentar", {"id": 7, "comentario": "x"}), ("chamadoshs_cancelar", {"id": 7})):
        with pytest.raises(ValueError, match="cancelado"):
            _ferramenta(nome, args)
    assert len(lado["pendentes"]) == 2


def test_avaliar_so_resolvido_e_mostra_a_nota_anterior(lado):
    with pytest.raises(ValueError, match="resolvido ou fechado"):
        _ferramenta("chamadoshs_avaliar", {"id": 7, "nota": 5})
    lado["chamados"][7].update(status="Resolvido", avaliacao=3)
    _ferramenta("chamadoshs_avaliar", {"id": 7, "nota": 5})
    _, acao, payload, resumo = lado["pendentes"][0]
    assert acao == "chamadoshs_avaliar" and payload["avaliacao"] == 5
    assert payload["_exibir"]["nota_anterior"] == 3 and "5" in resumo


def _servidor(monkeypatch, responder):
    reqs = []

    def h(req):
        reqs.append(req)
        return responder(req)
    monkeypatch.setattr(chamadoshs, "_transporte", httpx.MockTransport(h))
    monkeypatch.setattr(chamadoshs.settings, "CHAMADOSHS_API_URL", "https://api.exemplo/api/v1")
    monkeypatch.setattr(chamadoshs.settings, "CHAMADOSHS_URL", "https://front.exemplo")
    return reqs


def test_executor_abrir_manda_so_o_corpo_e_devolve_protocolo_e_link(chave, monkeypatch):
    reqs = _servidor(monkeypatch, lambda r: httpx.Response(201, json={"id": 41, "protocolo": "CH-41"}))
    p = {"setor_destino": "TI", "titulo": "Impressora quebrada", "descricao": "Não imprime desde ontem.",
         "prioridade": "Alta", "solicitante_id": 99, "_exibir": {"categoria": None}}
    r = _executar("chamadoshs_abrir", p)
    assert reqs[0].method == "POST" and reqs[0].url.path == "/api/v1/chamados/"
    assert json.loads(reqs[0].content) == {"setor_destino": "TI", "titulo": "Impressora quebrada",
                                           "descricao": "Não imprime desde ontem.", "prioridade": "Alta"}
    assert "CH-41" in r and "https://front.exemplo/chamados/41" in r


def test_executor_comentar_usa_o_campo_comentario(chave, monkeypatch):
    reqs = _servidor(monkeypatch, lambda r: httpx.Response(201, json={"id": 1}))
    _executar("chamadoshs_comentar", {"chamado_id": 7, "comentario": "oi", "_exibir": {"chamado": "CH-7"}})
    assert reqs[0].url.path == "/api/v1/comentarios/"
    assert json.loads(reqs[0].content) == {"chamado_id": 7, "comentario": "oi"}


def test_executor_cancelar_manda_a_versao_e_traduz_o_409(chave, monkeypatch):
    """Na Qualidade, sem a versão é 428 e com versão velha é 409: o chamado mudou
    desde o cartão. A pessoa precisa saber que NADA foi cancelado e o que fazer."""
    reqs = _servidor(monkeypatch, lambda r: httpx.Response(200, json={"id": 7}))
    _executar("chamadoshs_cancelar", {"chamado_id": 7, "versao_esperada": 3})
    assert reqs[0].method == "PATCH" and reqs[0].url.path == "/api/v1/chamados/7/cancelar"
    assert json.loads(reqs[0].content) == {"versao_esperada": 3}
    _servidor(monkeypatch, lambda r: httpx.Response(409, json={"detail": "O chamado mudou"}))
    with pytest.raises(chamadoshs.ErroSistema, match="preparar de novo"):
        _executar("chamadoshs_cancelar", {"chamado_id": 7, "versao_esperada": 3})


def test_executor_avaliar(chave, monkeypatch):
    reqs = _servidor(monkeypatch, lambda r: httpx.Response(200, json={"id": 7}))
    _executar("chamadoshs_avaliar", {"chamado_id": 7, "avaliacao": 4, "_exibir": {}})
    assert reqs[0].url.path == "/api/v1/chamados/7/avaliar" and json.loads(reqs[0].content) == {"avaliacao": 4}


def test_detail_de_regra_chega_a_pessoa(chave, monkeypatch):
    """Ex.: Qualidade sem atendente (409). O texto é de lá e é o que a pessoa precisa ler."""
    _servidor(monkeypatch, lambda r: httpx.Response(409, json={"detail": "A Qualidade está sem atendente"}))
    with pytest.raises(chamadoshs.ErroSistema, match="sem atendente"):
        _executar("chamadoshs_abrir", {"setor_destino": "QUALIDADE", "descricao": "Revisar o POP de amostras."})


def test_agents_md_aponta_as_ferramentas_e_cabe_no_teto():
    """Ferramenta disponível não é ferramenta usada: sem o ponteiro no AGENTS.md o
    Guardi diria que não abre chamado."""
    from app.bots_pessoais import arquivos_do_bot
    from app.gateway.client import excede_o_teto
    a = arquivos_do_bot({"full_name": "Ana Souza", "email": "ana@hs.com"})["AGENTS.md"]
    assert "chamadoshs_abrir" in a and "chamadoshs_meus" in a
    assert not excede_o_teto(a)


def test_capacidade_com_a_resposta_do_contrato():
    """O ChamadosHS responde as rotas COM o prefixo `/api/v1`, a barra final do FastAPI e os nomes de
    parâmetro dele; a tela tem de casar mesmo assim. Fase 1 = igual para todo
    papel, então a resposta completa mostra ler e fazer."""
    from app import capacidade as cap
    rotas = [["GET", "/api/v1/chamados/"], ["GET", "/api/v1/chamados/{chamado_id}"],
             ["GET", "/api/v1/comentarios/chamado/{chamado_id}"], ["GET", "/api/v1/categorias/"],
             ["POST", "/api/v1/chamados/"], ["POST", "/api/v1/comentarios/"],
             ["PATCH", "/api/v1/chamados/{chamado_id}/cancelar"],
             ["PATCH", "/api/v1/chamados/{chamado_id}/avaliar"]]
    s = cap.montar_sistema("chamadoshs", "ok", {"papel": "Usuario", "rotas": rotas})
    assert s["nome"] == "ChamadosHS" and s["papel"] == "Usuario"
    [a] = s["assuntos"]
    assert len(a["ve"]) == 2 and len(a["faz"]) == 4
    # Sem o POST /chamados, "abrir" some — nunca prometer o que o login não faz.
    s = cap.montar_sistema("chamadoshs", "ok", {"papel": "Usuario", "rotas": rotas[:4]})
    assert s["assuntos"][0]["faz"] == []


def test_rotas_de_colecao_com_barra_final(lado):
    """Lá o FastAPI declara `/chamados/`, `/categorias/` e `/comentarios/`: sem a
    barra a resposta é 307, que o httpx não segue — o Guardi diria que o
    ChamadosHS recusou. Confirmado pela sessão do ChamadosHS (commit 635c406)."""
    _ferramenta("chamadoshs_meus", {})
    _ferramenta("chamadoshs_categorias", {})
    assert [q.url.path for q in lado["reqs"]] == ["/api/v1/chamados/", "/api/v1/categorias/"]
