"""Organograma da empresa montado sozinho (item 4.5 do cartão 2880, 08/12/2026).

O DN.OS desenha o organograma a partir de Times, com topo, função e "responde
a" cadastrados à mão. Aqui `teams` tem zero linhas — e não tem pessoa, só
agente. O que a HS já mantém em dia é o **departamento** de cada pessoa
(`profiles.departamento`, todas as ativas preenchidas) e o dono de cada
Guardi (`agent_profiles.dono_id`). Então o organograma sai disso, sem
cadastro novo, e muda sozinho quando alguém entra, sai ou troca de setor:

- em cima, a Diretoria;
- embaixo, uma coluna por departamento (o maior primeiro);
- cada pessoa com o seu Guardi ao lado;
- os especialistas (agente sem dono) numa coluna própria, no fim.
"""

from __future__ import annotations

TOPO = "DIRETORIA"
ESPECIALISTAS = "Especialistas IA"


def _depto(bruto: str | None) -> str:
    d = (bruto or "").strip().upper()
    return d or "SEM DEPARTAMENTO"


def montar(pessoas: list[dict], agentes: list[dict]) -> dict:
    """`pessoas`: id, nome, cargo, foto, departamento. `agentes`: id, nome,
    foto, dono_id, especialidade. Devolve topo, colunas e as contagens."""
    guardi_de: dict[str, dict] = {}
    especialistas: list[dict] = []
    for a in agentes:
        cartao = {"id": a["id"], "nome": (a["nome"] or a["id"]).strip(), "foto": a.get("foto")}
        if a.get("dono_id"):
            guardi_de.setdefault(a["dono_id"], cartao)
        else:
            especialistas.append({**cartao, "funcao": a.get("especialidade") or None})

    grupos: dict[str, list[dict]] = {}
    for p in pessoas:
        grupos.setdefault(_depto(p.get("departamento")), []).append({
            "id": p["id"], "nome": (p["nome"] or "").strip(), "cargo": p.get("cargo") or None,
            "foto": p.get("foto"), "guardi": guardi_de.get(p["id"]),
        })
    for lista in grupos.values():
        lista.sort(key=lambda c: c["nome"].casefold())

    topo = grupos.pop(TOPO, [])
    colunas = [{"nome": n, "pessoas": ps}
               for n, ps in sorted(grupos.items(), key=lambda kv: (-len(kv[1]), kv[0]))]
    especialistas.sort(key=lambda c: c["nome"].casefold())
    com_guardi = sum(1 for p in pessoas if p["id"] in guardi_de)
    return {
        "topo": topo,
        "colunas": colunas,
        "especialistas": especialistas,
        "humanos": len(pessoas),
        "agentes": com_guardi + len(especialistas),
    }
