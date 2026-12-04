#!/usr/bin/env python3
"""Confere o contrato do gateway OpenClaw com AS MESMAS chamadas que o backend faz.

Nasceu para o upgrade 2026.7.1 → 2026.10.34 (04/12/2026). O DN.OS subiu para a
2026.9 em 13/09 e descobriu os contratos quebrados um por um, em produção — o
pior deles foi o `sessions.list` recusando sem `agentId` e o coletor de uso
engolindo o erro: **cinco dias de consumo zerado sem alarme**. Este script é a
forma de descobrir isso ANTES: roda contra a versão velha e a nova e o `diff`
das duas saídas é a lista do que mudou.

Cada chamada usa os parâmetros copiados do backend (o arquivo de origem vai no
rótulo), não o que a documentação sugere — o que importa é o que NÓS mandamos.

Leitura é o padrão. As escritas (`--escritas`) só rodam quando o token é o do
ensaio (`ENSAIO-FALSO`): o gateway de produção recusaria esse token na
conexão, então não há como o script escrever em produção por engano.

    python scripts/conferir-contrato-gateway.py --url ws://127.0.0.1:18789 \
        --token ENSAIO-FALSO --escritas > saida.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))
from app.gateway.client import ClienteGateway  # noqa: E402

TOKEN_DO_ENSAIO = "ENSAIO-FALSO"
AGENTE = "nina"
SESSAO = f"agent:{AGENTE}:main"


def forma(v, nivel: int = 0):
    """Resume a forma de um valor: chaves e tipos, sem despejar conteúdo."""
    if nivel > 2:
        return type(v).__name__
    if isinstance(v, dict):
        return {k: forma(x, nivel + 1) for k, x in sorted(v.items())[:25]}
    if isinstance(v, list):
        return [f"list[{len(v)}]", forma(v[0], nivel + 1)] if v else "list[0]"
    if isinstance(v, str):
        return f"str[{len(v)}]" if len(v) > 40 else v
    return v


async def conferir(cli: ClienteGateway, rotulo: str, metodo: str, params: dict, resumo=None):
    try:
        r = await cli.chamar(metodo, params)
        return rotulo, {"ok": True, "resumo": resumo(r) if resumo else forma(r)}
    except Exception as e:  # o erro É o dado: é ele que muda entre versões
        return rotulo, {"ok": False, "erro": f"{type(e).__name__}: {e}"[:400]}


def resumo_config(r):
    cfg = r.get("parsed") or r.get("config") or {}
    ag = cfg.get("agents") or {}
    return {
        "chaves_resposta": sorted(r.keys()),
        "chaves_config": sorted(cfg.keys()),
        "agents_tem_list": isinstance(ag.get("list"), list),
        "agents_tem_entries": isinstance(ag.get("entries"), dict),
        "n_agentes": len(ag.get("list") or ag.get("entries") or []),
        "session_reset": (cfg.get("session") or {}).get("reset"),
        "tools_web": (cfg.get("tools") or {}).get("web"),
        "n_mcp": len(((cfg.get("mcp") or {}).get("servers")) or {}),
    }


def resumo_agentes(r):
    ags = r.get("agents") or []
    um = next((a for a in ags if a.get("id") == AGENTE), ags[0] if ags else {})
    return {"chaves": sorted(r.keys()), "n": len(ags), "defaultId": r.get("defaultId"),
            "chaves_agente": sorted(um.keys()), "model": um.get("model")}


def resumo_sessoes(r):
    ss = r.get("sessions") or []
    return {"chaves": sorted(r.keys()), "n": len(ss),
            "chaves_sessao": sorted(ss[0].keys()) if ss else None}


def resumo_historico(r):
    ms = r.get("messages") or []
    return {"chaves": sorted(r.keys()), "n": len(ms),
            "chaves_msg": sorted(ms[-1].keys()) if ms else None,
            "tem_seq": any("seq" in m or "__openclaw" in m for m in ms)}


def resumo_ferramentas(r):
    ids = [t.get("id") for g in r.get("groups") or [] for t in g.get("tools") or []]
    return {"chaves": sorted(r.keys()), "n": len(ids), "amostra": sorted(i for i in ids if i)[:15]}


def resumo_modelos(r):
    ms = r.get("models") or []
    return {"chaves": sorted(r.keys()), "n": len(ms), "chaves_modelo": sorted(ms[0].keys()) if ms else None}


async def leituras(cli):
    return [
        await conferir(cli, "config.get", "config.get", {}, resumo_config),
        await conferir(cli, "agents.list", "agents.list", {}, resumo_agentes),
        await conferir(cli, "sessions.list sem agentId (coletor_uso.py:74)", "sessions.list", {"limit": 1000}, resumo_sessoes),
        await conferir(cli, "sessions.list limit 1 (gateway.py:87)", "sessions.list", {"limit": 1}, resumo_sessoes),
        await conferir(cli, "sessions.list com agentId (uso.py:194)", "sessions.list", {"agentId": AGENTE, "limit": 100}, resumo_sessoes),
        await conferir(cli, "models.list {} (llm.py:130, vigia_sessoes.py:151)", "models.list", {}, resumo_modelos),
        await conferir(cli, "models.list view=configured (gateway.py:116, agents.py:1146)", "models.list", {"view": "configured"}, resumo_modelos),
        await conferir(cli, "models.list com agentId", "models.list", {"agentId": AGENTE}, resumo_modelos),
        await conferir(cli, "models.authStatus", "models.authStatus", {}),
        await conferir(cli, "cron.list", "cron.list", {"includeDisabled": True},
                       lambda r: {"chaves": sorted(r.keys()), "n": len(r.get("jobs") or []),
                                  "chaves_job": sorted((r.get("jobs") or [{}])[0].keys())}),
        await conferir(cli, "skills.status {}", "skills.status", {},
                       lambda r: {"chaves": sorted(r.keys()), "n": len(r.get("skills") or [])}),
        await conferir(cli, "skills.status agentId (skills.py:365)", "skills.status", {"agentId": AGENTE},
                       lambda r: {"chaves": sorted(r.keys()), "n": len(r.get("skills") or [])}),
        await conferir(cli, "agents.files.list", "agents.files.list", {"agentId": AGENTE},
                       lambda r: sorted(f.get("name") for f in r.get("files") or [])),
        await conferir(cli, "agents.files.get SOUL.md", "agents.files.get", {"agentId": AGENTE, "name": "SOUL.md"},
                       lambda r: {"chaves_file": sorted((r.get("file") or {}).keys()),
                                  "tamanho": len((r.get("file") or {}).get("content") or "")}),
        await conferir(cli, "agents.workspace.list", "agents.workspace.list", {"agentId": AGENTE},
                       lambda r: {"chaves": sorted(r.keys()), "n": len(r.get("entries") or [])}),
        await conferir(cli, "chat.history limit 2 (agents.py:1547)", "chat.history", {"sessionKey": SESSAO, "limit": 2}, resumo_historico),
        await conferir(cli, "chat.history limit 40 + maxChars (/reply)", "chat.history",
                       {"sessionKey": SESSAO, "limit": 40, "maxChars": 200000}, resumo_historico),
        await conferir(cli, "tools.effective", "tools.effective", {"sessionKey": await chave_viva(cli, AGENTE)}, resumo_ferramentas),
        await conferir(cli, "tools.effective de um Guardi", "tools.effective",
                       {"sessionKey": await chave_viva(cli, "erick-bot")}, resumo_ferramentas),
    ]


async def chave_viva(cli, agente: str) -> str:
    """`tools.effective` só aceita sessão que existe — a `main` nem sempre existe."""
    try:
        r = await cli.chamar("sessions.list", {"agentId": agente, "limit": 1})
        return ((r.get("sessions") or [{}])[0]).get("key") or f"agent:{agente}:main"
    except Exception:
        return f"agent:{agente}:main"


async def escritas(cli):
    """Só no ensaio. Repete os corpos que o backend manda nas escritas."""
    out = []
    teste = f"ensaio-{uuid.uuid4().hex[:6]}"
    out.append(await conferir(cli, "agents.create (bots_pessoais.py:181)", "agents.create",
                              {"name": teste, "workspace": f"/root/.openclaw/workspace-{teste}",
                               "model": "deepseek/deepseek-chat", "emoji": "🧪"}))
    out.append(await conferir(cli, "agents.files.set TOOLS.md", "agents.files.set",
                              {"agentId": teste, "name": "TOOLS.md", "content": "# ensaio\n"}))
    out.append(await conferir(cli, "agents.update model string nua", "agents.update",
                              {"agentId": teste, "model": "deepseek/deepseek-chat"}))
    r = await conferir(cli, "cron.add (agents.py:2823)", "cron.add", {
        "name": f"hsos-agentcron-{teste}", "schedule": {"kind": "cron", "expr": "0 3 1 1 *"},
        "sessionTarget": "isolated", "agentId": teste,
        "payload": {"kind": "agentTurn", "message": "ensaio", "timeoutSeconds": 900},
        "delivery": {"mode": "none"}}, lambda r: r)
    out.append((r[0], {"ok": r[1]["ok"], "resumo": forma(r[1].get("resumo")), "erro": r[1].get("erro")}))
    jid = (r[1].get("resumo") or {}).get("id") if r[1]["ok"] else None
    if jid:
        out.append(await conferir(cli, "cron.update patch (guardiao_crons.py:145)", "cron.update",
                                  {"id": jid, "patch": {"enabled": False}}))
        out.append(await conferir(cli, "cron.remove", "cron.remove", {"id": jid}))
    out.append(await conferir(cli, "chat.send com agentId e chave composta", "chat.send", {
        "sessionKey": f"agent:{teste}:ensaio", "message": "ping de ensaio",
        "idempotencyKey": str(uuid.uuid4()), "agentId": teste}))
    out.append(await conferir(cli, "sessions.delete por key", "sessions.delete", {"key": f"agent:{teste}:ensaio"}))
    out.append(await conferir(cli, "agents.delete", "agents.delete", {"agentId": teste}))
    return out


async def principal() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="ws://127.0.0.1:18789")
    ap.add_argument("--token", required=True)
    ap.add_argument("--escritas", action="store_true")
    a = ap.parse_args()
    if a.escritas and a.token != TOKEN_DO_ENSAIO:
        print("--escritas só com o token do ensaio. Recusado.", file=sys.stderr)
        return 2
    cli = ClienteGateway(a.url, a.token)
    try:
        res = dict(await leituras(cli))
    except Exception as e:  # handshake recusado (protocolo, identidade, token)
        print(json.dumps({"_handshake": f"{type(e).__name__}: {e}"}, ensure_ascii=False))
        return 1
    info = cli.info_servidor
    res = {"_servidor": {"versao": (info.get("server") or {}).get("version"),
                         "protocolo": info.get("protocol"),
                         "scopes": (info.get("auth") or {}).get("scopes"),
                         "chaves_hello": sorted(info.keys())}, **res}
    if a.escritas:
        res["_escritas"] = dict(await escritas(cli))
    print(json.dumps(res, ensure_ascii=False, indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(principal()))
