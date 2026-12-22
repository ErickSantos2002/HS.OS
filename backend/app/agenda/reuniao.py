"""Reunião no Outlook: a conta do horário livre e a leitura do livre/ocupado.

⚠️ Do colega só entra "ocupado de tal a tal hora": título e local da agenda dele,
que o Graph pode devolver, são descartados aqui e nunca chegam ao agente.
"""
from __future__ import annotations

from datetime import datetime, time, timedelta

from app.agenda.outlook import _LIVRES, instante
from app.agenda.regras import FUSO

ABRE, FECHA = time(8), time(18)
PASSO = timedelta(minutes=30)
Faixa = tuple[datetime, datetime]


def ocupacao(blocos: list[dict], emails: list[str]) -> tuple[list[Faixa], list[str]]:
    """`(faixas ocupadas, quem não deu para ler)`. Sem leitura não é livre."""
    por_email = {str(b.get("scheduleId") or "").lower(): b for b in blocos}
    faixas, sem = [], []
    for e in emails:
        b = por_email.get(e.lower())
        if not b or b.get("error"):
            sem.append(e)
            continue
        faixas += [(instante(i["start"]), instante(i["end"])) for i in b.get("scheduleItems") or []
                   if i.get("status") not in _LIVRES]
    return faixas, sem


def _para_cima(d: datetime) -> datetime:
    base = d.replace(minute=0, second=0, microsecond=0)
    while base < d:
        base += PASSO
    return base


def horarios_livres(ocupados: list[Faixa], de: datetime, ate: datetime, duracao: timedelta) -> list[Faixa]:
    """Faixas em que TODOS estão livres, em dia útil, no expediente (8h–18h)."""
    livres, dia = [], de.date()
    while dia <= ate.date():
        inicio = max(_para_cima(de), datetime.combine(dia, ABRE, tzinfo=FUSO))
        fim = min(ate, datetime.combine(dia, FECHA, tzinfo=FUSO))
        if dia.weekday() < 5:
            for a, b in sorted(ocupados):
                if b <= inicio or a >= fim:
                    continue
                if a - inicio >= duracao:
                    livres.append((inicio, a))
                inicio = max(inicio, b)
            if fim - inicio >= duracao:
                livres.append((inicio, fim))
        dia += timedelta(days=1)
    return livres
