"""Notificações push do navegador — inscrição, teste e cancelamento.

Web Push com VAPID. As chaves são **geradas localmente** e não custam nada:
`vapidkeys` ou `openssl` produzem o par, e o par identifica esta instalação
para o serviço de push do navegador. Não há terceiro cobrando.

⚠️ **Quem envia de verdade é o servidor**, a partir da mensagem gravada
(`app/push_envio.py`, spec 2026-11-03). Esta rota de envio fica só para o
próprio usuário: o botão de teste nas Configurações e o lembrete de status.

⚠️ Sem `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` no ambiente, o envio responde
503 e a tela não oferece o recurso. Ver `docs/DEPLOY.md`.
"""

from typing import Annotated

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app import push_envio
from app.push_regras import endpoint_de_push_valido
from app.database import sessao
from app.dependencies import Usuario, usuario_atual

router = APIRouter(prefix="/push", tags=["push"])


class InscricaoIn(BaseModel):
    endpoint: str = Field(min_length=1)
    p256dh: str = Field(min_length=1)
    auth: str = Field(min_length=1)
    user_agent: str | None = None
    # O app deste aparelho entende o push que só apaga avisos (067). O antigo
    # não manda isto, e fica de fora: mostraria uma notificação em branco.
    sabe_fechar: bool = False


class VendoIn(BaseModel):
    # Um id por aba. O app anterior a 22/12/2026 manda `endpoint` no lugar.
    aparelho: str | None = Field(default=None, min_length=1, max_length=100)
    endpoint: str | None = Field(default=None, min_length=1, max_length=2000)
    # Os apelidos da mesma conversa (`agente:nina`, `agente:openclaw:nina`).
    # Vazia = saiu da conversa, ou o app foi para o fundo.
    conversas: list[Annotated[str, Field(max_length=200)]] = Field(default_factory=list, max_length=10)


class EnvioIn(BaseModel):
    user_id: str
    title: str = "HS.OS"
    body: str = ""
    url: str | None = None
    tag: str | None = None


@router.get("/chave-publica")
async def chave_publica():
    """A chave que o navegador usa para se inscrever. Pública por definição."""
    publica, _priv, _s = push_envio.chaves()
    return {"publicKey": publica, "configurado": bool(publica)}


@router.put("/inscricao", status_code=status.HTTP_204_NO_CONTENT)
async def inscrever(dados: InscricaoIn, usuario: Usuario = Depends(usuario_atual)):
    """Registra o navegador deste usuário para receber push.

    Idempotente pelo `endpoint`: o navegador manda o mesmo a cada carregamento
    da página, e sem isto a tabela encheria de duplicatas do mesmo aparelho.

    ⚠️ **SSRF.** O servidor faz POST neste endpoint a cada mensagem. Só entra
    URL `https` de serviço de push conhecido (`endpoint_de_push_valido`) —
    senão qualquer logado apontava o backend para a rede interna.
    """
    if not endpoint_de_push_valido(dados.endpoint):
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            "Endpoint de push não reconhecido.")
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        await conn.execute(
            """
            INSERT INTO public.push_subscriptions
                (user_id, endpoint, p256dh, auth, user_agent, last_used_at)
            VALUES ($1::uuid, $2, $3, $4, $5, now())
            ON CONFLICT (endpoint) DO UPDATE SET
                user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
                auth = EXCLUDED.auth, last_used_at = now()
            """,
            usuario.id, dados.endpoint, dados.p256dh, dados.auth, dados.user_agent,
        )
    try:
        # À parte: sem a 067, a inscrição acima não pode falhar junto.
        async with sessao(role="service_role") as conn:
            await conn.execute(
                "UPDATE public.push_subscriptions SET sabe_fechar = $3 "
                " WHERE endpoint = $1 AND user_id = $2::uuid AND sabe_fechar IS DISTINCT FROM $3",
                dados.endpoint, usuario.id, dados.sabe_fechar)
    except asyncpg.UndefinedColumnError:
        pass


@router.put("/vendo", status_code=status.HTTP_204_NO_CONTENT)
async def vendo(dados: VendoIn, usuario: Usuario = Depends(usuario_atual)):
    """"Estou com esta conversa na tela", dito por qualquer aba (PK-28, PK-50).

    Cala os avisos da conversa em **todos** os aparelhos da pessoa e apaga os
    que já tinham chegado. Vale 40 s e a tela repete a cada 25: se o aparelho
    congelar sem avisar, a pessoa volta a ser notificada logo em seguida.
    """
    aparelho = dados.aparelho or dados.endpoint
    if not aparelho:
        return
    try:
        async with sessao(role="service_role") as conn:
            if dados.conversas:
                await conn.execute(
                    "INSERT INTO public.push_vendo (user_id, aparelho, conversas, ate) "
                    "VALUES ($1::uuid, $2, $3::text[], now() + interval '40 seconds') "
                    "ON CONFLICT (user_id, aparelho) DO UPDATE "
                    "   SET conversas = EXCLUDED.conversas, ate = EXCLUDED.ate",
                    usuario.id, aparelho, dados.conversas)
            else:
                # Leva junto as abas que morreram sem dizer "saí".
                await conn.execute(
                    "DELETE FROM public.push_vendo "
                    " WHERE user_id = $1::uuid AND (aparelho = $2 OR ate < now())",
                    usuario.id, aparelho)
    except asyncpg.UndefinedTableError:
        return   # sem a 067 o push segue como era
    if dados.conversas:
        push_envio.disparar(push_envio.fechar_avisos(usuario.id, dados.conversas))


@router.post("/enviar")
async def enviar(dados: EnvioIn, usuario: Usuario = Depends(usuario_atual)):
    """Manda uma notificação para os aparelhos **do próprio usuário**.

    ⚠️ Até 03/11/2026 aceitava qualquer `user_id` de qualquer pessoa logada —
    dava para pôr no celular de outra pessoa uma notificação com o título que
    se quisesse. Hoje só serve ao teste e ao lembrete de status, que são para
    si mesmo.
    """
    if dados.user_id != usuario.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            "Push de teste só vai para os seus aparelhos.")
    publica, privada, _ = push_envio.chaves()
    if not publica or not privada:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Push não configurado: faltam VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY.",
        )
    payload = {"title": dados.title, "body": dados.body, "url": dados.url, "tag": dados.tag}
    return await push_envio.enviar_para(usuario.id, payload)


@router.delete("/inscricao", status_code=status.HTTP_204_NO_CONTENT)
async def cancelar_inscricao(
    endpoint: str = Query(description="O endpoint devolvido pelo navegador."),
    usuario: Usuario = Depends(usuario_atual),
):
    """Remove a inscrição de push deste aparelho, se for de quem pede.

    ⚠️ **Exige login desde 03/11/2026** (esclarecimento 4 da spec). Desligar as
    notificações é por aparelho e apaga a inscrição; quem chama é o logout
    (antes de limpar o token) e o interruptor das Configurações. Sem login,
    quem soubesse o endpoint de outra pessoa a desinscrevia.
    """
    async with sessao(role="service_role") as conn:
        await conn.execute(
            "DELETE FROM public.push_subscriptions WHERE endpoint = $1 AND user_id = $2::uuid",
            endpoint, usuario.id,
        )


@router.get("/inscricoes/contagem")
async def contar_inscricoes(
    usuario: Usuario = Depends(usuario_atual),
    endpoint: str | None = Query(default=None,
                                 description="Conta só a inscrição deste aparelho."),
):
    """Quantos aparelhos meus estão inscritos — ou, com `endpoint`, se ESTE está.

    Com `endpoint` é a confirmação que a tela usa antes de deixar de mostrar a
    notificação local: sem ela, quem tinha inscrição no navegador e nenhuma no
    servidor perdia as duas.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        if endpoint:
            total = await conn.fetchval(
                "SELECT count(*) FROM public.push_subscriptions "
                "WHERE user_id = $1::uuid AND endpoint = $2",
                usuario.id, endpoint,
            )
        else:
            total = await conn.fetchval(
                "SELECT count(*) FROM public.push_subscriptions WHERE user_id = $1::uuid",
                usuario.id,
            )
    return {"count": total}
