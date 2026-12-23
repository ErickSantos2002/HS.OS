"""Baixar o final (#2801). O que custaria: a VPS apaga os vídeos de projeto parado
há 14 dias, e a tela promete que "o final continua para baixar". Sem a volta para
o R2, a pessoa descobriria que o vídeo aprovado sumiu no dia de usar.
"""
import hashlib

import pytest

from app import armazenamento as arm
from app.estudio import servico
from tests.test_estudio_rotas import banco, cliente, motor, pessoa  # noqa: F401

FINAL = b"final aprovado"
SHA = hashlib.sha256(FINAL).hexdigest()
COPIA = {"sha256": SHA, "tamanho": len(FINAL)}


@pytest.fixture
def r2(monkeypatch):
    m = arm.Memoria()
    monkeypatch.setattr(arm, "_backend", m)
    return m


def pedir(projeto="da-ana"):
    return cliente(pessoa()).get(f"/estudio/projetos/{projeto}/final")


def test_no_estudio_vem_de_la_com_nome_de_arquivo(banco, motor, r2):  # noqa: F811
    motor.respostas["final"] = {"nome": 'NR-35: "altura"/final', "url": "https://video.exemplo/a/x/da-ana/saidas/f.mp4", "copia": COPIA}
    r = pedir().json()
    assert r == {"de": "estudio", "url": "https://video.exemplo/a/x/da-ana/saidas/f.mp4?baixar=NR-35%20altura%20final.mp4"}


def test_saiu_do_estudio_vem_da_copia(banco, motor, r2):  # noqa: F811
    r2.gravar(f"estudio/objetos/{SHA}", FINAL, "application/octet-stream")
    motor.respostas["final"] = {"nome": "Capacete", "url": None, "copia": COPIA}
    r = pedir().json()
    assert r["de"] == "copia" and f"estudio/objetos/{SHA}" in r["url"]


@pytest.mark.parametrize("copia", [None, COPIA, {"sha256": "../../anexos/x", "tamanho": 1}, {"sha256": SHA, "tamanho": 1}])
def test_sem_copia_boa_e_404_com_o_que_fazer(banco, motor, r2, copia):  # noqa: F811
    if copia and copia["tamanho"] == 1:
        r2.gravar(f"estudio/objetos/{SHA}", FINAL, "application/octet-stream")
    motor.respostas["final"] = {"nome": "Capacete", "url": None, "copia": copia}
    r = pedir()
    assert r.status_code == 404 and "Exporte de novo" in r.json()["detail"]


def test_estudio_fora_e_503(banco, motor, r2):  # noqa: F811
    motor.erro = servico.EstudioFora("x")
    assert pedir().status_code == 503
