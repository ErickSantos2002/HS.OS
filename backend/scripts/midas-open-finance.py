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
tudo ou nada: com pendência ou acima do teto, não grava arquivo nenhum. Idempotente.

A conferência não é reler o arquivo: é perguntar ao Midas, sem citar o texto
("quanto temos nos bancos?" — antes ele dizia que saldo não chegava a ele).
"""
import argparse
import asyncio
import sys

async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()

    from dotenv import load_dotenv
    load_dotenv(".env")
    from app.agentes.midas_open_finance import VIVO, planejar
    from app.gateway.client import teto_do_agente
    from app.routers.bots_pessoais import _Deps

    deps = _Deps()
    teto = await teto_do_agente(deps, "midas")
    vivos = {}
    for nome in sorted(set(VIVO.values())):
        r = await deps.chamar("agents.files.get", {"agentId": "midas", "name": nome})
        vivos[nome] = ((r.get("file") or {}).get("content")) or ""
    novos, problemas = planejar(vivos, teto)
    for nome, atual in vivos.items():
        print(f"{nome}: {len(atual)} → {len(novos.get(nome, atual))} caracteres (teto {teto})")
    for p in problemas:
        print(f"   ⚠️ {p}")
    if problemas:
        print("NÃO GRAVA NADA: tudo ou nada.")
        return 1
    if not novos:
        print("Nada a mudar.")
        return 0
    if not a.aplicar:
        print("(ensaio) gravaria: " + ", ".join(novos))
        return 0
    falhas = 0
    for nome, novo in novos.items():
        await deps.chamar("agents.files.set", {"agentId": "midas", "name": nome, "content": novo})
        r = await deps.chamar("agents.files.get", {"agentId": "midas", "name": nome})
        ok = ((r.get("file") or {}).get("content")) == novo
        print(f"{nome}: gravado e relido — " + ("confere" if ok else "NÃO CONFERE"))
        falhas += 0 if ok else 1
    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
