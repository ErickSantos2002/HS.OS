#!/usr/bin/env python3
"""Config do gateway logo depois do upgrade 2026.7.1 → 2026.10.34. Ensaio por padrão.

Spec: `docs/superpowers/specs/2026-12-04-upgrade-openclaw-design.md`. Cada item
abaixo foi MEDIDO no ensaio (estado de produção copiado, 10.34 migrada pelo
`doctor --fix`), não deduzido das notas de versão:

1. **19 ferramentas nativas novas** que nenhum `deny` nosso cobre — o midas, que
   perdeu `exec` no PK-05, ganharia `terminal`, `secrets`, `plugins`; a nina
   ganharia `gateway`. Vão num `tools.deny` GLOBAL, que vale também para agente
   criado depois (o Radar). Conferido: com ele, cada agente fica com o que tinha
   na 7.1 (a nina 18 = 19 − o `update_plan`, que saiu; o Guardi só
   `session_status`).
2. **Dreaming** (`memory-core`) nasce ligado e cria sozinho um cron às 03:00 que
   reescreve o `MEMORY.md` de cada agente — escrita automática e turno pago.
3. **`session.notifyOnCreate`** nasce ligado: cada sessão `hsos-…` nova avisaria
   a conversa "Home" do agente.
4. **Teto do `AGENTS.md`**: o `doctor` funde o `TOOLS.md` no fim dele e o bloco do
   time sai do `USER.md` (teto fixo de 4.000) para ele. Medido: atlas 24.880,
   flow 27.915, bruce 22.029 só com a fusão; a nina 27.500 contra 30.000 dela.
   Com o bloco do time (~4.200) todos passariam. 40.000 por arquivo, total
   mantido (60.000; nina 80.000) — o teto não acrescenta token, só deixa de cortar.

    cd ~/github/HS.OS
    backend/.venv/bin/python scripts/pos-upgrade-openclaw.py            # ensaio
    backend/.venv/bin/python scripts/pos-upgrade-openclaw.py --aplicar

Exige o túnel do OpenClaw aberto. Idempotente.
"""
from __future__ import annotations

import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))
from app.gateway import agentes_config  # noqa: E402

NOVAS = [
    "agents_wait", "ask_user", "conversations_list", "conversations_send", "conversations_turn",
    "dashboard", "gateway", "heartbeat_respond", "ls", "plugins", "portal", "presence",
    "progress_card", "secrets", "sessions", "sessions_search", "terminal", "theme", "view_image",
]
TETO_POR_ARQUIVO = 40_000
SANDBOX = ("nina", "atlas", "bruce")  # PK-06: elevated fechado por agente
TETOS_DE_AGENTE_ACIMA = {"nina"}  # quem tem bootstrapMaxChars próprio menor que o novo padrão


def montar_patch(cfg: dict) -> dict:
    deny = list((cfg.get("tools") or {}).get("deny") or [])
    patch: dict = {
        "tools": {"deny": deny + [n for n in NOVAS if n not in deny], "elevated": {"enabled": False}},
        "session": {"notifyOnCreate": False},
        "plugins": {"entries": {"memory-core": {"config": {"dreaming": {"enabled": False}}}}},
        "agents": {"defaults": {"bootstrapMaxChars": TETO_POR_ARQUIVO}},
    }
    lista = agentes_config.agentes(cfg)
    for a in lista:
        if a["id"] in TETOS_DE_AGENTE_ACIMA and (a.get("bootstrapMaxChars") or 0) < TETO_POR_ARQUIVO:
            a["bootstrapMaxChars"] = TETO_POR_ARQUIVO
        if a["id"] in SANDBOX:
            a.setdefault("tools", {})["elevated"] = {"enabled": False}
    patch["agents"].update(agentes_config.patch_da_lista(cfg, lista)["agents"])
    return patch


def conferir_config(cfg: dict) -> list[str]:
    erros = []
    if not set(NOVAS) <= set((cfg.get("tools") or {}).get("deny") or []):
        erros.append("tools.deny global sem todas as novas")
    if ((cfg.get("tools") or {}).get("elevated") or {}).get("enabled") is not False:
        erros.append("tools.elevated global não está desligado (saída do sandbox — PK-06)")
    for aid in SANDBOX:
        a = agentes_config.agente(cfg, aid) or {}
        if ((a.get("tools") or {}).get("elevated") or {}).get("enabled") is not False:
            erros.append(f"{aid}: tools.elevated não está desligado")
    if (cfg.get("session") or {}).get("notifyOnCreate") is not False:
        erros.append("session.notifyOnCreate não está false")
    mc = (((cfg.get("plugins") or {}).get("entries") or {}).get("memory-core") or {})
    if ((mc.get("config") or {}).get("dreaming") or {}).get("enabled") is not False:
        erros.append("dreaming não está desligado")
    if ((cfg.get("agents") or {}).get("defaults") or {}).get("bootstrapMaxChars") != TETO_POR_ARQUIVO:
        erros.append("bootstrapMaxChars padrão não é 40.000")
    return erros


async def principal() -> int:
    from app.gateway import config as cfg_mod
    from app.gateway.client import obter_cliente, tools_aposentado
    from app.gateway.patch import aplicar_patch, config_do_gateway

    c = await cfg_mod.carregar()
    cli = obter_cliente(c.url, c.token)
    cfg, base_hash = await config_do_gateway()
    if agentes_config.formato(cfg) != "entries" or not await tools_aposentado(cli, "nina"):
        print("❌ Este gateway não é a 2026.10.34 (config ainda em agents.list ou TOOLS.md vivo). Nada feito.")
        return 2

    patch = montar_patch(cfg)
    pendentes = conferir_config(cfg)
    print("Pendências na config viva:", pendentes or "nenhuma")
    if pendentes:
        if "--aplicar" not in sys.argv:
            print("(ensaio — rode com --aplicar)")
        else:
            await aplicar_patch(patch, base_hash, conferir=lambda p: not conferir_config(p))
            print("✅ Patch aplicado e conferido na config relida.")

    # Conferência do efeito, não da config: o que cada agente de fato recebe.
    ruins = []
    for a in (await cli.chamar("agents.list", {})).get("agents") or []:
        s = await cli.chamar("sessions.list", {"agentId": a["id"], "limit": 1})
        if not s.get("sessions"):
            continue
        t = await cli.chamar("tools.effective", {"sessionKey": s["sessions"][0]["key"]})
        sobra = {x["id"] for g in t.get("groups") or [] for x in g.get("tools") or []} & set(NOVAS)
        if sobra:
            ruins.append(f"{a['id']}: {sorted(sobra)}")
    print("Ferramentas novas ainda visíveis:", ruins or "nenhuma")

    jobs = (await cli.chamar("cron.list", {"includeDisabled": True})).get("jobs") or []
    sonho = [j for j in jobs if "dreaming" in (j.get("declarationKey") or j.get("name") or "").lower()
             and j.get("enabled")]
    batidas = [j["name"] for j in jobs if (j.get("name") or "").startswith("heartbeat-") and j.get("enabled")]
    print("Cron de dreaming ligado:", [j["name"] for j in sonho] or "nenhum")
    print("Heartbeats ligados:", batidas or "nenhum")
    return 1 if (ruins or sonho or batidas) and "--aplicar" in sys.argv else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(principal()))
