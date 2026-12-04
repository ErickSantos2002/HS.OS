"""Os agentes na config do gateway — `agents.list` (2026.7.1) ou `agents.entries` (2026.10.34).

⚠️ **A 2026.10.34 trocou o array por um mapa `agents.entries.<id>`, e recusa o
formato antigo na escrita** (`agents.list moved to keyed agents.entries`).
Levantado no ensaio do upgrade (04/12/2026). Na leitura a falha seria calada:
`get("list") or []` dá lista vazia e o agente simplesmente "não existe".

Todo código que lê ou escreve agente na config passa por aqui, e funciona nas
duas versões — o backend vai ao ar antes do gateway subir.

**A escrita** continua no jeito de sempre dos chamadores: ler a lista, mexer, e
pedir o patch da lista nova. No formato `list` o patch é a lista inteira (array
substitui array). No `entries`, objetos MESCLAM: o patch leva só o que mudou, e
o que foi tirado vai como `null` — sem isso, chave removida continuaria na
config. O gateway apaga com `null` (conferido no ensaio). Arrays vão inteiros;
encurtar um deles ainda exige `replacePaths`, que `aplicar_patch` já trata.
"""
from __future__ import annotations

import copy


def formato(cfg: dict) -> str:
    """`entries` (2026.10.34+) ou `list` (2026.7.1, e o padrão de config vazia)."""
    return "entries" if isinstance((cfg.get("agents") or {}).get("entries"), dict) else "list"


def agentes(cfg: dict) -> list[dict]:
    """Os agentes, sempre como lista de dicionários com `id` — cópias, editáveis."""
    bloco = cfg.get("agents") or {}
    if formato(cfg) == "entries":
        return [{"id": aid, **copy.deepcopy(v or {})} for aid, v in bloco["entries"].items()]
    return [copy.deepcopy(a) for a in bloco.get("list") or []]


def agente(cfg: dict, agent_id: str) -> dict | None:
    return next((a for a in agentes(cfg) if a.get("id") == agent_id), None)


def _diferenca(antes: dict, depois: dict) -> dict:
    """Merge patch (RFC 7396) que leva `antes` a `depois`."""
    out: dict = {}
    for k in antes.keys() - depois.keys():
        out[k] = None
    for k, v in depois.items():
        a = antes.get(k)
        if isinstance(v, dict) and isinstance(a, dict):
            sub = _diferenca(a, v)
            if sub:
                out[k] = sub
        elif v != a or k not in antes:
            out[k] = copy.deepcopy(v)
    return out


def patch_da_lista(cfg: dict, nova: list[dict]) -> dict:
    """O `config.patch` que leva os agentes de `cfg` à lista `nova`, no formato vivo."""
    if formato(cfg) == "list":
        return {"agents": {"list": nova}}
    antes = {a["id"]: {k: v for k, v in a.items() if k != "id"} for a in agentes(cfg)}
    depois = {a["id"]: {k: v for k, v in a.items() if k != "id"} for a in nova}
    entradas: dict = {}
    for aid in antes.keys() - depois.keys():
        entradas[aid] = None
    for aid, v in depois.items():
        if aid not in antes:
            entradas[aid] = copy.deepcopy(v)
        else:
            d = _diferenca(antes[aid], v)
            if d:
                entradas[aid] = d
    return {"agents": {"entries": entradas}}


def _mesclar(base, patch):
    """Aplica um merge patch (RFC 7396)."""
    if not isinstance(patch, dict):
        return copy.deepcopy(patch)
    out = copy.deepcopy(base) if isinstance(base, dict) else {}
    for k, v in patch.items():
        if v is None:
            out.pop(k, None)
        else:
            out[k] = _mesclar(out.get(k), v)
    return out


def agentes_do_patch(cfg: dict, patch: dict) -> list[dict]:
    """Os agentes como ficariam depois do patch — para o ensaio mostrar e conferir."""
    return agentes(_mesclar(cfg, patch) if formato(cfg) == "entries"
                   else {"agents": {"list": (patch.get("agents") or {}).get("list") or agentes(cfg)}})
