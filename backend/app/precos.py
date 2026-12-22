"""Quanto custa cada modelo, pela tabela pública do provedor.

Fonte: https://api-docs.deepseek.com/quick_start/pricing — conferida em
22/12/2026. **Preço novo se muda aqui**, com a data; o `cost` da config do
gateway não entra na conta (não sabe de horário de pico e envelhece calado).

O pico da DeepSeek é 01–04h e 06–10h UTC, de segunda a sexta: 22h–01h e 03h–07h
em Brasília. Feriado chinês é cobrado fora do pico e aqui conta como dia útil —
o erro é para cima e pequeno.
"""

from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal


@dataclass(frozen=True)
class Preco:
    """US$ por milhão de tokens, fora do pico."""
    entrada: Decimal
    cache: Decimal
    saida: Decimal
    pico: int = 2


_FLASH = Preco(Decimal("0.15"), Decimal("0.003"), Decimal("0.6"))
_PRO = Preco(Decimal("0.66"), Decimal("0.022"), Decimal("1.98"))

TABELA = {
    "deepseek-flash": _FLASH,
    # Nomes antigos: seguem aceitos e são atendidos (e cobrados) como Flash.
    "deepseek-chat": _FLASH,
    "deepseek-reasoner": _FLASH,
    "deepseek-v4-flash": _FLASH,
    "deepseek-v4-pro": _PRO,
}


def no_pico(quando: datetime) -> bool:
    q = quando.astimezone(timezone.utc)
    return q.weekday() < 5 and (1 <= q.hour < 4 or 6 <= q.hour < 10)


def custo_usd(modelo: str | None, quando: datetime,
              entrada_nova: int, cache: int, saida: int) -> Decimal | None:
    """`None` quando não há preço: a tela avisa, em vez de mostrar zero."""
    p = TABELA.get((modelo or "").rsplit("/", 1)[-1])
    if p is None:
        return None
    bruto = entrada_nova * p.entrada + cache * p.cache + saida * p.saida
    return round(bruto * (p.pico if no_pico(quando) else 1) / Decimal(1_000_000), 6)
