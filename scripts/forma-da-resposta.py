"""Grava a regra "Forma da resposta" (#2922) no `SOUL.md` dos Guardis que já existem.

    cd backend
    python ../scripts/forma-da-resposta.py erick-bot             # ensaio
    python ../scripts/forma-da-resposta.py erick-bot --aplicar   # grava e relê
    python ../scripts/forma-da-resposta.py --todos [--aplicar]
    ... --voltar                                                 # tira o bloco

Vale no turno seguinte, em toda conversa aberta. Guardi novo já nasce com ela
(`arquivos_do_bot`). A conferência é comparar respostas, não reler o arquivo.
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))
from app.bots_pessoais import com_forma_da_resposta, sem_forma_da_resposta  # noqa: E402
from app.gateway import agentes_config, config as cfg  # noqa: E402
from app.gateway.client import obter_cliente, teto_do_agente  # noqa: E402
from app.gateway.patch import config_do_gateway  # noqa: E402


def alvos(conf: dict, argv: list[str]) -> list[str]:
    """Os Guardis pedidos. ⚠️ O Radar também é `minimal`: valem o perfil E o sufixo."""
    guardis = [str(a["id"]) for a in agentes_config.agentes(conf)
               if str(a["id"]).endswith("-bot") and (a.get("tools") or {}).get("profile") == "minimal"]
    if "--todos" in argv:
        return guardis
    pedidos = [x for x in argv if not x.startswith("--")]
    if fora := [x for x in pedidos if x not in guardis]:
        raise ValueError(f"não é Guardi do gateway: {', '.join(fora)}")
    return pedidos


async def principal(argv: list[str]) -> int:
    c = await cfg.carregar()
    cli = obter_cliente(c.url, c.token)
    conf, _ = await config_do_gateway()
    try:
        ids = alvos(conf, argv)
    except ValueError as e:
        print(f"❌ {e}")
        return 1
    if not ids:
        print(__doc__)
        return 1

    async def ler(aid: str) -> str:
        r = await cli.chamar("agents.files.get", {"agentId": aid, "name": "SOUL.md"})
        return ((r.get("file") or {}).get("content")) or ""

    mudar, falhou = (sem_forma_da_resposta if "--voltar" in argv else com_forma_da_resposta), False
    for aid in ids:
        atual = await ler(aid)
        novo, teto = mudar(atual), await teto_do_agente(cli, aid)
        linha = f"{aid:14} SOUL {len(atual):5} → {len(novo):5} (teto {teto})"
        if not atual.strip() or len(novo) > teto:
            print(f"❌ {linha} — vazio ou acima do teto, NÃO gravo")
            falhou = True
        elif novo == atual:
            print(f"=  {linha} — já igual")
        elif "--aplicar" not in argv:
            print(f"~  {linha} — mudaria")
        else:
            await cli.chamar("agents.files.set", {"agentId": aid, "name": "SOUL.md", "content": novo})
            ok = await ler(aid) == novo
            falhou |= not ok
            print(f"{'✅' if ok else '❌'} {linha} — {'gravado e relido' if ok else 'FALHOU na releitura'}")
    if "--aplicar" not in argv:
        print("\nEnsaio: nada foi gravado. Rode com --aplicar.")
    return 1 if falhou else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(principal(sys.argv[1:])))
