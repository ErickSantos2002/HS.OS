"""Cria o Radar (inteligência de mercado, template da DN.IA) no gateway e no banco — ensaio por padrão.

    cd backend
    PYTHONPATH=. .venv/bin/python scripts/criar-radar.py            # ensaio
    PYTHONPATH=. .venv/bin/python scripts/criar-radar.py --aplicar  # escreve

Spec: `docs/superpowers/specs/2026-12-04-radar-design.md`. Mesmo ciclo do
`criar-midas.py` (que é o modelo — leia a docstring dele), na 2026.10.34:

1. lê a config; modelo, acesso e escopo partem do `midas`;
2. `colisao` aborta sem escrever;
3. `agents.create` e confere na config;
4. só em `criar`/`adotar`: os cinco arquivos, com `hsos:empresa` e `hsos:time`
   copiados do `AGENTS.md` do Midas;
5. patch do agente (via `agentes_config`, só a entrada dele) + `tools.web.fetch`
   ligado — o `web_search` já está; os outros negam os dois;
6. `agentToAgent`; 7. `agent_profiles` (por último: "terminou"); 8. roster da nina;
9. avatar do template em `agent-files/avatars/radar.png`.

Se falhar no meio de um `criar`, desfaz. Radar que já existia nunca é apagado.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
from pathlib import Path

logger = logging.getLogger("criar-radar")

AVATAR = Path.home() / "projetos/dnos-remix-2026-11/public/templates/radar/avatar.png"


def _modelo(entrada: dict) -> str | None:
    m = entrada.get("model")
    return m.get("primary") if isinstance(m, dict) else m


def _bloco(texto: str, inicio: str, fim: str) -> str:
    i, f = texto.find(inicio), texto.find(fim)
    return "" if i == -1 or f == -1 or f < i else texto[i + len(inicio):f].strip("\n")


class _Deps:
    async def config(self):
        from app.gateway import patch as patch_gw
        return await patch_gw.config_do_gateway()

    async def chamar(self, metodo: str, params: dict) -> dict:
        from app.gateway import config as cfg
        from app.gateway.client import obter_cliente
        c = await cfg.carregar()
        return await obter_cliente(c.url, c.token).chamar(metodo, params)

    async def ler_arquivo(self, agent_id: str, nome: str) -> str:
        r = await self.chamar("agents.files.get", {"agentId": agent_id, "name": nome})
        return ((r.get("file") or {}).get("content")) or ""

    async def linha(self, agent_id: str) -> dict | None:
        from app.database import sessao
        async with sessao(role="service_role") as conn:
            r = await conn.fetchrow(
                "SELECT agent_id, access_type, allowed_user_ids, leader_id "
                "  FROM public.agent_profiles WHERE agent_id = $1", agent_id)
        return dict(r) if r else None

    async def inserir(self, l: dict) -> None:
        from app.database import sessao
        async with sessao(role="service_role") as conn:
            await conn.execute(
                """
                INSERT INTO public.agent_profiles
                    (agent_id, openclaw_id, name, emoji, specialty, workspace, model,
                     access_type, allowed_user_ids, leader_id, status, is_official,
                     is_leader, dono_id, tts_voice_id, avatar_url)
                VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8::uuid[], $9, 'active', false,
                        false, NULL, $10, $11)
                ON CONFLICT (agent_id) DO NOTHING
                """,
                l["agent_id"], l["name"], l["emoji"], l["specialty"], l["workspace"], l["model"],
                l["access_type"], list(l["allowed_user_ids"]), l["leader_id"], l["tts_voice_id"],
                l["avatar_url"])

    async def patch(self, patch: dict, base_hash: str, conferir) -> None:
        from app.gateway import patch as patch_gw
        await patch_gw.aplicar_patch(patch, base_hash, conferir=conferir)

    async def liberar(self, agent_id: str) -> None:
        from app.routers.agents import _liberar_entre_agentes
        await _liberar_entre_agentes(agent_id)

    async def roster(self, lider_id: str) -> None:
        from app.routers.agents import _atualizar_roster_do_lider
        await _atualizar_roster_do_lider(lider_id)

    async def avatar(self, agent_id: str) -> str | None:
        """Sobe o avatar do template; devolve a URL pública, ou None se não deu."""
        if not AVATAR.exists():
            return None
        try:
            from app import armazenamento
            await armazenamento.gravar(armazenamento.chave("agent-files", f"avatars/{agent_id}.png"),
                                       AVATAR.read_bytes(), "image/png")
        except Exception as e:  # avatar é enfeite: não derruba a criação
            logger.warning("avatar não subiu: %s", e)
            return None
        return f"https://hsosapi.healthsafetytech.com/storage/agent-files/avatars/{agent_id}.png"

    async def desfazer(self, agent_id: str) -> bool:
        from app.routers.agents import _desfazer_criacao
        return await _desfazer_criacao(agent_id)


async def criar_radar(deps, aplicar: bool) -> dict:
    from app.agentes.radar import (
        AGENTE, EMOJI, ESPECIALIDADE, NOME, ORIGEM, VOZ, WORKSPACE, arquivos_do_radar,
        decidir_criacao, escopo_final, radar_esta_fechado)
    from app.gateway import agentes_config as ac
    from app.gateway.client import teto_do_arquivo
    from app.routers.integracoes import _MARCA_FIM, _MARCA_INICIO
    from app.time_da_empresa import MARCA_FIM as T_FIM, MARCA_INICIO as T_INI

    conf, _ = await deps.config()
    servidores = (conf.get("mcp") or {}).get("servers") or {}
    origem = ac.agente(conf, ORIGEM)
    if origem is None:
        return {"decisao": "falhou", "motivo": f"o {ORIGEM} não está no gateway"}
    radar = ac.agente(conf, AGENTE)
    decisao = decidir_criacao(bool(radar), bool(await deps.linha(AGENTE)), (radar or {}).get("workspace"))
    saida: dict = {"decisao": decisao, "workspace": WORKSPACE}
    if decisao == "colisao":
        return {**saida, "motivo": f"{AGENTE} existe com o workspace {radar.get('workspace')} — não é nosso"}
    linha_origem = await deps.linha(ORIGEM)
    if linha_origem is None:
        return {**saida, "decisao": "falhou", "motivo": f"o {ORIGEM} não tem linha em agent_profiles"}

    ag_origem = await deps.ler_arquivo(ORIGEM, "AGENTS.md")
    blocos = {"empresa": _bloco(ag_origem, _MARCA_INICIO, _MARCA_FIM),
              "time": _bloco(ag_origem, T_INI, T_FIM)}
    arquivos = arquivos_do_radar(blocos)
    # Teto por arquivo na 10.34: USER.md 4.000 fixo; os outros, o de sempre (20.000)
    # — o padrão subiu para 40.000, mas o Radar não precisa da folga.
    grandes = [n for n, c in arquivos.items() if len(c) > teto_do_arquivo(n, 20_000, True)]
    modelo = _modelo(origem)
    tools = escopo_final(origem.get("tools") or {}, servidores)
    linha = {
        "agent_id": AGENTE, "name": NOME, "emoji": EMOJI, "specialty": ESPECIALIDADE,
        "workspace": WORKSPACE, "model": modelo, "access_type": linha_origem["access_type"],
        "allowed_user_ids": list(linha_origem.get("allowed_user_ids") or []),
        "leader_id": linha_origem.get("leader_id") or "nina", "tts_voice_id": VOZ, "avatar_url": None,
    }
    fetch_ligado = bool((((conf.get("tools") or {}).get("web") or {}).get("fetch") or {}).get("enabled"))
    saida.update({
        "modelo": modelo, "linha": linha, "blocos": {k: len(v) for k, v in blocos.items()},
        "arquivos": {n: len(c) for n, c in arquivos.items()}, "tools": tools,
        "escreve_arquivos": decisao in ("criar", "adotar"), "fetch_ligado": fetch_ligado,
        "ja_fechado": bool(radar) and radar_esta_fechado((radar or {}).get("tools") or {}, servidores),
    })
    if grandes and saida["escreve_arquivos"]:
        return {**saida, "decisao": "falhou", "motivo": f"acima do teto: {', '.join(grandes)}"}
    if not aplicar:
        return saida

    criou = False
    try:
        if decisao == "criar":
            await deps.chamar("agents.create", {"name": AGENTE, "workspace": WORKSPACE,
                                                "model": modelo, "emoji": EMOJI})
            criou = True
            conf, _ = await deps.config()
            if not ac.agente(conf, AGENTE):
                raise RuntimeError("agents.create respondeu, mas o radar não apareceu na config")

        if saida["escreve_arquivos"]:
            for nome, conteudo in arquivos.items():
                await deps.chamar("agents.files.set", {"agentId": AGENTE, "name": nome, "content": conteudo})

        conf, base_hash = await deps.config()
        servidores = (conf.get("mcp") or {}).get("servers") or {}
        lista = ac.agentes(conf)
        alvo = next(a for a in lista if a["id"] == AGENTE)
        alvo["tools"] = escopo_final((ac.agente(conf, ORIGEM) or {}).get("tools") or {}, servidores)
        # ⚠️ Ligar `web_fetch` no gateway entrega a ferramenta a quem não a nega.
        # Antes de ligar: todo outro agente tem que negar web_fetch e x_search.
        abertos = [a["id"] for a in lista if a["id"] != AGENTE
                   and not {"web_fetch", "x_search"} <= set((a.get("tools") or {}).get("deny") or [])]
        if abertos:
            raise RuntimeError(f"não nego web_fetch/x_search em: {abertos} — nada ligado")
        patch = ac.patch_da_lista(conf, lista)
        patch["tools"] = {"web": {"fetch": {"enabled": True}}}
        outros = {a["id"]: a.get("tools") for a in lista if a["id"] != AGENTE}

        def conferir(c: dict) -> bool:
            return (radar_esta_fechado((ac.agente(c, AGENTE) or {}).get("tools") or {}, servidores)
                    and all((ac.agente(c, i) or {}).get("tools") == t for i, t in outros.items())
                    and (((c.get("tools") or {}).get("web") or {}).get("fetch") or {}).get("enabled") is True)

        await deps.patch(patch, base_hash, conferir)
        await deps.liberar(AGENTE)
        linha["avatar_url"] = await deps.avatar(AGENTE)
        await deps.inserir(linha)
        await deps.roster(linha["leader_id"])
    except Exception:
        if criou:
            logger.error("Radar não fechou — desfazendo a criação")
            if not await deps.desfazer(AGENTE):
                logger.error("Radar ficou no gateway sem escopo — remova à mão")
        else:
            logger.error("Radar (já existia) não fechou; NADA foi apagado — rode de novo")
        raise
    return {**saida, "aplicado": True, "avatar": linha["avatar_url"]}


def _imprimir(r: dict, aplicar: bool) -> None:
    print(f"decisão: {r['decisao']}")
    if r.get("motivo"):
        print(f"motivo: {r['motivo']}")
    if "tools" not in r:
        return
    l = r["linha"]
    print(f"agente: radar · {r['workspace']} · modelo {r['modelo']}")
    print(f"agent_profiles: access_type={l['access_type']} allowed_user_ids={len(l['allowed_user_ids'])} "
          f"leader_id={l['leader_id']}")
    print(f"blocos copiados do midas: {r['blocos']}")
    print(f"arquivos ({'grava' if r['escreve_arquivos'] else 'NÃO grava'}): {r['arquivos']}")
    t = r["tools"]
    print(f"escopo {'(já fechado)' if r['ja_fechado'] else '(patch)'} — alsoAllow:")
    for x in t["alsoAllow"]:
        print(f"    {x}")
    outros = [x for x in t["deny"] if not x.startswith(("hsos-anexos-", "hsos-email-", "hsos-bot-"))]
    print(f"  deny: {len(t['deny'])} itens; fora os de identidade de outros agentes: {outros}")
    print(f"tools.web.fetch: {'já ligado' if r['fetch_ligado'] else 'liga'}")
    if not aplicar:
        print("\n(ensaio — nada foi escrito; rode com --aplicar)")
    print("\nDepois do --aplicar:")
    print("  1. PYTHONPATH=. .venv/bin/python ../scripts/publicar-anexos-mcp.py --aplicar  (hsos-anexos-radar)")
    print("  2. tools.effective de radar, nina, um Guardi: só o radar com web_search e web_fetch")
    print("  3. perguntar ao Radar, sem citar o texto: quem é você? / quem são nossos concorrentes?")


async def main() -> int:
    from dotenv import load_dotenv
    load_dotenv()
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    from app.database import close_db, init_db
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    await init_db()
    try:
        r = await criar_radar(_Deps(), a.aplicar)
    finally:
        await close_db()
    if a.json:
        print(json.dumps(r, ensure_ascii=False, indent=1, default=str))
    else:
        _imprimir(r, a.aplicar)
    return 0 if r["decisao"] not in ("colisao", "falhou") else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
