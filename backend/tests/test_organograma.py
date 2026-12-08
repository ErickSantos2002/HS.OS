"""Organograma montado sozinho (item 4.5, 08/12/2026).

O que custaria errar: o organograma é a peça que se baixa e se mostra para
fora. Diretoria fora do topo, Guardi colado na pessoa errada ou especialista
contado como pessoa sairiam numa imagem que circula sem ninguém conferir."""

from app.organograma import montar


def _p(i, nome, depto, cargo=None):
    return {"id": i, "nome": nome, "cargo": cargo, "foto": None, "departamento": depto}


def test_diretoria_em_cima_e_departamento_maior_primeiro():
    o = montar([_p("1", "Nicholson", "DIRETORIA", "CEO"), _p("2", "Ana", "TI"),
                _p("3", "Bia", "Comercial-Vendas"), _p("4", "Caio", "COMERCIAL-VENDAS")], [])
    assert [p["nome"] for p in o["topo"]] == ["Nicholson"]
    assert [c["nome"] for c in o["colunas"]] == ["COMERCIAL-VENDAS", "TI"]
    assert [p["nome"] for p in o["colunas"][0]["pessoas"]] == ["Bia", "Caio"]


def test_guardi_vai_com_o_dono_e_especialista_em_coluna_propria():
    o = montar([_p("1", "Ana", "TI")],
               [{"id": "ana-bot", "nome": "pip-Guardi", "dono_id": "1"},
                {"id": "midas", "nome": "Midas", "dono_id": None, "especialidade": "CFO"}])
    assert o["colunas"][0]["pessoas"][0]["guardi"]["id"] == "ana-bot"
    assert o["especialistas"] == [{"id": "midas", "nome": "Midas", "foto": None, "funcao": "CFO"}]
    assert (o["humanos"], o["agentes"]) == (1, 2)


def test_guardi_de_quem_saiu_nao_conta():
    o = montar([_p("1", "Ana", "TI")], [{"id": "x-bot", "nome": "X", "dono_id": "999"}])
    assert o["agentes"] == 0 and o["especialistas"] == []


def test_a_porta_de_foto_so_serve_foto():
    """`/storage/foto/…` entrega bytes sem autenticação (é `<img src>`). O que
    custaria afrouxar: virar porta para baixar qualquer arquivo dos buckets —
    anexos de conversa, documentos gerados — sem token."""
    from app.routers.storage import caminho_de_foto
    assert caminho_de_foto("agent-files", "avatars/midas.png")
    assert caminho_de_foto("agent-files", "avatars/users/abc.jpg")
    assert not caminho_de_foto("anexos", "avatars/midas.png")
    assert not caminho_de_foto("agent-files", "midas/relatorio.pdf")
    assert not caminho_de_foto("agent-files", "avatars/../segredo.png")
    assert not caminho_de_foto("agent-files", "avatars/x.svg")
