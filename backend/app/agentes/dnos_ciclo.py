"""Ligar e pausar os agentes do DN.OS (#2792).

Pausado = fora do gateway, com os arquivos guardados e a linha `inactive`: não
ocupa memória nem gasta token. É o mesmo ciclo do Guardi (`guardi_ciclo.py`), e é
o que faz o botão "Reativar" da ficha funcionar para eles.
"""
from __future__ import annotations

import logging

from app.agentes import dnos
from app.agentes.dnos import cora_estudio
from app.gateway import agentes_config as ac
from app.gateway.client import ErroGateway

logger = logging.getLogger(__name__)


class Deps:
    async def _chamar(self, metodo: str, params: dict) -> dict:
        from app.gateway import config as cfg
        from app.gateway.client import obter_cliente
        c = await cfg.carregar()
        if not c.configurado:
            raise ErroGateway("Gateway não configurado.")
        r = await obter_cliente(c.url, c.token).chamar(metodo, params)
        return r.get("payload") or r

    async def config(self) -> tuple[dict, str]:
        from app.gateway import patch as patch_gw
        return await patch_gw.config_do_gateway()

    async def criar(self, aid: str, f: dnos.Ficha) -> None:
        await self._chamar("agents.create", {"name": aid, "workspace": dnos.workspace(aid),
                                             "emoji": f.emoji})

    async def ler(self, aid: str, nome: str) -> str:
        r = await self._chamar("agents.files.get", {"agentId": aid, "name": nome})
        return ((r.get("file") or {}).get("content")) or ""

    async def gravar(self, aid: str, nome: str, texto: str) -> None:
        await self._chamar("agents.files.set", {"agentId": aid, "name": nome, "content": texto})

    async def patch(self, escopos: dict[str, dict], conferir) -> None:
        from app.gateway import patch as patch_gw
        conf, base_hash = await self.config()
        lista = ac.agentes(conf)
        for a in lista:
            if a["id"] in escopos:
                a["tools"] = escopos[a["id"]]
        await patch_gw.aplicar_patch(ac.patch_da_lista(conf, lista), base_hash, conferir=conferir)

    async def tirar(self, aid: str) -> None:
        from app.guardi_ciclo import tirar_do_gateway
        await tirar_do_gateway(aid)

    async def marcar(self, ids: list[str], status: str) -> None:
        from app.database import sessao
        async with sessao(role="service_role") as conn:
            await conn.execute(
                "UPDATE public.agent_profiles SET status = $2, updated_at = now() "
                " WHERE agent_id = ANY($1::text[])", ids, status)


def _bloco(texto: str, inicio: str, fim: str) -> str:
    i, f = texto.find(inicio), texto.find(fim)
    return "" if i == -1 or f < i else texto[i + len(inicio):f].strip("\n")


async def ligar(ids: list[str], deps=None) -> None:
    """Põe no gateway e marca ativo. Se o escopo não fechar, tira o que criou.

    ⚠️ **Um patch para todos**: o gateway limita `config.patch` por minuto.
    ⚠️ Arquivo só é gravado em workspace que ainda não é nosso (sem a `MARCA`):
    religar não pode desfazer o que foi editado depois.
    """
    from app.routers.integracoes import _MARCA_FIM, _MARCA_INICIO
    from app.time_da_empresa import MARCA_FIM, MARCA_INICIO

    d = deps or Deps()
    conf, _ = await d.config()
    for aid in ids:
        a = ac.agente(conf, aid)
        if a and a.get("workspace") not in (None, dnos.workspace(aid)):
            raise ErroGateway(f"{aid} já existe com outro workspace; nada foi mudado.")
    if "cora" in ids and cora_estudio.SERVIDOR not in ((conf.get("mcp") or {}).get("servers") or {}):
        raise ErroGateway(f"{cora_estudio.SERVIDOR} ainda não está no gateway; publique antes de ligar a Cora.")
    novos: list[str] = []
    try:
        for aid in ids:
            if not ac.agente(conf, aid):
                novos.append(aid)
                await d.criar(aid, dnos.CATALOGO[aid])
        origem = await d.ler(dnos.ORIGEM, "AGENTS.md")
        blocos = {"empresa": _bloco(origem, _MARCA_INICIO, _MARCA_FIM),
                  "time": _bloco(origem, MARCA_INICIO, MARCA_FIM)}
        for aid in ids:
            if dnos.marca(aid) in await d.ler(aid, "AGENTS.md"):
                continue
            # O AGENTS.md por último: é ele que leva a marca de "terminou".
            arq = dnos.arquivos(aid, blocos)
            for nome in sorted(arq, key=lambda n: n == "AGENTS.md"):
                await d.gravar(aid, nome, arq[nome])

        conf, _ = await d.config()
        servidores = (conf.get("mcp") or {}).get("servers") or {}
        faltam = [aid for aid in ids if not ac.agente(conf, aid)]
        if faltam:
            raise ErroGateway(f"o gateway não registrou: {', '.join(faltam)}")
        base = (ac.agente(conf, dnos.ORIGEM) or {}).get("tools") or {}
        outros = {a["id"]: a.get("tools") for a in ac.agentes(conf) if a["id"] not in ids}

        def conferir(c: dict) -> bool:
            return (all(dnos.fechado(a, (ac.agente(c, a) or {}).get("tools") or {}, servidores) for a in ids)
                    and all((ac.agente(c, i) or {}).get("tools") == t for i, t in outros.items()))

        await d.patch({aid: dnos.escopo(aid, base, servidores) for aid in ids}, conferir)
        await d.marcar(ids, "active")
    except Exception:
        for aid in novos:
            try:
                await d.tirar(aid)
            except Exception:  # noqa: BLE001 — um que não sai não pode segurar os outros
                logger.exception("%s ficou no gateway sem escopo — remova à mão", aid)
        raise


async def pausar(aid: str, deps=None) -> None:
    d = deps or Deps()
    await d.tirar(aid)
    await d.marcar([aid], "inactive")


async def ao_mudar_status(aid: str, status: str | None) -> None:
    """O botão da ficha: para agente do DN.OS, mudar o status mexe no gateway."""
    if aid not in dnos.CATALOGO:
        return
    if status == "active":
        await ligar([aid])
    elif status == "inactive":
        await pausar(aid)
