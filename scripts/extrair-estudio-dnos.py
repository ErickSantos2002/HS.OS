#!/usr/bin/env python3
"""Tira arquivos do pacote do DN.OS, na versão mais nova, sem executar nada dele (#2801).

O pacote traz `catalogo.json` (cada caminho com os blobs e o intervalo de versões em
que cada um vale) e `historico.pack` (um pack do git). Este script indexa o pack num
repositório temporário e grava os arquivos pedidos.

    python scripts/extrair-estudio-dnos.py --pacote ~/projetos/dnos-pacote-1.1.1/pacote-dnos \\
        --destino /tmp/estudio src/lib/video/ src/lib/estudio-cartao.ts

Caminho terminado em `/` é pasta. `--so-listar` mostra sem gravar.
Serve também para comparar com uma versão futura: ver `estudio-video/ORIGEM.md`.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path, PurePosixPath, PureWindowsPath


def escolher(catalogo: dict, pedidos: list[str]) -> dict[str, str]:
    """`{caminho: blob}` do que vale na última versão. Pedido sem nada é erro."""
    ultima = len(catalogo["versoes"]) - 1
    vivos = {caminho: blob for caminho, faixas in catalogo["arquivos"].items()
             for blob, de, ate in faixas if de <= ultima <= ate}
    achados: dict[str, str] = {}
    for p in pedidos:
        daqui = ({c: b for c, b in vivos.items() if c.startswith(p)} if p.endswith("/")
                 else {p: vivos[p]} if p in vivos else {})
        if not daqui:
            raise SystemExit(f"não existe na última versão do pacote: {p}")
        achados.update(daqui)
    return achados


def destino_seguro(base: Path, caminho: str) -> Path:
    p = PurePosixPath(caminho)
    if p.is_absolute() or ".." in p.parts or PureWindowsPath(caminho).drive:
        raise SystemExit(f"caminho suspeito no catálogo: {caminho}")
    return base / p


def _git(repo: Path, *args: str, **kw) -> bytes:
    return subprocess.run(["git", f"--git-dir={repo}", *args], check=True, stdout=subprocess.PIPE, **kw).stdout


def ler_blobs(repo: Path, blobs: list[str]) -> dict[str, bytes]:
    """Um `git cat-file` só para todos: um por arquivo levava mais de um minuto."""
    saida = _git(repo, "cat-file", "--batch", input="\n".join(blobs).encode() + b"\n")
    lidos, i = {}, 0
    for b in blobs:
        fim = saida.index(b"\n", i)
        partes = saida[i:fim].split()
        if len(partes) != 3 or partes[1] != b"blob":
            raise SystemExit(f"o pacote não tem o conteúdo {b}")
        tam = int(partes[2])
        lidos[b] = saida[fim + 1:fim + 1 + tam]
        i = fim + 1 + tam + 1
    return lidos


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--pacote", type=Path, required=True)
    a.add_argument("--destino", type=Path)
    a.add_argument("--so-listar", action="store_true")
    a.add_argument("caminhos", nargs="+")
    arg = a.parse_args()
    if not arg.so_listar and not arg.destino:
        a.error("--destino é obrigatório sem --so-listar")

    catalogo = json.loads((arg.pacote / "catalogo.json").read_text(encoding="utf-8"))
    achados = escolher(catalogo, arg.caminhos)
    if arg.so_listar:
        print("\n".join(sorted(achados)))
        return
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "pacote.git"
        subprocess.run(["git", "init", "-q", "--bare", str(repo)], check=True)
        with open(arg.pacote / "historico.pack", "rb") as pack:
            _git(repo, "index-pack", "--stdin", stdin=pack)
        conteudo = ler_blobs(repo, sorted(set(achados.values())))
        for caminho, blob in achados.items():
            alvo = destino_seguro(arg.destino, caminho)
            alvo.parent.mkdir(parents=True, exist_ok=True)
            alvo.write_bytes(conteudo[blob])
    versao = catalogo["versoes"][-1].get("nome", "?")
    print(f"{len(achados)} arquivos da versão {versao} em {arg.destino}", file=sys.stderr)


if __name__ == "__main__":
    main()
