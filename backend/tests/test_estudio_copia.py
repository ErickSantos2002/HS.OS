"""A cópia de segurança do HS.Estúdio, do lado da API (#2801).

A VPS de vídeo não tem credencial do R2: pede aqui um endereço assinado por
arquivo. O que custaria: um buraco nesta porta deixaria quem invadisse aquela
máquina apagar ou estragar a cópia — que é justamente o que sobra no dia em que
a máquina se perde.
"""
import asyncio
import hashlib
import json
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import armazenamento as arm
from app.estudio import copia
from app.routers import estudio_ponte, storage

SEGREDO = {"x-webhook-secret": "certo"}
AGORA = datetime(2026, 12, 23, 6, 0, tzinfo=timezone.utc)


def sha(dados: bytes) -> str:
    return hashlib.sha256(dados).hexdigest()


def item(dados: bytes, caminho="projetos/a-1/projeto.json", **x) -> dict:
    return {"caminho": caminho, "sha256": sha(dados), "tamanho": len(dados), "mtime": 1, **x}


@pytest.fixture
def r2(monkeypatch):
    m = arm.Memoria()
    monkeypatch.setattr(arm, "_backend", m)
    return m


@pytest.fixture
def registros(monkeypatch):
    feitos = []

    class Conn:
        async def execute(self, sql, *a):
            assert "backups_execucao" in sql
            feitos.append(a)

        async def fetchval(self, sql, *a):
            assert sql == copia.SQL_BANCO
            return json.dumps({"pastas": [{"nome": "EPIs"}], "projetos": [], "acesso": None})

    @asynccontextmanager
    async def sessao(**_):
        yield Conn()

    async def ler_segredo(nome):
        assert nome == "ESTUDIO_PONTE_SEGREDO"
        return "certo"

    monkeypatch.setattr(copia, "sessao", sessao)
    monkeypatch.setattr(estudio_ponte, "ler_segredo", ler_segredo)
    return feitos


@pytest.fixture
def api(r2, registros):
    app = FastAPI()
    app.include_router(estudio_ponte.router)
    return TestClient(app)


def guardar(r2, dados: bytes, quando=AGORA - timedelta(days=10)):
    chave = f"estudio/objetos/{sha(dados)}"
    r2.gravar(chave, dados, "application/octet-stream")
    r2.datas[chave] = quando


@pytest.mark.parametrize("acao", ["enviar", "fechar", "falhou", "lista", "baixar"])
def test_sem_o_segredo_a_porta_nao_existe(api, acao):
    for cab in ({}, {"x-webhook-secret": "errado"}):
        assert api.post(f"/estudio/ponte/copia/{acao}", json={}, headers=cab).status_code == 404


def test_so_assina_o_que_falta_e_nunca_por_cima(api, r2):
    guardar(r2, b"ja subiu")
    corpo = {"objetos": [{"sha256": sha(d), "tamanho": len(d), "md5": "AAAAAAAAAAAAAAAAAAAAAA=="} for d in (b"ja subiu", b"novo")]}
    r = api.post("/estudio/ponte/copia/enviar", json=corpo, headers=SEGREDO).json()["objetos"]
    assert r[0] == {"sha256": sha(b"ja subiu"), "url": None}
    assert f"estudio/objetos/{sha(b'novo')}" in r[1]["url"] and "tamanho=4" in r[1]["url"]


@pytest.mark.parametrize("objeto", [
    {"sha256": "../anexos/x", "tamanho": 1, "md5": "AAAAAAAAAAAAAAAAAAAAAA=="},
    {"sha256": "a" * 64, "tamanho": 6 * 1024 ** 3, "md5": "AAAAAAAAAAAAAAAAAAAAAA=="},
    {"sha256": "a" * 64, "tamanho": 1},
])
def test_pedido_torto_e_recusado(api, objeto):
    assert api.post("/estudio/ponte/copia/enviar", json={"objetos": [objeto]}, headers=SEGREDO).status_code == 422


def test_url_do_r2_trava_a_soma_do_conteudo():
    """O R2 confere o MD5 e recusa conteúdo trocado: o nome do objeto é a soma, e nada é regravado."""
    b = arm.R2("conta", "id", "segredo", "balde")
    url = b.url_put("estudio/objetos/x", "application/octet-stream", 4, 60, "AAAAAAAAAAAAAAAAAAAAAA==")
    assert "content-md5" in url.lower() and "content-length" in url.lower()


def test_fechar_confere_no_r2_guarda_a_lista_e_registra(api, r2, registros):
    guardar(r2, b"receita")
    r = api.post("/estudio/ponte/copia/fechar", json={"arquivos": [item(b"receita")]}, headers=SEGREDO)
    assert r.status_code == 200, r.text
    listas = [k for k in r2.objetos if k.startswith("estudio/listas/")]
    lista = json.loads(r2.objetos[listas[0]][0])
    assert lista["arquivos"][0]["caminho"] == "projetos/a-1/projeto.json"
    assert lista["banco"]["pastas"] == [{"nome": "EPIs"}]
    assert [(a[0], a[1], a[2]) for a in registros] == [("estudio", True, len(b"receita"))]


def test_objeto_que_nao_chegou_nao_vira_copia_boa(api, r2, registros):
    guardar(r2, b"receita")
    r = api.post("/estudio/ponte/copia/fechar", json={"arquivos": [item(b"receita"), item(b"sumiu", "projetos/a-1/b.json")]}, headers=SEGREDO)
    assert r.status_code == 409 and r.json()["detail"]["faltam"] == [sha(b"sumiu")]
    assert registros == [] and not [k for k in r2.objetos if "listas" in k]


def test_pasta_que_se_esvaziou_de_repente_nao_vira_copia_boa(api, r2, registros):
    """Disco trocado ou montado errado: a cópia do nada apagaria a boa em 30 dias, com o alarme calado."""
    guardar(r2, b"receita")
    guardar(r2, b"gosto", datetime.now(timezone.utc))
    api.post("/estudio/ponte/copia/fechar", json={"arquivos": [item(b"receita")]}, headers=SEGREDO)
    r = api.post("/estudio/ponte/copia/fechar", json={"arquivos": [item(b"gosto", "gosto.json")]}, headers=SEGREDO)
    assert r.status_code == 409 and "nenhum projeto" in r.json()["detail"]["erro"]
    assert len(registros) == 1


@pytest.mark.parametrize("caminho", ["../etc/passwd", "/etc/passwd", "projetos/../x", "a\\b", "", "projetos//x", "C:/x"])
def test_caminho_que_sai_da_pasta_e_recusado(api, r2, caminho):
    guardar(r2, b"x")
    assert api.post("/estudio/ponte/copia/fechar", json={"arquivos": [item(b"x", caminho)]}, headers=SEGREDO).status_code == 422


def lista(r2, dias: float, *dados: bytes):
    quando = AGORA - timedelta(days=dias)
    r2.gravar(copia.chave_da_lista(quando), json.dumps({"arquivos": [item(d) for d in dados]}).encode(), "application/json")


def test_limpeza_so_tira_o_que_nenhuma_lista_guardada_usa(r2):
    for d in (b"usado", b"velho", b"solto"):
        guardar(r2, d, AGORA - timedelta(days=50))
    guardar(r2, b"acabou de subir", AGORA - timedelta(hours=1))
    for n in range(8):
        lista(r2, n, b"usado")
    lista(r2, 45, b"velho")
    asyncio.run(copia.limpar(AGORA))
    assert sha(b"usado") in str(r2.objetos.keys()) and sha(b"acabou de subir") in str(r2.objetos.keys())
    assert sha(b"velho") not in str(r2.objetos.keys()) and sha(b"solto") not in str(r2.objetos.keys())
    assert len([k for k in r2.objetos if "/listas/" in k]) == 8


def test_limpeza_guarda_as_ultimas_listas_mesmo_velhas_e_para_se_uma_nao_abre(r2):
    guardar(r2, b"solto", AGORA - timedelta(days=90))
    for n in range(40, 45):
        lista(r2, n, b"usado")
    r2.gravar(copia.chave_da_lista(AGORA), b"{quebrada", "application/json")
    with pytest.raises(ValueError):
        asyncio.run(copia.limpar(AGORA))
    assert sha(b"solto") in str(r2.objetos.keys())
    assert len([k for k in r2.objetos if "/listas/" in k]) == 6


def test_lista_mais_nova_ou_a_do_dia(api, r2):
    lista(r2, 0, b"hoje")
    lista(r2, 1, b"ontem")
    pedir = lambda c: api.post("/estudio/ponte/copia/lista", json=c, headers=SEGREDO)  # noqa: E731
    assert pedir({}).json()["arquivos"][0]["sha256"] == sha(b"hoje")
    assert pedir({"dia": "2026-12-22"}).json()["arquivos"][0]["sha256"] == sha(b"ontem")
    assert pedir({"dia": "2026-01-01"}).status_code == 404


def test_baixar_assina_so_objeto_da_copia(api):
    r = api.post("/estudio/ponte/copia/baixar", json={"objetos": [sha(b"x")]}, headers=SEGREDO).json()
    assert f"estudio/objetos/{sha(b'x')}" in r["urls"][sha(b"x")]
    assert api.post("/estudio/ponte/copia/baixar", json={"objetos": ["../anexos/x"]}, headers=SEGREDO).status_code == 422


def test_falha_fica_registrada_com_o_motivo(api, registros):
    api.post("/estudio/ponte/copia/falhou", json={"motivo": "disco " + "x" * 900}, headers=SEGREDO)
    assert registros[0][:2] == ("estudio", False) and len(registros[0][3]) == 500


def test_ninguem_le_nem_grava_a_copia_pelas_rotas_de_arquivo():
    """Bucket privado novo nasce legível por qualquer pessoa logada (`_pode_ler_privado`)."""
    assert "estudio" in arm.BUCKETS_PRIVADOS
    assert storage._pode_ler_privado("estudio", "objetos/" + "a" * 64, "qualquer") is False
    assert storage._cliente_pode_escrever("estudio") is False
