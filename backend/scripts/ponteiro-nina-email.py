"""Põe no `AGENTS.md` da `nina` o ponteiro para LER a caixa do Nicholson — ensaio por padrão.

    cd backend
    PYTHONPATH=. .venv/bin/python scripts/ponteiro-nina-email.py            # ensaio
    PYTHONPATH=. .venv/bin/python scripts/ponteiro-nina-email.py --aplicar

O `40aa560` deu à Nina `email_caixas`/`email_listar`/`email_ler` e o
`publicar-plano-mcp.py` os publicou, mas o `AGENTS.md` dela só falava do Plano de
envio. Em 10/12/2026, com as quatro ferramentas no catálogo efetivo, ela
respondeu que "não tem ferramenta de e-mail" — publicada não é usada.

⚠️ ESCRITA NO GATEWAY num dos sete arquivos; vale no turno seguinte em toda
sessão. Mede o teto vivo antes, é idempotente e insere logo depois da seção do
Plano de envio. Conferir perguntando à Nina, sem citar o texto.
"""
import argparse
import asyncio
import sys

PONTEIRO = ("**Ler a caixa dele** (`email_caixas` → `email_listar` → `email_ler`, no mesmo "
            "servidor): pedido do Nicholson para ver, resumir ou analisar e-mail começa por "
            "aí. Só leitura e só na conversa dele; responder vira item `email` do plano.")
ANCORA = "Nicholson, a resposta é que isso é dele.\n"


def inserir_ponteiro(atual: str) -> str | None:
    """O texto com o ponteiro, ou None se ele já está lá. Sem âncora, levanta."""
    if PONTEIRO in atual:
        return None
    i = atual.find(ANCORA)
    if i == -1:
        raise ValueError("não achei o fim da seção do Plano de envio no AGENTS.md")
    i += len(ANCORA)
    return atual[:i] + "\n" + PONTEIRO + "\n" + atual[i:]


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()

    from dotenv import load_dotenv
    load_dotenv()
    from app.gateway.client import excede_o_teto, teto_do_agente
    from app.routers.bots_pessoais import _Deps

    deps = _Deps()
    r = await deps.chamar("agents.files.get", {"agentId": "nina", "name": "AGENTS.md"})
    atual = ((r.get("file") or {}).get("content")) or ""
    novo = inserir_ponteiro(atual)
    if novo is None:
        print("nina: o ponteiro já está — nada a fazer.")
        return 0
    teto = await teto_do_agente(deps, "nina")
    print(f"nina: AGENTS.md {len(atual)} → {len(novo)} (teto {teto}).")
    if excede_o_teto(novo, teto):
        print(f"NÃO: passaria do teto em {len(novo) - teto}; nada escrito.")
        return 1
    if not a.aplicar:
        print("(ensaio — nada foi escrito)")
        return 0
    await deps.chamar("agents.files.set", {"agentId": "nina", "name": "AGENTS.md", "content": novo})
    v = await deps.chamar("agents.files.get", {"agentId": "nina", "name": "AGENTS.md"})
    ok = ((v.get("file") or {}).get("content")) == novo
    print("nina: regravado e conferido na releitura." if ok else "nina: FALHOU na releitura.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
