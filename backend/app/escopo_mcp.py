"""O `deny` de MCP dos agentes: os dois formatos e como o gateway os compara.

Nome a nome (`servidor__ferramenta`) ou por servidor (`servidor__*`). O segundo
existe porque o gateway copia a config inteira a cada resposta, e o nome a nome
era 1,9 dos 2,5 MB dela (22/12/2026 — `docs/claude/gateway-operacao.md`).

⚠️ **Por servidor é o padrão; quem já está nome a nome continua.** Os 28 agentes
foram migrados em 22/12/2026. O nome a nome só sobra em quem o
`scripts/deny-por-servidor.py --voltar` devolveu, e nenhum recálculo desfaz isso.
"""
import re

_CURINGA = "__*"


def por_servidor(deny) -> bool:
    """Este `deny` já está no formato por servidor?"""
    return any(str(d).endswith(_CURINGA) for d in deny or [])


def usa_curto(deny) -> bool:
    """O formato do próximo recálculo: por servidor, salvo se este `deny` já
    nega MCP nome a nome."""
    return por_servidor(deny) or not any("__" in str(d) for d in deny or [])


def nega(deny, ferramenta: str) -> bool:
    """O `deny` alcança a ferramenta? Mesma regra do gateway (`compileGlobPattern`,
    2026.10.34): igualdade, ou `*` numa expressão ancorada nas duas pontas."""
    return any(
        d == ferramenta if "*" not in d
        else re.fullmatch(".*".join(map(re.escape, d.split("*"))), ferramenta) is not None
        for d in map(str, deny or []))


def ferramentas_do_servidor(cfg: dict | None) -> list[str]:
    """O `toolFilter.include`; sem filtro, `query` (os bancos)."""
    return (((cfg or {}).get("toolFilter") or {}).get("include")) or ["query"]


def ferramentas_declaradas(servidores: dict | None, menos: tuple[str, ...] = ()) -> set[str]:
    """`servidor__ferramenta` de tudo que está em `mcp.servers`."""
    return {f"{s}__{f}" for s, c in (servidores or {}).items() if s not in menos
            for f in ferramentas_do_servidor(c)}


def deny_dos_servidores(servidores: dict, meus: set[str], curto: bool,
                        menos: tuple[str, ...] = ()) -> list[str]:
    """Nega tudo o que não está em `meus`.

    ⚠️ No formato curto, servidor de que o agente tem ALGO continua nome a nome:
    `deny` ganha de `alsoAllow`, e o curinga levaria a ferramenta própria junto.
    O teste é pelo começo do nome, e não pelo `include`, para valer também com
    ferramenta fora do filtro e com servidor de nome que estende o outro (`a__b`).
    """
    saida: set[str] = set()
    for s, c in servidores.items():
        if s in menos:
            continue
        if curto and not any(m.startswith(f"{s}__") for m in meus):
            saida.add(s + _CURINGA)
        else:
            saida |= {f"{s}__{f}" for f in ferramentas_do_servidor(c)} - meus
    return sorted(saida)
