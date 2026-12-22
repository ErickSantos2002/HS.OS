"""Reuniões do HSGrowth para o Guardi: a lista enxuta e a transcrição (#2825, PK-34).

Puro; as chamadas ficam em `routers/mcp_bot.py`. ⚠️ `GET /card-tasks/{id}` do
HSGrowth responde a qualquer pessoa logada: quem decide se a reunião é do dono é
a lista de `/reunioes`, consultada antes de entregar (`janela_da_reuniao`).
"""
from __future__ import annotations

import html
import re
from datetime import datetime, timedelta

# Abaixo do teto de retorno do Guardi (12.000), com folga para o cabeçalho.
TAMANHO_DA_PARTE = 11_000

_HORARIO = re.compile(r"-->")
_TRECHO = re.compile(r"^(\d+|[A-Za-z_][\w-]*:\d+)$")
_VOZ_DAILY = re.compile(r"^<v\s*>?\s*([^<>]*?)\s*:?\s*</v>\s*(.*)$")
_VOZ_TEAMS = re.compile(r"^<v\s+([^>]+)>(.*)$")
_TAG = re.compile(r"</?[a-z][^>]*>", re.I)

_CAMPOS = ("task_id", "card_id", "titulo", "cliente", "vendedor", "sdr", "tipo", "tipo_reuniao_rotulo",
           "quando", "duracao_minutos", "selo", "motivo", "veredito")


def falas(vtt: str | None) -> list[str]:
    """O VTT do Daily ou do Teams como "Quem: o que disse", juntando falas
    seguidas da mesma pessoa. Mesma leitura do `vtt_em_turnos` do HSGrowth."""
    turnos: list[tuple[str | None, list[str]]] = []
    for linha in (vtt or "").splitlines():
        t = linha.strip()
        if not t or t == "WEBVTT" or t.startswith("NOTE") or _HORARIO.search(t) or _TRECHO.match(t):
            continue
        quem, dito, com_voz = None, t, False
        if m := (_VOZ_DAILY.match(t) or _VOZ_TEAMS.match(t)):
            quem, dito, com_voz = m[1].strip().rstrip(":") or None, m[2], True
        dito = html.unescape(_TAG.sub("", dito)).strip()
        if not dito:
            continue
        # Linha sem marca de voz continua a fala de quem vinha falando.
        if turnos and (not com_voz or turnos[-1][0] == quem):
            turnos[-1][1].append(dito)
        else:
            turnos.append((quem, [dito]))
    return [(f"{quem}: " if quem else "") + " ".join(d) for quem, d in turnos]


def _partes(linhas: list[str]) -> list[str]:
    """Corta entre falas; fala maior que a parte é cortada entre palavras."""
    partes, atual = [], ""
    for linha in linhas:
        while len(linha) > TAMANHO_DA_PARTE:
            corte = linha.rfind(" ", 1, TAMANHO_DA_PARTE)
            corte = corte if corte > 0 else TAMANHO_DA_PARTE
            if atual:
                partes.append(atual)
                atual = ""
            partes.append(linha[:corte])
            linha = linha[corte:].lstrip()
        if atual and len(atual) + 1 + len(linha) > TAMANHO_DA_PARTE:
            partes.append(atual)
            atual = ""
        atual = f"{atual}\n{linha}" if atual else linha
    return partes + ([atual] if atual else [])


def texto_da_transcricao(tarefa: dict, parte: int = 1, reuniao: dict | None = None) -> tuple[str, int | None]:
    """(a parte pedida com o cabeçalho, o número da próxima ou None)."""
    reuniao = reuniao or {}
    sobre = " · ".join(str(x)[:200] for x in (
        reuniao.get("cliente"), tarefa.get("title"), reuniao.get("quando")) if x)
    partes = _partes(falas(tarefa.get("transcript_raw")))
    if not partes:
        return f"{sobre}\nEsta reunião não tem transcrição no HSGrowth.".strip(), None
    if not 1 <= parte <= len(partes):
        raise ValueError(f"`parte` inválida: {parte} (esta transcrição tem {len(partes)}).")
    proxima = parte + 1 if parte < len(partes) else None
    aviso = (f"FALTA PARTE: repita com `parte` = {proxima} antes de resumir."
             if proxima else "Esta é a última parte.")
    return f"{sobre}\n[parte {parte} de {len(partes)}. {aviso}]\n{partes[parte - 1]}".lstrip(), proxima


def janela_da_reuniao(tarefa: dict) -> list[tuple[str, str]]:
    """O período da lista em que a reunião tem de aparecer, com um dia de folga
    de cada lado (a data vem em UTC). A data é a mesma que a página usa: o fim
    da reunião, ou a que estava marcada."""
    bruto = str(tarefa.get("meeting_ended_at") or tarefa.get("due_date") or "")
    try:
        dia = datetime.fromisoformat(bruto.replace("Z", "+00:00")).date()
    except ValueError:
        raise ValueError("resposta inesperada do HSGrowth") from None
    um = timedelta(days=1)
    return [("date_from", str(dia - um)), ("date_to", str(dia + um)), ("page_size", "100")]


def lista_enxuta(dados, base: str) -> dict:
    """Só as reuniões: a página traz junto os quadros de gestor e os seletores."""
    if not isinstance(dados, dict) or not isinstance(dados.get("items"), list):
        raise ValueError("resposta inesperada do HSGrowth")
    itens = []
    for i in dados["items"]:
        item = {k: i[k] for k in _CAMPOS if i.get(k) is not None}
        if str(i.get("card_id") or "").isdigit():
            item["link"] = f"{base.rstrip('/')}/cards/{i['card_id']}"
        itens.append(item)
    return {"total": dados.get("total"), "page": dados.get("page"),
            "total_pages": dados.get("total_pages"), "reunioes": itens}
