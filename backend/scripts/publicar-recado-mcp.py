"""Publica no gateway as entradas `hsos-recado-<agente>` (spec 2026-12-08-recado-pelo-guardi).

    cd backend
    PYTHONPATH=. .venv/bin/python scripts/publicar-recado-mcp.py            # ensaio
    PYTHONPATH=. .venv/bin/python scripts/publicar-recado-mcp.py --aplicar  # gateway

Uma entrada por agente de `AGENTES_COM_RECADO` que exista no gateway, com o HMAC
de `"recado:" + id` na URL e só `preparar_recado` no filtro. O MESMO patch
recalcula o `tools` de TODOS os agentes — sem isso, todo agente com
`bundle-mcp` (os Guardis) passaria a enxergar o recado dos especialistas:
Guardi → `tools_do_bot` com as flags dele; os outros → `escopo_mcp_do_agente`,
que põe o próprio recado no `alsoAllow` e nega o dos outros.

⚠️ A URL aponta para o backend de PRODUÇÃO (copiada do `hsos-relatorios`):
aplicar antes do deploy publica uma ferramenta que responde 404. E o plugin do
crachá precisa carimbar `hsos-recado-*` — sem crachá a ferramenta recusa sempre.
É ESCRITA NO GATEWAY: mostrar o ensaio ao Erick antes.
"""
import argparse
import asyncio
import json
import sys

from dotenv import load_dotenv

load_dotenv()

from app.bots_pessoais import SKILLS_DO_BOT, bot_esta_fechado, tools_do_bot  # noqa: E402
from app.escopo_mcp import nega  # noqa: E402
from app.gateway import agentes_config  # noqa: E402
from app.recados import AGENTES_COM_RECADO  # noqa: E402
from app.routers.integracoes import escopo_mcp_do_agente  # noqa: E402
from app.routers.mcp_recado import FERRAMENTA, assinatura_recado  # noqa: E402

PREFIXO = "hsos-recado-"


def _cabecalhos(modelo: dict, token: str) -> dict:
    """Nomes do modelo, valor do GUARDRAILS_API_TOKEN — o `config.get` devolve
    os cabeçalhos redigidos e o `config.patch` recusa o sentinela."""
    nomes = list((modelo.get("headers") or {}).keys()) or ["Authorization"]
    return {n: (f"Bearer {token}" if n.lower() == "authorization" else token) for n in nomes}


def montar_patch(conf: dict, segredo: str, token: str, bots: set[str], com_email: set[str],
                 com_internet: set[str] = frozenset()) -> tuple[dict, dict]:
    servidores = (conf.get("mcp") or {}).get("servers") or {}
    modelo = servidores.get("hsos-relatorios")
    if not modelo:
        raise ValueError("não achei hsos-relatorios em mcp.servers para copiar URL e cabeçalhos")
    if not token:
        raise ValueError("falta GUARDRAILS_API_TOKEN")
    if not segredo:
        raise ValueError("falta ANEXOS_MCP_SEGREDO — sem ele toda chamada dá 404")
    base = modelo["url"].rsplit("/mcp/", 1)[0]
    agentes = agentes_config.agentes(conf)
    existentes = {str(a.get("id")) for a in agentes}
    novos = {}
    for aid in AGENTES_COM_RECADO:
        if aid not in existentes:
            continue
        e = {k: v for k, v in modelo.items() if k not in ("url", "toolFilter", "headers")}
        e["headers"] = _cabecalhos(modelo, token)
        e["url"] = f"{base}/mcp/recado/{aid}/{assinatura_recado(segredo, aid)}"
        e["toolFilter"] = {"include": [FERRAMENTA]}
        novos[f"{PREFIXO}{aid}"] = e
    depois = {**servidores, **novos}
    for a in agentes:
        aid = str(a.get("id"))
        if aid in bots:
            a["tools"] = tools_do_bot(depois, aid, email=aid in com_email, internet=aid in com_internet)
            a["skills"] = list(SKILLS_DO_BOT)
        else:
            a["tools"] = escopo_mcp_do_agente(aid, a.get("tools") or {}, depois)
    return {"mcp": {"servers": novos}, "agents": agentes_config.patch_da_lista(conf, agentes)["agents"]}, novos


def conferir(parsed: dict, novos: dict, bots: set[str], com_email: set[str],
             com_internet: set[str] = frozenset()) -> bool:
    """Na config RELIDA: entradas com a URL certa; dono com a própria no
    `alsoAllow`; todo agente nega as dos outros; Guardi segue fechado."""
    s = (parsed.get("mcp") or {}).get("servers") or {}
    if not all(n in s and s[n].get("url") == e["url"] for n, e in novos.items()):
        return False
    for a in agentes_config.agentes(parsed):
        aid, t = str(a.get("id")), a.get("tools") or {}
        if aid in bots and not bot_esta_fechado(t, s, aid, aid in com_email, aid in com_internet):
            return False
        deny, allow = set(t.get("deny") or []), set(t.get("alsoAllow") or [])
        for n in s:
            if not n.startswith(PREFIXO):
                continue
            if n == f"{PREFIXO}{aid}":
                if f"mcp__{n}__{FERRAMENTA}" not in allow or nega(deny, f"{n}__{FERRAMENTA}"):
                    return False
            elif not nega(deny, f"{n}__{FERRAMENTA}"):
                return False
    return True


def _mascarar(novos: dict) -> dict:
    return {n: {**e, "url": e["url"].rsplit("/", 1)[0] + "/<assinatura>",
                "headers": "<GUARDRAILS_API_TOKEN>"} for n, e in novos.items()}


async def main() -> int:
    import os

    from app.database import close_db, get_pool, init_db, sessao
    from app.gateway.patch import aplicar_patch, config_do_gateway
    from app.integracoes import ler_segredo

    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()
    await init_db()
    if get_pool() is None:
        print("Não conectei no banco.")
        return 1
    try:
        async with sessao(role="service_role") as conn:
            linhas = await conn.fetch("SELECT agent_id, email_ligado, sistemas_ligados "
                                      "  FROM public.agent_profiles WHERE dono_id IS NOT NULL")
        bots = {l["agent_id"] for l in linhas}
        com_email = {l["agent_id"] for l in linhas if l["email_ligado"]}
        com_internet = {l["agent_id"] for l in linhas if "internet" in (l["sistemas_ligados"] or [])}
        conf, base_hash = await config_do_gateway()
        segredo = await ler_segredo("ANEXOS_MCP_SEGREDO") or os.environ.get("ANEXOS_MCP_SEGREDO", "")
        token = await ler_segredo("GUARDRAILS_API_TOKEN") or os.environ.get("GUARDRAILS_API_TOKEN", "")
        try:
            patch, novos = montar_patch(conf, segredo, token, bots, com_email, com_internet)
        except ValueError as e:
            print("❌", e)
            return 1
        print("Entradas:", json.dumps(_mascarar(novos), ensure_ascii=False, indent=1))
        ag = patch["agents"]
        if "entries" in ag:
            mudam = {aid: sorted((v or {}).keys()) for aid, v in ag["entries"].items()}
            print(f"agents.entries: {len(mudam)} agentes mudam")
            for aid, chaves in sorted(mudam.items()):
                print(f"  {aid:16} {', '.join(chaves) or '(removido)'}")
        else:
            print(f"agents.list reescrito: {len(ag['list'])} agentes")
        if not a.aplicar:
            print("(ensaio — nada foi escrito)")
            return 0
        await aplicar_patch(patch, base_hash,
                            conferir=lambda c: conferir(c, novos, bots, com_email, com_internet))
        print("✅ aplicado e conferido na releitura")
        return 0
    finally:
        await close_db()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
