"""Põe no `HEARTBEAT.md` do Midas vivo a linha do turno das pendências do
Financeiro — ensaio por padrão.

    cd backend
    PYTHONPATH=. .venv/bin/python scripts/heartbeat-midas-setor.py            # ensaio
    PYTHONPATH=. .venv/bin/python scripts/heartbeat-midas-setor.py --aplicar

Exige o túnel do OpenClaw aberto. Spec:
`docs/superpowers/specs/2026-11-30-pendencias-do-financeiro-design.md`.

Por que: o turno chega na conversa do Erick dizendo que o texto vai ao Leandro e
à Lidisay. O Midas tem trava nominal (só Nicholson e Erick) e pode ler isso como
tentativa de abrir a trava; a linha diz que é o sistema e o que pode entrar.

⚠️ ESCRITA NO GATEWAY num dos sete arquivos: vale no turno SEGUINTE em toda
sessão. Idempotente (linha presente = nada a fazer); mede o teto antes; insere
antes do comentário do fim, ou no fim se ele não estiver lá.

⚠️ **Na 2026.10.34 não há mais `HEARTBEAT.md`** (04/12/2026): o `doctor --fix`
importa o arquivo para o monitor de heartbeat — que aqui está desligado
(`every: 0m`) — e o texto deixa de chegar ao turno. Lá a linha vai no fim do
`AGENTS.md`. O script decide pelo gateway vivo, não por parâmetro.
"""
import argparse
import asyncio
import sys

AGENTE = "midas"
_COMENTARIO = "<!-- Arquivo intencionalmente enxuto"


def inserir_linha(atual: str, linha: str) -> str | None:
    """O texto com a linha, ou None se ela já está lá."""
    if linha in atual:
        return None
    i = atual.find(_COMENTARIO)
    if i == -1:
        return atual.rstrip() + "\n\n" + linha + "\n"
    return atual[:i].rstrip() + "\n\n" + linha + "\n\n" + atual[i:]


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()

    from dotenv import load_dotenv
    load_dotenv()
    from app.agentes.midas import PENDENCIAS_DO_SETOR
    from app.gateway.client import excede_o_teto, teto_do_agente, tools_aposentado
    from app.routers.bots_pessoais import _Deps

    deps = _Deps()
    aposentado = await tools_aposentado(deps, AGENTE)
    casa = "AGENTS.md" if aposentado else "HEARTBEAT.md"
    teto = await teto_do_agente(deps, AGENTE)
    r = await deps.chamar("agents.files.get", {"agentId": AGENTE, "name": casa})
    atual = ((r.get("file") or {}).get("content")) or ""
    novo = inserir_linha(atual, PENDENCIAS_DO_SETOR)
    if novo is None:
        print(f"midas: a linha já está no {casa} — nada a fazer.")
        return 0
    print(f"midas: {casa} {len(atual)} → {len(novo)} caracteres (teto {teto}).")
    if excede_o_teto(novo, teto):
        print("NÃO: passaria do teto; nada foi escrito.")
        return 1
    if not a.aplicar:
        print("(ensaio — nada foi escrito)\n---\n" + novo)
        return 0
    await deps.chamar("agents.files.set", {"agentId": AGENTE, "name": casa, "content": novo})
    v = await deps.chamar("agents.files.get", {"agentId": AGENTE, "name": casa})
    ok = ((v.get("file") or {}).get("content")) == novo
    print("midas: regravado e conferido na releitura." if ok else "midas: FALHOU na releitura.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
