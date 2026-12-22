"""Cadastra os 19 agentes do DN.OS e liga os que não têm equivalente — ensaio por padrão.

    cd backend
    PYTHONPATH=. python scripts/trazer-agentes-dnos.py            # ensaio
    PYTHONPATH=. python scripts/trazer-agentes-dnos.py --aplicar  # escreve

Todos nascem `inactive` com ficha e foto; depois `dnos_ciclo.ligar` põe no gateway
os que não têm `pausado_por`. Rodar de novo só cadastra o que faltou e nunca religa
um que alguém pausou. Se a ligação falhar no meio, o cadastro fica `inactive`:
repita com `--aplicar --ligar kira,noah` ou reative pela ficha.
"""
from __future__ import annotations

import argparse
import asyncio
import sys


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    ap.add_argument("--ligar", default="", help="ids já cadastrados, separados por vírgula")
    args = ap.parse_args()
    aplicar, pedidos = args.aplicar, [x for x in args.ligar.split(",") if x]

    from app import armazenamento
    from app.agentes import dnos, dnos_ciclo
    from app.database import close_db, init_db, sessao
    from app.gateway import agentes_config as ac
    from app.gateway import patch as patch_gw
    from app.pessoas_chave import ERICK_ID, NICHOLSON_ID

    await init_db()
    try:
        conf, _ = await patch_gw.config_do_gateway()
        servidores = (conf.get("mcp") or {}).get("servers") or {}
        base = (ac.agente(conf, dnos.ORIGEM) or {}).get("tools") or {}
        async with sessao(role="service_role") as conn:
            ja = {r["agent_id"] for r in await conn.fetch(
                "SELECT agent_id FROM public.agent_profiles WHERE agent_id = ANY($1::text[])",
                list(dnos.CATALOGO))}
        novos = [a for a in dnos.CATALOGO if a not in ja]
        ligar = [a for a in dnos.CATALOGO
                 if a in pedidos or (a in novos and not dnos.CATALOGO[a].pausado_por)]
        for aid, f in dnos.CATALOGO.items():
            arq = dnos.arquivos(aid, {})
            print(f"{aid:16} {f.nome:6} {'já cadastrado' if aid in ja else 'cadastra'} · "
                  f"{'pausado: ' + f.pausado_por if f.pausado_por else 'liga'} · "
                  f"no gateway: {bool(ac.agente(conf, aid))} · escopo fecha: "
                  f"{dnos.fechado(aid, dnos.escopo(aid, base, servidores), servidores)} · "
                  f"{sum(map(len, arq.values()))} car.")
        if not aplicar:
            print("\n(ensaio — nada foi escrito; rode com --aplicar)")
            return 0
        for aid in novos:
            f = dnos.CATALOGO[aid]
            await armazenamento.gravar(armazenamento.chave("agent-files", f"avatars/{aid}.webp"),
                                       dnos.avatar(aid), "image/webp")
            async with sessao(role="service_role") as conn:
                await conn.execute(
                    """
                    INSERT INTO public.agent_profiles
                        (agent_id, openclaw_id, name, emoji, specialty, workspace, access_type,
                         allowed_user_ids, status, is_official, is_leader, tts_voice_id, avatar_url)
                    VALUES ($1, $1, $2, $3, $4, $5, 'specific_users', $6::uuid[], 'inactive',
                            false, false, $7, $8)
                    ON CONFLICT (agent_id) DO NOTHING
                    """,
                    aid, f.nome, f.emoji, f.especialidade, dnos.workspace(aid),
                    [NICHOLSON_ID, ERICK_ID], dnos.VOZ,
                    f"https://hsosapi.healthsafetytech.com/storage/agent-files/avatars/{aid}.webp")
        print(f"cadastrados: {len(novos)}")
        if ligar:
            await dnos_ciclo.ligar(ligar)
        print(f"ligados e conferidos: {', '.join(ligar) or 'nenhum'}")
    finally:
        await close_db()
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
