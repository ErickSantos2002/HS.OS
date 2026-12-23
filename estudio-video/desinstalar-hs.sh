#!/usr/bin/env bash
# Tira o HS.Estúdio desta máquina. Projetos e vídeos ficam em /var/lib/hs-estudio,
# e a chave em /etc/hs-estudio.env, a não ser com --apagar-dados (não tem volta).
set -euo pipefail
DADOS=/var/lib/hs-estudio
APAGAR_DADOS=""
case "${1:-}" in
  '') ;;
  --apagar-dados) APAGAR_DADOS=1;;
  *) echo "uso: desinstalar-hs.sh [--apagar-dados]" >&2; exit 2;;
esac
[ "$(id -u)" = 0 ] || { echo "erro: rode como root" >&2; exit 2; }
[ -f /etc/systemd/system/hs-estudio.service ] || { echo "erro: o HS.Estúdio não está instalado aqui" >&2; exit 3; }

systemctl stop hs-estudio-musicas 2>/dev/null || true
systemctl disable --now hs-estudio-copia.timer 2>/dev/null || true
systemctl disable --now hs-estudio
rm -f /etc/systemd/system/hs-estudio.service /etc/systemd/system/hs-estudio-copia.service /etc/systemd/system/hs-estudio-copia.timer
systemctl daemon-reload
systemctl disable --now caddy
rm -rf /opt/hs-estudio
if grep -q '^/swap-hs-estudio ' /etc/fstab; then
  swapoff /swap-hs-estudio 2>/dev/null || true
  sed -i '\|^/swap-hs-estudio |d' /etc/fstab
  rm -f /swap-hs-estudio
fi
if [ -n "$APAGAR_DADOS" ]; then
  rm -rf "$DADOS" /etc/hs-estudio.env
  echo "removido, com os projetos e os vídeos"
else
  echo "removido. Projetos e vídeos continuam em $DADOS"
fi
echo "firewall, SSH só por chave e atualização automática continuam ligados"
