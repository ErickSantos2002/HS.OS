"""Liga, desliga e ensaia o vigia do Radar (spec 2026-12-07-radar-vigia-design.md).

    python scripts/ensaiar-vigia-radar.py estado
    python scripts/ensaiar-vigia-radar.py ligar --destino <uuid> [--copia <uuid> ...] [--aplicar]
    python scripts/ensaiar-vigia-radar.py desligar [--aplicar]
    python scripts/ensaiar-vigia-radar.py disparar --tipo radar_diario|radar_semanal [--aplicar]

`disparar` põe uma linha `agendada` para AGORA, para o destino da chave: o
backend em produção a pega na próxima passada (a fila roda no disparador de
lembretes). Precisa da chave ligada — sem ela o disparo valida e pula. A marca
`pedida_por='ensaio'` deixa a linha passar do limite das 10:00 (o deploy é à tarde).

Ordem do ensaio (spec, "Conferência"): ligar com destino = Erick e sem cópia;
disparar um diário e um semanal; conferir o texto, o `nada_novo` no dia
silencioso e a ausência de push; só então destino = Nicholson, cópia = Erick.

Sem `--aplicar`, só mostra o que faria.
"""
import argparse
import asyncio
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

SQL_GRAVAR = """
    INSERT INTO public.app_settings (key, value) VALUES ($1, $2::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
"""
SQL_LINHA = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, proximo_em, pedida_por)
    VALUES ($1::uuid, 'radar', $2::date, $3, now(), 'ensaio')
    ON CONFLICT DO NOTHING
    RETURNING id::text
"""
SQL_HOJE = """
    SELECT tipo, status, entregue_em FROM public.varreduras
     WHERE agent_id = 'radar' AND dia >= current_date - 7 ORDER BY criado_em DESC LIMIT 10
"""


async def main() -> int:
    from dotenv import load_dotenv
    load_dotenv()
    ap = argparse.ArgumentParser()
    ap.add_argument("acao", choices=["estado", "ligar", "desligar", "disparar"])
    ap.add_argument("--destino")
    ap.add_argument("--copia", action="append", default=[])
    ap.add_argument("--tipo", choices=["radar_diario", "radar_semanal"])
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()

    from app.database import close_db, init_db, sessao
    from app.varredura import radar_vigia as rv
    from app.varredura.regras import FUSO

    await init_db()
    try:
        async with sessao(role="service_role") as conn:
            cfg = await rv.ler_config(conn)
            print(f"chave {rv.CHAVE}: ativo={cfg.ativo} destino={cfg.destino} copias={list(cfg.copias)}")
            if a.acao == "estado":
                for l in await conn.fetch(SQL_HOJE):
                    print(" ", dict(l))
                return 0
            if a.acao in ("ligar", "desligar"):
                novo = ({"ativo": True, "destino": a.destino, "copias": a.copia}
                        if a.acao == "ligar" else {"ativo": False, "destino": cfg.destino,
                                                   "copias": list(cfg.copias)})
                if a.acao == "ligar" and not rv.config(novo).ativo:
                    print("destino inválido — não gravo")
                    return 1
                print("novo valor:", novo)
                if a.aplicar:
                    await conn.execute(SQL_GRAVAR, rv.CHAVE, json.dumps(novo))
                    print("gravado:", await rv.ler_config(conn))
                return 0
            # disparar
            if not cfg.ativo or not a.tipo:
                print("precisa da chave ligada e de --tipo")
                return 1
            dia = datetime.now(timezone.utc).astimezone(FUSO).date()
            print(f"linha {a.tipo} para {cfg.destino}, dia {dia}, agora")
            if a.aplicar:
                vid = await conn.fetchval(SQL_LINHA, cfg.destino, dia, a.tipo)
                print("inserida:", vid or "JÁ EXISTE uma linha deste tipo hoje (índice único)")
    finally:
        await close_db()
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
