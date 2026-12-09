"""Preparar, enviar e descartar um e-mail pendente — o miolo compartilhado.

Saiu do `mcp_email` (`email_preparar`) e da rota `POST /email/pendentes/{id}/
enviar` para o Plano de envio da Nina (spec 2026-12-09-nina-plano-de-envio)
usar o MESMO caminho: assinatura da pessoa, rascunho no Outlook dela, hash do
rascunho RELIDO. As rotas continuam fazendo as próprias checagens (404/409);
aqui fica só o que as duas portas têm de fazer igual.
"""
from __future__ import annotations

import json
import logging

from app.email import assinatura, contas, graph
from app.email.regras import conteudo_do_rascunho, hash_rascunho

logger = logging.getLogger(__name__)

SQL_PENDENTE = (
    "SELECT id::text AS id, user_id::text AS user_id, caixa_de, graph_id, status, hash "
    "  FROM public.email_pendentes WHERE id = $1::uuid AND user_id = $2::uuid FOR UPDATE")


async def preparar_rascunho(conn, dono: str, agent_id: str, access: str, conta: str, de: str,
                            para: list[str], cc: list[str], assunto: str, corpo: str,
                            *, cartao: bool) -> tuple[str, bool, str]:
    """Cria o rascunho com a assinatura do dono e grava o pendente. Devolve
    `(pendente_id, assinatura_tem_imagens, graph_id)`. NÃO envia. Com `cartao` grava
    também o `email_aprovacao` na conversa (o caminho do Guardi)."""
    ass = await assinatura.carregar(conn, dono)
    gid = await graph.criar_rascunho(access, conta, de, para, cc, assunto,
                                     assinatura.montar_html(corpo, ass), html=True,
                                     anexos=assinatura.anexos_inline(ass))
    # O hash é o do rascunho RELIDO (o Graph normaliza o corpo) — o mesmo
    # cálculo que o cartão e o "Enviar" fazem.
    try:
        relido = await graph.ler(access, conta, de, gid, texto=True)
        anexos = await graph.listar_anexos(access, conta, de, gid)
    except Exception:
        # O rascunho já existe no Outlook: sem isto ficava órfão na pasta
        # Rascunhos de quem tentou (05/11, Welton e Gustavo).
        try:
            await graph.apagar(access, conta, de, gid)
        except Exception:  # noqa: BLE001
            logger.warning("Rascunho %s ficou órfão em %s", gid, de)
        raise
    try:
        pend = await conn.fetchval(
            "INSERT INTO public.email_pendentes (user_id, agent_id, caixa_de, para, cc, graph_id, hash, "
            "assinatura) VALUES ($1::uuid, $2, $3, $4::text[], $5::text[], $6, $7, $8) RETURNING id::text",
            dono, agent_id, de, para, cc, gid, hash_rascunho(de, relido, anexos), True)
    except Exception:
        # Nada no banco aponta para o rascunho: ou sai agora, pelo Graph, ou
        # fica órfão na pasta Rascunhos de quem pediu (revisão, 09/12).
        try:
            await graph.apagar(access, conta, de, gid)
        except Exception:  # noqa: BLE001
            logger.warning("Rascunho %s ficou órfão em %s", gid, de)
        raise
    if cartao:
        # O cartão é uma mensagem do agente na conversa: push e tempo real vêm
        # dos triggers que já existem (`trg_push_pendente`, `trg_notificar_*`).
        conv = await conn.fetchval(
            "INSERT INTO public.conversations (agent_id, user_id, role, content, media) "
            "VALUES ($1, $2::uuid, 'agent', $3, $4::text::jsonb) RETURNING id::text",
            agent_id, dono, f"✉️ E-mail aguardando sua aprovação: {assunto}",
            json.dumps([{"type": "email_aprovacao", "id": pend, "name": assunto,
                         "mimeType": "", "base64": ""}]))
        await conn.execute("UPDATE public.email_pendentes SET conversa_id = $2::uuid WHERE id = $1::uuid",
                           pend, conv)
    await contas.evento(conn, dono, agent_id, "preparar", de, gid, [*para, *cc])
    return pend, bool(ass["imagens"]), gid


async def enviar_relido(conn, p: dict, access: str, conta: str, msg: dict, anexos: list) -> str | None:
    """Manda o rascunho já relido e conferido. `None` = enviado; senão o motivo.

    ⚠️ Chamar FORA de transação: dentro dela o rollback desfazia o 'erro' e o
    e-mail voltava a 'pendente' (revisão de segurança)."""
    c = conteudo_do_rascunho(msg, anexos)
    falha: str | None = None
    try:
        await graph.enviar_rascunho(access, conta, p["caixa_de"], p["graph_id"])
    except graph.ErroGraph as e:
        falha = f"A Microsoft recusou o envio: {e}"
    except Exception as e:  # noqa: BLE001
        logger.exception("Envio %s falhou", p["id"])
        falha = f"Falha ao enviar ({type(e).__name__})"
    if falha:
        await conn.execute("UPDATE public.email_pendentes SET status = 'erro', erro = $2, "
                           "decidido_em = now() WHERE id = $1::uuid AND status = 'pendente'",
                           p["id"], falha[:300])
        await contas.evento(conn, p["user_id"], None, "enviar_erro", p["caixa_de"], p["graph_id"])
    else:
        await conn.execute("UPDATE public.email_pendentes SET status = 'enviado', decidido_em = now() "
                           " WHERE id = $1::uuid AND status = 'pendente'", p["id"])
        await contas.evento(conn, p["user_id"], None, "enviar", p["caixa_de"], p["graph_id"],
                            [*c["para"], *c["cc"]])
    return falha


async def enviar_pendente_por_id(conn, pend_id: str, user_id: str,
                                 hash_esperado: str | None) -> str | None:
    """O envio pelo Plano de envio: relê, confere o hash e manda. `None` =
    enviado; senão o motivo, em texto para o cartão. Sem `hash_esperado`
    compara com o gravado no preparo — é o que o cartão do plano mostrou."""
    p = await conn.fetchrow(SQL_PENDENTE, pend_id, user_id)
    if not p:
        return "E-mail não encontrado."
    p = dict(p)
    if p["status"] != "pendente":
        return f"Este e-mail já está {p['status']}."
    try:
        access, conta = await contas.access_token(conn, user_id)
    except contas.ErroConta as e:
        return str(e)
    try:
        msg = await graph.ler(access, conta, p["caixa_de"], p["graph_id"], texto=True)
        anexos = await graph.listar_anexos(access, conta, p["caixa_de"], p["graph_id"])
    except graph.ErroGraph:
        return "O rascunho não está mais no Outlook (apagado ou movido)."
    if hash_rascunho(p["caixa_de"], msg, anexos) != (hash_esperado or p["hash"]):
        return "O rascunho mudou no Outlook depois do cartão; não enviei."
    return await enviar_relido(conn, p, access, conta, msg, anexos)


async def descartar_pendente_por_id(conn, pend_id: str, user_id: str) -> None:
    """Apaga o rascunho no Outlook (já apagado = só log) e marca `descartado`."""
    p = await conn.fetchrow(SQL_PENDENTE, pend_id, user_id)
    if not p or p["status"] != "pendente":
        return
    try:
        access, conta = await contas.access_token(conn, user_id)
        await graph.apagar(access, conta, p["caixa_de"], p["graph_id"])
    except (contas.ErroConta, graph.ErroGraph) as e:
        logger.warning("Descartar %s: rascunho não apagado no Outlook: %s", pend_id, e)
    await conn.execute("UPDATE public.email_pendentes SET status = 'descartado', "
                       "decidido_em = now() WHERE id = $1::uuid AND status = 'pendente'", pend_id)
    await contas.evento(conn, user_id, None, "descartar", p["caixa_de"], p["graph_id"])
