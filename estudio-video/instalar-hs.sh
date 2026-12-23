#!/usr/bin/env bash
# Instala o HS.Estúdio numa VPS SÓ DELE (Ubuntu 24.04, x86_64). Rodar como root, de dentro desta pasta:
#
#   bash instalar-hs.sh --publico https://hsestudio.healthsafetytech.com --hsos https://hsos.healthsafetytech.com \
#        [--memoria 75%] [--nucleos N] [--modelo-fala medium|small] [--swap 4G] [--so-conferir]
#
# --so-conferir   só olha se a máquina serve; não muda nada.
# Pode rodar de novo (atualizar o código, ou depois de aumentar a VPS): não apaga dado nem troca a chave.
# Recusa máquina com OpenClaw, Docker, EasyPanel ou Postgres: vídeo ali derruba o que a empresa usa.
set -euo pipefail

falhar() { echo "erro: $2" >&2; exit "$1"; }
MEMORIA="75%"; NUCLEOS=""; MODELO="medium"; SWAP="4G"; PUBLICO=""; HSOS=""; SO_CONFERIR=""
while [ $# -gt 0 ]; do
  case "$1" in
    --so-conferir) SO_CONFERIR=1; shift; continue;;
    --publico|--hsos|--memoria|--nucleos|--modelo-fala|--swap) [ $# -ge 2 ] || falhar 2 "falta o valor de $1";;
    *) falhar 2 "opção desconhecida: $1";;
  esac
  case "$1" in
    --publico) PUBLICO="$2";; --hsos) HSOS="$2";; --memoria) MEMORIA="$2";;
    --nucleos) NUCLEOS="$2";; --modelo-fala) MODELO="$2";; --swap) SWAP="$2";;
  esac
  shift 2
done
ENDERECO='^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?$'
[[ "$PUBLICO" =~ $ENDERECO ]] || falhar 2 "--publico precisa ser https://endereco, sem barra no fim"
[[ "$HSOS" =~ $ENDERECO ]] || falhar 2 "--hsos precisa ser https://endereco, sem barra no fim"
[[ "$MEMORIA" =~ ^[1-9][0-9]*[GM%]$ ]] || falhar 2 "--memoria: use 6G, 6000M ou 75%"
[[ "$SWAP" =~ ^[1-9][0-9]*G$ ]] || falhar 2 "--swap: use 4G"
[[ "$NUCLEOS" =~ ^([1-9][0-9]*)?$ ]] || falhar 2 "--nucleos precisa ser um número"
[[ "$MODELO" =~ ^(medium|small)$ ]] || falhar 2 "--modelo-fala: medium ou small"

ORIGEM="$(cd "$(dirname "$0")" && pwd)"
CASA=/opt/hs-estudio
DADOS=/var/lib/hs-estudio
AMBIENTE=/etc/hs-estudio.env
PORTA=8790
RAIZ="${ESTUDIO_RAIZ:-}"   # só os testes usam: raiz de uma máquina de mentira
THREADS="${NUCLEOS:-$(nproc)}"

tem() {
  local d
  for d in usr/local/bin usr/bin usr/sbin snap/bin; do [ ! -x "$RAIZ/$d/$1" ] || return 0; done
  [ -z "$RAIZ" ] && command -v "$1" >/dev/null 2>&1
}
existe() { local c; for c in "$@"; do [ ! -e "$c" ] || return 0; done; return 1; }

conferir_maquina() {
  local so chaves
  if tem openclaw || existe "$RAIZ/root/.openclaw" "$RAIZ"/home/*/.openclaw; then falhar 3 "esta máquina tem o OpenClaw: é a do gateway"; fi
  if existe "$RAIZ/etc/easypanel"; then falhar 3 "esta máquina tem o EasyPanel: é a de apps"; fi
  if tem docker; then falhar 3 "esta máquina tem o Docker: o estúdio precisa de uma só dele"; fi
  if tem psql || tem postgres || existe "$RAIZ/var/lib/postgresql"; then falhar 3 "esta máquina tem o Postgres: o estúdio precisa de uma só dele"; fi
  so="$(cat "$RAIZ/etc/os-release" 2>/dev/null || true)"
  if ! grep -q '^ID=ubuntu$' <<<"$so" || ! grep -q '^VERSION_ID="24.04"$' <<<"$so"; then falhar 3 "o sistema precisa ser Ubuntu 24.04"; fi
  [ "$(uname -m)" = x86_64 ] || falhar 3 "o processador precisa ser x86_64"
  chaves="$(cat "$RAIZ/root/.ssh/authorized_keys" 2>/dev/null || true)"
  grep -qE '^[^#]*(ssh-|ecdsa-|sk-)' <<<"$chaves" || falhar 3 "cadastre antes uma chave SSH para o root: o instalador desliga a entrada por senha"
}
conferir_maquina
echo "máquina conferida: pode instalar (motor com $THREADS núcleos, até $MEMORIA de memória, fala $MODELO)"
[ -z "$SO_CONFERIR" ] || exit 0
[ "$(id -u)" = 0 ] || falhar 2 "rode como root"

trap 'echo "erro: parou na linha $LINENO, em: $BASH_COMMAND. Pode corrigir e rodar de novo." >&2' ERR

echo "== 1. pacotes do sistema"
# VPS nova se atualiza sozinha nos primeiros minutos e segura o apt: espera até 5 min
ESPERA_APT=(-o DPkg::Lock::Timeout=300)
export DEBIAN_FRONTEND=noninteractive
apt-get "${ESPERA_APT[@]}" update -q
apt-get "${ESPERA_APT[@]}" install -y -q ca-certificates curl gnupg xz-utils bzip2 ffmpeg python3-venv caddy ufw unattended-upgrades fonts-noto-color-emoji
if ! tem google-chrome; then
  CHAVE="$(mktemp)"
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub -o "$CHAVE"
  # a primeira digital do arquivo é a da chave principal do Google; o apt confere os pacotes com ela
  DIGITAL="$(gpg --show-keys --with-colons "$CHAVE" 2>/dev/null | awk -F: '$1=="fpr"{print $10; exit}')"
  [ "$DIGITAL" = EB4C1BFD4F042F6DDDCCEC917721F63BD38B4796 ] || falhar 1 "a chave do repositório do Chrome não confere"
  gpg --dearmor < "$CHAVE" > /usr/share/keyrings/google-chrome.gpg
  rm -f "$CHAVE"
  echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list
  apt-get "${ESPERA_APT[@]}" update -q
  apt-get "${ESPERA_APT[@]}" install -y -q google-chrome-stable
fi

echo "== 2. proteção: firewall, SSH só por chave, atualização de segurança automática"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
# 00-: no sshd vale a primeira linha lida, e a imagem da VPS traz um 50- que liga a senha
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/00-hs-estudio.conf
mkdir -p /run/sshd
sshd -t || { rm -f /etc/ssh/sshd_config.d/00-hs-estudio.conf; falhar 1 "configuração do SSH recusada; nada mudou nele"; }
systemctl reload-or-restart ssh
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

echo "== 3. memória de reserva ($SWAP)"
if ! grep -qx /swap-hs-estudio <<<"$(swapon --show=NAME --noheadings)"; then
  if [ ! -f /swap-hs-estudio ]; then
    rm -f /swap-hs-estudio.parcial
    fallocate -l "$SWAP" /swap-hs-estudio.parcial; chmod 600 /swap-hs-estudio.parcial; mkswap /swap-hs-estudio.parcial >/dev/null
    mv /swap-hs-estudio.parcial /swap-hs-estudio
  fi
  swapon /swap-hs-estudio
fi
[ "$(stat -c %s /swap-hs-estudio)" = "$((${SWAP%G} * 1073741824))" ] || echo "   aviso: a memória de reserva já existia com outro tamanho e ficou como estava"
grep -q '^/swap-hs-estudio ' /etc/fstab || echo '/swap-hs-estudio none swap sw 0 0' >> /etc/fstab

echo "== 4. código"
id estudio >/dev/null 2>&1 || useradd --system --home-dir "$DADOS/casa" --shell /usr/sbin/nologin estudio
mkdir -p "$CASA" "$DADOS/casa"
# o serviço só lê o código: dono root. Pastas trocadas inteiras, para não sobrar arquivo de versão antiga
for d in lib analise sons; do rm -rf "${CASA:?}/$d"; cp -R "$ORIGEM/$d" "$CASA/$d"; done
install -m 644 "$ORIGEM"/*.mjs "$ORIGEM"/*.json "$ORIGEM"/*.md "$ORIGEM"/requisitos-python.txt "$CASA/"

echo "== 5. programas e modelos, com versão travada e soma conferida"
confere() { echo "$1  $2" | sha256sum -c --status 2>/dev/null; }
while read -r soma destino url; do
  case "$soma" in ''|'#'*) continue;; esac
  alvo="$CASA/$destino"
  if [ -f "$alvo" ] && confere "$soma" "$alvo"; then continue; fi
  mkdir -p "$(dirname "$alvo")"
  echo "   baixando $destino"
  curl -fsSL --retry 3 "$url" -o "$alvo.parcial"
  confere "$soma" "$alvo.parcial" || { rm -f "$alvo.parcial"; falhar 1 "$destino não confere com a soma travada; nada foi instalado dele"; }
  mv "$alvo.parcial" "$alvo"
done < "$ORIGEM/baixados.txt"
chmod 755 "$CASA/bin/deep-filter"
rm -rf "$CASA/node"; mkdir -p "$CASA/node"
tar -xJf "$CASA/node.tar.xz" -C "$CASA/node" --strip-components=1
tar -xjf "$CASA/modelos/voz-segmentacao.tar.bz2" -O sherpa-onnx-pyannote-segmentation-3-0/model.onnx > "$CASA/modelos/voz-segmentacao.onnx"
# o faster-whisper acha o modelo pelo nome neste formato de pasta, sem internet
for versao in "$CASA"/modelos/hf/hub/*/snapshots/*; do
  mkdir -p "$versao/../../refs"; printf '%s' "$(basename "$versao")" > "$versao/../../refs/main"
done
export PATH="$CASA/node/bin:$PATH"
( cd "$CASA" && npm ci --omit=dev --no-audit --no-fund --loglevel=error )
node "$CASA/baixar-fontes.mjs" "$CASA/fontes"
[ -x "$CASA/venv/bin/python" ] || python3 -m venv "$CASA/venv"
"$CASA/venv/bin/pip" install -q --disable-pip-version-check --require-hashes --only-binary :all: -r "$CASA/requisitos-python.txt"

echo "== 6. chave e ambiente"
if [ ! -s "$AMBIENTE" ]; then
  ( umask 077; printf 'ESTUDIO_TOKEN=%s\nESTUDIO_AGENTES=Cora\nDNOS_CHROMIUM=%s\nHF_HOME=%s/modelos/hf\nHF_HUB_OFFLINE=1\nHOME=%s/casa\n' \
      "$(head -c 48 /dev/urandom | base64 | tr -d '/+=\n')" "$(command -v google-chrome)" "$CASA" "$DADOS" > "$AMBIENTE" )
  echo "   chave nova em $AMBIENTE"
fi
chmod 600 "$AMBIENTE"
chown -R root:root "$CASA"
chmod -R a+rX "$CASA"
chown estudio:estudio "$DADOS" "$DADOS/casa"

echo "== 7. serviço e HTTPS"
LIMITE_CPU=""
[ -z "$NUCLEOS" ] || LIMITE_CPU="CPUQuota=$((NUCLEOS * 100))%"
cat > /etc/systemd/system/hs-estudio.service <<UNIDADE
[Unit]
Description=HS.Estúdio (serviço + MCP)
After=network-online.target
Wants=network-online.target

[Service]
User=estudio
EnvironmentFile=$AMBIENTE
WorkingDirectory=$CASA
ExecStart=$CASA/node/bin/node $CASA/servico.mjs --porta $PORTA --dados $DADOS --python $CASA/venv/bin/python --fontes $CASA/fontes --threads $THREADS --modelo-fala $MODELO --publico $PUBLICO --dnos $HSOS
Restart=always
RestartSec=5
Nice=5
MemoryMax=$MEMORIA
$LIMITE_CPU
# falta de memória mata só o processo pesado (a análise ou o render), não o serviço inteiro
OOMPolicy=continue
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=$DADOS

[Install]
WantedBy=multi-user.target
UNIDADE
# cópia de segurança (02:40 em Brasília). Persistent: máquina desligada na hora copia ao voltar
cat > /etc/systemd/system/hs-estudio-copia.service <<UNIDADE
[Unit]
Description=HS.Estúdio: cópia de segurança
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=estudio
EnvironmentFile=$AMBIENTE
WorkingDirectory=$CASA
ExecStart=$CASA/node/bin/node $CASA/copia-de-seguranca.mjs --dados $DADOS
Nice=10
IOSchedulingClass=best-effort
IOSchedulingPriority=7
TimeoutStartSec=6h
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=$DADOS
UNIDADE
cat > /etc/systemd/system/hs-estudio-copia.timer <<UNIDADE
[Unit]
Description=HS.Estúdio: cópia de segurança toda noite

[Timer]
OnCalendar=*-*-* 05:40:00 UTC
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
UNIDADE
sed "s|estudio.exemplo.com|${PUBLICO#https://}|" "$ORIGEM/Caddyfile" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile || falhar 1 "o Caddyfile não passou na conferência"
systemctl daemon-reload
systemctl enable -q hs-estudio caddy
systemctl enable -q --now hs-estudio-copia.timer
systemctl restart hs-estudio
systemctl reload-or-restart caddy
for _ in $(seq 30); do curl -fsS "http://127.0.0.1:$PORTA/saude" >/dev/null 2>&1 && break; sleep 1; done
curl -fsS "http://127.0.0.1:$PORTA/saude" || falhar 1 "o serviço não respondeu: journalctl -u hs-estudio -n 50"
echo
# músicas livres (CC0): em segundo plano, só as que faltam
systemd-run --quiet --collect --unit=hs-estudio-musicas --uid=estudio "$CASA/node/bin/node" "$CASA/instalar-musicas-cc0.mjs" --dados "$DADOS" || echo "   aviso: as músicas não começaram a baixar"
echo "== pronto: $PUBLICO (o HTTPS sai em até um minuto, com o domínio já apontado para cá)"
