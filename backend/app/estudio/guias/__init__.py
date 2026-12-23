"""Os guias de edição da Cora, servidos pela própria ferramenta (`guia_de_edicao`).

⚠️ Não são skills do gateway, de propósito. Skill publicada aparece na lista de
TODOS os agentes, e abrir skill exige a ferramenta `read`, que lê qualquer arquivo
da VPS do gateway, credencial inclusive. A Cora lê conteúdo de fora e aceita link:
com `read` à mão, uma frase dentro de um vídeo teria caminho para levar segredo
embora. Aqui ela lê dois textos fixos, e deploy os atualiza.
"""
from functools import lru_cache
from pathlib import Path

PARTES = ("edicao", "direcao")


@lru_cache
def guia(parte: str) -> str:
    if parte not in PARTES:
        raise KeyError(parte)
    return (Path(__file__).parent / f"{parte}.md").read_text(encoding="utf-8")
