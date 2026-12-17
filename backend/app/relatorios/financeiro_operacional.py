"""Fila de cobrança, pagos no banco e lançar no Tiny — o texto que a ferramenta
`inadimplencia` devolve nos modos `fila`, `pagos_no_banco` e `lancar_no_tiny`
(spec `docs/superpowers/specs/2026-12-17-midas-open-finance-design.md`).

São as listas da tela do Financeiro no DataCore, lidas pelas mesmas rotas: o
número que chega ao setor bate com o que ele vê lá. O texto é montado aqui,
com os números da rota — o modelo não soma nem completa lista.

⚠️ **A descrição do extrato não entra.** É texto livre do banco ("PIX ENVIADO
…"), fora do nosso controle, e o que vai ao setor passa pela guarda de
conteúdo de `varredura/financeiro_setor.py`: uma palavra barrada ali calaria o
aviso do dia inteiro. Contraparte, valor, dias e categoria bastam para lançar.

Puro (sem rede): testado em `tests/test_financeiro_operacional.py`.
"""
from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.relatorios.inadimplencia import brl

RODAPE_OPERACIONAL = "Números do DataCoreHS, posição de agora — não recalcule nem complete a lista."
MAX_ITENS = 20
_SP = ZoneInfo("America/Sao_Paulo")


def _dt(v) -> datetime | None:
    if not v:
        return None
    d = v if isinstance(v, datetime) else datetime.fromisoformat(str(v))
    return d.astimezone(_SP) if d.tzinfo else d


def _dia(v) -> str:
    if not v:
        return "?"
    d = v if isinstance(v, date) else date.fromisoformat(str(v)[:10])
    return f"{d:%d/%m}"


def _quando(v) -> str:
    d = _dt(v)
    return f"{d:%d/%m %H:%M}" if d else "nunca"


def _aviso_bancos(parados: list[dict]) -> list[str]:
    if not parados:
        return []
    nomes = "; ".join(f"{b.get('banco')} sem atualização desde {_quando(b.get('atualizado_em'))}"
                      for b in parados)
    return [f"⚠️ Banco parado na leitura ({nomes}) — a lista abaixo pode estar incompleta; "
            "não a chame de completa.", ""]


def _resto(itens: list[dict]) -> list[str]:
    if len(itens) <= MAX_ITENS:
        return []
    resto = itens[MAX_ITENS:]
    return [f"- … e mais {len(resto)} ({brl(sum(float(i.get('valor') or 0) for i in resto))})"]


def _maiores(itens: list[dict]) -> list[dict]:
    return sorted(itens, key=lambda i: float(i.get("valor") or 0), reverse=True)


# ── Fila de cobrança do dia ──────────────────────────────────────────────────

def texto_da_fila(r: dict) -> str:
    itens = r.get("itens") or []
    total = int(r.get("total_candidatos") or 0)
    if not itens:
        return f"Fila de cobrança de {_dia(r.get('dia'))}: ninguém na fila hoje.\n\n{RODAPE_OPERACIONAL}"
    linhas = [f"Fila de cobrança de {_dia(r.get('dia'))}: {len(itens)} de {total} "
              "empresas que cairiam na fila (as mais urgentes primeiro).", ""]
    for i in itens:
        grupo = (f" — o grupo tem {i['cnpjs_no_grupo']} CNPJs devendo"
                 if int(i.get("cnpjs_no_grupo") or 1) > 1 else "")
        contato = " · ".join(x for x in (i.get("fone"), i.get("email")) if x) or "sem contato cadastrado"
        expl = (i.get("explicacao") or "").strip()
        if expl and expl[-1] not in ".!?":
            expl += "."
        linhas.append(f"- {i.get('nome')} ({i.get('documento') or 'sem documento'}){grupo}: "
                      f"{expl} Vencido {brl(i.get('valor_vencido'))}, "
                      f"{i.get('titulos')} título(s). Contato: {contato}.")
    if all(i.get("motivo") == "sem_contato" for i in itens):
        linhas += ["", "Só há empresas \"sem contato\" na fila: ninguém está registrando contato "
                   "no ciclo de cobrança do DataCore."]
    return "\n".join(linhas + ["", RODAPE_OPERACIONAL])


# ── Pagos no banco, falta baixar no Tiny ─────────────────────────────────────

def texto_pagos_no_banco(r: dict) -> str:
    conc = r.get("conciliacao") or {}
    linhas = _aviso_bancos(conc.get("bancos_parados") or [])
    titulos = r.get("titulos") or []
    lido = f"a lista reflete o Tiny de {_quando(r.get('tiny_lido_em'))}"
    if not titulos:
        if linhas:
            linhas.append(f"Nenhum título na lista, mas ela pode estar incompleta ({lido}).")
        else:
            linhas.append(f"Nada para baixar no Tiny: nenhum título pago no banco segue aberto ({lido}).")
        return "\n".join(linhas + ["", RODAPE_OPERACIONAL])
    linhas.append(f"Pagos no banco e ainda abertos no Tiny: {int(r.get('quantidade') or 0)} títulos, "
                  f"{brl(r.get('valor'))} — dar baixa ({lido}).")
    for t in _maiores(titulos)[:MAX_ITENS]:
        fora = f" Fora da baixa automática: {t['fora_da_baixa_automatica']}." \
            if t.get("fora_da_baixa_automatica") else ""
        linhas.append(f"- {t.get('cliente')}: {brl(t.get('valor'))}, venceu {_dia(t.get('vencimento'))}, "
                      f"pago em {_dia(t.get('pago_em'))} ({t.get('banco') or 'banco ?'})."
                      f"{' Nota ' + str(t['nota']) + '.' if t.get('nota') else ''}{fora}")
    linhas += _resto(_maiores(titulos))
    return "\n".join(linhas + ["", RODAPE_OPERACIONAL])


# ── Saiu do banco, falta lançar no Tiny ──────────────────────────────────────

def _categoria(s: dict) -> str:
    if not s.get("categoria_sugerida"):
        return "sem sugestão de categoria (a contraparte não tem histórico no Tiny)"
    peso = s.get("categoria_sugerida_peso")
    return (f"{s['categoria_sugerida']} ({peso:.0f}% das contas dela)" if peso is not None
            else s["categoria_sugerida"])


def texto_lancar_no_tiny(r: dict) -> str:
    linhas = _aviso_bancos(r.get("bancos_parados") or [])
    lancar = r.get("lancar") or []
    talvez = r.get("talvez_lancadas") or []
    conc = _quando(r.get("conciliacao_rodada_em"))
    if not lancar and not talvez:
        if linhas:
            linhas.append(f"Nenhuma saída na lista, mas ela pode estar incompleta (conciliação de {conc}).")
        else:
            linhas.append(f"Nada para lançar no Tiny (conciliação de {conc}).")
        return "\n".join(linhas + ["", RODAPE_OPERACIONAL])
    totais = ", ".join(f"{t['prioridade']}: {t['quantidade']} ({brl(t['valor'])})"
                       for t in r.get("totais") or [])
    linhas.append(f"Saíram do banco e não têm conta no Tiny — lançar (conciliação de {conc}). "
                  f"Totais por prioridade: {totais or 'nenhum'}.")
    for s in _maiores(lancar)[:MAX_ITENS]:
        linhas.append(f"- {s.get('contraparte') or 'contraparte não identificada'}: {brl(s.get('valor'))}, "
                      f"saiu em {_dia(s.get('data'))} ({s.get('dias_parado')} dias parado, "
                      f"{s.get('banco') or 'banco ?'}, {s.get('natureza')}). Onde lançar: {_categoria(s)}.")
    linhas += _resto(_maiores(lancar))
    if talvez:
        linhas += ["", "Talvez já lançadas — conferir antes de lançar de novo:"]
        for s in _maiores(talvez)[:MAX_ITENS]:
            tp = s.get("titulo_provavel") or {}
            linhas.append(f"- {s.get('contraparte') or 'contraparte não identificada'}: {brl(s.get('valor'))} "
                          f"em {_dia(s.get('data'))} — conferir a conta {tp.get('id')} "
                          f"({brl(tp.get('valor'))}, vence {_dia(tp.get('vencimento'))}).")
        linhas += _resto(_maiores(talvez))
    return "\n".join(linhas + ["", RODAPE_OPERACIONAL])
