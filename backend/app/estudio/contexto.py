"""A linha que a conversa ao lado do editor põe antes da mensagem (#2801): diz à Cora o vídeo e o ponto da agulha.

Quem lê a conversa não precisa dela. Par de `frontend/src/lib/estudio-no-chat.ts`: mude os dois juntos.
"""
import re

_LINHA = re.compile(r"\A\[(?:dn\.estudio|Estúdio) · [^\]\n]+\]\n+")


def sem_contexto(texto: str | None) -> str:
    return _LINHA.sub("", texto or "", count=1)
