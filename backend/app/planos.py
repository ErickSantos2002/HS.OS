"""Plano de envio da Nina — spec `docs/superpowers/specs/2026-12-09-nina-plano-de-envio-design.md`.

O Nicholson pediu um "Oráculo" que mandasse DM e e-mail e abrisse canal direto
da conversa (28/11/2026); o Erick decidiu que é a Nina quem ganha as mãos. Ela
PREPARA, a pedido dele, um único cartão com itens de quatro tipos — recado
pelo Guardi, e-mail da caixa dele, criar canal, escrever em canal — e nada
sai sem o clique em "Enviar tudo".

⚠️ Três regras que este módulo segura:
- **Nasce inteiro ou não nasce.** `resolver` devolve os problemas de TODOS os
  itens e `preparar` só roda sem nenhum: um plano pela metade faria o
  Nicholson aprovar o recado achando que o e-mail ia junto.
- **Quem é quem vem do cadastro**, nunca do modelo: a Nina escreve "Ellen" e o
  endereço sai de `profiles`. Endereço literal fora do cadastro passa, marcado.
- **Um item que falha não desfaz os outros.** Cada item roda na própria
  sessão e grava o próprio resultado.

Quem pede (crachá) e se pode pedir é assunto do `mcp_plano`; aqui o
`remetente_id` já chega conferido.
"""
from __future__ import annotations

import json
import logging
from datetime import timedelta

from fastapi import HTTPException

from app import canais, recados
from app.database import sessao
from app.email import contas, graph, rascunho
from app.email import regras
from app.email.regras import validar_enderecos
from app.realtime import hub, topico_canal
from app.recados import Pessoa, _chave, primeiro
from app.routers import channels

logger = logging.getLogger(__name__)

AGENTES_COM_PLANO = ("nina",)
MAX_ITENS = 20
TETO_TITULO = 200
TETO_CORPO = 20000
MAX_MEMBROS = 50
VALIDADE = timedelta(hours=24)
MEDIA_PLANO = "plano_envio"
TIPOS = ("recado", "email", "canal_criar", "canal_escrever")

SQL_PLANO = ("INSERT INTO public.planos_envio (agent_id, remetente_id, titulo, criado_em) "
             "VALUES ($1, $2::uuid, $3, $4) RETURNING id::text")
SQL_ITEM = ("INSERT INTO public.planos_envio_itens (plano_id, ordem, tipo, dados, ref_id) "
            "VALUES ($1::uuid, $2, $3, $4::text::jsonb, $5::uuid) RETURNING id::text")
SQL_CONVERSA = ("INSERT INTO public.conversations (agent_id, user_id, role, content, media) "
                "VALUES ($1, $2::uuid, 'agent', $3, $4::text::jsonb) RETURNING id::text")
SQL_LIGAR_CARTAO = "UPDATE public.planos_envio SET mensagem_id = $2::uuid WHERE id = $1::uuid"
SQL_ENVIAR = ("UPDATE public.planos_envio SET status = 'enviado', decidido_em = now() "
              " WHERE id = $1::uuid AND remetente_id = $2::uuid AND status = 'pendente' "
              "   AND criado_em > $3 RETURNING id::text")
SQL_CANCELAR = ("UPDATE public.planos_envio SET status = 'cancelado', decidido_em = now() "
                " WHERE id = $1::uuid AND remetente_id = $2::uuid AND status = 'pendente' "
                "RETURNING id::text")
SQL_VENCER = ("UPDATE public.planos_envio SET status = 'vencido', decidido_em = now() "
              " WHERE id = $1::uuid AND status = 'pendente' AND criado_em <= $2")
SQL_VER = ("SELECT id::text AS id, agent_id, remetente_id::text AS remetente_id, titulo, status, "
           "       criado_em, decidido_em FROM public.planos_envio "
           " WHERE id = $1::uuid AND remetente_id = $2::uuid")
SQL_ITENS = ("SELECT id::text AS id, ordem, tipo, dados, ref_id::text AS ref_id, marcado, status, erro "
             "  FROM public.planos_envio_itens WHERE plano_id = $1::uuid ORDER BY ordem")
SQL_ITEM_STATUS = ("UPDATE public.planos_envio_itens SET status = $2, erro = $3, "
                   "       marcado = ($2 <> 'pulado') WHERE id = $1::uuid")
SQL_NOME = "SELECT COALESCE(full_name, '') FROM public.profiles WHERE id = $1::uuid"


# ── Puro ─────────────────────────────────────────────────────────────────────

def _texto(v) -> str:
    return str(v or "").strip()


def validar_itens(itens) -> list[str]:
    """A forma e os tetos, sem banco. Lista vazia = ok."""
    if not isinstance(itens, list) or not 1 <= len(itens) <= MAX_ITENS:
        return [f"De 1 a {MAX_ITENS} itens por plano."]
    erros = []
    for n, it in enumerate(itens, 1):
        tipo = it.get("tipo") if isinstance(it, dict) else None
        if tipo not in TIPOS:
            erros.append(f"item {n}: tipo tem de ser um de {', '.join(TIPOS)}")
            continue
        if tipo == "recado":
            dest = it.get("destinatarios")
            if not isinstance(dest, list) or not 1 <= len(dest) <= recados.MAX_DESTINATARIOS:
                erros.append(f"item {n}: recado com 1 a {recados.MAX_DESTINATARIOS} destinatários")
            if not _texto(it.get("assunto")) or len(_texto(it.get("assunto"))) > recados.TETO_ASSUNTO:
                erros.append(f"item {n}: assunto obrigatório, até {recados.TETO_ASSUNTO} caracteres")
            if not _texto(it.get("texto")) or len(_texto(it.get("texto"))) > recados.TETO_TEXTO:
                erros.append(f"item {n}: texto obrigatório, até {recados.TETO_TEXTO} caracteres")
        elif tipo == "email":
            if not isinstance(it.get("para"), list) or not it["para"]:
                erros.append(f"item {n}: e-mail sem destinatário")
            if not _texto(it.get("assunto")):
                erros.append(f"item {n}: e-mail sem assunto")
            if not _texto(it.get("corpo")) or len(_texto(it.get("corpo"))) > TETO_CORPO:
                erros.append(f"item {n}: corpo obrigatório, até {TETO_CORPO} caracteres")
        elif tipo == "canal_criar":
            if not _texto(it.get("nome")) or len(_texto(it.get("nome"))) > 80:
                erros.append(f"item {n}: nome do canal obrigatório, até 80 caracteres")
            mem = it.get("membros")
            if not isinstance(mem, list) or not 1 <= len(mem) <= MAX_MEMBROS:
                erros.append(f"item {n}: canal com 1 a {MAX_MEMBROS} membros")
        elif tipo == "canal_escrever":
            if not _texto(it.get("canal")):
                erros.append(f"item {n}: qual canal?")
            if not _texto(it.get("texto")) or len(_texto(it.get("texto"))) > recados.TETO_TEXTO:
                erros.append(f"item {n}: texto obrigatório, até {recados.TETO_TEXTO} caracteres")
    return erros


def assinar(texto: str, remetente: str | None) -> str:
    """A mensagem da Nina em canal sempre diz por quem foi."""
    return f"{texto.strip()}\n\n— a pedido do {primeiro(remetente)}"


def _dados(v) -> dict:
    return json.loads(v) if isinstance(v, str) else dict(v or {})


# ── Resolver ─────────────────────────────────────────────────────────────────

def _enderecos(pedidos: list[str], ativos: list[Pessoa]) -> tuple[list[dict], list[str]]:
    saida, erros = [], []
    por_email = {p.email.lower(): p for p in ativos if p.email}
    for pedido in pedidos:
        pedido = _texto(pedido)
        if not pedido:
            continue
        if "@" in pedido:
            try:
                [e] = validar_enderecos([pedido])
            except ValueError as ex:
                erros.append(f"{pedido}: {ex}")
                continue
            p = por_email.get(e)
            saida.append({"nome": p.nome if p else None, "email": e, "fora_do_cadastro": p is None})
            continue
        ok, errs = recados.resolver_destinatarios([pedido], ativos, rotulo="no cadastro")
        erros += errs
        saida += [{"nome": p.nome, "email": p.email, "fora_do_cadastro": False} for p in ok]
    return saida, erros


async def resolver(conn, remetente_id: str, itens: list[dict]) -> tuple[list[dict], list[str]]:
    """Cada item com os `dados` resolvidos — o que o cartão mostra e o envio usa —
    ou a lista de TODOS os problemas. Não grava nada."""
    com_guardi = await recados.pessoas_com_guardi(conn)
    ativos = await recados.pessoas_ativas(conn)
    resolvidos, problemas = [], []
    canais_novos: set[str] = set()
    conta = None
    if any(it.get("tipo") == "email" for it in itens):
        try:
            _, conta = await contas.access_token(conn, remetente_id)
        except contas.ErroConta:
            problemas.append("o Nicholson ainda não conectou o e-mail (Configurações → Perfil); "
                             "sem isso, e-mail não sai da caixa dele")
    for it in itens:
        tipo = it["tipo"]
        if tipo == "recado":
            ok, errs = recados.resolver_destinatarios(it["destinatarios"], com_guardi)
            if any(p.id == remetente_id for p in ok):
                errs.append("quem pediu não recebe recado de si mesmo")
            problemas += errs
            dados = {"destinatarios": [{"id": p.id, "nome": p.nome} for p in ok],
                     "assunto": _texto(it["assunto"]), "texto": _texto(it["texto"]),
                     "pede_resposta": bool(it.get("pede_resposta"))}
        elif tipo == "email":
            para, e1 = _enderecos(it["para"], ativos)
            cc, e2 = _enderecos(it.get("cc") or [], ativos)
            problemas += e1 + e2
            # Sem repetir: "Ellen" e o e-mail dela são a mesma pessoa; quem
            # está no Para não vai de novo no Cc.
            vistos: set[str] = set()
            para = [x for x in para if not (x["email"] in vistos or vistos.add(x["email"]))]
            cc = [x for x in cc if not (x["email"] in vistos or vistos.add(x["email"]))]
            if len(para) + len(cc) > regras.MAX_DESTINATARIOS:
                problemas.append(f"e-mail \"{_texto(it['assunto'])}\": no máximo "
                                 f"{regras.MAX_DESTINATARIOS} destinatários somando Para e Cc")
            dados = {"de": conta, "para": para, "cc": cc, "assunto": _texto(it["assunto"]),
                     "corpo": _texto(it["corpo"])}
        elif tipo == "canal_criar":
            nome = _texto(it["nome"])
            if await canais.canal_existe(conn, nome):
                problemas.append(f"já existe um canal {nome}")
            elif _chave(nome) in canais_novos:
                problemas.append(f"o plano cria o canal {nome} duas vezes")
            canais_novos.add(_chave(nome))
            ok, errs = recados.resolver_destinatarios(it["membros"], ativos, rotulo="no cadastro")
            problemas += errs
            dados = {"nome": nome, "descricao": _texto(it.get("descricao")) or None,
                     "membros": [{"id": p.id, "nome": p.nome} for p in ok if p.id != remetente_id],
                     "primeira_mensagem": _texto(it.get("primeira_mensagem")) or None}
        else:
            canal, erro = await canais.canal_do_remetente(conn, remetente_id, _texto(it["canal"]))
            if erro:
                problemas.append(erro)
            dados = {"canal": {"id": canal["id"], "nome": canal["name"]} if canal else None,
                     "texto": _texto(it["texto"])}
        resolvidos.append({"tipo": tipo, "dados": dados})
    return resolvidos, problemas


# ── Preparar ─────────────────────────────────────────────────────────────────

async def preparar(conn, agent_id: str, remetente_id: str, titulo: str, resolvidos: list[dict],
                   agora) -> str:
    """Grava o plano, os itens e o cartão. NÃO envia.

    ⚠️ O rascunho no Outlook nasce ANTES da transação (é rede); se a gravação
    falhar depois, os rascunhos criados são descartados — senão ficariam
    órfãos na pasta Rascunhos do CEO."""
    refs: list[str | None] = []
    # (caixa, graph_id) em memória: se a gravação falhar, a sessão está
    # abortada e descartar pelo banco falharia — apaga direto pelo Graph.
    rascunhos: list[tuple[str, str]] = []
    try:
        if any(r["tipo"] == "email" for r in resolvidos):
            access, conta = await contas.access_token(conn, remetente_id)
        for r in resolvidos:
            if r["tipo"] != "email":
                refs.append(None)
                continue
            d = r["dados"]
            de = d["de"] or conta
            pid, _, gid = await rascunho.preparar_rascunho(
                conn, remetente_id, agent_id, access, conta, de,
                [x["email"] for x in d["para"]], [x["email"] for x in d["cc"]],
                d["assunto"], d["corpo"], cartao=False)
            refs.append(pid)
            rascunhos.append((de, gid))
        async with conn.transaction():
            for n, r in enumerate(resolvidos):
                if r["tipo"] == "recado":
                    d = r["dados"]
                    refs[n] = await recados.preparar(
                        conn, agent_id, remetente_id,
                        [Pessoa(x["id"], x["nome"], "", "") for x in d["destinatarios"]],
                        d["assunto"], d["texto"], d["pede_resposta"], agora, cartao=False)
            plano = await conn.fetchval(SQL_PLANO, agent_id, remetente_id, titulo, agora)
            for n, r in enumerate(resolvidos):
                await conn.fetchval(SQL_ITEM, plano, n, r["tipo"], json.dumps(r["dados"]), refs[n])
            conv = await conn.fetchval(
                SQL_CONVERSA, agent_id, remetente_id, f"🗂️ Plano de envio aguardando você: {titulo}",
                json.dumps([{"type": MEDIA_PLANO, "id": plano, "name": titulo,
                             "mimeType": "", "base64": ""}]))
            await conn.execute(SQL_LIGAR_CARTAO, plano, conv)
        return plano
    except Exception:
        for de, gid in rascunhos:
            try:
                await graph.apagar(access, conta, de, gid)
            except Exception:  # noqa: BLE001
                logger.warning("Rascunho %s do plano ficou órfão em %s", gid, de)
        raise


# ── Enviar, cancelar, ver ────────────────────────────────────────────────────

def _publicar_no_tempo_real(channel_id: str, saida) -> None:
    if saida is not None:
        hub.publicar(topico_canal(channel_id), "mensagem", saida.model_dump())


async def _desistir(conn, item: dict, quem: str) -> None:
    """Item desmarcado (ou plano cancelado): o que já existe fora do plano some."""
    if item["tipo"] == "recado" and item["ref_id"]:
        await recados.cancelar(conn, item["ref_id"], quem)
    elif item["tipo"] == "email" and item["ref_id"]:
        await rascunho.descartar_pendente_por_id(conn, item["ref_id"], quem)


async def _executar(conn, plano: dict, item: dict, quem: str, agora) -> tuple[str, str | None]:
    """Um item, num SAVEPOINT. Devolve `(status, erro)`; nunca levanta.

    ⚠️ Sem o savepoint, um erro de Postgres no meio do item deixava a sessão
    abortada: o status não gravava, os itens seguintes não rodavam e o plano
    ficava `enviado` pela metade, sem aceitar novo clique (revisão, 09/12)."""
    try:
        async with conn.transaction():
            return await _executar_cru(conn, plano, item, quem, agora)
    except HTTPException as e:
        return "erro", str(e.detail)
    except Exception as e:  # noqa: BLE001
        logger.exception("Item %s do plano %s falhou", item["id"], plano["id"])
        return "erro", f"Falha interna ({type(e).__name__})."


async def _executar_cru(conn, plano: dict, item: dict, quem: str, agora) -> tuple[str, str | None]:
    d = _dados(item["dados"])
    if item["tipo"] == "recado":
        r = await recados.enviar(conn, item["ref_id"], quem, d["pede_resposta"], agora)
        if r is None:
            return "erro", "O recado não estava mais aguardando envio."
        if not r["enviados"]:
            return "erro", "Ninguém recebeu: " + ", ".join(r["pulados"]) + " sem Guardi agora."
        if r["pulados"]:
            return "enviado", "Não chegou a: " + ", ".join(r["pulados"]) + " (sem Guardi agora)."
        return "enviado", None
    if item["tipo"] == "email":
        falha = await rascunho.enviar_pendente_por_id(conn, item["ref_id"], quem, None)
        return ("erro", falha) if falha else ("enviado", None)
    nome_rem = await conn.fetchval(SQL_NOME, quem)
    autor = channels._nome_de_exibicao(plano["agent_id"])
    if item["tipo"] == "canal_criar":
        # Conferido de novo: não há UNIQUE em `channels.name`, e entre o cartão
        # e o clique outro plano ou o admin pode ter criado o mesmo nome.
        if await canais.canal_existe(conn, d["nome"]):
            return "erro", f"Já existe um canal {d['nome']}; não criei outro."
        async with conn.transaction():
            canal = await channels.criar_canal(
                conn, quem, "colaborador", d["nome"], d.get("descricao"), "private",
                [m["id"] for m in d["membros"]], [], False, [])
            saida = None
            if d.get("primeira_mensagem"):
                saida = await channels.publicar_como_agente(
                    conn, canal["id"], plano["agent_id"], autor,
                    assinar(d["primeira_mensagem"], nome_rem))
        _publicar_no_tempo_real(canal["id"], saida)
        return "enviado", None
    # canal_escrever: relido agora — ele pode ter saído do canal depois do cartão.
    canal, erro = await canais.canal_do_remetente(conn, quem, d["canal"]["id"])
    if erro:
        return "erro", erro
    saida = await channels.publicar_como_agente(conn, canal["id"], plano["agent_id"], autor,
                                                assinar(d["texto"], nome_rem))
    _publicar_no_tempo_real(canal["id"], saida)
    return "enviado", None


async def enviar(plano_id: str, quem: str, marcados: list[str], agora) -> dict | None:
    """O clique em Enviar tudo. `None` = não estava pendente para `quem` (outro
    remetente, já decidido ou vencido) — a rota responde 409."""
    async with sessao(role="service_role") as conn:
        if not await conn.fetchval(SQL_ENVIAR, plano_id, quem, agora - VALIDADE):
            return None
        plano = dict(await conn.fetchrow(SQL_VER, plano_id, quem))
        itens = [dict(i) for i in await conn.fetch(SQL_ITENS, plano_id)]
    marcados_set = set(marcados)
    saida = []
    for item in itens:
        # Cada item na própria sessão: o erro de um não desfaz o que já saiu.
        async with sessao(role="service_role") as conn:
            if item["id"] in marcados_set:
                st, erro = await _executar(conn, plano, item, quem, agora)
            else:
                await _desistir(conn, item, quem)
                st, erro = "pulado", None
            await conn.execute(SQL_ITEM_STATUS, item["id"], st, erro)
        saida.append({"id": item["id"], "status": st, "erro": erro})
    return {"itens": saida}


async def cancelar(conn, plano_id: str, quem: str) -> bool:
    if not await conn.fetchval(SQL_CANCELAR, plano_id, quem):
        return False
    for item in [dict(i) for i in await conn.fetch(SQL_ITENS, plano_id)]:
        await _desistir(conn, item, quem)
        await conn.execute(SQL_ITEM_STATUS, item["id"], "pulado", None)
    return True


async def ver(conn, plano_id: str, quem: str, agora) -> dict | None:
    """O cartão, só para o remetente. Pendente fora do prazo vira `vencido`."""
    await conn.execute(SQL_VENCER, plano_id, agora - VALIDADE)
    p = await conn.fetchrow(SQL_VER, plano_id, quem)
    if not p:
        return None
    out = dict(p)
    out["itens"] = [{**dict(i), "dados": _dados(i["dados"])} for i in await conn.fetch(SQL_ITENS, plano_id)]
    return out
