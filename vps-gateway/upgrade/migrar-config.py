#!/usr/bin/env python3
"""Leva a openclaw.json da 2026.7.1 ao formato que a 2026.10.34 valida. Roda na VPS, gateway parado.

⚠️ Sem isto o `doctor --fix` da 10.34 não converge em produção ("Plugin migration
source config changed or could not be read; rerun Doctor", para sempre). Cada passo
é o que o doctor fez no ensaio, refeito à mão em 04/12/2026. Depois dele:
`openclaw config validate` → `openclaw doctor --fix --non-interactive`.

    python3 migrar-config.py /root/.openclaw/openclaw.json
"""
import json
import shutil
import sys

caminho = sys.argv[1]
shutil.copy2(caminho, caminho + ".antes-migrar-config")
c = json.load(open(caminho))
a, g = c["agents"], c.get("gateway", {})
d = a["defaults"]
padrao = None
if "list" in a:
    padrao = next((x["id"] for x in a["list"] if x.get("default")), None)
    a["entries"] = {x["id"]: {k: v for k, v in x.items() if k not in ("id", "default")} for x in a.pop("list")}
a["ownership"] = "explicit"
d["modelPolicy"] = {"allow": list(d.get("models", {}).keys())}
# Agente de sistema e herança de credencial = o `default: true` da 7.1, como o
# doctor fez no ensaio. Sem um default explícito, para: escolher "o primeiro"
# entregaria a credencial de todo mundo a um agente qualquer.
if "systemAgent" not in d:
    if not padrao:
        sys.exit("❌ nenhum agente com default: true; passe o agente de sistema à mão")
    d["systemAgent"] = {"agentId": padrao}
    d["authInheritance"] = {"agentId": padrao}
for k in ("reserveTokensFloor", "reserveTokens", "truncateAfterCompaction"):
    d.get("compaction", {}).pop(k, None)
# ⚠️ NÃO tirar `tools.elevated` por agente: a 10.34 aceita, e é o que fecha a
# saída do sandbox (PK-06). Tirado em 04/12/2026 por engano, deixou nina, atlas
# e bruce no padrão do OpenClaw — LIGADO — por ~2h20.
c.get("tools", {}).get("web", {}).pop("x_search", None)
c.get("session", {}).pop("agentToAgent", None)
g.pop("channelHealthCheckMinutes", None)
g.get("controlUi", {}).pop("allowInsecureAuth", None)
if g.get("controlUi") == {}:
    g.pop("controlUi")
g.get("tailscale", {}).pop("resetOnExit", None)
negados = g.get("nodes", {}).pop("denyCommands", None)
if negados is not None:
    g["nodes"].setdefault("commands", {})["deny"] = negados
c.get("meta", {}).pop("lastTouchedAt", None)
json.dump(c, open(caminho, "w"), indent=2, ensure_ascii=False)
print(f"ok: {len(a['entries'])} agentes em agents.entries; agente de sistema {d['systemAgent']['agentId']}")
