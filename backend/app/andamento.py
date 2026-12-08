"""O que o agente está fazendo AGORA, lido do `chat.history` — PK-21, item 2.4
do cartão 2880 (spec 2026-12-08-andamento-do-agente).

Substitui a encenação por cronômetro do front ("Buscando na web" aos 2,5 s,
mesmo em agente sem busca — visto pelo Erick em 23/11). Aqui só aparece o que
o agente de fato chamou.

⚠️ **O nome que importa não é o do `toolCall` do assistente.** Na 10.34 as
ferramentas MCP passam por `dispatch_action`, e o nome real vem em
`arguments.id` (`banco-datacorehs__query`). O `toolResult` também diz
`dispatch_action`. Levantado ao vivo em 08/12/2026 numa sessão do `midas`.

Função pura: recebe as mensagens e o corte, devolve as ações. Sem gateway nem
banco, para testar sem levantar nada.
"""
from __future__ import annotations

import re

# `banco-<sistema>` → nome de gente.
_SISTEMAS = {
    "datacorehs": "DataCore", "datacore": "DataCore", "gestorhs": "GestorHS",
    "hsgrowth": "HSGrowth", "taskhs": "TaskHS", "talenths": "TalentHS",
    "chamadoshs": "ChamadosHS", "controlhs": "ControlHS", "helphs": "HelpHS",
    "marketinghs": "MarketingHS", "docshs": "DocsHS", "hsos": "HS.OS",
}

_FIXOS = {
    "web_search": "buscando na web",
    "web_fetch": "lendo uma página da web",
    "memory_search": "consultando a memória",
    "memory_get": "consultando a memória",
    "exec": "executando um comando",
    "write": "escrevendo um arquivo",
    "edit": "editando um arquivo",
    "image": "olhando uma imagem",
}

_SKILL = re.compile(r"/skills/([^/]+)/SKILL\.md$")


def _nome_real(bloco: dict) -> str:
    nome = str(bloco.get("name") or "")
    args = bloco.get("arguments") if isinstance(bloco.get("arguments"), dict) else {}
    if nome == "dispatch_action" and args.get("id"):
        return str(args["id"])
    return nome


def _args(bloco: dict) -> dict:
    a = bloco.get("arguments") if isinstance(bloco.get("arguments"), dict) else {}
    if str(bloco.get("name")) == "dispatch_action" and isinstance(a.get("args"), dict):
        return a["args"]
    return a


def rotulo(nome: str, args: dict, nomes_agentes: dict[str, str] | None = None) -> str:
    """A ação em uma frase curta, no gerúndio, para a faixa."""
    nomes_agentes = nomes_agentes or {}
    if nome in _FIXOS:
        return _FIXOS[nome]
    if nome == "read":
        caminho = str(args.get("path") or args.get("file_path") or "")
        if m := _SKILL.search(caminho):
            return f"abrindo a skill {m.group(1)}"
        return "lendo um arquivo"
    if nome in ("sessions_send", "sessions_spawn", "agent_to_agent"):
        alvo = str(args.get("agentId") or "")
        chave = str(args.get("sessionKey") or args.get("key") or "")
        if not alvo and chave.startswith("agent:"):
            alvo = chave.split(":")[1]
        quem = nomes_agentes.get(alvo, alvo.capitalize()) if alvo else "outro agente"
        return f"perguntando a {quem}"
    servidor = nome.split("__", 1)[0] if "__" in nome else ""
    if servidor.startswith("banco-"):
        sistema = servidor.removeprefix("banco-")
        return f"consultando o {_SISTEMAS.get(sistema, sistema)}"
    if servidor:
        base = re.sub(r"^(hsos-|mcp-)", "", servidor)
        return f"usando {_SISTEMAS.get(base, base)}"
    return f"usando {nome}" if nome else "trabalhando"


def acoes_do_turno(mensagens: list, corte: int, nomes_agentes: dict[str, str] | None = None,
                   limite: int = 6) -> list[dict]:
    """As ferramentas chamadas depois do `corte`, na ordem, com o estado.

    Cada ação: `{id, rotulo, ferramenta, inicio_ms, fim_ms, erro}`. `fim_ms`
    nulo é ação em andamento. Devolve só as últimas `limite`.
    """
    def seq(m: dict) -> int:
        return int((m.get("__openclaw") or {}).get("seq") or 0)

    acoes: dict[str, dict] = {}
    for m in mensagens:
        if seq(m) <= corte:
            continue
        if m.get("role") == "assistant" and isinstance(m.get("content"), list):
            for b in m["content"]:
                if not isinstance(b, dict) or b.get("type") != "toolCall" or not b.get("id"):
                    continue
                nome = _nome_real(b)
                acoes[str(b["id"])] = {
                    "id": str(b["id"]),
                    "ferramenta": nome,
                    "rotulo": rotulo(nome, _args(b), nomes_agentes),
                    "inicio_ms": m.get("timestamp"),
                    "fim_ms": None,
                    "erro": False,
                }
        elif m.get("role") == "toolResult" and (a := acoes.get(str(m.get("toolCallId") or ""))):
            a["fim_ms"] = m.get("timestamp")
            a["erro"] = bool(m.get("isError"))
    return list(acoes.values())[-limite:]
