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
if "list" in a:
    a["entries"] = {x["id"]: {k: v for k, v in x.items() if k not in ("id", "default")} for x in a.pop("list")}
a["ownership"] = "explicit"
d["modelPolicy"] = {"allow": list(d.get("models", {}).keys())}
padrao = next(iter(a["entries"]))
d.setdefault("systemAgent", {"agentId": padrao})
d.setdefault("authInheritance", {"agentId": padrao})
for k in ("reserveTokensFloor", "reserveTokens", "truncateAfterCompaction"):
    d.get("compaction", {}).pop(k, None)
for v in a["entries"].values():
    v.get("tools", {}).pop("elevated", None)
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
