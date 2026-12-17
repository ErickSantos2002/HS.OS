"""Aplica aos arquivos VIVOS do Midas as mudanças do Open Finance — ensaio por padrão.

    cd backend
    PYTHONPATH=. .venv/bin/python scripts/midas-open-finance.py            # ensaio
    PYTHONPATH=. .venv/bin/python scripts/midas-open-finance.py --aplicar

Exige o túnel do OpenClaw. Spec: `docs/superpowers/specs/2026-12-17-midas-open-finance-design.md`.
Os pares vivem em `app/agentes/midas_open_finance.py` (o repo já tem o texto novo).

⚠️ Rodar DEPOIS do deploy do `hsos-api` e do `publicar-skills.sh --enviar`:
ponteiro para skill ou modo que ainda não existe vira erro na conversa — e um
`modo` desconhecido, na API antiga, caía em `lista` e gerava a planilha inteira.

⚠️ ESCRITA NO GATEWAY: vale no turno SEGUINTE em toda sessão. Desde a
2026.10.34 o `TOOLS.md` foi fundido no fim do `AGENTS.md`: os pares de TOOLS
são aplicados ao `AGENTS.md` vivo. Mede contra o teto VIVO (`teto_do_agente`) e
não grava arquivo com pendência nem acima do teto. Idempotente.

A conferência não é reler o arquivo: é perguntar ao Midas, sem citar o texto
("quanto temos nos bancos?" — antes ele dizia que saldo não chegava a ele).
"""
import argparse
import asyncio
import sys

VIVO = {"IDENTITY.md": "IDENTITY.md", "AGENTS.md": "AGENTS.md", "TOOLS.md": "AGENTS.md"}


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()

    from dotenv import load_dotenv
    load_dotenv(".env")
    from app.agentes.midas_open_finance import EDICOES, aplicar
    from app.gateway.client import excede_o_teto, teto_do_agente
    from app.routers.bots_pessoais import _Deps

    deps = _Deps()
    teto = await teto_do_agente(deps, "midas")
    falhas = 0
    for vivo in sorted(set(VIVO.values())):
        pares = [p for p in EDICOES if VIVO[p[0]] == vivo]
        r = await deps.chamar("agents.files.get", {"agentId": "midas", "name": vivo})
        atual = ((r.get("file") or {}).get("content")) or ""
        novo, pend = aplicar(atual, pares)
        print(f"{vivo}: {len(atual)} → {len(novo)} caracteres (teto {teto}); {len(pares)} pares")
        for p in pend:
            print(f"   ⚠️ {p}")
        if novo == atual:
            print("   nada a mudar.")
            continue
        if pend or excede_o_teto(novo, teto):
            print("   NÃO GRAVA: " + ("há pendência" if pend else "passaria do teto"))
            falhas += 1
            continue
        if not a.aplicar:
            print("   (ensaio) gravaria.")
            continue
        await deps.chamar("agents.files.set", {"agentId": "midas", "name": vivo, "content": novo})
        r = await deps.chamar("agents.files.get", {"agentId": "midas", "name": vivo})
        ok = ((r.get("file") or {}).get("content")) == novo
        print("   gravado e relido: " + ("confere" if ok else "NÃO CONFERE"))
        falhas += 0 if ok else 1
    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
