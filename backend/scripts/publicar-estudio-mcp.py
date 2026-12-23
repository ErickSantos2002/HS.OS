"""Publica no gateway o `hsos-estudio-cora` (#2801, docs/claude/estudio.md).

    cd backend
    PYTHONPATH=. python scripts/publicar-estudio-mcp.py            # ensaio
    PYTHONPATH=. python scripts/publicar-estudio-mcp.py --aplicar  # gateway

Vem ANTES de ligar a Cora (`dnos_ciclo.py` recusa ligar sem esta entrada) e
DEPOIS do deploy da API (a URL aponta para produção: antes, responde 404) e do
plugin do crachá que carimba `hsos-estudio-*`. O mesmo patch nega a ferramenta
a todos os outros agentes. Rodar de novo com a Cora ligada não a tira do ar.
É ESCRITA NO GATEWAY: mostrar o ensaio ao Erick antes.
"""
import argparse
import asyncio
import json
import sys

from dotenv import load_dotenv

load_dotenv()

from app.agentes.dnos import cora_estudio  # noqa: E402
from app.bots_pessoais import SKILLS_DO_BOT, bot_esta_fechado, tools_do_bot  # noqa: E402
from app.escopo_mcp import nega  # noqa: E402
from app.gateway import agentes_config  # noqa: E402
from app.routers.integracoes import escopo_mcp_do_agente  # noqa: E402
from app.routers.mcp_estudio import assinatura_estudio  # noqa: E402

NOME = cora_estudio.SERVIDOR
AGENTE = "cora"
# Acima do `ESPERA_S` (110 s) do servidor: com menos, o gateway desiste antes e
# a Cora ouve "falhou" de um pedido que o motor aceitou.
PRAZO_MS = 120_000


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
    # O `config.get` devolve os cabeçalhos redigidos: nome do modelo, valor daqui.
    nomes = list((modelo.get("headers") or {}).keys()) or ["Authorization"]
    entrada = {
        **{k: v for k, v in modelo.items() if k not in ("url", "toolFilter", "headers", "requestTimeoutMs")},
        "headers": {n: (f"Bearer {token}" if n.lower() == "authorization" else token) for n in nomes},
        "url": f"{base}/mcp/estudio/{AGENTE}/{assinatura_estudio(segredo, AGENTE)}",
        "toolFilter": {"include": list(cora_estudio.FERRAMENTAS)},
        "requestTimeoutMs": PRAZO_MS,
    }
    depois = {**servidores, NOME: entrada}
    agentes = agentes_config.agentes(conf)
    for a in agentes:
        aid = str(a.get("id"))
        if aid in bots:
            a["tools"] = tools_do_bot(depois, aid, email=aid in com_email, internet=aid in com_internet)
            a["skills"] = list(SKILLS_DO_BOT)
        else:
            a["tools"] = escopo_mcp_do_agente(aid, a.get("tools") or {}, depois)
    return {"mcp": {"servers": {NOME: entrada}},
            "agents": agentes_config.patch_da_lista(conf, agentes)["agents"]}, entrada


_LISTAS = ("allow", "alsoAllow", "deny")


def _permissoes(agentes: list[dict]) -> dict[str, dict[str, set]]:
    return {str(a.get("id")): {k: set((a.get("tools") or {}).get(k) or []) for k in _LISTAS} for a in agentes}


def mudancas(conf: dict, patch: dict) -> list[str]:
    """Uma linha por agente com o que entra (+) e sai (-) de cada lista."""
    antes = _permissoes(agentes_config.agentes(conf))
    depois = _permissoes(agentes_config.agentes_do_patch(conf, patch))
    linhas = [f"  {aid:18} REMOVIDO" for aid in sorted(antes.keys() - depois.keys())]
    for aid, listas in sorted(depois.items()):
        era = antes.get(aid) or {k: set() for k in _LISTAS}
        partes = [f"{k} {sinal}{x}" for k in _LISTAS
                  for sinal, xs in (("+", listas[k] - era[k]), ("-", era[k] - listas[k])) for x in sorted(xs)]
        linhas.append(f"  {aid:18} {', '.join(partes) or '(sem mudança)'}")
    return linhas


def conferir(parsed: dict, entrada: dict, bots: set[str], com_email: set[str],
             com_internet: set[str] = frozenset(), antes: dict | None = None) -> bool:
    """Na config RELIDA: a entrada chegou, só a Cora não a nega, Guardi fechado
    e nenhum outro agente perdeu permissão (`antes` = a config de partida)."""
    agora = _permissoes(agentes_config.agentes(parsed))
    for aid, era in _permissoes(agentes_config.agentes(antes or {})).items():
        if aid not in agora or (aid not in bots and any(era[k] - agora[aid][k] for k in ("allow", "alsoAllow"))):
            return False
    s = (parsed.get("mcp") or {}).get("servers") or {}
    if (s.get(NOME) or {}).get("url") != entrada["url"]:
        return False
    for a in agentes_config.agentes(parsed):
        aid, t = str(a.get("id")), a.get("tools") or {}
        if aid in bots and not bot_esta_fechado(t, s, aid, aid in com_email, aid in com_internet):
            return False
        negadas = [nega(set(t.get("deny") or []), f"{NOME}__{f}") for f in cora_estudio.FERRAMENTAS]
        if any(negadas) if aid == AGENTE else not all(negadas):
            return False
    return True


def mascarar(entrada: dict) -> dict:
    return {**entrada, "url": entrada["url"].rsplit("/", 1)[0] + "/<assinatura>",
            "headers": "<GUARDRAILS_API_TOKEN>"}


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
            patch, entrada = montar_patch(conf, segredo, token, bots, com_email, com_internet)
        except ValueError as e:
            print("ERRO:", e)
            return 1
        print(NOME, json.dumps(mascarar(entrada), ensure_ascii=False, indent=1))
        print("\n".join(mudancas(conf, patch)))
        if not a.aplicar:
            print("(ensaio: nada foi escrito)")
            return 0
        await aplicar_patch(patch, base_hash,
                            conferir=lambda c: conferir(c, entrada, bots, com_email, com_internet, antes=conf))
        print("aplicado e conferido na releitura")
        return 0
    finally:
        await close_db()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
