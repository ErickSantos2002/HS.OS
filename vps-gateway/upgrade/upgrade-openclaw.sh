#!/usr/bin/env bash
# Upgrade do gateway OpenClaw 2026.7.1-2 → 2026.10.34, na VPS do gateway, como root.
#
#   bash upgrade-openclaw.sh --conferir   # só leitura: o que vai acontecer
#   bash upgrade-openclaw.sh --aplicar    # para, guarda, atualiza, migra, configura, sobe
#   bash upgrade-openclaw.sh --voltar     # para, reinstala a 2026.7.1-2, restaura o tar, sobe
#
# Spec: docs/superpowers/specs/2026-12-04-upgrade-openclaw-design.md. Cada passo
# foi ensaiado com o estado de produção copiado (04/12/2026).
#
# ⚠️ O que torna este script diferente de "npm i -g e reinicia":
# - O doctor da 10.34 MIGRA o estado (bases SQLite de agente v1→v27, config
#   agents.list→agents.entries, TOOLS.md fundido no AGENTS.md). Reinstalar a
#   7.1 NÃO desfaz isso — a volta é o tar deste script, tirado com o gateway
#   PARADO (cópia viva de SQLite pode sair inconsistente).
# - O doctor precisa de REDE: o provedor DeepSeek virou plugin à parte
#   (@openclaw/deepseek-provider) e é instalado nessa hora. Sem ele os agentes
#   em deepseek/* ficam sem modelo.
# - A config pós-upgrade (pos-upgrade.patch.json) entra com o gateway PARADO,
#   pelo CLI: subir antes deixaria 19 ferramentas novas (terminal, secrets,
#   gateway…) abertas para os agentes até o patch chegar.
# - Node 24.22.1+ é exigência da 10.34; a VPS está na 24.15.
set -euo pipefail

ALVO=2026.10.34
ATUAL_ESPERADA=2026.7.1-2
NODE_ALVO=24.23.0-1nodesource1
OC=/root/.openclaw
TAR=/root/openclaw-antes-$ALVO.tgz
INFO=/root/openclaw-antes-$ALVO.info
LOG=/root/openclaw-upgrade-$ALVO.log
AQUI="$(cd "$(dirname "$0")" && pwd)"
export XDG_RUNTIME_DIR=/run/user/0

passo() { echo; echo "── $(date -u +%H:%M:%S) UTC · $*" | tee -a "$LOG"; }
versao() { openclaw --version 2>/dev/null | grep -oE '[0-9]{4}\.[0-9]+\.[0-9]+(-[0-9]+)?' | head -1; }
esperar_pronto() {
    for _ in $(seq 1 60); do
        if curl -fsS -m 3 http://127.0.0.1:18789/readyz >/dev/null 2>&1 \
           || curl -fsS -m 3 http://127.0.0.1:18789/health >/dev/null 2>&1; then
            return 0
        fi
        sleep 5
    done
    return 1
}
parar() {
    systemctl --user stop openclaw-gateway
    for _ in $(seq 1 30); do
        systemctl --user is-active --quiet openclaw-gateway || return 0
        sleep 2
    done
    echo "❌ o gateway não parou"; exit 1
}

conferir() {
    passo "Conferência (só leitura)"
    echo "OpenClaw instalado: $(versao)   (esperado $ATUAL_ESPERADA)"
    echo "Node: $(node --version)   (alvo $NODE_ALVO)"
    echo "Gateway: $(systemctl --user is-active openclaw-gateway)"
    echo "Disco livre: $(df -h / | awk 'NR==2{print $4}')   estado: $(du -sh $OC | cut -f1)"
    echo "tools.deny global hoje: $(python3 -c "import json;print(json.load(open('$OC/openclaw.json')).get('tools',{}).get('deny'))")"
    echo "Backup em curso: $(systemctl is-active backup-openclaw.service || true)"
    if [ -f "$TAR" ]; then echo "⚠️ já existe $TAR (de uma rodada anterior)"; fi
    npm view openclaw@$ALVO version >/dev/null && echo "npm alcança openclaw@$ALVO: sim"
    npm view @openclaw/deepseek-provider@$ALVO version >/dev/null && echo "npm alcança o plugin DeepSeek: sim"
    # Sem `grep -q` em pipe: com pipefail o SIGPIPE do apt-cache derruba o script (141).
    local politica; politica="$(apt-cache policy nodejs)"
    case "$politica" in *"$NODE_ALVO"*) echo "apt alcança Node $NODE_ALVO: sim" ;;
                        *) echo "⚠️ apt não oferece Node $NODE_ALVO" ;; esac
    true
}

aplicar() {
    [ "$(versao)" = "$ATUAL_ESPERADA" ] || { echo "❌ versão instalada $(versao), esperava $ATUAL_ESPERADA"; exit 1; }
    python3 -c "import json,sys; sys.exit(1 if json.load(open('$OC/openclaw.json')).get('tools',{}).get('deny') else 0)" \
        || { echo "❌ tools.deny global já tem valor; o patch o substituiria. Revise pos-upgrade.patch.json."; exit 1; }
    systemctl is-active --quiet backup-openclaw.service && { echo "❌ backup rodando; espere terminar"; exit 1; }

    passo "Parando o gateway"
    parar

    passo "Guardando o estado (tar com o gateway parado)"
    # A unit do systemd vai junto: o doctor pode reescrevê-la. As credenciais moram
    # nos drop-ins (openclaw-gateway.service.d/), que ele não toca — mas vão também.
    tar -C / --exclude=root/.openclaw/logs --exclude=root/.openclaw/cache -czf "$TAR" \
        root/.openclaw opt/hsos-cracha root/.config/systemd/user
    { echo "openclaw=$(versao)"; echo "node=$(node --version)"; echo "data=$(date -u +%FT%TZ)"; } > "$INFO"
    ls -lh "$TAR" | tee -a "$LOG"

    passo "Snapshot restic no R2 (o backup de sempre, fora de hora)"
    systemctl start backup-openclaw.service || echo "⚠️ backup restic falhou — o tar local segue valendo"

    passo "Node $NODE_ALVO"
    apt-get install -y -qq "nodejs=$NODE_ALVO" >>"$LOG" 2>&1
    node --version | tee -a "$LOG"

    passo "openclaw@$ALVO"
    npm i -g "openclaw@$ALVO" --no-fund --no-audit >>"$LOG" 2>&1
    [ "$(versao)" = "$ALVO" ] || { echo "❌ instalou $(versao)"; exit 1; }

    passo "Config no formato da 10.34 (sem isto o doctor não converge — 04/12/2026)"
    python3 "$AQUI/migrar-config.py" "$OC/openclaw.json" | tee -a "$LOG"
    openclaw config validate | tee -a "$LOG"

    passo "doctor --fix (migra estado e config; instala o plugin DeepSeek)"
    openclaw doctor --fix --non-interactive >>"$LOG" 2>&1
    grep -E "Installed missing configured plugin|unfinished|Upgraded agent database" "$LOG" | tail -12 || true

    passo "Config pós-upgrade, com o gateway parado"
    openclaw config patch --file "$AQUI/pos-upgrade.patch.json" | tee -a "$LOG"

    passo "Subindo o gateway"
    systemctl --user start openclaw-gateway
    esperar_pronto || { echo "❌ o gateway não respondeu em 5 min — veja journalctl --user -u openclaw-gateway; para voltar: --voltar"; exit 1; }
    echo "✅ $(versao) no ar. Agora, da máquina do Erick: scripts/conferir-contrato-gateway.py e scripts/pos-upgrade-openclaw.py"
}

voltar() {
    [ -f "$TAR" ] || { echo "❌ não achei $TAR"; exit 1; }
    passo "Parando o gateway"
    parar
    passo "Reinstalando openclaw@$ATUAL_ESPERADA"
    npm i -g "openclaw@$ATUAL_ESPERADA" --no-fund --no-audit >>"$LOG" 2>&1
    passo "Restaurando $OC do tar (o atual vai para $OC.depois-$ALVO)"
    rm -rf "$OC.depois-$ALVO"
    mv "$OC" "$OC.depois-$ALVO"
    tar -C / -xzf "$TAR"
    systemctl --user daemon-reload
    # O Node novo fica: a 7.1 roda nele (ensaiado na 24.23).
    passo "Subindo o gateway"
    systemctl --user start openclaw-gateway
    esperar_pronto && echo "✅ de volta na $(versao)" || echo "❌ não respondeu — journalctl --user -u openclaw-gateway"
}

case "${1:-}" in
    --conferir) conferir ;;
    --aplicar) conferir; aplicar ;;
    --voltar) voltar ;;
    *) sed -n 2,6p "$0"; exit 2 ;;
esac
