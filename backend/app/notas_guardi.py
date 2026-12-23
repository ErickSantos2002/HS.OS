"""Nota de produto criada e emitida pelo Guardi, em dois cartões (#2793).

Spec `docs/superpowers/specs/2026-12-23-emitir-nota-pelo-guardi-design.md`. Aqui não há
regra de nota: quem conhece natureza, observação, chave de acesso e Tiny é o DataCore
(`/notas_guardi`). Daqui saem as duas ferramentas, os cartões e a tradução do resultado.
"""
from __future__ import annotations

import uuid

from app.config import settings
from app.sistemas import datacore
from app.sistemas.taskhs import ErroSistema

FERRAMENTAS = ("datacore_nota_preparar", "datacore_nota_situacao")
CAMPOS = ("tipo", "cliente_id", "itens", "series", "natureza", "remessa_chave", "remessa_emissao", "frete",
          "forma_pagamento", "prazos", "vendedor", "solicitante", "pedido_cliente", "pc", "comercial",
          "complemento")
# O DataCore ainda espera o Tiny, e emitir espera a SEFAZ (até 90 s lá).
ESPERA_CRIAR, ESPERA_EMITIR = 75, 150


def ligado(bot: str) -> bool:
    return bot in {b.strip() for b in settings.NOTAS_GUARDI_BOTS.split(",") if b.strip()}


def visiveis(ferramentas: list[dict], bot: str) -> list[dict]:
    """Desligado, o Guardi nem sabe que a ferramenta existe: não promete o que não faz."""
    return ferramentas if ligado(bot) else [f for f in ferramentas if f["name"] not in FERRAMENTAS]


def _uma_linha(texto, teto: int = 90) -> str:
    return " ".join(str(texto or "").split())[:teto]


def reais(valor) -> str:
    return "R$ " + f"{float(valor or 0):,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


async def previa(email: str, bot: str, dono: str, args: dict) -> tuple[dict, str, list[str]]:
    """`(payload, resumo, avisos)` do cartão de criar. Não cria nada no Tiny."""
    nota = {k: args[k] for k in CAMPOS if args.get(k) not in (None, "", [])}
    r = await datacore.chamar_nota(email, bot, "POST", "/notas_guardi/previa", json=nota, dono=dono)
    visto, avisos = r["resumo"], list(r.get("avisos") or [])
    # O que a pessoa viu fica preso no payload: preço do cadastro e natureza sugerida não
    # podem mudar entre o cartão e o clique.
    presa = {**nota, "natureza": visto["natureza"],
             "itens": [{**i, "valor_unitario": v["valor_unitario"]} for i, v in zip(nota["itens"], visto["itens"])]}
    resumo = f"Criar nota no Tiny: {_uma_linha(visto['cliente'])}, {reais(visto['total'])}"
    return {"pedido": str(uuid.uuid4()), "nota": presa, "_exibir": {"resumo": visto, "avisos": avisos}}, resumo, avisos


def pode_emitir(r: dict) -> bool:
    return bool(r["estado"] in ("pendente", "rejeitada") and r.get("nota") and r.get("impressao")
                and not r.get("impedimentos"))


async def cartao_de_emitir(conn, dono: str, bot: str, r: dict) -> None:
    from app import acoes
    vista = r["nota"]
    await acoes.criar_pendente(
        conn, dono, bot, "datacore", "datacore_nota_emitir",
        {"nota": r["id"], "impressao": r["impressao"], "_exibir": {"nota": vista, "avisos": r.get("avisos") or []}},
        f"Emitir a nota {_uma_linha(vista.get('numero'), 20)}: {_uma_linha(vista.get('cliente'))}, "
        f"{reais(vista.get('total'))}")


async def criar(email, bot, p, dono=None) -> str:
    from app import database
    r = await datacore.chamar_nota(email, bot, "POST", "/notas_guardi/", json={**p["nota"], "pedido": p["pedido"]},
                                   dono=dono, timeout=ESPERA_CRIAR)
    if r["estado"] not in ("pendente", "rejeitada", "emitida"):
        raise ErroSistema(502, r.get("erro") or "A nota não foi criada. Confira no Tiny antes de repetir.")
    numero = f"nº {r['nota']['numero']}" if r.get("nota") else "sem número lido"
    base = f"Nota {numero} criada no Tiny (controle {r['id']}). Ela ainda não foi emitida."
    if pode_emitir(r):
        async with database.sessao(role="service_role") as conn:
            await cartao_de_emitir(conn, dono, bot, r)
        return base + " Confira o cartão seguinte para emitir."
    motivo = " ".join(r.get("impedimentos") or ["Não consegui reler a nota: peça a situação dela ao Guardi."])
    return f"{base} {motivo}"


def texto_emitida(r: dict) -> str:
    vista = r.get("nota") or {}
    partes = [f"Nota {('nº ' + str(vista['numero'])) if vista.get('numero') else ''} emitida.".replace("  ", " ")]
    if vista.get("chave"):
        partes.append(f"Chave: {vista['chave']}.")
    partes.append(f"PDF: {r['link']}" if r.get("link") else "O PDF está no Tiny.")
    return " ".join(partes)


async def emitir(email, bot, p, dono=None) -> str:
    """⚠️ Leva só o controle e a impressão do que o cartão mostrou: se a nota mudou no
    Tiny depois disso, o DataCore recusa e nada vai à SEFAZ."""
    r = await datacore.chamar_nota(email, bot, "POST", f"/notas_guardi/{int(p['nota'])}/emitir",
                                   json={"impressao": p["impressao"]}, dono=dono, timeout=ESPERA_EMITIR)
    if r["estado"] != "emitida":
        raise ErroSistema(502, f"A nota não foi confirmada: {r.get('erro') or r['estado']}")
    return texto_emitida(r)


async def ler(email: str, bot: str, dono: str, controle: int) -> dict:
    return await datacore.chamar_nota(email, bot, "GET", f"/notas_guardi/{controle}", dono=dono, timeout=ESPERA_CRIAR)


def texto_da_situacao(r: dict) -> str:
    if r["estado"] == "emitida":
        return texto_emitida(r)
    vista = r.get("nota") or {}
    linhas = [f"Controle {r['id']}: {r['estado']}." + (f" Nota nº {vista['numero']}." if vista.get("numero") else ""),
              *([r["erro"]] if r.get("erro") else []), *(r.get("impedimentos") or []), *(r.get("avisos") or [])]
    return "\n".join(linhas)
