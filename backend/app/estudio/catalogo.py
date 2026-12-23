"""O catálogo do motor em tamanho que cabe na resposta.

O motor devolve ~110 mil caracteres (e ~100 mil com o código das cenas), e o
gateway corta resposta de ferramenta em 64 mil, no meio e sem erro (medido em
23/12/2026 na 2026.10.34). O corte levava justamente os efeitos. Aqui o pedido
sem `busca` vira um índice, e `busca` com ids traz os campos só do que foi pedido.
"""
from __future__ import annotations


def _listas(resposta: dict) -> dict[str, list]:
    listas = {k: v for k, v in resposta.items() if isinstance(v, list)}
    cenas = resposta.get("cenas_animadas")
    if isinstance(cenas, dict):
        listas["cenas_animadas"] = cenas.get("modelos") or []
    return listas


def _curto(item: dict) -> dict:
    fala = "quando" if item.get("quando") else "descricao"
    return {k: item[k] for k in ("id", "nome", fala) if item.get(k)}


def aparar(pedido: dict, resposta: dict) -> dict:
    receita = pedido.get("receita")
    if receita == "animacoes" or pedido.get("animacao"):
        return resposta
    listas = _listas(resposta)
    ids = [i.strip() for i in str(pedido.get("busca") or "").split(",") if i.strip()]
    if not ids:
        return {"ok": True, **{k: [_curto(i) for i in v if isinstance(i, dict)] for k, v in listas.items()},
                "como_usar": resposta.get("como_usar"),
                "para_ver_os_campos": "repita com busca: ids separados por vírgula (até 8); com receita \"motion\", "
                                      "a cena vem com o código"}
    itens: dict[str, dict] = {}
    for v in listas.values():
        for i in v:
            if isinstance(i, dict) and i.get("id") in ids[:8]:
                # o mesmo id pode existir como efeito e como cena: fica um só objeto, com os campos dos dois
                itens.setdefault(i["id"], {}).update(i)
    saida = {"ok": True, "itens": itens, "nao_achei": [i for i in ids if i not in itens]}
    if receita == "motion":
        saida["como_funciona"] = (resposta.get("cenas_animadas") or {}).get("como_funciona")
    else:
        for i in itens.values():
            i.pop("codigo", None)
    return saida
