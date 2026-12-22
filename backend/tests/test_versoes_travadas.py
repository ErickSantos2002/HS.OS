"""As versões dos pacotes ficam travadas (#2835, PK-44).

Até 22/12/2026 o `requirements.txt` só tinha pisos (`fastapi>=0.115.0`) e cada
build da imagem pegava a versão do dia: o deploy de uma linha de texto podia
subir junto um FastAPI novo, sem ninguém ter testado. O `requirements.lock` é a
lista exata; o Dockerfile e o CI instalam com ela.
"""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]


def _nome(linha: str) -> str:
    return re.sub(r"[-_.]+", "-", re.split(r"[\[<>=~! ;]", linha.strip())[0]).lower()


def _linhas(arquivo: str) -> list[str]:
    texto = (RAIZ / arquivo).read_text(encoding="utf-8")
    return [l.strip() for l in texto.splitlines() if l.strip() and not l.strip().startswith("#")]


def test_toda_dependencia_direta_esta_travada():
    """Pacote novo no .txt e esquecido no .lock voltaria a flutuar calado."""
    travados = {_nome(l) for l in _linhas("requirements.lock")}
    faltando = [l for l in _linhas("requirements.txt") if _nome(l) not in travados]
    assert not faltando, f"acrescente ao requirements.lock: {faltando}"


def test_a_trava_e_sempre_versao_exata():
    soltos = [l for l in _linhas("requirements.lock") if not re.fullmatch(r"[A-Za-z0-9_.\-]+==[\w.]+", l)]
    assert not soltos, soltos


def test_a_imagem_instala_com_a_trava():
    docker = (RAIZ / "Dockerfile").read_text(encoding="utf-8")
    assert "COPY requirements.txt requirements.lock ./" in docker
    assert re.search(r"pip install .*-r requirements\.txt -c requirements\.lock", docker)
