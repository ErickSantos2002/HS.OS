"""O time da Health & Safety, no `USER.md` de todo agente (05/11/2026).

⚠️ Origem: o `erick-bot` não sabia quem era o Gustavo (coordenador da
Qualidade) e, sem saber, INVENTOU acesso ("consigo ver na tabela de perfis").
Fato organizacional que o agente precisa saber tem que estar escrito — senão
ele deduz, com a mesma confiança de um dado.

Bloco GERADO do cadastro (`profiles` + `agent_profiles`), entre marcadores —
mesmo padrão do `hsos:empresa`. No `USER.md` porque o `AGENTS.md` da `nina`
vive no teto e os `USER.md` têm folga.
"""
from __future__ import annotations

import logging

from app.bots_pessoais import _linha

logger = logging.getLogger(__name__)

MARCA_INICIO = "<!-- hsos:time:inicio -->"
MARCA_FIM = "<!-- hsos:time:fim -->"


def montar_bloco(pessoas: list[dict], especialistas: list[dict], bots: list[dict]) -> str:
    linhas = [MARCA_INICIO, "## O time da Health & Safety (atualizado automaticamente)", "",
              "Conhecer alguém daqui **não** me dá acesso à agenda, ao e-mail ou aos dados dessa "
              "pessoa — só sei quem é, o que faz e como contatar.", "", "### Pessoas"]
    for p in sorted(pessoas, key=lambda p: ((p.get("departamento") or "~"), p.get("full_name") or "")):
        partes = [_linha(p.get("full_name"))]
        papel = ", ".join(x for x in (_linha(p.get("cargo")), _linha(p.get("departamento"))) if x)
        if papel:
            partes.append(papel)
        if p.get("email"):
            partes.append(_linha(p["email"]))
        linhas.append("- " + " — ".join(partes))
    if especialistas:
        linhas += ["", "### Agentes especialistas (atendem o Nicholson)"]
        for e in especialistas:
            linhas.append(f"- {_linha(e.get('name'))} (`{e['agent_id']}`) — {_linha(e.get('specialty'))}")
    if bots:
        linhas += ["", "### Guardis — assistentes pessoais (cada um trabalha para uma pessoa)"]
        for b in sorted(bots, key=lambda b: b.get("dono") or ""):
            linhas.append(f"- {_linha(b.get('name'))} (`{b['agent_id']}`) — de {_linha(b.get('dono'))}")
    linhas.append(MARCA_FIM)
    return "\n".join(linhas) + "\n"


def com_bloco(atual: str, bloco: str) -> str:
    i, f = atual.find(MARCA_INICIO), atual.find(MARCA_FIM)
    if i != -1 and f > i:
        return atual[:i] + bloco.rstrip("\n") + atual[f + len(MARCA_FIM):]
    return atual.rstrip() + "\n\n" + bloco


def sem_bloco(atual: str) -> str:
    """O texto sem o bloco do time (e sem a linha em branco que sobraria)."""
    i, f = atual.find(MARCA_INICIO), atual.find(MARCA_FIM)
    if i == -1 or f < i:
        return atual
    antes, depois = atual[:i].rstrip(), atual[f + len(MARCA_FIM):].strip()
    return antes + ("\n\n" + depois if depois else "") + "\n"


async def carregar(conn) -> tuple[list, list, list]:
    from app.agentes.dnos import CATALOGO  # tardio: `dnos` usa as marcas daqui
    pessoas = await conn.fetch(
        "SELECT p.full_name, p.cargo, p.departamento, p.email FROM public.profiles p "
        "  JOIN auth.users u ON u.id = p.id "
        " WHERE u.is_active AND p.email ILIKE '%@healthsafetytech.com' AND p.email NOT ILIKE 'teste%'")
    especialistas = await conn.fetch(
        "SELECT agent_id, name, specialty FROM public.agent_profiles "
        # Os do DN.OS ficam fora: seriam dez linhas a mais em todo turno de todo agente.
        " WHERE dono_id IS NULL AND status IS DISTINCT FROM 'inactive' "
        "   AND agent_id <> ALL($1::text[]) ORDER BY sort_order, name", list(CATALOGO))
    bots = await conn.fetch(
        "SELECT a.agent_id, a.name, p.full_name AS dono FROM public.agent_profiles a "
        "  JOIN public.profiles p ON p.id = a.dono_id ORDER BY p.full_name")
    return [dict(x) for x in pessoas], [dict(x) for x in especialistas], [dict(x) for x in bots]


async def atualizar(agentes: list[str], aplicar: bool = True) -> dict[str, str]:
    """Regrava o bloco em cada agente. Confere o teto e relê.

    ⚠️ **Na 2026.10.34 o bloco muda de casa: do `USER.md` para o `AGENTS.md`.**
    O `USER.md` ganhou teto fixo de 4.000 caracteres e o bloco sozinho tem
    ~4.200 — continuar nele cortaria o time inteiro, calado. Na mesma passada o
    bloco sai do `USER.md`, senão ficaria duplicado (e cortado) lá.
    Na 2026.7.1 nada muda: segue no `USER.md`.
    """
    from app.database import sessao
    from app.gateway import config as cfg
    from app.gateway.client import (excede_o_teto, obter_cliente, teto_do_agente,
                                    teto_do_arquivo, tools_aposentado)
    async with sessao(role="service_role") as conn:
        bloco = montar_bloco(*await carregar(conn))
    c = await cfg.carregar()
    cli = obter_cliente(c.url, c.token)
    out = {}
    for aid in agentes:
        aposentado = await tools_aposentado(cli, aid)
        casa = "AGENTS.md" if aposentado else "USER.md"
        r = await cli.chamar("agents.files.get", {"agentId": aid, "name": casa})
        atual = ((r.get("file") or {}).get("content")) or ""
        novo = com_bloco(atual, bloco)
        teto = teto_do_arquivo(casa, await teto_do_agente(cli, aid), aposentado)
        # O USER.md velho, sem o bloco — só existe o que tirar na versão nova.
        user_atual = user_novo = None
        if aposentado:
            u = await cli.chamar("agents.files.get", {"agentId": aid, "name": "USER.md"})
            user_atual = ((u.get("file") or {}).get("content")) or ""
            user_novo = sem_bloco(user_atual)
        if excede_o_teto(novo, teto):
            out[aid] = f"NÃO: passaria do teto do {casa} ({len(novo)} > {teto})"
        elif novo == atual and user_novo == user_atual:
            out[aid] = "já igual"
        elif not aplicar:
            out[aid] = f"mudaria o {casa} ({len(atual)} → {len(novo)})" + (
                f" e o USER.md ({len(user_atual)} → {len(user_novo)})" if user_novo != user_atual else "")
        else:
            await cli.chamar("agents.files.set", {"agentId": aid, "name": casa, "content": novo})
            v = await cli.chamar("agents.files.get", {"agentId": aid, "name": casa})
            ok = ((v.get("file") or {}).get("content")) == novo
            if ok and user_novo != user_atual:
                await cli.chamar("agents.files.set", {"agentId": aid, "name": "USER.md", "content": user_novo})
            out[aid] = "regravado" if ok else "FALHOU na releitura"
    return out


async def agentes_com_bloco() -> list[str]:
    """Quem já recebeu o bloco — para renomear um bot atualizar todos eles."""
    from app.gateway import config as cfg
    from app.gateway.client import obter_cliente
    c = await cfg.carregar()
    cli = obter_cliente(c.url, c.token)
    lista = (await cli.chamar("agents.list", {})).get("agents") or []
    com = []
    for a in lista:
        for nome in ("USER.md", "AGENTS.md"):  # o bloco muda de casa na 2026.10.34
            r = await cli.chamar("agents.files.get", {"agentId": a["id"], "name": nome})
            if MARCA_INICIO in (((r.get("file") or {}).get("content")) or ""):
                com.append(a["id"])
                break
    return com
