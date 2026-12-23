"""A cópia de segurança do HS.Estúdio no R2 (#2801).

⚠️ **A VPS de vídeo não tem credencial do R2.** O token de lá só se restringe por
bucket, não por prefixo, e não tem modo "escreve sem apagar". Então ela pede um
endereço assinado por arquivo e quem fala com o R2 em nome dela é esta API: quem
invadir aquela máquina não alcança o resto do R2 nem apaga ou troca o que já subiu.

    estudio/objetos/<sha256>       o conteúdo, uma vez só, nunca regravado
    estudio/listas/<quando>.json   uma por noite: que caminho tem que conteúdo

O nome do objeto é a soma dele. Por isso o mesmo arquivo não sobe duas vezes e
voltar a um dia anterior é só escolher outra lista.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import HTTPException, status
from pydantic import AfterValidator, BaseModel, Field

from app import armazenamento as arm
from app.database import sessao

logger = logging.getLogger(__name__)

BUCKET = "estudio"
OBJETOS, LISTAS = f"{BUCKET}/objetos/", f"{BUCKET}/listas/"
GUARDAR = timedelta(days=30)
GUARDAR_PELO_MENOS = 7
# Final sobe assim que fica pronto; a lista que o cita só fecha de madrugada.
CARENCIA = timedelta(days=2)
TAMANHO_MAXIMO = 5 * 1000 ** 3   # um PUT só do R2
ENVIAR_S, BAIXAR_S = 6 * 3600, 6 * 3600

SQL_REGISTRAR = """
    INSERT INTO public.backups_execucao (origem, ok, tamanho, detalhe) VALUES ($1, $2, $3, $4)
"""
SQL_BANCO = """
    SELECT jsonb_build_object(
      'pastas', (SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]') FROM public.estudio_pastas p),
      'projetos', (SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]') FROM public.estudio_projetos p),
      'acesso', (SELECT value FROM public.app_settings WHERE key = 'estudio_acesso'))::text
"""
_SEGMENTO = re.compile(r"[^/\\\x00-\x1f:]{1,200}")


def _caminho(v: str) -> str:
    if len(v) > 600 or any(p in (".", "..") or not _SEGMENTO.fullmatch(p) for p in v.split("/")):
        raise ValueError("caminho inválido")
    return v


Sha = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


class Objeto(BaseModel):
    sha256: Sha
    tamanho: int = Field(ge=0, le=TAMANHO_MAXIMO)
    md5: str = Field(pattern=r"^[A-Za-z0-9+/]{22}==$")


class Enviar(BaseModel):
    objetos: list[Objeto] = Field(max_length=200)


class Arquivo(BaseModel):
    caminho: Annotated[str, AfterValidator(_caminho)]
    sha256: Sha
    tamanho: int = Field(ge=0)
    mtime: int = 0


class Fechar(BaseModel):
    arquivos: list[Arquivo] = Field(max_length=200_000)


class Falhou(BaseModel):
    motivo: str


class Lista(BaseModel):
    dia: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class Baixar(BaseModel):
    objetos: list[Sha] = Field(max_length=200)


def chave_do_objeto(sha256: str) -> str:
    return arm.chave(BUCKET, f"objetos/{sha256}")


def chave_da_lista(quando: datetime) -> str:
    return arm.chave(BUCKET, f"listas/{quando.astimezone(timezone.utc):%Y-%m-%dT%H%M%SZ}.json")


async def _listas() -> list[str]:
    """As chaves, da mais nova para a mais velha."""
    return sorted((i["chave"] for i in await arm.listar(LISTAS, recursivo=True)), reverse=True)


async def _abrir(chave: str) -> dict:
    return json.loads(await arm.ler(chave) or b"")


async def registrar(ok: bool, tamanho: int | None, detalhe: str | None) -> None:
    async with sessao(role="service_role") as conn:
        await conn.execute(SQL_REGISTRAR, "estudio", ok, tamanho, detalhe[:500] if detalhe else None)


async def enviar(dados: Enviar) -> dict:
    saida = []
    for o in dados.objetos:
        chave = chave_do_objeto(o.sha256)
        guardado = await arm.cabecalho(chave)
        saida.append({"sha256": o.sha256, "url": None if guardado else await arm.url_put(
            chave, "application/octet-stream", o.tamanho, ENVIAR_S, o.md5)})
    return {"objetos": saida}


def _tem_projeto(arquivos) -> bool:
    return any(c.startswith(("projetos/", "lixeira/")) for c in arquivos)


async def fechar(dados: Fechar, agora: datetime | None = None) -> dict:
    """Só é cópia boa se tudo o que a lista cita está no R2, com o tamanho certo."""
    no_r2 = {i["nome"]: i["tamanho"] for i in await arm.listar(OBJETOS, recursivo=True)}
    faltam = sorted({a.sha256 for a in dados.arquivos if no_r2.get(a.sha256) != a.tamanho})
    if faltam:
        raise HTTPException(status.HTTP_409_CONFLICT, {"erro": f"{len(faltam)} arquivos não chegaram", "faltam": faltam[:200]})
    if not _tem_projeto(a.caminho for a in dados.arquivos):
        anteriores = await _listas()
        if anteriores and _tem_projeto(a["caminho"] for a in (await _abrir(anteriores[0]))["arquivos"]):
            raise HTTPException(status.HTTP_409_CONFLICT, {
                "erro": "nenhum projeto na pasta, e a cópia anterior tinha: confira o disco da VPS de vídeo", "faltam": []})
    async with sessao(role="service_role") as conn:
        banco = json.loads(await conn.fetchval(SQL_BANCO))
    quando = agora or datetime.now(timezone.utc)
    corpo = {"quando": quando.isoformat(), "banco": banco, "arquivos": [a.model_dump() for a in dados.arquivos]}
    await arm.gravar(chave_da_lista(quando), json.dumps(corpo, ensure_ascii=False).encode(), "application/json")
    total = sum({a.sha256: a.tamanho for a in dados.arquivos}.values())
    await registrar(True, total, f"{len(dados.arquivos)} arquivos")
    return {"arquivos": len(dados.arquivos), "bytes": total}


async def limpar(agora: datetime | None = None) -> int:
    """Tira lista velha e o conteúdo que nenhuma lista guardada usa.

    ⚠️ Lista que não abre interrompe tudo: sem saber o que ela cita, qualquer
    objeto pode ser dela."""
    agora = agora or datetime.now(timezone.utc)
    listas = await _listas()
    corte = chave_da_lista(agora - GUARDAR)
    ficam = [k for n, k in enumerate(listas) if n < GUARDAR_PELO_MENOS or k >= corte]
    usados: set[str] = set()
    for k in ficam:
        usados |= {a["sha256"] for a in (await _abrir(k))["arquivos"]}
    if not usados:
        return 0
    tirar = [i["chave"] for i in await arm.listar(OBJETOS, recursivo=True)
             if i["nome"] not in usados and i.get("modificado") and i["modificado"] < agora - CARENCIA]
    for k in [*listas[len(ficam):], *tirar]:
        await arm.apagar(k)
    return len(tirar)


async def limpar_sem_derrubar() -> None:
    try:
        if n := await limpar():
            logger.info("Cópia do estúdio: %s objetos sem uso saíram do R2.", n)
    except Exception as e:  # noqa: BLE001 — a cópia já está feita; sobra só espaço ocupado
        logger.warning("Cópia do estúdio: limpeza não terminou: %s", e)


async def lista(dados: Lista) -> dict:
    for k in await _listas():
        if not dados.dia or k.startswith(LISTAS + dados.dia):
            return await _abrir(k)
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Não há cópia desse dia.")


async def baixar(dados: Baixar) -> dict:
    return {"urls": {s: await arm.url_get(chave_do_objeto(s), BAIXAR_S) for s in dados.objetos}}


async def url_do_final(copia: dict | None, nome: str) -> str | None:
    """Link para baixar o final guardado, ou `None` se o R2 não o tem."""
    sha256 = str((copia or {}).get("sha256") or "")
    if not re.fullmatch(r"[0-9a-f]{64}", sha256):
        return None
    guardado = await arm.cabecalho(chave_do_objeto(sha256))
    if guardado is None or guardado.tamanho != copia.get("tamanho"):
        return None
    return await arm.url_get(chave_do_objeto(sha256), 3600, nome, False)
