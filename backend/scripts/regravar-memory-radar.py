"""Regrava só o MEMORY.md do Radar no gateway, a partir de `app/agentes/radar.py`.

O `criar-radar.py` não reescreve arquivo de agente que já existe (decisão
`ja_existe`), de propósito: ele cria. Este script existe para o mapa do setor
(07/12/2026) e para as revisões dele: troca um arquivo, confere o teto vivo do
agente antes de gravar (o gateway corta em silêncio) e relê depois.

    python scripts/regravar-memory-radar.py            # só mostra
    python scripts/regravar-memory-radar.py --aplicar  # grava e relê

⚠️ Reler confirma que gravou, não que o agente usa: a conferência de verdade é
perguntar ao Radar algo que só o texto novo responde, sem citar o texto.
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


async def main() -> int:
    from dotenv import load_dotenv
    load_dotenv()
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()

    from app.agentes.radar import AGENTE, MEMORY
    from app.database import close_db, init_db
    from app.gateway import config as cfg
    from app.gateway.client import obter_cliente, teto_do_agente

    await init_db()
    try:
        c = await cfg.carregar()
        cli = obter_cliente(c.url, c.token)
        teto = await teto_do_agente(cli, AGENTE)
        r = await cli.chamar("agents.files.get", {"agentId": AGENTE, "name": "MEMORY.md"})
        atual = ((r.get("file") or {}).get("content")) or ""
        print(f"MEMORY.md no gateway: {len(atual)} caracteres; novo: {len(MEMORY)}; teto do {AGENTE}: {teto}")
        if atual == MEMORY:
            print("igual ao do repositório — nada a fazer")
            return 0
        if len(MEMORY) > teto:
            print("ACIMA DO TETO — não gravo (o gateway cortaria o fim em silêncio)")
            return 1
        if not a.aplicar:
            print("ensaio: rode com --aplicar para gravar")
            return 0
        await cli.chamar("agents.files.set", {"agentId": AGENTE, "name": "MEMORY.md", "content": MEMORY})
        r = await cli.chamar("agents.files.get", {"agentId": AGENTE, "name": "MEMORY.md"})
        relido = ((r.get("file") or {}).get("content")) or ""
        ok = relido == MEMORY
        print("gravado e relido igual" if ok else f"RELIDO DIFERENTE ({len(relido)} caracteres)")
        return 0 if ok else 1
    finally:
        await close_db()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
