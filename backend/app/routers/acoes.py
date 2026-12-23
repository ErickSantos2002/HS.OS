"""Confirmar ou cancelar a ação que o bot pessoal preparou num sistema.

⚠️ Única porta para o bot ALTERAR algo num sistema interno. Só o dono (404
para os outros); executa o `payload` gravado; linha travada contra clique
duplo; validade de 24 h.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from app import acoes
from app.agente_token import chave_publica_pem
from app.database import sessao
from app.dependencies import Usuario, usuario_atual
from app.sistemas.taskhs import ErroSistema

logger = logging.getLogger(__name__)
router = APIRouter(tags=["acoes"])

VALIDADE = timedelta(hours=24)


@router.get("/agente/chave-publica", response_class=PlainTextResponse)
async def chave_publica():
    """A chave PÚBLICA do token de agente — o que os sistemas precisam para conferir."""
    return chave_publica_pem()


async def _acao_do_dono(conn, acao_id: str, usuario: Usuario) -> dict:
    try:
        a = await conn.fetchrow(
            "SELECT a.id::text AS id, a.user_id::text AS user_id, a.agent_id, a.sistema, a.acao, "
            "       a.payload, a.resumo, a.status, a.erro, a.resultado, a.criado_em, p.email, "
            "       a.par_id::text AS par_id "
            "  FROM public.acoes_pendentes a JOIN public.profiles p ON p.id = a.user_id "
            " WHERE a.id = $1::uuid AND a.user_id = $2::uuid FOR UPDATE OF a",
            acao_id, usuario.id)
    except Exception:  # noqa: BLE001 — id malformado
        a = None
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ação não encontrada.")
    a = dict(a)
    if isinstance(a["payload"], str):
        a["payload"] = json.loads(a["payload"])
    if a["status"] == "pendente" and datetime.now(timezone.utc) - a["criado_em"] > VALIDADE:
        await conn.execute("UPDATE public.acoes_pendentes SET status = 'vencida', decidido_em = now() "
                           " WHERE id = $1::uuid AND status = 'pendente'", acao_id)
        a["status"] = "vencida"
    return a


def _saida(a: dict) -> dict:
    return {k: a[k] for k in ("id", "status", "sistema", "acao", "resumo", "payload", "resultado", "erro")}


# ── Cartão de lote (PK-51) ───────────────────────────────────────────────────
# ⚠️ Antes de `/acoes/{acao_id}`, que engoliria "lote" como se fosse um id.

class DecisaoDoLote(BaseModel):
    confirmar: list[str] = []
    cancelar: list[str] = []


async def _ler_lote(ids: list[str], usuario: Usuario) -> dict:
    """404 se UMA não for da pessoa: ninguém monta lote com ação alheia."""
    if not 0 < len(ids) <= acoes.TETO_LOTE:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"O lote vai de 1 a {acoes.TETO_LOTE} ações.")
    async with sessao(role="service_role") as conn:
        return {"itens": [_saida(await _acao_do_dono(conn, i, usuario)) for i in ids]}


async def _executar_lote(confirmar: list[str], cancelar: list[str], usuario: Usuario) -> None:
    """Uma por vez, na ordem do cartão, cada uma na SUA transação: validade, trava,
    permissão e registro são os mesmos do cartão avulso. A recusa de uma fica
    gravada nela e não impede as seguintes."""
    for ids, decidir in ((cancelar, cancelar_acao), (confirmar, confirmar_acao)):
        for i in ids:
            try:
                await decidir(i, usuario)
            except HTTPException as e:
                logger.info("Lote: ação %s não passou (%s)", i, e.status_code)


@router.get("/acoes/lote")
async def ver_lote(ids: str, usuario: Usuario = Depends(usuario_atual)):
    return await _ler_lote([i for i in ids.split(",") if i], usuario)


@router.post("/acoes/lote/decidir")
async def decidir_lote(corpo: DecisaoDoLote, usuario: Usuario = Depends(usuario_atual)):
    """Confirma umas e cancela outras; devolve a situação REAL de cada uma.

    `shield`: fechar o app no meio não pode cortar uma ação já em andamento no
    outro sistema — ela teria acontecido e voltaria a 'pendente' aqui."""
    confirmar, cancelar = list(dict.fromkeys(corpo.confirmar)), list(dict.fromkeys(corpo.cancelar))
    if set(confirmar) & set(cancelar):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A mesma ação veio para confirmar e cancelar.")
    todas = confirmar + cancelar
    lidas = await _ler_lote(todas, usuario)
    if any((i["sistema"], i["acao"]) in acoes.SOZINHAS for i in lidas["itens"]):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Nota se confirma uma por vez, no cartão dela.")
    await asyncio.shield(asyncio.ensure_future(_executar_lote(confirmar, cancelar, usuario)))
    return await _ler_lote(todas, usuario)


@router.get("/acoes/{acao_id}")
async def ver_acao(acao_id: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        return _saida(await _acao_do_dono(conn, acao_id, usuario))


@router.post("/acoes/{acao_id}/confirmar")
async def confirmar_acao(acao_id: str, usuario: Usuario = Depends(usuario_atual)):
    """⚠️ O erro é levantado FORA da transação: dentro dela, o rollback desfazia
    o `status='erro'` e a ação voltava a 'pendente', pronta para rodar de novo
    (revisão de segurança). Qualquer exceção do executor vira 'erro'."""
    falha: str | None = None
    conflito: str | None = None
    async with sessao(role="service_role") as conn:
        a = await _acao_do_dono(conn, acao_id, usuario)
        executor = acoes.EXECUTORES.get((a["sistema"], a["acao"]))
        if a["status"] != "pendente":
            # Sem raise aqui dentro: o 'vencida' gravado agora seria desfeito.
            conflito = f"Esta ação já está {a['status']}."
        elif not executor:
            conflito = "Ação desconhecida."
    if conflito:
        raise HTTPException(status.HTTP_409_CONFLICT, conflito)
    par_id = a.get("par_id")
    async with sessao(role="service_role") as conn:
        if par_id:
            # Cartão em par (Recusar | Aprovar): as DUAS linhas travadas juntas
            # e em ordem de id — travar na ordem do clique deixaria dois cliques
            # simultâneos esperando um pelo outro (deadlock).
            await conn.fetch("SELECT id FROM public.acoes_pendentes WHERE id = ANY($1::uuid[]) "
                             " ORDER BY id FOR UPDATE", [acao_id, par_id])
        a = await _acao_do_dono(conn, acao_id, usuario)
        if a["status"] != "pendente":
            raise HTTPException(status.HTTP_409_CONFLICT, f"Esta ação já está {a['status']}.")
        if par_id:
            outra = await _acao_do_dono(conn, par_id, usuario)
            if outra["status"] != "pendente":
                raise HTTPException(status.HTTP_409_CONFLICT,
                                    "A outra opção deste cartão já foi escolhida.")
        try:
            resultado = await executor(a["email"], a["agent_id"], a["payload"], dono=a["user_id"])
        except ErroSistema as e:
            falha = str(e)
        except Exception as e:  # noqa: BLE001
            logger.exception("Ação %s falhou", acao_id)
            falha = f"falha ao executar ({type(e).__name__})"
        if falha:
            await conn.execute("UPDATE public.acoes_pendentes SET status = 'erro', erro = $2, "
                               "decidido_em = now() WHERE id = $1::uuid AND status = 'pendente'",
                               acao_id, falha[:2000])
        else:
            await conn.execute("UPDATE public.acoes_pendentes SET status = 'feita', resultado = $2, "
                               "decidido_em = now() WHERE id = $1::uuid AND status = 'pendente'",
                               acao_id, resultado)
            if par_id:
                await conn.execute("UPDATE public.acoes_pendentes SET status = 'cancelada', decidido_em = now() "
                                   " WHERE id = $1::uuid AND status = 'pendente'", par_id)
    if falha:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, falha)
    return {"status": "feita", "resultado": resultado}


@router.post("/acoes/{acao_id}/cancelar")
async def cancelar_acao(acao_id: str, usuario: Usuario = Depends(usuario_atual)):
    conflito: str | None = None
    async with sessao(role="service_role") as conn:
        a = await _acao_do_dono(conn, acao_id, usuario)
        if a["status"] != "pendente":
            conflito = f"Esta ação já está {a['status']}."
        else:
            await conn.execute("UPDATE public.acoes_pendentes SET status = 'cancelada', decidido_em = now() "
                               " WHERE id = $1::uuid AND status = 'pendente'", acao_id)
    if conflito:
        raise HTTPException(status.HTTP_409_CONFLICT, conflito)
    return {"status": "cancelada"}


# ── Memória do PRÓPRIO bot (tela "Memória do bot") ───────────────────────────

from app import memoria_guardi as mg  # noqa: E402
from app import bau  # noqa: E402
from app.bots_pessoais import _linha  # noqa: E402
from app.parece_senha import parece_senha  # noqa: E402
from app.routers.mcp_bot import TETO_FATO, _gravar_memoria, _ler_memoria  # noqa: E402

async def _meu_bot_com_nome(usuario: Usuario) -> tuple[str, str]:
    """(agent_id, nome de exibição). O id é a chave; o nome é o que a pessoa
    escolheu em "Meu bot" (o `pip` do Erick) — é ele que a tela mostra."""
    async with sessao(role="service_role") as conn:
        linha = await conn.fetchrow(
            "SELECT agent_id, name FROM public.agent_profiles WHERE dono_id = $1::uuid", usuario.id)
    if not linha:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Você ainda não tem Guardi.")
    return linha["agent_id"], (linha["name"] or linha["agent_id"])


class LinhaMemoriaIn(BaseModel):
    atual: str = Field(max_length=2000)
    nova: str = Field(min_length=1, max_length=2000)


class RestaurarMemoriaIn(BaseModel):
    conteudo: str = Field(max_length=100_000)


def _estado(conteudo: str) -> dict:
    return {"linhas": mg.linhas(conteudo), "usado": len(conteudo), "teto": mg.TETO}


def _linha_conferida(conteudo: str, indice: int, atual: str | None) -> str:
    """A linha do índice, se ainda é a que a pessoa viu. ⚠️ O Guardi anota
    enquanto a tela está aberta: só o índice mexeria na linha errada."""
    todas = mg.linhas(conteudo)
    if not 0 <= indice < len(todas):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Linha não encontrada.")
    if atual is not None and todas[indice] != atual:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "A memória mudou enquanto você olhava. Atualize e tente de novo.")
    return todas[indice]


@router.get("/bots/memoria")
async def ver_memoria(usuario: Usuario = Depends(usuario_atual)):
    bot, nome = await _meu_bot_com_nome(usuario)
    return {"bot": bot, "bot_nome": nome, **_estado(await _ler_memoria(bot))}


@router.put("/bots/memoria/{indice}")
async def editar_linha_memoria(indice: int, dados: LinhaMemoriaIn, usuario: Usuario = Depends(usuario_atual)):
    bot, _ = await _meu_bot_com_nome(usuario)
    async with mg.trava(bot):
        conteudo = await _ler_memoria(bot)
        velha = _linha_conferida(conteudo, indice, dados.atual)
        texto = _linha(dados.nova, TETO_FATO)
        if not texto:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Escreva o que o Guardi deve lembrar.")
        if parece_senha(texto):
            raise HTTPException(status.HTTP_409_CONFLICT, "Isso parece uma senha. Guarde no FortiPAM, não na memória.")
        # A data fica: diz desde quando ele sabe. Se a pessoa mexeu nela, vale a dela.
        nova = texto if mg.data_de(texto) else mg.data_de(velha) + texto
        novo = mg.trocar(conteudo, [velha], nova)
        if len(novo) > mg.TETO and len(novo) > len(conteudo):
            raise HTTPException(status.HTTP_409_CONFLICT, "A memória está cheia. Apague ou encurte outra linha antes.")
        await _gravar_memoria(bot, novo)
        return _estado(novo)


@router.post("/bots/memoria/restaurar")
async def restaurar_memoria(dados: RestaurarMemoriaIn, usuario: Usuario = Depends(usuario_atual)):
    """Junta uma cópia baixada antes. Não apaga nada e não repete anotação."""
    bot, _ = await _meu_bot_com_nome(usuario)
    async with mg.trava(bot):
        copia = "".join(f"- {_linha(l, TETO_FATO + 12)}\n" for l in mg.linhas(dados.conteudo))
        if not copia:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Este arquivo não é uma cópia da memória do Guardi.")
        novo, entraram = mg.juntar(await _ler_memoria(bot) or mg.CABECALHO + "\n", copia)
        if len(novo) > mg.TETO and entraram:
            raise HTTPException(status.HTTP_409_CONFLICT,
                                "A cópia não cabe junto com o que já está na memória. Apague algumas linhas antes.")
        if entraram:
            await _gravar_memoria(bot, novo)
        return {**_estado(novo), "entraram": len(entraram)}


@router.delete("/bots/memoria/{indice}")
async def apagar_linha_memoria(indice: int, usuario: Usuario = Depends(usuario_atual),
                               atual: str | None = None):
    bot, _ = await _meu_bot_com_nome(usuario)
    async with mg.trava(bot):
        conteudo = await _ler_memoria(bot)
        novo = mg.trocar(conteudo, [_linha_conferida(conteudo, indice, atual)], None)
        await _gravar_memoria(bot, novo)
        return _estado(novo)


@router.delete("/bots/memoria")
async def apagar_memoria(usuario: Usuario = Depends(usuario_atual)):
    bot, _ = await _meu_bot_com_nome(usuario)
    async with mg.trava(bot):
        await _gravar_memoria(bot, mg.CABECALHO + "\n")
        return _estado(mg.CABECALHO + "\n")


# ── Baú de anotações do PRÓPRIO Guardi (#2828) ───────────────────────────────

async def _notas(conn, dono: str, q: str = "") -> dict:
    todas = await bau.todas(conn, dono)
    return {"ativo": True, "total": len(todas),
            "notas": [{"id": n["id"], "texto": n["texto"], "criado_em": n["criado_em"].isoformat()}
                      for n in bau.procurar(todas, q)[:200]]}


@router.get("/bots/notas")
async def ver_notas(usuario: Usuario = Depends(usuario_atual), q: str = ""):
    try:
        async with sessao(role="service_role") as conn:
            return await _notas(conn, usuario.id, q)
    except asyncpg.UndefinedTableError:      # antes da migração 065
        return {"ativo": False, "notas": [], "total": 0}


@router.delete("/bots/notas/{nota_id}")
async def apagar_nota(nota_id: int, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        saiu = await bau.apagar(conn, usuario.id, nota_id)
        restam = await _notas(conn, usuario.id)
    if saiu is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Esta anotação já não existe.")
    return restam
