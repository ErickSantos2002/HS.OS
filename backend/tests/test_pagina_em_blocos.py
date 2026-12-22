"""A página publicada nasce de blocos, não de HTML (PK-25, #2816, 22/12/2026).

O agente escrevia a página inteira em HTML: até 24 KB pela saída do modelo, cada
uma com um visual, e as maiores morriam no teto de saída sem entregar nada.
Agora ele manda só o dado e o HS.OS desenha com os componentes do chat.
"""
import asyncio
import json
import re
from contextlib import asynccontextmanager
from pathlib import Path

import pytest

from app import pagina_em_blocos as pb
from app.routers import relatorios

UM = [{"tipo": "kpis", "itens": [{"rotulo": "Receita", "valor": 10, "prefixo": "R$"}]},
      {"tipo": "texto", "texto": "## Resumo\nFoi bem."},
      {"tipo": "tabela", "colunas": ["Cliente", "Valor"], "linhas": [["Acme", 10]]},
      {"tipo": "barra", "dados": [{"nome": "Jan", "valor": 1}]}]


def test_monta_o_conteudo_que_a_pagina_publica_le():
    dados = json.loads(pb.montar(UM))
    assert dados == {"hsos_pagina": 1, "blocos": UM}


def test_lista_em_texto_tambem_vale():
    """Modelo manda array como string com frequência; recusar custaria um turno."""
    assert pb.montar(json.dumps(UM)) == pb.montar(UM)


@pytest.mark.parametrize("blocos, trecho", [
    ([], "blocos"),
    ("não é json", "blocos"),
    ([{"tipo": "foguete"}], "foguete"),
    ([{"tipo": "barra"}], "dados"),
    ([{"tipo": "barra", "dados": []}], "dados"),
    ([{"tipo": "tabela", "colunas": ["A", "B"], "linhas": [["só um"]]}], "linha 1"),
    ([UM[1], "solto"], "bloco 2"),
])
def test_erro_diz_o_que_arrumar(blocos, trecho):
    """Bloco torto publicado viraria um buraco na página já enviada ao cliente."""
    with pytest.raises(pb.BlocosInvalidos) as e:
        pb.montar(blocos)
    assert trecho in str(e.value)


def test_os_tipos_sao_os_que_a_tela_desenha():
    """A lista mora dos dois lados: tipo aceito aqui e ignorado lá some da página."""
    lib = Path(__file__).parents[2] / "frontend" / "src" / "lib"
    da_tela = set()
    for nome in ("graficos.ts", "blocos.ts"):
        fonte = (lib / nome).read_text(encoding="utf-8")
        da_tela |= set(re.findall(r':\s*"([a-z-]+)"', fonte.split("const TIPOS")[1].split("};")[0]))
    assert set(pb.CAMPOS) == da_tela | {"texto", "tabela"}


class _Conn:
    def __init__(self):
        self.gravado = None

    async def fetchval(self, *_):
        return "dono"

    async def fetchrow(self, sql, *args):
        if "INSERT" in sql:
            self.gravado = args
            return {"id": "nova"}
        return None


def _publicar(monkeypatch, **args):
    conn = _Conn()

    @asynccontextmanager
    async def _sessao(**_):
        yield conn

    monkeypatch.setattr(relatorios, "sessao", _sessao)
    ped = {"titulo": "T", "solicitante": "00000000-0000-4000-8000-000000000001", **args}
    r = asyncio.run(relatorios._publicar_pagina(1, ped))
    return conn, r["result"]


def test_publica_os_blocos(monkeypatch):
    conn, r = _publicar(monkeypatch, blocos=UM)
    assert not r.get("isError") and "/artifact/nova" in r["content"][0]["text"]
    assert conn.gravado[1] == pb.montar(UM)


def test_html_continua_valendo(monkeypatch):
    """Sessão aberta guarda a ferramenta antiga até ser trocada."""
    conn, r = _publicar(monkeypatch, html="<h1>oi</h1>")
    assert not r.get("isError") and conn.gravado[1] == "<h1>oi</h1>"


def test_bloco_invalido_nao_publica(monkeypatch):
    conn, r = _publicar(monkeypatch, blocos=[{"tipo": "foguete"}])
    assert r["isError"] and conn.gravado is None


def test_a_ferramenta_nao_exige_html():
    f = next(f for f in relatorios._FERRAMENTAS if f["name"] == "publicar_pagina")
    assert f["inputSchema"]["required"] == ["titulo", "solicitante"]
    assert "blocos" in f["inputSchema"]["properties"]
