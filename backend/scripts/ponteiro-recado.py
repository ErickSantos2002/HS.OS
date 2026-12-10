"""Põe no `AGENTS.md` dos especialistas com recado o ponteiro para `preparar_recado` — ensaio por padrão.

    cd backend
    PYTHONPATH=. .venv/bin/python scripts/ponteiro-recado.py            # ensaio
    PYTHONPATH=. .venv/bin/python scripts/ponteiro-recado.py --aplicar

Exige o túnel do OpenClaw aberto. Spec: `docs/superpowers/specs/2026-12-08-recado-pelo-guardi-design.md`
(Operação, passo 5). Rodar DEPOIS do `publicar-recado-mcp.py --aplicar`: ponteiro
para ferramenta que o agente ainda não tem vira "não consigo" na conversa.

⚠️ É ESCRITA NO GATEWAY num dos sete arquivos, que vale no turno SEGUINTE em
toda sessão. O teto é o VIVO de cada agente (`teto_do_agente`), não a constante:
o gateway trunca em silêncio o que passar, justamente o fim. Mede antes e, se não
couber, não grava naquele agente. Idempotente, e insere antes dos blocos gerados
(`hsos:empresa`, `hsos:roster`), que o backend reescreve inteiros.

A conferência não é reler o arquivo: é perguntar ao agente, sem citar o texto.
"""
import argparse
import asyncio
import sys

PONTEIRO = ("Pedido do Nicholson ou do Erick para mandar, avisar ou cobrar alguém da "
            "empresa = `preparar_recado` (chega pelo Guardi da pessoa depois do clique "
            "em Enviar). Nunca diga que enviou: diga que preparou.")
_MARCAS = ("<!-- hsos:empresa:inicio -->", "<!-- hsos:roster:inicio -->")


def inserir_ponteiro(atual: str) -> str | None:
    """O texto com o ponteiro, ou None se ele já está lá."""
    if PONTEIRO in atual:
        return None
    achadas = [i for i in (atual.find(m) for m in _MARCAS) if i != -1]
    if not achadas:
        return atual.rstrip() + "\n\n" + PONTEIRO + "\n"
    i = min(achadas)
    return atual[:i].rstrip() + "\n\n" + PONTEIRO + "\n\n" + atual[i:]


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()

    from dotenv import load_dotenv
    load_dotenv()
    from app.gateway.client import excede_o_teto, teto_do_agente
    from app.recados import AGENTES_COM_RECADO
    from app.routers.bots_pessoais import _Deps

    deps = _Deps()
    falhas = 0
    for aid in AGENTES_COM_RECADO:
        r = await deps.chamar("agents.files.get", {"agentId": aid, "name": "AGENTS.md"})
        atual = ((r.get("file") or {}).get("content")) or ""
        novo = inserir_ponteiro(atual)
        if novo is None:
            print(f"{aid}: o ponteiro já está — nada a fazer.")
            continue
        teto = await teto_do_agente(deps, aid)
        print(f"{aid}: AGENTS.md {len(atual)} → {len(novo)} (teto {teto}).")
        if excede_o_teto(novo, teto):
            print(f"  NÃO: passaria do teto em {len(novo) - teto}; nada escrito neste.")
            falhas += 1
            continue
        if not a.aplicar:
            continue
        await deps.chamar("agents.files.set", {"agentId": aid, "name": "AGENTS.md", "content": novo})
        v = await deps.chamar("agents.files.get", {"agentId": aid, "name": "AGENTS.md"})
        ok = ((v.get("file") or {}).get("content")) == novo
        print("  regravado e conferido na releitura." if ok else "  FALHOU na releitura.")
        falhas += 0 if ok else 1
    if not a.aplicar:
        print("(ensaio — nada foi escrito)")
    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
