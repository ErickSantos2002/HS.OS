"""Instalador da VPS do HS.Estúdio (#2801).

O que estes testes trancam: rodar na VPS errada. Motor de vídeo na VPS de apps
(sem swap, com os bancos) ou na do gateway derruba o que a empresa usa todo dia.
Também seguram a porta fechada, a chave protegida e a regra de nenhum download
sem versão travada e soma conferida.
"""
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[2]
PASTA = RAIZ / "estudio-video"
INSTALADOR = PASTA / "instalar-hs.sh"
BASH = next((b for b in (r"C:\Program Files\Git\bin\bash.exe", "/bin/bash", "/usr/bin/bash") if Path(b).exists()), None)
ARGS = ["--publico", "https://estudio.exemplo.com", "--hsos", "https://hsos.exemplo.com"]


def texto(nome):
    return (PASTA / nome).read_text(encoding="utf-8")


def conferir(tmp_path, *args, programas=(), caminhos=(), chave=True, sistema='ID=ubuntu\nVERSION_ID="24.04"\n'):
    """Roda `--so-conferir` numa máquina de mentira: raiz e PATH controlados."""
    maquina, bin_ = tmp_path / "raiz", tmp_path / "bin"
    bin_.mkdir()
    for nome, saida in {"uname": "x86_64", "nproc": "2"}.items():
        (bin_ / nome).write_text(f"#!/bin/sh\necho {saida}\n", newline="\n")
    # O PC (ou o runner do GitHub, que traz Docker) pode ter estes programas: só vale o que há na máquina de mentira.
    for nome in ("docker", "psql", "openclaw"):
        (bin_ / nome).write_text("#!/bin/sh\nexit 0\n", newline="\n")
    for nome in programas:
        (maquina / "usr/bin").mkdir(parents=True, exist_ok=True)
        (maquina / "usr/bin" / nome).write_text("#!/bin/sh\nexit 0\n", newline="\n")
    for f in [*bin_.iterdir(), *maquina.rglob("*")]:
        f.chmod(0o755)
    (maquina / "etc").mkdir(parents=True)
    (maquina / "etc/os-release").write_text(sistema, newline="\n")
    if chave:
        (maquina / "root/.ssh").mkdir(parents=True)
        (maquina / "root/.ssh/authorized_keys").write_text("ssh-ed25519 AAAA teste\n", newline="\n")
    for c in caminhos:
        (maquina / c).mkdir(parents=True)
    antes = sorted(str(p) for p in maquina.rglob("*"))
    env = {**os.environ, "ESTUDIO_RAIZ": maquina.as_posix(), "BIN_FALSO": bin_.as_posix()}
    comando = 'B="$BIN_FALSO"; command -v cygpath >/dev/null && B="$(cygpath -u "$B")"; export PATH="$B:/usr/bin:/bin"; exec bash "$0" "$@"'
    r = subprocess.run([BASH, "-c", comando, INSTALADOR.as_posix(), "--so-conferir", *(args or ARGS)],
                       capture_output=True, text=True, encoding="utf-8", env=env, timeout=60)
    assert sorted(str(p) for p in maquina.rglob("*")) == antes, "--so-conferir não pode mudar nada"
    return r


precisa_bash = pytest.mark.skipif(BASH is None, reason="sem bash")


@precisa_bash
def test_maquina_limpa_passa(tmp_path):
    r = conferir(tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "pode instalar" in r.stdout


@precisa_bash
@pytest.mark.parametrize("extra,nome", [
    ({"programas": ["openclaw"]}, "OpenClaw"),
    ({"caminhos": ["root/.openclaw"]}, "OpenClaw"),
    ({"caminhos": ["home/alguem/.openclaw"]}, "OpenClaw"),
    ({"programas": ["docker"]}, "Docker"),
    ({"caminhos": ["etc/easypanel"]}, "EasyPanel"),
    ({"programas": ["psql"]}, "Postgres"),
    ({"caminhos": ["var/lib/postgresql"]}, "Postgres"),
])
def test_recusa_a_vps_errada(tmp_path, extra, nome):
    r = conferir(tmp_path, **extra)
    assert r.returncode == 3, r.stdout + r.stderr
    assert nome in r.stderr


@precisa_bash
def test_recusa_fechar_a_senha_sem_chave_ssh(tmp_path):
    """Sem chave cadastrada, desligar a senha tranca todo mundo do lado de fora."""
    r = conferir(tmp_path, chave=False)
    assert r.returncode == 3 and "chave SSH" in r.stderr


@precisa_bash
def test_recusa_outro_sistema(tmp_path):
    r = conferir(tmp_path, sistema='ID=debian\nVERSION_ID="12"\n')
    assert r.returncode == 3 and "Ubuntu 24.04" in r.stderr


@precisa_bash
@pytest.mark.parametrize("args", [
    ["--publico", "http://estudio.exemplo.com", "--hsos", "https://a.com"],
    ["--publico", "https://a.com;rm -rf /", "--hsos", "https://a.com"],
    ["--publico", "https://a.com"],
    [*ARGS, "--memoria", "muita"],
    [*ARGS, "--modelo-fala", "large"],
    [*ARGS, "--inventada", "x"],
    [*ARGS, "--swap"],
])
def test_recusa_opcao_invalida(tmp_path, args):
    assert conferir(tmp_path, *args).returncode == 2


def test_portas():
    s = texto("instalar-hs.sh")
    assert sorted(re.findall(r"^\s*ufw allow (\S+)", s, re.M)) == ["22/tcp", "443/tcp", "80/tcp"]
    assert "ufw default deny incoming" in s
    assert s.index("ufw allow 22/tcp") < s.index("ufw --force enable")
    assert re.search(r"reverse_proxy 127\.0\.0\.1:8790", texto("Caddyfile"))
    assert '.listen(PORTA, "127.0.0.1"' in texto("servico.mjs")
    for f in ("instalar-hs.sh", "Caddyfile", "servico.mjs"):
        assert "0.0.0.0" not in texto(f), f


def test_segredo_protegido_e_nunca_trocado():
    s = texto("instalar-hs.sh")
    bloco = s[s.index('if [ ! -s "$AMBIENTE" ]'):]
    assert "umask 077" in bloco[:bloco.index("ESTUDIO_TOKEN=")]
    assert re.search(r'chmod 600 "\$AMBIENTE"', s)
    assert not re.search(r"cat [^\n]*\$AMBIENTE|echo [^\n]*\$\{?\w*TOKEN", s), "a chave não pode aparecer na tela"


def test_nenhum_download_sem_soma():
    s = texto("instalar-hs.sh")
    curls = [l.strip() for l in s.splitlines() if re.search(r"\b(curl|wget)\b", l) and not l.strip().startswith(("#", "apt-get"))]
    fora = [l for l in curls if "127.0.0.1" not in l]
    assert len(fora) == 2, fora  # a função que confere a soma e a chave do Chrome (conferida pela digital)
    assert "sha256sum" in s and "EB4C1BFD4F042F6DDDCCEC917721F63BD38B4796" in s
    assert "--require-hashes" in s and "npm ci" in s and "npm install" not in s

    linhas = [l.split() for l in texto("baixados.txt").splitlines() if l and not l.startswith("#")]
    assert len(linhas) >= 10
    for soma, destino, url in linhas:
        assert re.fullmatch(r"[0-9a-f]{64}", soma), destino
        assert ".." not in destino and not destino.startswith("/")
        assert url.startswith("https://") and "/main/" not in url and "/latest/" not in url, url
    pacotes = [l for l in texto("requisitos-python.txt").splitlines() if l and not l.startswith("#")]
    assert all(re.fullmatch(r"[\w.-]+==\S+ --hash=sha256:[0-9a-f]{64}", l) for l in pacotes)
    assert {"faster-whisper", "sherpa_onnx", "onnxruntime"} <= {l.split("==")[0] for l in pacotes}
    musicas = json.loads(texto("musicas-cc0.json"))
    assert all(re.fullmatch(r"[0-9a-f]{64}", m.get("sha256", "")) for m in musicas)
    assert "sha256" in texto("instalar-musicas-cc0.mjs")


def test_modelos_que_o_servico_procura_ja_vem_instalados():
    """Se faltar um, o serviço baixa sozinho, sem conferir a soma."""
    s = texto("instalar-hs.sh") + texto("baixados.txt")
    for nome in ("modnet.onnx", "voz.onnx", "voz-segmentacao.onnx", "deep-filter"):
        assert nome in s, nome
    assert "HF_HUB_OFFLINE=1" in s


def test_primeira_execucao_na_vps_nova():
    """O que a revisão achou: a VPS nova atualiza sozinha no primeiro minuto e segura o apt; e uma
    queda no meio do swap deixava um arquivo sem assinatura que travava toda reexecução."""
    s = texto("instalar-hs.sh")
    apts = re.findall(r"^\s*apt-get .*", s, re.M)
    assert apts and all("${ESPERA_APT[@]}" in l for l in apts), apts
    assert "DPkg::Lock::Timeout=" in s
    assert s.index("mkswap /swap-hs-estudio.parcial") < s.index("mv /swap-hs-estudio.parcial /swap-hs-estudio")
    assert "trap" in s and "ERR" in s, "parar sem dizer onde não ajuda ninguém"
    assert "--silent" not in s and not re.search(r"caddy validate[^\n]*/dev/null", s)


def test_desinstalar_so_apaga_dado_com_pedido():
    s = texto("desinstalar-hs.sh")
    for linha in s.splitlines():
        if "rm -rf" in linha and "$DADOS" in linha:
            assert "APAGAR_DADOS" in linha or linha.startswith("  "), linha
    assert "--apagar-dados" in s


@pytest.mark.parametrize("nome", ["instalar-hs.sh", "desinstalar-hs.sh"])
def test_shellcheck(nome):
    exe = shutil.which("shellcheck")
    if not exe:
        pytest.skip("shellcheck não instalado")
    r = subprocess.run([exe, str(PASTA / nome)], capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stdout
