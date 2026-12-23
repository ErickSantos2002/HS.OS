"""Extrator do pacote do dn.os (`scripts/extrair-estudio-dnos.py`, #2801).

O que custou: o recorte do estúdio feito à mão em 21/12/2026 saiu sem 26 arquivos
que a tela importa, e a falta só apareceu na leitura. O extrator pega cada arquivo
pelo catálogo, na versão mais nova, e reclama do que não existe.
"""
import importlib.util
from pathlib import Path

import pytest

_ARQ = Path(__file__).resolve().parents[2] / "scripts" / "extrair-estudio-dnos.py"


@pytest.fixture(scope="module")
def ext():
    spec = importlib.util.spec_from_file_location("extrair_estudio", _ARQ)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


CATALOGO = {"versoes": [{}, {}, {}], "arquivos": {
    "src/a.ts": [["aa", 0, 0], ["bb", 1, 2]],
    "src/apagado.ts": [["cc", 0, 1]],
    "src/lib/video/x.ts": [["dd", 2, 2]],
}}


def test_pega_o_blob_que_vale_na_versao_mais_nova(ext):
    assert ext.escolher(CATALOGO, ["src/a.ts"]) == {"src/a.ts": "bb"}


def test_pasta_traz_o_que_esta_dentro_e_ignora_o_apagado(ext):
    assert ext.escolher(CATALOGO, ["src/"]) == {"src/a.ts": "bb", "src/lib/video/x.ts": "dd"}


@pytest.mark.parametrize("pedido", ["src/apagado.ts", "src/nao-existe.ts", "vazia/"])
def test_o_que_nao_existe_e_erro_e_nao_silencio(ext, pedido):
    with pytest.raises(SystemExit, match=pedido):
        ext.escolher(CATALOGO, [pedido])


@pytest.mark.parametrize("ruim", ["../fora.ts", "/etc/passwd", "C:/x.ts", "a/../../b"])
def test_caminho_do_catalogo_nao_escapa_do_destino(ext, tmp_path, ruim):
    with pytest.raises(SystemExit):
        ext.destino_seguro(tmp_path, ruim)


def test_le_varios_blobs_de_uma_vez_sem_misturar(ext, tmp_path):
    import subprocess
    repo = tmp_path / "r.git"
    subprocess.run(["git", "init", "-q", "--bare", str(repo)], check=True)
    textos = [b"um\n", b"", b"tres\nlinhas\nsem fim", bytes(range(256))]
    ids = [subprocess.run(["git", f"--git-dir={repo}", "hash-object", "-w", "--stdin"], input=t,
                          stdout=subprocess.PIPE, check=True).stdout.decode().strip() for t in textos]
    assert ext.ler_blobs(repo, ids) == dict(zip(ids, textos))
    with pytest.raises(SystemExit):
        ext.ler_blobs(repo, ["0" * 40])
