"""Migra o `deny` dos agentes de nome a nome para `servidor__*`, agente por agente.

    cd backend
    python ../scripts/deny-por-servidor.py erick-bot              # ensaio
    python ../scripts/deny-por-servidor.py erick-bot --aplicar    # grava
    python ../scripts/deny-por-servidor.py erick-bot --conferir   # efeito real
    python ../scripts/deny-por-servidor.py --todos [--aplicar|--conferir]
    ... --voltar                                                  # nome a nome de novo

Exige o túnel do gateway. ⚠️ Antes de `--aplicar`, o backend com `app/escopo_mcp.py`
tem que estar em produção: o código antigo regravaria nome a nome no primeiro
recálculo, e daria os Guardis migrados como abertos.

⚠️ **A conferência que vale é o `tools.effective`**, não a config relida: um deny
que não casa com nada não dá erro. O `--conferir` pede o inventário que a sessão
de fato recebe e procura nele ferramenta que o `deny` deveria ter tirado e
ferramenta do `alsoAllow` que sumiu.
"""
import asyncio
import importlib.util
import json
import sys
from pathlib import Path

from app.escopo_mcp import ferramentas_declaradas, nega, por_servidor
from app.gateway import agentes_config
from app.gateway import config as cfg
from app.gateway.client import obter_cliente
from app.gateway.patch import aplicar_patch, config_do_gateway
from app.routers.integracoes import _deny_de_mcp, _sem_prefixo


def _servidores(conf: dict) -> dict:
    return ((conf.get("mcp") or {}).get("servers")) or {}


def migrar(conf: dict, ids: list[str], voltar: bool = False) -> dict[str, list[str]]:
    """O `deny` novo de cada agente pedido. Puro.

    Recusa se a troca mudar o que é negado — para mais ou para menos. Nome de
    servidor que não existe mais é a única sobra que pode cair.
    """
    servidores = _servidores(conf)
    vivos = {str(a.get("id")): a for a in agentes_config.agentes(conf)}
    if faltam := [i for i in ids if i not in vivos]:
        raise ValueError(f"não estão no gateway: {', '.join(faltam)}")
    novos = {}
    for i in ids:
        t = vivos[i].get("tools") or {}
        velho = [str(d) for d in t.get("deny") or []]
        novo = _deny_de_mcp(list(t.get("alsoAllow") or []), velho, servidores, curto=not voltar)
        perdidos = [d for d in velho if "*" not in d and not nega(novo, d)
                    and not ("__" in d and d.rsplit("__", 1)[0] not in servidores)]
        a_mais = [f for f in ferramentas_declaradas(servidores) if nega(novo, f) and not nega(velho, f)]
        if perdidos or a_mais:
            raise ValueError(f"{i}: a troca mudaria o escopo — deixaria de negar {perdidos[:5]}, "
                             f"passaria a negar {sorted(a_mais)[:5]}")
        novos[i] = novo
    return novos


def _efetivas():
    """O leitor do `tools.effective` já existe em `cortar-ferramentas.py`."""
    caminho = Path(__file__).with_name("cortar-ferramentas.py")
    spec = importlib.util.spec_from_file_location("cortar_ferramentas", caminho)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.efetivas


async def conferir_efeito(conf: dict, ids: list[str]) -> bool:
    c = await cfg.carregar()
    cli, efetivas, ok = obter_cliente(c.url, c.token), _efetivas(), True
    declaradas = ferramentas_declaradas(_servidores(conf))
    vivos = {str(a.get("id")): a.get("tools") or {} for a in agentes_config.agentes(conf)}
    for i in ids:
        tem = {_sem_prefixo(x) for x in await efetivas(cli, i)}
        sobra = sorted(f for f in tem if nega(vivos[i].get("deny"), f))
        minhas = {_sem_prefixo(x) for x in vivos[i].get("alsoAllow") or []} & declaradas
        falta = sorted(minhas - tem)
        # ⚠️ Inventário vazio não prova nada: sessão fria não lista MCP.
        bom = bool(tem) and not sobra and not falta
        ok &= bom
        print(f"  {i:14} {'OK' if bom else 'CONFIRA'} | {len(tem)} ferramentas"
              + (f" | ainda tem {sobra}" if sobra else "") + (f" | faltam {falta}" if falta else ""))
    return ok


async def principal(argv: list[str]) -> int:
    conf, base_hash = await config_do_gateway()
    ids = ([str(a["id"]) for a in agentes_config.agentes(conf)] if "--todos" in argv
           else [x for x in argv if not x.startswith("--")])
    if not ids:
        print(__doc__)
        return 1
    if "--conferir" in argv:
        return 0 if await conferir_efeito(conf, ids) else 1
    try:
        novos = migrar(conf, ids, voltar="--voltar" in argv)
    except ValueError as e:
        print(f"❌ {e}")
        return 1

    lista = agentes_config.agentes(conf)
    for a in lista:
        if str(a.get("id")) in novos:
            t = dict(a.get("tools") or {})
            print(f"  {a['id']:14} nega {len(t.get('deny') or []):>5} → {len(novos[a['id']]):>5}"
                  f"  ({'por servidor' if por_servidor(novos[a['id']]) else 'nome a nome'})")
            a["tools"] = {**t, "deny": novos[a["id"]]}
    patch = agentes_config.patch_da_lista(conf, lista)
    depois = {**conf, "agents": {**conf["agents"], "entries": {str(a["id"]): a for a in lista}}}
    kb = lambda x: len(json.dumps(x, ensure_ascii=False)) // 1024  # noqa: E731
    print(f"  config: {kb(conf)} KB → {kb(depois)} KB")
    if "--aplicar" not in argv:
        print("\nEnsaio: nada foi gravado. Rode com --aplicar.")
        return 0

    def conferir(c: dict) -> bool:
        vivos = {str(a.get("id")): (a.get("tools") or {}).get("deny") or []
                 for a in agentes_config.agentes(c)}
        return all(set(vivos.get(i) or []) == set(d) for i, d in novos.items())

    await aplicar_patch(patch, base_hash, conferir=conferir)
    print("Gravado e conferido na config relida. Agora: --conferir (o efeito real).")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(principal(sys.argv[1:])))
