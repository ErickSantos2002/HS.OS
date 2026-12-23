"""Histórico de conversa com agente — substitui as consultas diretas a
`public.conversations` feitas por `frontend/src/lib/chat-persistence.ts`.

A tabela guarda o histórico **do lado do HS.OS**, que não é o mesmo do gateway:
o gateway tem a sessão do agente (com toolCall, toolResult e raciocínio), e aqui
fica só o par usuário/agente que a tela mostra. São visões diferentes do mesmo
diálogo, e a tela sempre leu daqui — não do gateway.

Tudo é escopado ao usuário do token. A tabela tem RLS por `auth.uid()`, mas o
filtro explícito por `user_id` fica assim mesmo: é a regra de negócio (cada um vê
a própria conversa), não só a defesa.
"""

import asyncio
import json
import logging
import re
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app import recusa_escrita, velocidade, voz_entrega
from app import feedback as feedback_mod
from app.andamento import acoes_do_turno, conversas_entre_agentes
from app.agentes.regras_base import (CARIMBO_PLATAFORMA, CARIMBO_SEM_IDENTIDADE, carimbo,
                                      com_carimbo, neutralizar)
from app.anexos import Anexo, linha_de_anexo
from app.arquivos_da_conversa import arquivos_da_conversa
from app.database import sessao
from app.dependencies import (Usuario, agente_visivel, exige_papel,
                              normalizar_agent_id, usuario_atual)
from app import alerta_provedor
from app import erros_de_pedido
from app.gateway.falhas import (classe_da_falha, eh_reserva_da_finalizacao,
                                 traduzir_falhas)
from app.gateway import config as cfg
from app.gateway.client import (ErroGateway, chave_de_sessao, obter_cliente,
                                obter_cliente_de_espera)
from app.integracoes import exige_segredo
from app.realtime import hub, topico_usuario
from app.conversas_anteriores import (CONVERSA_ATUAL, SQL_RESETS, limites_do_trecho,
                                      pedidos, recortar_conversas)
from app.recibos import eh_uuid, estado_no_agente
from app.varredura.regras import CABECALHOS_VARREDURA

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/conversations", tags=["conversations"])

# A tela carrega esta quantidade ao abrir e usa o mesmo número para decidir se
# há mais páginas — `INITIAL_PAGE_SIZE` do `chat-persistence.ts`.
_PAGINA_INICIAL = 50
_LIMITE_MAXIMO = 200

_COLUNAS = """
    id::text AS id, agent_id, role, content, media,
    to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS created_at
"""


class MensagemOut(BaseModel):
    id: str
    agent_id: str
    role: str  # user | agent
    content: str = ""
    media: list[dict] | None = None
    created_at: str
    # O visto da pergunta (spec 2026-10-14): só em `role="user"`, e só no
    # histórico — as outras rotas devolvem `None`.
    recibo: str | None = None
    # Só na resposta de quem acabou de escrever uma recusa ("não precisa"): os
    # cartões que ela cancelou, para a tela redesenhá-los na hora.
    acoes_canceladas: list[str] | None = None


class PaginaOut(BaseModel):
    messages: list[MensagemOut]
    # Verdadeiro quando a página veio cheia: a tela usa isto para decidir se
    # mostra o "carregar mais".
    has_more: bool


class MensagemIn(BaseModel):
    role: str
    content: str = ""
    media: list[dict] | None = None
    # A tela gera o horário junto com a mensagem otimista e o manda para cá, para
    # que a ordem na tela e no banco não briguem quando a rede atrasa.
    created_at: str | None = None


_PAPEIS = {"user", "agent"}


def _instante(valor: str | None, campo: str) -> datetime | None:
    """ISO da tela → `datetime`.

    O asyncpg **não aceita string** em coluna `timestamptz`, mesmo com o cast
    `::timestamptz` no SQL: ele infere o tipo do parâmetro pela query e exige um
    `datetime`. Passando string, estoura `DataError` e vira 500 — que é erro de
    servidor para o que na verdade é entrada malformada.

    O `Z` do `toISOString()` do JavaScript é aceito pelo `fromisoformat` a partir
    do Python 3.11.
    """
    if valor is None:
        return None
    try:
        return datetime.fromisoformat(valor)
    except ValueError:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"`{campo}` precisa ser um timestamp ISO válido (ex.: 2026-08-06T14:30:00Z).",
        )


async def _ultimo_reset(conn, user_id: str, agent_id: str):
    """Quando esta pessoa pediu para recomeçar a conversa com este agente.

    ⚠️ **É filtro de tela, não exclusão.** `conversations` guarda tudo; o que a
    marca faz é dizer a partir de onde mostrar. Auditar é consultar a tabela sem
    este filtro — ver `009_limpar_sessao.sql`.
    """
    return await conn.fetchval(
        "SELECT max(created_at) FROM public.conversation_resets "
        " WHERE user_id = $1::uuid AND agent_id = $2",
        user_id, agent_id,
    )


def _para_saida(linha) -> MensagemOut:
    d = dict(linha)
    bruto = d.get("media")
    # `media` é jsonb: o driver devolve string. Uma mensagem só sempre virou
    # lista, porque a tela aceita as duas formas e normalizar aqui evita o
    # `Array.isArray` do outro lado.
    midia = None
    if bruto:
        valor = json.loads(bruto) if isinstance(bruto, str) else bruto
        midia = valor if isinstance(valor, list) else [valor]
    return MensagemOut(
        id=d["id"],
        agent_id=d["agent_id"],
        role=d["role"],
        content=d.get("content") or "",
        media=midia,
        created_at=d["created_at"],
    )


@router.get("/minhas/respostas", response_model=list[MensagemOut])
async def minhas_respostas(
    usuario: Usuario = Depends(usuario_atual),
    limite: int = Query(default=500, ge=1, le=1000),
):
    """Tudo que os agentes já responderam a esta pessoa, de todos eles juntos.

    A aba de artefatos varre essas respostas atrás de blocos de código, e por
    isso precisa cruzar agentes — o histórico por agente não serve.

    ⚠️ **Precisa vir antes de `GET /{agent_id}`**, senão "minhas" é lido como
    nome de agente e esta rota nunca é alcançada.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"""
            SELECT {_COLUNAS}
              FROM public.conversations
             WHERE user_id = $1::uuid AND role = 'agent'
             ORDER BY created_at DESC
             LIMIT $2
            """,
            usuario.id, limite,
        )
    return [_para_saida(l) for l in linhas]


@router.get("/ultimas/por-agente")
async def ultimas_por_agente(
    usuario: Usuario = Depends(usuario_atual),
    agent_ids: str = Query(default="", description="Ids separados por vírgula."),
):
    """A última mensagem de cada agente na minha conversa — a prévia da lista.

    ⚠️ **Antes de `GET /{agent_id}`**, senão "ultimas" vira id de agente.

    A agregação continua na função `get_agents_last_activity` do banco: ela já
    existia e reimplementá-la aqui criaria duas versões da mesma conta.
    """
    ids = [a.strip() for a in agent_ids.split(",") if a.strip()]
    if not ids:
        return []
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            "SELECT * FROM public.get_agents_last_activity($1::text[], $2::uuid)",
            ids, usuario.id,
        )
    return json.loads(json.dumps([dict(l) for l in linhas], default=str))


@router.get("/{agent_id}/respostas", response_model=list[MensagemOut])
async def respostas_do_agente(
    agent_id: str,
    usuario: Usuario = Depends(agente_visivel),
    depois: str | None = Query(default=None, description="Só o que veio depois deste instante."),
    com_codigo: bool = Query(default=False, description="Só as que contêm bloco de código."),
    limite: int = Query(default=200, ge=1, le=500),
):
    """As respostas deste agente para mim, em ordem cronológica.

    Dois usos, e por isso os dois filtros:

    - o `chat-sender` pergunta "veio algo **depois** deste instante?" enquanto
      espera a resposta — daí o `depois`
    - a aba de artefatos procura mensagens com bloco de código — daí o
      `com_codigo`, que era um `.or()` com cinco `ilike` do lado do cliente

    ⚠️ **Antes de `GET /{agent_id}`** não é preciso: "respostas" é o segundo
    segmento, e `/{agent_id}` só casa com um. Mas vale lembrar que
    `/{agent_id}/algo` **casaria** com uma rota `/{a}/{b}` declarada antes.
    """
    condicoes = ["user_id = $1::uuid", "agent_id = $2", "role = 'agent'"]
    args: list = [usuario.id, agent_id]
    async with sessao(role="authenticated", user_id=usuario.id) as _c:
        _reset = await _ultimo_reset(_c, usuario.id, agent_id)
    if _reset is not None:
        args.append(_reset)
        condicoes.append(f"created_at > ${len(args)}")
    if depois:
        args.append(depois)
        condicoes.append(f"created_at > ${len(args)}::text::timestamptz")
    if com_codigo:
        # Os cinco tipos que a tela sabe renderizar como artefato.
        condicoes.append(
            "(content ILIKE '%```html%' OR content ILIKE '%```svg%' "
            " OR content ILIKE '%```jsx%' OR content ILIKE '%```tsx%' "
            " OR content ILIKE '%```react%')"
        )

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"SELECT {_COLUNAS} FROM public.conversations "
            f" WHERE {' AND '.join(condicoes)} ORDER BY created_at "
            f" LIMIT ${len(args) + 1}",
            *args, limite,
        )
    return [_para_saida(l) for l in linhas]


@router.delete("/mensagem/{mensagem_id}", status_code=status.HTTP_204_NO_CONTENT)
async def excluir_mensagem(mensagem_id: str, usuario: Usuario = Depends(usuario_atual)):
    """Apaga uma mensagem da minha conversa.

    O `user_id` entra no WHERE: apagar mensagem de outra pessoa responde 404 em
    vez de depender de a policy estar escrita como se espera.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        marca = await conn.execute(
            "DELETE FROM public.conversations WHERE id = $1::uuid AND user_id = $2::uuid",
            mensagem_id, usuario.id,
        )
    if marca.rsplit(" ", 1)[-1] == "0":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mensagem não encontrada.")


# ─────────────────────────────────────────────────────────────────────────────
# Conversas anteriores — só leitura (spec 2026-10-14)
# ─────────────────────────────────────────────────────────────────────────────


def _iso(dt) -> str:
    """Mesmo formato do `_COLUNAS`: UTC, milissegundos, `Z`."""
    dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


class ConversaAnteriorOut(BaseModel):
    id: str          # uuid do reset que a encerrou — o identificador
    ate: str
    inicio: str
    titulo: str
    mensagens: int


@router.get("/{agent_id}/anteriores", response_model=list[ConversaAnteriorOut])
async def conversas_anteriores(agent_id: str, usuario: Usuario = Depends(agente_visivel)):
    """As conversas que "Nova conversa" encerrou, da mais nova à mais antiga.

    Só leitura e só da própria pessoa — o RLS de `conversations` e de
    `conversation_resets` garante. O recorte é `app/conversas_anteriores.py`.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        resets = [dict(r) for r in await conn.fetch(SQL_RESETS, usuario.id, agent_id)]
        if not resets:
            return []
        msgs = [dict(r) for r in await conn.fetch(
            "SELECT role, content, created_at FROM public.conversations "
            " WHERE agent_id = $1 AND user_id = $2::uuid AND created_at <= $3 "
            " ORDER BY created_at",
            agent_id, usuario.id, resets[-1]["created_at"])]
    return [ConversaAnteriorOut(id=c["id"], ate=_iso(c["ate"]), inicio=_iso(c["inicio"]),
                                titulo=c["titulo"], mensagens=c["mensagens"])
            for c in recortar_conversas(resets, msgs)]


class PedidoOut(BaseModel):
    id: str
    quando: str
    conversa: str    # uuid do reset que a encerrou, ou "atual"
    pedido: str
    resposta: str | None = None


@router.get("/{agent_id}/pedidos", response_model=list[PedidoOut])
async def listar_pedidos(agent_id: str, usuario: Usuario = Depends(agente_visivel)):
    """O que a pessoa pediu a este agente e o começo de cada resposta (#2981).

    Atravessa o "Nova conversa". Lê as últimas 600 mensagens, só da própria
    pessoa (RLS). O recorte é `app/conversas_anteriores.py`.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        resets = [dict(r) for r in await conn.fetch(SQL_RESETS, usuario.id, agent_id)]
        linhas = await conn.fetch(
            "SELECT id::text AS id, role, left(content, 1000) AS content, created_at "
            "  FROM public.conversations WHERE agent_id = $1 AND user_id = $2::uuid "
            " ORDER BY created_at DESC LIMIT 600", agent_id, usuario.id)
    return [PedidoOut(**{**p, "quando": _iso(p["quando"])})
            for p in pedidos(resets, [dict(l) for l in reversed(linhas)])]


@router.get("/{agent_id}/anteriores/{reset_id}", response_model=list[MensagemOut])
async def conversa_anterior(agent_id: str, reset_id: str,
                            usuario: Usuario = Depends(agente_visivel)):
    """As mensagens de uma conversa encerrada, em ordem, até 500.

    `reset_id` que não seja desta pessoa com este agente é 404 — a lista de
    resets já vem filtrada pelos dois.
    """
    if reset_id == CONVERSA_ATUAL:
        # As 500 MAIS NOVAS: a conversa atual pode ter meses, e o que se
        # procura nela costuma ser recente.
        async with sessao(role="authenticated", user_id=usuario.id) as conn:
            linhas = await conn.fetch(
                f"SELECT {_COLUNAS} FROM public.conversations "
                " WHERE agent_id = $1 AND user_id = $2::uuid "
                "   AND ($3::timestamptz IS NULL OR created_at > $3) "
                " ORDER BY created_at DESC LIMIT 500",
                agent_id, usuario.id, await _ultimo_reset(conn, usuario.id, agent_id))
        return [_para_saida(l) for l in reversed(linhas)]
    if not eh_uuid(reset_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversa não encontrada.")
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        resets = [dict(r) for r in await conn.fetch(SQL_RESETS, usuario.id, agent_id)]
        limites = limites_do_trecho(resets, reset_id)
        if limites is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversa não encontrada.")
        depois_de, ate = limites
        linhas = await conn.fetch(
            f"SELECT {_COLUNAS} FROM public.conversations "
            " WHERE agent_id = $1 AND user_id = $2::uuid "
            "   AND created_at <= $3 AND ($4::timestamptz IS NULL OR created_at > $4) "
            " ORDER BY created_at LIMIT 500",
            agent_id, usuario.id, ate, depois_de)
    return [_para_saida(l) for l in linhas]


class MensagemComArquivoOut(BaseModel):
    id: str
    created_at: str
    author_name: str
    attachments: list[dict]


@router.get("/{agent_id}/arquivos", response_model=list[MensagemComArquivoOut])
async def arquivos(agent_id: str, usuario: Usuario = Depends(agente_visivel),
                   limite: int = Query(default=500, ge=1, le=1000)):
    """O painel "Arquivos" da conversa: o que a pessoa e o agente trocaram.

    Atravessa o "Nova conversa" de propósito — `_ultimo_reset` não entra. O
    pedido (Lidisay, 15/10/2026) é saber o que já foi mandado ao agente, e o
    recomeço não apaga o que foi mandado. O recorte e a saída, no formato da
    rota do canal, são `app/arquivos_da_conversa.py`.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"SELECT {_COLUNAS} FROM public.conversations "
            " WHERE agent_id = $1 AND user_id = $2::uuid "
            "   AND media IS NOT NULL AND media NOT IN ('[]'::jsonb, 'null'::jsonb) "
            " ORDER BY created_at DESC LIMIT $3",
            agent_id, usuario.id, limite)
        nome = await conn.fetchval(
            "SELECT name FROM public.agent_profiles WHERE agent_id = $1", agent_id)
    return arquivos_da_conversa([dict(l) for l in linhas], nome or agent_id)


@router.get("/{agent_id}", response_model=PaginaOut)
async def historico(
    agent_id: str,
    usuario: Usuario = Depends(agente_visivel),
    limite: int = Query(default=_PAGINA_INICIAL, ge=1, le=_LIMITE_MAXIMO),
    antes_de: str | None = Query(
        default=None,
        description="Timestamp ISO. Traz o que é mais antigo que isto — a paginação para trás.",
    ),
):
    """Página do histórico, do mais novo para o mais antigo.

    A ordem invertida é de propósito e vem do código herdado: para mostrar as 50
    últimas é preciso ordenar decrescente e limitar; quem inverte para exibir é a
    tela. Ordenar crescente traria as 50 **primeiras**, que é o oposto do que se
    quer ao abrir uma conversa.
    """
    condicoes = ["agent_id = $1", "user_id = $2::uuid"]
    args: list = [agent_id, usuario.id]
    # ⚠️ A tela mostra só o que veio depois do último "Limpar". As mensagens
    # anteriores continuam na tabela — ver `_ultimo_reset`.
    async with sessao(role="authenticated", user_id=usuario.id) as _c:
        _reset = await _ultimo_reset(_c, usuario.id, agent_id)
    if _reset is not None:
        args.append(_reset)
        condicoes.append(f"created_at > ${len(args)}")
    corte = _instante(antes_de, "antes_de")
    if corte is not None:
        condicoes.append(f"created_at < ${len(args) + 1}")
        args.append(corte)

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"SELECT {_COLUNAS} FROM public.conversations "
            f"WHERE {' AND '.join(condicoes)} "
            f"ORDER BY created_at DESC LIMIT ${len(args) + 1}",
            *args, limite,
        )

    saida = [_para_saida(l) for l in linhas]
    perguntas = [m.id for m in saida if m.role == "user"]
    if perguntas:
        async with sessao(role="authenticated", user_id=usuario.id) as conn:
            runs = {
                r["pergunta_id"]: r["criado_em"]
                for r in await conn.fetch(
                    "SELECT pergunta_id::text AS pergunta_id, criado_em FROM public.agent_runs "
                    " WHERE pergunta_id = ANY($1::uuid[])", perguntas)
            }
            # Paginando para trás, a resposta da pergunta mais nova da página
            # pode estar fora dela. Sem `antes_de` a página já é a mais nova.
            resposta_apos = False
            if corte is not None:
                resposta_apos = bool(await conn.fetchval(
                    "SELECT EXISTS(SELECT 1 FROM public.conversations "
                    " WHERE agent_id = $1 AND user_id = $2::uuid AND role = 'agent' "
                    "   AND created_at > $3)",
                    agent_id, usuario.id,
                    datetime.fromisoformat(saida[0].created_at.replace("Z", "+00:00"))))
        recibos = _recibos_do_agente([m.model_dump() for m in saida], runs,
                                     datetime.now(timezone.utc), resposta_apos)
        for m in saida:
            m.recibo = recibos.get(m.id)
    return PaginaOut(messages=saida, has_more=len(linhas) == limite)


def _recibos_do_agente(linhas, runs: dict, agora, resposta_apos_a_pagina: bool) -> dict[str, str]:
    """Visto de cada pergunta da página. `linhas` vem DECRESCENTE.

    ⚠️ Azul é "há resposta do agente depois", não "o run tem `message_id`" —
    o `/recuperar` grava resposta sem preencher o run. Ver `app/recibos.py`.
    """
    saida: dict[str, str] = {}
    resposta_depois = resposta_apos_a_pagina
    for l in linhas:
        if l["role"] == "agent":
            resposta_depois = True
            continue
        saida[l["id"]] = estado_no_agente(resposta_depois, runs.get(l["id"]), agora)
    return saida


async def _exige_feedback_do_guardi(agent_id: str, usuario: Usuario) -> None:
    """423 quando a pessoa fala com o PRÓPRIO Guardi com a avaliação vencida
    (spec 2026-12-08-feedback-obrigatorio). Só os caminhos da pessoa chamam
    isto — lembrete, varredura e recado seguem por `disparar_turno` direto."""
    async with sessao(role="service_role") as conn:
        travado = await feedback_mod.guardi_bloqueado(
            conn, normalizar_agent_id(agent_id), usuario.id, datetime.now(timezone.utc))
    if travado:
        raise HTTPException(
            status.HTTP_423_LOCKED,
            "Responda a avaliação do Guardi para voltar a conversar com ele.",
        )


@router.post("/{agent_id}", response_model=MensagemOut, status_code=status.HTTP_201_CREATED)
async def anexar(
    agent_id: str,
    dados: MensagemIn,
    usuario: Usuario = Depends(agente_visivel),
):
    """Grava uma mensagem e devolve a linha persistida.

    Devolver a linha inteira não é luxo: a tela troca a mensagem otimista pela
    persistida usando o `id` que sai daqui, e sem isso ficariam duas bolhas
    iguais na conversa.
    """
    if dados.role == "user":
        await _exige_feedback_do_guardi(agent_id, usuario)
    if dados.role not in _PAPEIS:
        # O CHECK da tabela só admite user|agent. Barrar aqui dá mensagem
        # legível em vez de erro de constraint.
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"role inválido. Use um de: {', '.join(sorted(_PAPEIS))}.",
        )

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linha = await conn.fetchrow(
            f"""
            INSERT INTO public.conversations (agent_id, user_id, role, content, media, created_at)
            VALUES ($1, $2::uuid, $3, $4, $5::text::jsonb, COALESCE($6, now()))
            RETURNING {_COLUNAS}
            """,
            agent_id, usuario.id, dados.role, dados.content,
            json.dumps(dados.media) if dados.media else None,
            # ⚠️ Mensagem da PESSOA leva o horário do servidor: o relógio do PC
            # não é confiável. Em 05/11/2026 os do Welton e do Gustavo estavam
            # ~66 s atrasados, e a mensagem nova ficava gravada ANTES da resposta
            # do bot que eles tinham acabado de ler (a resposta usa o servidor).
            None if dados.role == "user" else _instante(dados.created_at, "created_at"),
        )
    saida = _para_saida(linha)
    if dados.role == "user":
        # Depois do commit da mensagem: a recusa se mede pela posição dela na conversa.
        saida.acoes_canceladas = await recusa_escrita.cancelar_por_recusa(
            usuario.id, agent_id, saida.id, dados.content) or None
    return saida


class LimpezaOut(BaseModel):
    mensagens_arquivadas: int
    sessao_zerada: bool
    detalhe: str | None = None


@router.post("/{agent_id}/limpar", response_model=LimpezaOut)
async def limpar_sessao(agent_id: str, usuario: Usuario = Depends(agente_visivel)):
    """Encerra a conversa atual e começa outra — **sem apagar nada**.

    ⚠️ **Este endpoint faz o oposto do que o antigo fazia, e é essa a correção.**
    Até 19/08/2026 o botão "Limpar" apagava `conversations` para sempre e
    **não** tocava na sessão do gateway. O comentário de lá dizia que limpar a
    tela não deveria fazer o agente esquecer. Na prática: sumia o que interessa
    guardar (o histórico, para auditoria) e mantinha o que a pessoa quer zerar
    (a memória do agente). Quem clicava para recomeçar continuava conversando
    com alguém que lembrava de tudo.

    Agora são dois movimentos:

    1. **Marca o ponto de recomeço** em `conversation_resets`. A tela passa a
       mostrar só o que vier depois; a tabela `conversations` continua inteira.
    2. **Derruba a sessão no gateway** (`sessions.delete`), que é o que faz o
       agente de fato começar do zero. O gateway ainda arquiva a sessão do lado
       dele antes de remover.

    ⚠️ **Falha no gateway não impede o recomeço, mas é registrada.** Sem isso,
    "limpei e ele continua lembrando" viraria mistério; com o `sessao_zerada`
    em `false` a resposta já diz o que houve.
    """
    chave = _chave_sessao(agent_id, usuario.id)

    zerada, detalhe = False, None
    try:
        c = await cfg.carregar()
        if c.configurado:
            await obter_cliente(c.url, c.token).chamar("sessions.delete", {"key": chave})
            zerada = True
        else:
            detalhe = "Gateway não configurado — o agente não esqueceu a conversa."
    except (ErroGateway, OSError) as e:
        detalhe = f"A sessão do agente não pôde ser encerrada: {e}"
        logger.warning("sessions.delete falhou em %s: %s", chave, e)

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        quantas = await conn.fetchval(
            "SELECT count(*) FROM public.conversations "
            " WHERE agent_id = $1 AND user_id = $2::uuid",
            agent_id, usuario.id,
        ) or 0
        await conn.execute(
            "INSERT INTO public.conversation_resets "
            "  (user_id, agent_id, mensagens, sessao_zerada) VALUES ($1::uuid,$2,$3,$4)",
            usuario.id, agent_id, quantas, zerada,
        )

    logger.info("Conversa %s/%s recomeçada — %d mensagem(ns) arquivada(s), sessão zerada=%s",
                usuario.id, agent_id, quantas, zerada)
    return LimpezaOut(mensagens_arquivadas=quantas, sessao_zerada=zerada, detalhe=detalhe)


@router.delete("/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
async def apagar_de_vez(
    agent_id: str,
    user_id: str = Query(description="De quem é a conversa a apagar."),
    _: Usuario = Depends(exige_papel("administrador")),
):
    """Apaga a conversa **de verdade**, e por isso é do administrador.

    ⚠️ **Não é o que o botão "Limpar" faz** — aquele agora usa `POST /limpar`, que
    preserva tudo. Esta rota existe para exclusão real (pedido de remoção de
    dado, limpeza de teste) e destrói o histórico sem recuperação: o gateway
    também já não tem a sessão se ela foi encerrada antes.
    """
    async with sessao(role="service_role") as conn:
        marca = await conn.execute(
            "DELETE FROM public.conversations WHERE agent_id = $1 AND user_id = $2::uuid",
            agent_id, user_id,
        )
    logger.warning("Conversa %s/%s APAGADA definitivamente (%s)", user_id, agent_id, marca)


# ─────────────────────────────────────────────────────────────────────────────
# Envio ao agente e espera pela resposta
# ─────────────────────────────────────────────────────────────────────────────
#
# O desenho antigo era HTTP com SSE: o navegador abria `/v1/chat/completions`
# e via a resposta se formando. Essa rota é 404 no gateway atual, e o
# substituto (`chat.send`) é assíncrono — devolve `runId` e pronto.
#
# Aqui a resposta volta por **long-poll**, não por polling burro: `agent.wait`
# segura a conexão até o agente terminar ou até estourar o `timeoutMs`. Na
# prática a latência é a do agente, não a do intervalo de pergunta. O front
# chama `/reply` em laço enquanto vier `status: "executando"`.
#
# Streaming de verdade (ver o texto aparecendo token a token) exige assinar
# eventos no WebSocket e empurrar para o navegador. Fica para depois da entrega
# — é melhoria de percepção, não de capacidade.


def _chave_sessao(agent_id: str, user_id: str) -> str:
    """Uma sessão de gateway por usuário, por agente.

    ⚠️ A chave tem que vir **composta**: `agent:<agentId>:<sufixo>`. Mandar só o
    sufixo com `agentId` junto é recusado com
    `agentId "X" does not match session key "Y"` — o gateway extrai o agente da
    própria chave e confere. (Sem `agentId`, ele aceita a chave crua e assume o
    agente padrão, que é como uma sondagem acabou mandando mensagem para a
    `nina` por engano.)

    O sufixo é o id do usuário: sem isso, duas pessoas falando com o mesmo
    agente cairiam na mesma sessão e leriam o histórico uma da outra. Ele é
    estável de propósito — conversa de DM tem memória.
    """
    return chave_de_sessao(agent_id, f"hsos-{user_id}")


# O agente recebe uma linha por anexo e lê o conteúdo pelo `ler_anexo` do
# `hsos-anexos`. Colar o conteúdo aqui estouraria o contexto com uma planilha
# de um mês — e cairia nos cortes silenciosos já catalogados no CLAUDE.md.
_INSTRUCAO_ANEXO = "(Para ler um anexo, use a ferramenta ler_anexo com o id.)"

SQL_ANEXOS_DA_CONVERSA = """
    SELECT id::text AS id, caminho, nome, mime, tamanho, contexto,
           channel_id::text AS channel_id, agent_id, dono_conversa::text AS dono_conversa
      FROM public.anexos
     WHERE id = ANY($1::uuid[]) AND contexto = 'conversa_agente'
       AND agent_id = $2 AND dono_conversa = $3::uuid
     ORDER BY created_at
"""


def mensagem_com_anexos(texto: str, anexos: list[Anexo]) -> str:
    """O texto da pessoa + uma linha `[anexo: …]` por arquivo, no fim."""
    if not anexos:
        return texto
    linhas = "\n".join(linha_de_anexo(a) for a in anexos)
    return f"{texto}\n\n{_INSTRUCAO_ANEXO}\n{linhas}"


def _ids_validos(media: list[dict] | None) -> list[str]:
    """Ids de `media` que são UUID de verdade.

    Um id malformado faria o `$1::uuid[]` estourar em 500; `UUID(...)` em
    try/except, como `buscar_anexo` faz, descarta em vez de estourar.
    """
    ids: list[str] = []
    for m in media or []:
        if not isinstance(m, dict) or not m.get("id"):
            continue
        try:
            ids.append(str(UUID(str(m["id"]))))
        except ValueError:
            continue
    return ids


# ⚠️ **O Guardi não via o clique no cartão.** Ele prepara a ação, a pessoa
# confirma ou descarta no HS.OS, e nada disso voltava à sessão: em 13/11/2026 o
# `erick-bot` seguiu perguntando "confirmo ou descarto?" duas mensagens depois
# de o card já ter sido criado. O que a pessoa decidiu desde o último envio vai
# junto do próximo, escrito pelo servidor — nunca pelo payload do cliente.
SQL_DECISOES_DESDE_O_ULTIMO_ENVIO = """
SELECT a.status, a.resumo, a.erro
  FROM public.acoes_pendentes a
 WHERE a.user_id = $1::uuid AND a.agent_id = $2
   AND a.status IN ('feita', 'cancelada', 'erro')
   AND a.decidido_em > now() - interval '1 day'
   AND a.decidido_em > COALESCE(
         (SELECT max(r.criado_em) FROM public.agent_runs r
           WHERE r.user_id = $1::uuid AND r.agent_id = $2), '-infinity')
 ORDER BY a.decidido_em
 LIMIT 10
"""

_ROTULO_DECISAO = {"feita": "confirmado e feito", "cancelada": "descartado",
                   "erro": "confirmado, mas falhou"}


def _uma_linha(t: str | None, teto: int) -> str:
    t = " ".join(str(t or "").split())
    return t if len(t) <= teto else t[: teto - 1] + "…"


def mensagem_com_decisoes(texto: str, decisoes: list[dict]) -> str:
    """O texto + o que a pessoa fez com os cartões desde a última mensagem."""
    if not decisoes:
        return texto
    linhas = []
    for d in decisoes:
        linha = f"- {_ROTULO_DECISAO.get(d['status'], d['status'])}: {_uma_linha(d['resumo'], 200)}"
        if d["status"] == "erro" and d.get("erro"):
            linha += f" ({_uma_linha(d['erro'], 200)})"
        linhas.append(linha)
    return (f"{texto}\n\n[HS.OS: cartões que a pessoa já decidiu desde a sua última mensagem — "
            "não pergunte de novo sobre eles]\n" + "\n".join(linhas))


async def _decisoes_desde_o_ultimo_envio(agent_id: str, user_id: str) -> list[dict]:
    """Melhor esforço: falhar aqui não pode impedir a mensagem de sair."""
    try:
        async with sessao(role="service_role") as conn:
            return [dict(l) for l in await conn.fetch(SQL_DECISOES_DESDE_O_ULTIMO_ENVIO,
                                                      user_id, agent_id)]
    except Exception:
        logger.warning("decisões de cartão para %s/%s não lidas", agent_id, user_id, exc_info=True)
        return []


class EnvioIn(BaseModel):
    content: str = Field(min_length=1)
    media: list[dict] | None = None
    # A mensagem da pessoa que este envio responde — liga o run à pergunta para
    # o visto. Valor que não seja uuid (bolha otimista) é ignorado.
    pergunta_id: str | None = None


class EnvioOut(BaseModel):
    run_id: str


class RespostaOut(BaseModel):
    # executando | pronta | erro
    status: str
    message: MensagemOut | None = None
    detalhe: str | None = None


def _texto_unido(m) -> str:
    c = m.get("content")
    return c if isinstance(c, str) else "\n".join(
        b.get("text", "") for b in (c or []) if isinstance(b, dict) and b.get("type") == "text")


_MARCA_ENTRE_SESSOES = "[inter-session message]"

# Linhas que são sinal para o gateway, nunca texto para a pessoa. Só o
# `NO_REPLY` era tirado; os outros três passavam (análise de 23/11, item 01-34).
_SENTINELAS = frozenset({"NO_REPLY", "HEARTBEAT_OK", "REPLY_SKIP", "ANNOUNCE_SKIP"})


def _de_outra_sessao(m) -> bool:
    """Mensagem da conversa entre agentes (`sessions_send`), não da pessoa.

    ⚠️ **A 10.34 marca na proveniência** (`provenance.kind = "inter_session"`,
    conferido no `dist/` em 16/12/2026) — a pergunta que chega e, às vezes, a
    resposta do agente a ela. O prefixo do texto é a reserva caso um upgrade
    tire o campo. Ver PK-16 nos testes.
    """
    prov = m.get("provenance") or (m.get("__openclaw") or {}).get("provenance") or {}
    if isinstance(prov, dict) and prov.get("kind") == "inter_session":
        return True
    return (_texto_unido(m) or "").lstrip().lower().startswith(_MARCA_ENTRE_SESSOES)


def _nao_e_da_pessoa(m) -> bool:
    """`user` que não foi a pessoa: o pedido do runtime ou a fala de outra sessão."""
    return _sintetico(m) or _de_outra_sessao(m)


def _so_no_reply(m) -> bool:
    linhas = [l.strip() for l in (_texto_unido(m) or "").splitlines() if l.strip()]
    return linhas == ["NO_REPLY"]


def _eh_reserva(m) -> bool:
    """A reserva da finalização da 10.34 — pela marca estrutural no
    `idempotencyKey` (`<run>:settled-finalization-fallback`) ou, se um upgrade a
    tirar, pela frase."""
    chave = m.get("idempotencyKey") or (m.get("__openclaw") or {}).get("idempotencyKey") or ""
    return (chave.endswith(":settled-finalization-fallback")
            or eh_reserva_da_finalizacao(_texto_unido(m)))


def _texto_da_resposta(mensagens: list, desde_seq: int, *, recuo: bool = True) -> str:
    """O texto do agente depois do nosso envio — **só o turno final**.

    O histórico do gateway traz `toolCall` e `toolResult` junto, e nada disso vai
    para a tela. Mas filtrar por `role == assistant` não bastava, e essa era a
    diferença entre o que este docstring prometia e o que o código fazia.

    ⚠️ **O agente escreve entre uma ferramenta e outra, e tudo isso era gravado
    como se fosse a resposta.** Em 17/08/2026 o CEO leu, dentro das respostas,
    "deixa eu checar o schema das propostas", "o operador `~~*` não funciona com
    enum" e "minha query estava invertida". Não é o agente sendo indiscreto: são
    mensagens `assistant` legítimas, uma por rodada de ferramenta, que este
    juntador concatenava.

    Tentei consertar pelos arquivos do agente **duas vezes** — instrução no
    `AGENTS.md` e depois no `SOUL.md`, com as frases proibidas listadas. Segurou
    no caminho curto e vazou de novo assim que uma consulta falhou no meio: o
    modelo trata "explicar o tropeço" como transparência. Instrução não alcança
    esse instante; a costura, sim.

    O corte é o `seq` da última mensagem de ferramenta: o que veio depois dela é
    a resposta, o que veio antes é bastidor. Num caso real do `flow`, isso
    descartou 4 das 5 narrações (as de seq 2, 5, 8 e 11) e manteve a resposta.

    ⚠️ **Com recuo para o comportamento antigo se o turno final não tiver
    texto.** Agente que responde e só depois chama uma ferramenta é raro, mas
    engolir a resposta dele seria pior que mostrar bastidor.

    ⚠️ **`recuo=False` é da varredura do Guardi** (run `hsos-varredura-`). A
    tarde sem novidade termina em `NO_REPLY`; limpo ele, o turno final fica
    vazio e o recuo devolveria a narração ("Vou conferir o TaskHS…") como
    resposta, com push. Ali vazio quer dizer silêncio, não "faltou texto".
    """
    # ⚠️ **O turno do agente carrega texto de controle, e ele vazou para o CEO.**
    #
    # Em 20/08/2026 o Nicholson recebeu, dentro da conversa:
    #   · "This is a pre-compaction memory flush. Let me capture durable
    #      memories to disk." — em inglês, no meio de um pedido de PDF;
    #   · "Memória registrada. Nada mais a reportar nesta sessão."
    #   · o token "NO_REPLY", que é justamente o sinal de NÃO responder.
    #
    # São efeitos da compactação de contexto do gateway: ele pede ao agente que
    # salve memória, e a resposta a esse pedido interno vira mensagem na tela.
    # Nenhuma delas é resposta a quem perguntou.
    #
    # O `NO_REPLY` é removido do texto em vez de descartar o bloco inteiro:
    # em 10:59:31 ele veio COLADO na resposta de verdade, e jogar fora o bloco
    # levaria a resposta junto.
    # ⚠️ **Padrão, não frase fixa.** A primeira versão listava a frase em inglês
    # e escapou a variante em português ("Este é um novo turning de memória
    # pre-compaction"), que chegou ao CEO no turno seguinte. O que é estável nas
    # duas é o termo `pre-compaction`; a redação em volta muda com o modelo.
    _CONTROLE = re.compile(
        r"pre-?compaction|memory flush|durable memories"
        r"|mem[oó]ria registrada\.\s*nada mais a reportar",
        re.I)

    def _limpar_controle(t: str) -> str:
        limpo = "\n".join(l for l in t.splitlines() if l.strip() not in _SENTINELAS)
        # Bloco que é SÓ controle sai; bloco que mistura controle e conteúdo
        # perde apenas as linhas de controle — em 10:59:31 o artefato veio
        # colado na resposta de verdade, e descartar o bloco levaria a resposta.
        linhas = [l for l in limpo.splitlines() if not _CONTROLE.search(l)]
        return "\n".join(linhas).strip()

    def _texto(m) -> list[str]:
        conteudo = m.get("content")
        if isinstance(conteudo, str):
            return [conteudo]
        return [b["text"] for b in (conteudo or [])
                if isinstance(b, dict) and b.get("type") == "text" and b.get("text")]

    def _seq(m) -> int | None:
        return (m.get("__openclaw") or {}).get("seq")

    novas = [m for m in mensagens
             if (s := _seq(m)) is not None and s > desde_seq]
    # ⚠️ **Fala de outra sessão é FIM, não fronteira** (PK-16). O que vem
    # depois dela — inclusive a resposta do agente — é a conversa entre
    # agentes, e como fronteira ela faria justamente essa resposta virar o
    # "turno final" entregue à pessoa.
    for i, m in enumerate(novas):
        if _de_outra_sessao(m):
            novas = novas[:i]
            break

    # O corte é a última fronteira: ferramenta, compactação ou pedido do runtime.
    #
    # ⚠️ **A compactação de contexto tem forma fixa e é ela que vazava.** O
    # gateway insere `role: "system"` com "Compaction", depois um usuário
    # SINTÉTICO — "Continue the OpenClaw runtime event." — e o agente responde
    # a esse pedido interno. Essa resposta não é para quem perguntou, e foi o
    # que o CEO leu em 20/08/2026: "pre-compaction memory flush", "Memória
    # registrada. Nada mais a reportar", "Nothing new to add beyond what's
    # already captured".
    #
    # Filtrar por frase não funciona — três redações diferentes em dois turnos,
    # em dois idiomas. A fronteira é estrutural e não muda.
    _SINTETICO = "continue the openclaw runtime event"

    def _fronteira(m) -> bool:
        if m.get("role") in ("toolCall", "toolResult", "system"):
            return True
        if m.get("role") == "user":
            c = m.get("content")
            t = c if isinstance(c, str) else " ".join(
                b.get("text", "") for b in (c or []) if isinstance(b, dict))
            return _SINTETICO in (t or "").strip().lower()
        return False

    corte = max(((_seq(m) or 0) for m in novas if _fronteira(m)), default=0)

    def _juntar(msgs) -> str:
        partes = [_limpar_controle(t) for m in msgs for t in _texto(m)]
        return "\n\n".join(p for p in partes if p)

    assistentes = [m for m in novas if m.get("role") == "assistant"]
    # ⚠️ **A reserva da 10.34 é do OpenClaw, não do agente** — ver
    # `RESERVA_DA_FINALIZACAO`. Ela só aparece quando o agente terminou as
    # ferramentas sem nada visível em três tentativas, e o `chat.history`
    # ESCONDE os `NO_REPLY` que vieram antes: não dá para exigir vê-los (foi o
    # erro do 844f305, pego no reteste ao vivo). Na varredura (`recuo=False`),
    # onde silêncio é o esperado, ela sai e fica o silêncio. Na conversa fica,
    # e `traduzir_falhas` a troca por um aviso em português.
    if not recuo:
        assistentes = [m for m in assistentes if not _eh_reserva(m)]
    final = _juntar([m for m in assistentes if (_seq(m) or 0) > corte])
    # ⚠️ Falha do provedor chega como texto fixo em inglês ("The AI service
    # reported a billing problem…"); vira o motivo em português aqui, no ponto
    # por onde passam o `/reply`, o `/recuperar` e os canais (PK-13).
    return traduzir_falhas(final or (_juntar(assistentes) if recuo else ""))


def _terminou_em_no_reply(mensagens: list, desde_seq: int) -> bool:
    """O turno terminou com o agente dizendo **exatamente** `NO_REPLY`?

    Para o vigia do Radar (07/12/2026), "sem texto a entregar" tem duas causas
    que chegam iguais ao coletor: o dia sem novidade (`NO_REPLY`, silêncio) e o
    run que morreu (provedor, contexto, busca) sem escrever nada. Só a primeira
    é `nada_novo`; a segunda é falha e alerta. Chamado quando o texto já veio
    vazio — então basta olhar a última mensagem do agente depois do envio.
    """
    seqs = [(m.get("__openclaw") or {}).get("seq") for m in mensagens]
    ultimas = [m for m, s in zip(mensagens, seqs)
               if s is not None and s > desde_seq and m.get("role") == "assistant"]
    # A reserva da 10.34 É o silêncio insistido: o OpenClaw só a cola depois
    # de o agente terminar sem nada visível, e esconde os `NO_REPLY` dele.
    # Falha de provedor e resposta vazia chegam com frases próprias (PK-13).
    return bool(ultimas) and (_eh_reserva(ultimas[-1]) or _so_no_reply(ultimas[-1]))


# ⚠️ **`chat.history` com `limit=1` NÃO devolve a mensagem mais nova.** Medido em
# 19/08/2026 na sessão do `atlas`: 52 mensagens numeradas de 1 a 52, sem buracos,
# e `limit=1` respondeu a de `seq=41`. Com `limit=3` vieram 50, 51 e 52,
# corretas. Nas sessões curtas de `nina`, `iris` e `flow` o `limit=1` acertava —
# por isso o defeito passou despercebido: ele só aparece com histórico longo.
#
# A consequência era grave e visível. `_ultimo_seq` dizia 41, o `/reply` gravava
# tudo com `seq > 41`, e a resposta saía com **onze mensagens do turno anterior
# coladas na frente**. Foi o que o CEO leu em 17/08/2026 às 13h59: a resposta
# das 13h57 repetida palavra por palavra antes do conteúdo novo.
_JANELA_ULTIMO_SEQ = 5

# Quantas mensagens o `/recuperar` lê do gateway — e, obrigatoriamente, quantas
# linhas nossas ele compara para não regravar.
#
# ⚠️ **Os dois números são o mesmo de propósito.** Ler mais do gateway do que se
# compara do nosso lado reimportaria como "órfã" a resposta antiga que já está na
# tela. Estava em 60 contra 60 por coincidência; agora não pode divergir.
#
# 60 não alcançava a sessão real: de 24 a 30/08/2026 a do `atlas` chegou a 177
# mensagens e a da `iris` a 113. Resposta órfã mais antiga que a janela não era
# recuperável — e o reset apagava a sessão antes de alguém notar.
_JANELA_RECUPERAR = 200

# Quantos caracteres o `chat.history` pode devolver por bloco de texto.
#
# ⚠️ **O gateway corta em 8.000 e avisa, mas o aviso é texto — não erro.** O
# `truncateChatHistoryText` do OpenClaw devolve
# `` `${text.slice(0, maxChars)}\n...(truncated)...` `` com
# `DEFAULT_CHAT_HISTORY_TEXT_MAX_CHARS = 8e3`, e o corte entra na resposta como
# se fosse conteúdo. Em 08/09/2026 as duas entregas principais do dia para o CEO
# saíram com 8.018 caracteres — 8.000 mais o sufixo — cortadas no meio do HTML
# do painel. **O link ia depois do corte**, e ele teve que perguntar "qual o
# link?" às 04h00.
#
# ⚠️ **Não é bug do gateway: é o default de uma projeção para exibição, e o
# `chat.history` aceita o `maxChars`.** A própria interface do OpenClaw trata o
# sufixo como sinal (`shouldFetchFullMessage` em `control-ui/chat-page`) e vai
# buscar a íntegra; nós líamos o texto cortado e gravávamos em `conversations`
# como resposta final. Medido ao vivo em 09/09/2026 na `agent:atlas:main`: com o
# default, uma mensagem truncada; com este valor, nenhuma.
#
# O teto existe para não trocar um corte silencioso por uma resposta sem limite
# nenhum — 200 mil cabe folgado num painel HTML inteiro.
_MAX_CHARS_HISTORICO = 200_000


async def _ultima_pergunta(mensagens: list) -> str:
    """A última pergunta de gente na sessão — a que precisa ser refeita.

    Ignora o usuário sintético do runtime (`Continue the OpenClaw runtime
    event.`), que não é pergunta de ninguém.
    """
    for m in reversed(mensagens or []):
        if m.get("role") != "user":
            continue
        c = m.get("content")
        t = c if isinstance(c, str) else " ".join(
            b.get("text", "") for b in (c or []) if isinstance(b, dict))
        t = (t or "").strip()
        if t and "continue the openclaw runtime event" not in t.lower():
            return t
    return ""


def run_do_reenvio(run_id: str) -> str:
    """Id novo com o prefixo do antigo. É o prefixo que diz quem abriu o turno:
    reenviar um aviso automático como `hsos-<uuid>` o faria passar por pedido
    da pessoa, com as ferramentas que só ela destrava."""
    m = re.fullmatch(r"(hsos-(?:[a-z]+-)*)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", run_id or "")
    return f"{m.group(1) if m else 'hsos-'}{uuid4()}"


async def _compactar_e_reenviar(cliente, agent_id: str, chave: str,
                                hist: dict, user_id: str, run_id: str) -> str | None:
    """Manda `/compact` e refaz a pergunta. Devolve o `runId` novo, ou `None`.

    ⚠️ **A pergunta vem do histórico do gateway, não do nosso banco.** É a mesma
    sessão que falhou, então é ali que está o texto exato que o agente recebeu —
    e assim funciona também quando a mensagem do usuário não chegou a ser gravada
    do nosso lado.
    """
    pergunta = await _ultima_pergunta(hist.get("messages") or [])
    if not pergunta:
        return None
    try:
        # ⚠️ **`sessions.compact` (RPC) compacta; a mensagem `/compact` não.**
        # Até 20/08/2026 este trecho mandava "/compact" como mensagem, esperava
        # três segundos e refazia a pergunta. Medido naquele dia na sessão do
        # CEO: o `totalTokens` ficou em 182.161 antes e depois da mensagem, e
        # caiu na primeira chamada do RPC. A mensagem era um turno como outro
        # qualquer — que, numa sessão estourada, nem chegava a rodar.
        #
        # ⚠️ **E não há segunda compactação.** Sessão já compactada devolve
        # `{"ok": false, "compacted": false, "reason": "Already compacted"}` e
        # continua do mesmo tamanho. Sem tratar isso, a pergunta era reenviada
        # para a mesma sessão estourada e voltava o mesmo erro, em laço, até a
        # tela desistir — foi o que o CEO viu três vezes em 20/08, tendo que
        # redigitar a pergunta.
        #
        # Quando não dá mais para compactar, arquivar a sessão do gateway é o
        # conserto, e é barato **aqui**: o que a pessoa lê na tela vem do nosso
        # Postgres, não do gateway. Ela continua vendo a conversa inteira; quem
        # perde a memória é o agente, que é o preço combinado.
        r = await cliente.chamar("sessions.compact", {"key": chave})
        corpo = r.get("payload") or r
        if not corpo.get("compacted"):
            await cliente.chamar("sessions.delete", {"key": chave})
            logger.warning("Sessão %s não compactava mais (%s); arquivei e refiz a pergunta.",
                           chave, corpo.get("reason"))
        # Deixa o gateway assentar antes de refazer a pergunta.
        await asyncio.sleep(2)
        seq = await _ultimo_seq(cliente, chave, piso=await _piso_do_seq(chave, user_id))
        novo = run_do_reenvio(run_id)
        await cliente.chamar("chat.send", {
            "agentId": agent_id, "sessionKey": chave,
            "message": pergunta, "idempotencyKey": novo})
    except (ErroGateway, OSError) as e:
        logger.warning("Não consegui compactar %s: %s", chave, e)
        return None
    await _guardar_run(novo, agent_id, chave, seq, user_id)
    return novo


async def _ultimo_seq(cliente, chave_completa: str, piso: int = 0) -> int:
    """Maior `seq` já presente na sessão, para saber o que é novo depois.

    ⚠️ **`piso` existe porque a janela acima não é confiável, e subir o número
    não resolve.** Em 19/08/2026 a correção foi trocar `limit=1` por `limit=5`,
    tratando o sintoma: se uma janela de 1 erra aos 52, uma de 5 erra mais
    adiante. Errou — de 24 a 30/08 a sessão do `atlas` chegou a 177 mensagens e
    voltaram 12 respostas duplicadas na conversa do CEO.

    Subestimar o corte é o que duplica: o `/reply` grava tudo com `seq >` ele, e
    o que vem antes é turno anterior colado na frente da resposta. O `seq` de uma
    sessão só cresce, então **o que já vimos é piso**, e o nosso `agent_runs` é
    quem o guarda. Tomar o maior entre os dois nunca superestima — e superestimar
    seria pior, engoliria a resposta nova.
    """
    try:
        r = await cliente.chamar(
            "chat.history", {"sessionKey": chave_completa, "limit": _JANELA_ULTIMO_SEQ}
        )
    except ErroGateway:
        # Gateway fora não é motivo para o corte cair a zero: isso regravaria a
        # sessão inteira como se fosse nova.
        return piso
    msgs = r.get("messages") or []
    do_gateway = _maior_seq(msgs)
    if do_gateway >= piso:
        return do_gateway

    # ⚠️ **Piso acima do gateway tem DUAS causas opostas, e a ação é inversa.**
    #
    # (a) fatia velha: o `limit` pequeno devolveu um trecho do meio de uma
    #     sessão longa — o piso está certo e é ele que impede a resposta
    #     anterior de voltar colada (17/08 e 24–30/08).
    # (b) sessão RENUMERADA: o gateway resetou a sessão e a contagem recomeçou
    #     do 1 — o piso descreve uma sessão que já não existe, e mantê-lo faz o
    #     `/reply` procurar acima de tudo que há e não achar nada.
    #
    # O caso (b) aconteceu em 09/09/2026 com a sessão do CEO: o `.jsonl` virou
    # `.jsonl.reset.<iso>`, o piso guardado era 11 e a sessão inteira passou a
    # ter 2 mensagens. A tela mostrou a resposta certa e, logo abaixo,
    # "O agente terminou sem produzir texto".
    #
    # **O que separa os dois é enxergar o começo.** Com `seq=1` na janela,
    # estamos vendo a sessão inteira e o topo dela é o topo real — se ele está
    # abaixo do piso, renumerou. Sem o `seq=1`, a janela não alcançou o início e
    # não dá para afirmar nada: o piso fica.
    #
    # A segunda leitura só acontece nesta suspeita, que é rara.
    try:
        amplo = await cliente.chamar(
            "chat.history",
            {"sessionKey": chave_completa, "limit": _JANELA_RECUPERAR},
        )
    except ErroGateway:
        return piso
    msgs_amplo = amplo.get("messages") or []
    # ⚠️ **Sessão vazia é o caso (b) sem o `seq=1` para provar.** Logo depois
    # do "Limpar" o gateway devolve histórico vazio; fatia velha nunca vem
    # vazia. Em 30/09/2026 o piso 44 sobreviveu ao "Limpar" e a primeira
    # resposta da conversa nova sumiu como "terminou sem produzir texto".
    if not msgs_amplo:
        logger.info("Sessão %s vazia (piso %d) — conversa nova, corte em 0.",
                    chave_completa, piso)
        return 0
    seqs = [(m.get("__openclaw") or {}).get("seq") or 0 for m in msgs_amplo]
    topo = max(seqs, default=0)
    if 1 in seqs and topo < piso:
        logger.info("Sessão %s renumerou (piso %d, topo %d) — adotando o do gateway.",
                    chave_completa, piso, topo)
        return topo
    return piso


def _maior_seq(mensagens: list) -> int:
    """O maior `seq` presente numa fatia de histórico; 0 se não houver nenhum.

    Zero, e não `None`, porque o valor entra num `max()`/`greatest()` — um
    `None` ali zeraria o corte e regravaria a sessão inteira.
    """
    return max(((m.get("__openclaw") or {}).get("seq") or 0 for m in mensagens),
               default=0)


def _sintetico(m) -> bool:
    """Mensagem `user` que o gateway inseriu, não a pessoa.

    ⚠️ O gateway insere "Continue the OpenClaw runtime event." depois de cada
    compactação, e ele tem `role: "user"` como qualquer pergunta. Tratado como
    pergunta de gente, ele abria uma janela própria no `/recuperar` — e a
    resposta do agente àquele pedido interno virava uma mensagem sozinha na
    conversa. Foi assim que os avisos de compactação voltaram ao histórico do
    CEO três vezes, mesmo depois de apagados.
    """
    c = m.get("content")
    t = c if isinstance(c, str) else " ".join(
        b.get("text", "") for b in (c or []) if isinstance(b, dict))
    return "continue the openclaw runtime event" in (t or "").strip().lower()


_FOLGA_ANTES_MS = 10_000
_FOLGA_DEPOIS_MS = 2_000


def _seq_da_pergunta(mensagens: list, enviado_ms: int) -> int | None:
    """O `seq` da pergunta que este run mandou, achada pelo horário do envio.

    `enviado_ms` é o `agent_runs.criado_em`, gravado logo depois do
    `chat.send` — a pergunta nasce no gateway ~80 ms antes (medido em
    09/12/2026). A janela é estreita de propósito: uma pergunta seguinte da
    mesma pessoa não pode ser tomada por esta, e numa fatia velha não há
    pergunta nenhuma perto do envio.
    """
    achado = None
    for m in mensagens:
        if m.get("role") != "user" or _nao_e_da_pessoa(m):
            continue
        meta = m.get("__openclaw") or {}
        ms = meta.get("recordTimestampMs") or 0
        if enviado_ms - _FOLGA_ANTES_MS <= ms <= enviado_ms + _FOLGA_DEPOIS_MS:
            achado = meta.get("seq")
    return achado


def _corte_da_resposta(mensagens: list, seq_antes: int,
                       enviado_ms: int | None = None) -> int:
    """O corte que o `/reply` usa: o `seq_antes` do envio, salvo se a sessão
    recomeçou NO PRÓPRIO envio.

    ⚠️ **O reset diário do gateway é preguiçoso.** A sessão velha continua
    legível até chegar a próxima mensagem, e é ela que dispara o recomeço — o
    `_ultimo_seq` lê o topo da velha e não tem como saber. A pergunta vira
    `seq=1` da nova e procurar acima do `seq_antes` não acha nada. Entre 26 e
    30/10/2026 isso engoliu 7 primeiras perguntas do dia, três do CEO de uma vez.

    Mesmo critério do `_ultimo_seq`: com `seq=1` na janela o topo é o real, e
    numa sessão que só cresce ele nunca fica **abaixo** do corte. Abaixo, e não
    igual: topo igual é run que não escreveu nada na mesma sessão, e zerar ali
    gravaria a conversa inteira como resposta.

    ⚠️ **Topo abaixo do corte sem `seq=1` também acontece, e não é reset.** O
    `seq` é a POSIÇÃO da mensagem no ramo ativo da sessão, não um contador que
    só cresce. Em 09/12/2026 o `gustavo-bot` ficou com piso 406 enquanto as
    mensagens novas nasciam em 272, 303, 359… — doze "terminou sem produzir
    texto" seguidos em três horas; a `suelen-bot` teve o mesmo em 10/12. Quem
    sabe quando enviou (`enviado_ms`) corta pela própria pergunta. Sem ela na
    janela, o corte fica: é fatia velha, e regravá-la colaria resposta antiga.
    """
    seqs = [(m.get("__openclaw") or {}).get("seq") or 0 for m in mensagens]
    if 1 in seqs and max(seqs) < seq_antes:
        return 0
    if seqs and enviado_ms and max(seqs) < seq_antes:
        pergunta = _seq_da_pergunta(mensagens, enviado_ms)
        if pergunta is not None:
            return pergunta
    return seq_antes


async def _piso_do_seq(chave: str, user_id: str) -> int:
    """O maior `seq` que já registramos para esta sessão, do nosso lado.

    ⚠️ **`seq_antes` sozinho não serve, e isso levou três correções para
    aparecer.** Ele é o corte que usamos ao ENVIAR, e vem do `chat.history` com
    `limit=5` — que numa sessão longa devolve fatia velha. Tomá-lo como piso
    congela o corte no último valor que o gateway acertou: em 08/09/2026 ficou
    em 119 por três turnos e o CEO recebeu duas respostas com o turno anterior
    colado na frente.

    `seq_depois` é o topo do histórico que o `/reply` de fato LEU (com
    `limit=40`) ao montar a resposta. Ele anda com a conversa, e é por isso que
    o `greatest` dos dois nunca congela. Ver `docs/CONFERENCIA-CONVERSA-2026-09-08.md`.
    """
    async with sessao(role="authenticated", user_id=user_id) as conn:
        v = await conn.fetchval(
            "SELECT max(greatest(seq_antes, coalesce(seq_depois, 0))) "
            "  FROM public.agent_runs WHERE session_key = $1",
            chave,
        )
    return int(v or 0)


def _janelas_por_pergunta(mensagens: list) -> list[tuple[int, list]]:
    """Fatia o histórico do gateway em (fim_ms, mensagens) por pergunta.

    Cada janela vai de uma mensagem `user` até a próxima. É a unidade que vira
    uma linha em `conversations`, e é a mesma que o `/reply` grava no caminho
    normal — só que aqui reconstruída depois do fato.
    """
    # ⚠️ **Usuário SINTÉTICO não abre janela** — ver `_sintetico`. Somado ao
    # pedido, ele fica na janela anterior e o corte por fronteira (ver
    # `_texto_da_resposta`) o descarta junto com o resto do bastidor.
    # ⚠️ **A pergunta fica na janela, como primeira mensagem.** O
    # `_eh_turno_de_varredura` reconhece a janela pelo cabeçalho dela, e até
    # 08/12/2026 ela era descartada aqui — a proteção de varredura do
    # `/recuperar` nunca valeu em produção (o teste usava a lista crua). Não
    # muda o resto: `_texto_da_resposta` só junta assistente, e o `fim_ms` é o
    # máximo, que a pergunta (a mais antiga) não altera.
    grupos: list[list] = []
    atual: list = []
    for m in mensagens:
        if m.get("role") == "user" and not _sintetico(m):
            if atual:
                grupos.append(atual)
            atual = [m]
            continue
        atual.append(m)
    if atual:
        grupos.append(atual)

    # ⚠️ **Fala de outra sessão abre janela, e a janela é descartada** (PK-16):
    # a resposta do agente a ela é conversa entre agentes, não da pessoa.
    return [
        (max(((m.get("__openclaw") or {}).get("recordTimestampMs") or 0) for m in g), g)
        for g in grupos if not _de_outra_sessao(g[0])
    ]


def _ja_esta_la(texto: str, existentes: list[str]) -> bool:
    """A resposta já foi gravada?

    ⚠️ **Comparação por conteúdo, e por CONTENÇÃO nos dois sentidos.** Igualdade
    exata não serve: as linhas gravadas antes de 19/08/2026 trazem também a
    narração de bastidor que o `_texto_da_resposta` passou a cortar, então o
    mesmo turno tem texto diferente de cada lado. Sem a contenção, cada abertura
    da conversa duplicaria as respostas antigas.
    """
    alvo = " ".join(texto.split())
    if not alvo:
        return True
    for e in existentes:
        outro = " ".join((e or "").split())
        if alvo in outro or outro in alvo:
            return True
    return False


def _eh_turno_de_varredura(msgs: list) -> bool:
    """A janela abre com o cabeçalho de um turno autônomo da varredura?"""
    if not msgs or msgs[0].get("role") != "user":
        return False
    c = msgs[0].get("content")
    t = c if isinstance(c, str) else " ".join(
        b.get("text", "") for b in (c or []) if isinstance(b, dict))
    return (t or "").lstrip().startswith(CABECALHOS_VARREDURA)


def _diario_retido(msgs: list) -> bool:
    """A janela é um diário do Radar que a trava da data relativa segurou?

    O texto retido continua no histórico do gateway; sem isto o `/recuperar` o
    gravaria quando o destino abrisse a conversa (#2926).
    """
    from app.varredura import radar_vigia
    if not msgs or msgs[0].get("role") != "user":
        return False
    c = msgs[0].get("content")
    t = c if isinstance(c, str) else " ".join(
        b.get("text", "") for b in (c or []) if isinstance(b, dict))
    return ((t or "").lstrip().startswith(radar_vigia.CABECALHO_DIARIO)
            and radar_vigia.data_relativa(_texto_da_janela(msgs)) is not None)


def _texto_da_janela(msgs: list) -> str:
    """O texto que o `/recuperar` traria desta janela.

    ⚠️ Sem recuo na varredura, como no `colher_resposta`: a conferência da tarde
    sem novidade responde só `NO_REPLY`, e o recuo pegaria a narração do turno
    ("Vou conferir o TaskHS…") e a gravaria com push quando a pessoa abrisse a
    conversa (revisão final de 16/11/2026).
    """
    return _texto_da_resposta(msgs, 0, recuo=not _eh_turno_de_varredura(msgs))


def _turno_terminou(msgs: list) -> bool:
    """A janela termina com texto do agente — ou seja, o turno acabou?

    ⚠️ **O `/recuperar` gravava a narração de um turno ainda em curso.** A tela
    chama a rota ao abrir, e abrir enquanto o agente trabalha é o normal: em
    13/10/2026 a Lidisay mandou três planilhas ao `bruce` e a primeira bolha foi
    "I'll read the attached files.", sozinha, em inglês. A janela tinha a
    narração e dois resultados de ferramenta; sem texto depois da última
    ferramenta, o recuo do `_texto_da_resposta` devolvia a narração.

    O recuo continua certo para o `/reply`, que só lê depois do `agent.wait`
    dizer que o run acabou. Aqui não há essa garantia, então a regra é mais
    estrita: só se recupera a janela cuja ÚLTIMA mensagem é texto do agente.
    Run que terminou só com ferramenta também fica de fora — a narração não é
    resposta, e quem precisa dizer "terminou sem texto" é o `/reply`.
    """
    ultima = max(msgs, key=lambda m: (m.get("__openclaw") or {}).get("seq") or 0, default=None)
    if ultima is None or ultima.get("role") != "assistant":
        return False
    conteudo = ultima.get("content")
    if isinstance(conteudo, str):
        return bool(conteudo.strip())
    # ⚠️ **Na 10.34 a narração e a chamada de ferramenta vêm na MESMA
    # mensagem** (`["text", "toolCall"]`). Com a ferramenta rodando, ela é a
    # última da janela e tem texto — e o turno não acabou. Em 05/12/2026 o
    # Nicholson recebeu assim três bolhas de bastidor do Radar, uma por
    # abertura da tela. Mensagem que chama ferramenta nunca fecha o turno.
    if any(isinstance(b, dict) and b.get("type") in ("toolCall", "tool_use")
           for b in (conteudo or [])):
        return False
    return any(isinstance(b, dict) and b.get("type") == "text" and (b.get("text") or "").strip()
               for b in (conteudo or []))


def _texto_a_recuperar(texto: str, existentes: list[str]) -> str | None:
    """O que a janela do gateway vira em `conversations` — ou `None` se nada.

    ⚠️ **O `/reply` recusa o aviso de compactação e o `/recuperar` o reimportava.**
    O caminho normal trata esse texto como manutenção nossa (ver
    `_FALHA_DE_COMPACTACAO` no `/reply`): compacta, refaz a pergunta e nunca o
    grava. A recuperação não tinha essa trava e o trazia de volta do gateway a
    cada abertura da tela — foi assim que o CEO leu três vezes, em inglês, um
    pedido para rodar `/compact`, comando que não existe no HS.OS.

    ⚠️ **E é aqui que o bastidor entra, não pelo webhook.** Sondando a produção
    em 31/08/2026, `POST /conversations/webhook/resposta` responde **503**: o
    `AGENT_REPLY_WEBHOOK_SECRET` não está em `integration_secrets` nem no
    ambiente, e o `exige_segredo` falha fechado. Quem escreve é esta rota — das
    140 bolhas de agente da semana de 24/08, 74 vieram sem `message_id` em
    `agent_runs`, e das 25 de bastidor, 20.

    ⚠️ **Aparar ANTES de comparar, não depois.** A bolha que o `/reply` gravou
    chega sem a narração; comparar a nossa ainda com bastidor faz a contenção
    não casar, e a mesma resposta entra duas vezes com textos ligeiramente
    diferentes. Foi metade das duplicatas daquela semana.
    """
    if not texto:
        return None
    if _FALHA_DE_COMPACTACAO.search(texto):
        return None
    aparado = _aparar_bastidor(texto)
    if not aparado or _ja_esta_la(aparado, existentes):
        return None
    return aparado


@router.post("/{agent_id}/recuperar", response_model=list[MensagemOut])
async def recuperar(
    agent_id: str,
    usuario: Usuario = Depends(agente_visivel),
):
    """Traz para `conversations` a resposta que ficou só no gateway.

    ⚠️ **Isto conserta perda de resposta observada em produção, não hipótese.**
    Em 17 e 18/08/2026 o CEO fez cinco perguntas que "não foram respondidas". O
    `usage_events` dizia que o agente rodou; o `chat.history` do gateway mostrou
    que ele **respondeu** — "Bom dia! Sou a Nina, orquestradora…" para o "ola", e
    1.023 caracteres de faturamento na `iris`. Nada disso chegou à tela, porque a
    gravação só acontece enquanto o navegador está perguntando em `/reply`. Ele
    mandou outra mensagem antes de a primeira voltar, e a resposta ficou órfã.

    `docs/DECISAO-RECONCILIADOR.md` previu exatamente este buraco, disse que o
    conserto certo era este — comparar o histórico do gateway com o nosso ao
    abrir a conversa — e definiu o sinal que reabriria a decisão: "resposta que
    some depois de fechar a aba, com uso real". O sinal chegou.

    **Não é a `turn-reconciler`**: sem agendador, sem tabela nova, sem escrever
    no gateway. Roda quando a tela abre a conversa, e é idempotente.
    """
    c = await cfg.carregar()
    if not c.configurado:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Gateway não configurado.")

    try:
        hist = await obter_cliente(c.url, c.token).chamar(
            "chat.history",
            {"sessionKey": _chave_sessao(agent_id, usuario.id),
             "limit": _JANELA_RECUPERAR, "maxChars": _MAX_CHARS_HISTORICO},
        )
    except ErroGateway as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Não consegui ler o histórico: {e}")

    janelas = _janelas_por_pergunta(hist.get("messages") or [])
    if not janelas:
        return []

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        # ⚠️ **Nada anterior ao último "Limpar" volta.** Sem esta trava, abrir a
        # conversa depois de recomeçar reimportaria do gateway justamente o que a
        # pessoa acabou de encerrar. Hoje o `sessions.delete` já esvazia o
        # histórico de lá, mas isso é coincidência de implementação, não garantia.
        reset = await _ultimo_reset(conn, usuario.id, agent_id)
        corte_ms = int(reset.timestamp() * 1000) if reset else 0
        # Só o que já existe do lado de cá, para não regravar.
        existentes = [
            r["content"] for r in await conn.fetch(
                "SELECT content FROM public.conversations "
                " WHERE user_id = $1::uuid AND agent_id = $2 AND role = 'agent' "
                " ORDER BY created_at DESC LIMIT $3",
                usuario.id, agent_id, _JANELA_RECUPERAR,
            )
        ]

        recuperadas = []
        for fim_ms, msgs in janelas:
            if fim_ms and fim_ms <= corte_ms:
                continue
            if not _turno_terminou(msgs) or _diario_retido(msgs):
                continue
            texto = _texto_a_recuperar(_texto_da_janela(msgs), existentes)
            if texto is None:
                continue
            # ⚠️ **A conferência em Python não protege de corrida, e a corrida
            # acontece.** Medido em 24/08/2026 às 16h33 na conversa do CEO: o
            # mesmo texto de 7.715 caracteres gravado duas vezes, uma pelo
            # `/reply` (tem `message_id` em `agent_runs`) e outra por aqui (não
            # tem). Das 140 bolhas de agente daquela semana, 74 vieram sem run.
            #
            # A sequência é clássica: a tela abre e chama `/recuperar`, que lê a
            # lista de `existentes`; o `/reply` da pergunta em curso insere logo
            # depois; e o `/recuperar`, com a lista velha na mão, insere de novo.
            # Ler e depois escrever, com outro escritor no meio.
            #
            # Por isso a gravação passa por `_gravar_resposta`, a mesma do
            # `/reply`: trava por pessoa e agente, confere se já há mensagem
            # igual na última meia hora e só então grava. Achar a igual não é
            # erro, é o caso bom — alguém chegou primeiro.
            linha, nova = await _gravar_resposta(conn, agent_id, usuario.id,
                                                 texto, fim_ms or None)
            existentes.append(texto)
            if not nova:
                continue
            if classe := classe_da_falha(texto):
                erros_de_pedido.disparar("chat", classe, agent_id=agent_id, user_id=usuario.id)
            recuperadas.append(_para_saida(linha))

    for m in recuperadas:
        if _recente(m.created_at):
            voz_entrega.disparar(voz_entrega.audio_da_conversa(m.id, agent_id, usuario.id, m.content))
    if recuperadas:
        logger.info(
            "Recuperadas %d resposta(s) órfã(s) de %s para %s",
            len(recuperadas), agent_id, usuario.id,
        )
    return recuperadas


class GatewayNaoConfigurado(ErroGateway):
    """Não há gateway configurado (nem no `.env`, nem em `vps_config`).

    É `ErroGateway` de propósito: quem dispara sem tela (o disparador de
    lembretes) trata tudo o que impede o turno num `except` só, e o `/send`
    distingue esta para responder 503 em vez de 502, como sempre respondeu.
    """


async def _carimbo_de_quem_fala(agent_id: str, user_id: str) -> str | None:
    """A linha "quem fala neste turno" para os especialistas (PK-07).

    Guardi não recebe: atende uma pessoa só e tem os próprios limites. Falhar
    aqui não impede a mensagem de sair: ela vai com o carimbo "não identificado".
    """
    try:
        from app.routers.channels import _bots_pessoais_entre
        async with sessao(role="service_role") as conn:
            if await _bots_pessoais_entre(conn, [agent_id]):
                return None
            p = await conn.fetchrow(
                "SELECT p.full_name, u.email, p.cargo, p.departamento "
                "  FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id "
                " WHERE u.id = $1::uuid", user_id)
    except Exception:
        logger.warning("carimbo de quem fala não montado para %s/%s", agent_id, user_id, exc_info=True)
        return CARIMBO_SEM_IDENTIDADE
    if p is None:
        return CARIMBO_SEM_IDENTIDADE
    return carimbo(p["full_name"], p["email"], p["cargo"], p["departamento"])


async def disparar_turno(agent_id: str, user_id: str, mensagem: str,
                         pergunta_id: str | None = None,
                         prefixo: str = "hsos-", plataforma: bool = False,
                         run_id: str | None = None) -> str:
    """Manda `mensagem` ao agente na sessão de `user_id` e devolve o `run_id`.

    ⚠️ **É a porta única do trabalho autônomo do Guardi.** O disparador de
    lembretes chama isto sem tela nenhuma, e o run gravado aqui — no nome do
    DONO — é o que o `turno_em_curso` reconhece como "o dono está conversando".
    É por isso que as ferramentas do bot (e-mail, sistemas, anexos) funcionam no
    disparo. Não crie outro caminho até o `chat.send`: ele não gravaria o run, e
    as ferramentas recusariam em silêncio.

    `mensagem` já vem pronta (com as linhas de anexo, se houver). Levanta
    `ErroGateway` — `GatewayNaoConfigurado` quando não há gateway —, nunca
    `HTTPException`: traduzir para HTTP é assunto de quem tem tela. Se o
    `chat.send` falhar, nenhum run é gravado.

    `prefixo` deixa o disparador marcar os runs dele (`hsos-lembrete-`) para
    contar os turnos do dia sem coluna nova.

    `run_id` pronto é para o aviso que pode se repetir (o do estúdio): o mesmo
    id é deduplicado pelo gateway, e o segundo envio não vira segundo turno.
    """
    c = await cfg.carregar()
    if not c.configurado:
        raise GatewayNaoConfigurado("Gateway não configurado.")

    # Antes de gravar o run deste envio: é o run anterior que marca o "desde".
    mensagem = mensagem_com_decisoes(mensagem, await _decisoes_desde_o_ultimo_envio(agent_id, user_id))
    # `plataforma`: o texto não é de quem é dono da sessão (o recado e a resposta
    # a ele, spec 2026-12-08) — com o carimbo dele, a resposta de um colaborador
    # chegaria ao agente assinada pelo CEO (revisão de segurança, 08/12/2026).
    linha = CARIMBO_PLATAFORMA if plataforma else await _carimbo_de_quem_fala(agent_id, user_id)
    # Desarma sempre, com carimbo ou sem (Guardi): carimbo forjado no texto não
    # pode sobreviver em caminho nenhum.
    mensagem = com_carimbo(mensagem, linha) if linha else neutralizar(mensagem)
    chave = _chave_sessao(agent_id, user_id)
    cliente = obter_cliente(c.url, c.token)
    seq_antes = await _ultimo_seq(
        cliente, chave, piso=await _piso_do_seq(chave, user_id)
    )

    # O `runId` volta igual ao `idempotencyKey` e é o que a espera usa depois.
    # Precisa ser único por envio: reaproveitar faria o gateway deduplicar e a
    # segunda mensagem sumiria em silêncio.
    run_id = run_id or f"{prefixo}{uuid4()}"

    await cliente.chamar(
        "chat.send",
        {
            # Explícito e obrigatório na prática: sem `agentId` o gateway
            # manda para o agente padrão, sem avisar.
            "agentId": agent_id,
            "sessionKey": chave,
            "message": mensagem,
            "idempotencyKey": run_id,
        },
    )

    await _guardar_run(run_id, agent_id, chave, seq_antes, user_id,
                       pergunta_id=pergunta_id)
    _podar(_TRAVA_DO_RUN)
    return run_id


@router.post("/{agent_id}/send", response_model=EnvioOut, status_code=status.HTTP_201_CREATED)
async def enviar(
    agent_id: str,
    dados: EnvioIn,
    usuario: Usuario = Depends(agente_visivel),
):
    """Dispara o agente. **Não grava a mensagem do usuário.**

    Quem grava é o `POST /conversations/{agent_id}`, chamado pela tela antes
    deste — ela precisa da linha persistida de volta para trocar pela bolha
    otimista. Gravar aqui também duplicaria a mensagem na conversa.

    A ordem importa e é a que a tela já usava: persistir primeiro, disparar
    depois. Se o gateway estiver fora, o que a pessoa escreveu continua lá para
    reenviar.

    O disparo em si é `disparar_turno`; aqui fica só o que é da tela — os
    anexos do `media` e a tradução do erro para HTTP.
    """
    await _exige_feedback_do_guardi(agent_id, usuario)
    ids = _ids_validos(dados.media)
    anexos: list[Anexo] = []
    if ids:
        # Só os anexos DESTA conversa: um id de outra conversa no `media` é
        # descartado aqui em silêncio, em vez de virar linha que o agente não
        # conseguiria abrir.
        async with sessao(role="service_role") as conn:
            linhas = await conn.fetch(SQL_ANEXOS_DA_CONVERSA, ids,
                                      normalizar_agent_id(agent_id), usuario.id)
        anexos = [Anexo.de_linha(l) for l in linhas]
    mensagem = mensagem_com_anexos(dados.content, anexos)

    try:
        run_id = await disparar_turno(
            agent_id, usuario.id, mensagem,
            pergunta_id=dados.pergunta_id if eh_uuid(dados.pergunta_id) else None,
        )
    except GatewayNaoConfigurado:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Gateway não configurado."
        )
    except ErroGateway as e:
        erros_de_pedido.disparar("chat", "gateway", agent_id=agent_id,
                                 user_id=usuario.id, detalhe=f"chat.send: {e}")
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            f"Sua mensagem não chegou ao agente, e nada foi feito. Tente de novo em "
            f"instantes; se repetir, avise o administrador. (Motivo: {e})"
        )

    logger.info("Envio para %s por %s: run %s", agent_id, usuario.id, run_id)
    return EnvioOut(run_id=run_id)


# ⚠️ **Uma trava por `run_id`, e a resposta já gravada.**
#
# A tela chama `/reply` em laço e a espera segura 20 segundos, então duas
# chamadas do MESMO run ficam em voo ao mesmo tempo. Sem serializar, as duas
# passavam pela conferência, esperavam juntas e **gravavam a mesma resposta duas
# vezes**. Aconteceu com o CEO em 20/08/2026: duas mensagens idênticas de 776
# caracteres, no mesmo segundo.
#
# ⚠️ **Esta trava é de processo, e isso basta para ela — mas não bastava para o
# resto.** Com `--workers 2` (`backend/Dockerfile:70`) são dois processos sem
# memória compartilhada: a trava do worker A não segura o worker B. Quem impede
# a gravação dupla entre workers é a reserva do `message_id` em
# `public.agent_runs`, no INSERT — a trava aqui só evita o trabalho repetido
# dentro do mesmo processo, que é o caso comum.
_TRAVA_DO_RUN: dict[str, asyncio.Lock] = {}

# ⚠️ **Memória de processo precisa de teto.** Uma entrada por envio e nada a
# limpa. Podar por idade exigiria carimbar cada uma; a ordem de inserção do dict
# já resolve, e o que interessa é sempre o envio recente.
_TETO_DE_MEMORIA = 500


def _podar(d) -> None:
    while len(d) > _TETO_DE_MEMORIA:
        d.pop(next(iter(d)), None)


# ─────────────────────────────────────────────────────────────────────────────
# O estado de um envio mora no banco, não na memória — ver `012_runs_no_banco.sql`
# ─────────────────────────────────────────────────────────────────────────────
#
# ⚠️ **"Envio desconhecido" quase nunca foi reinício do servidor.** A mensagem
# dizia isso, e o CEO a recebeu no meio de um pedido em 20/08/2026, tendo que
# redigitar. O que havia era um dicionário de módulo lido por dois processos:
# o `POST /enviar` registrava no worker A e o `GET /reply` caía no worker B, que
# não conhecia o run. Some com deploy, some com o teto acima, e some quando o
# poll troca de worker — três causas, uma mensagem, e a mensagem culpava a
# única das três que quase não acontecia.


async def _guardar_run(run_id: str, agent_id: str, chave: str,
                       seq_antes: int, user_id: str,
                       pergunta_id: str | None = None) -> None:
    """Registra o envio. `ON CONFLICT DO NOTHING` porque o `runId` é o nosso
    `idempotencyKey`: reenvio do mesmo id é o mesmo envio, não um novo."""
    async with sessao(role="authenticated", user_id=user_id) as conn:
        await conn.execute(
            """INSERT INTO public.agent_runs
                   (run_id, agent_id, session_key, seq_antes, user_id, pergunta_id)
               VALUES ($1, $2, $3, $4, $5::uuid, $6::uuid)
               ON CONFLICT (run_id) DO NOTHING""",
            run_id, agent_id, chave, seq_antes, user_id, pergunta_id)


async def _seguir_run(run_id: str, user_id: str):
    """A linha do run que de fato responde, seguindo a seta da compactação.

    `visitados` não é zelo teórico: `redireciona_para` é escrito por nós e um
    ciclo travaria o pedido em laço dentro de uma conexão do pool.
    """
    visitados: set[str] = set()
    async with sessao(role="authenticated", user_id=user_id) as conn:
        while run_id and run_id not in visitados:
            visitados.add(run_id)
            linha = await conn.fetchrow(
                """SELECT run_id, agent_id, session_key, seq_antes,
                          redireciona_para, ja_compactou, message_id, criado_em
                     FROM public.agent_runs WHERE run_id = $1""", run_id)
            if linha is None:
                return None
            if linha["redireciona_para"]:
                run_id = linha["redireciona_para"]
                continue
            return linha
    return None


async def _mensagem_gravada(message_id, user_id: str):
    """A mensagem que outra chamada já gravou para este run."""
    async with sessao(role="authenticated", user_id=user_id) as conn:
        linha = await conn.fetchrow(
            f"SELECT {_COLUNAS} FROM public.conversations WHERE id = $1", message_id)
    return _para_saida(linha) if linha else None


async def _gravar_resposta(conn, agent_id: str, user_id: str, texto: str,
                           fim_ms: int | None = None, so_sem_run: bool = False,
                           media: list[dict] | None = None):
    """Grava a resposta do agente — ou devolve a igual que já está lá.

    Devolve `(linha, nova)`. É o único jeito de o `/reply` e o `/recuperar`
    gravarem resposta, porque os dois escrevem a mesma coisa por caminhos
    diferentes e cada um já dobrou a mensagem do CEO numa ordem:

    - 24/08/2026: `/reply` primeiro, `/recuperar` depois, com a lista velha.
    - 29/09/2026 14h38: `/recuperar` primeiro — pegou no gateway a resposta de
      um run ainda em curso —, `/reply` treze segundos depois. O `/recuperar`
      já conferia; o `/reply` não, e gravou a segunda bolha.

    ⚠️ **A trava vem antes da conferência, na mesma transação.** Conferir e
    inserir são duas instruções; sem a trava, dois escritores conferem juntos,
    nenhum acha nada e os dois gravam. Ela é por pessoa e agente e cai sozinha
    no fim da transação.

    `so_sem_run` é o modo do `/reply`: só reaproveita mensagem que nenhum run
    reivindicou. Sem isso, duas perguntas com a mesma resposta curta em meia
    hora ("ok", "feito") virariam uma bolha só, e a segunda pergunta ficaria
    sem resposta na tela.
    """
    await conn.execute("SELECT pg_advisory_xact_lock(hashtext($1))",
                       f"resposta:{user_id}:{agent_id}")
    igual = await conn.fetchrow(
        f"""SELECT {_COLUNAS} FROM public.conversations
             WHERE user_id = $1::uuid AND agent_id = $2 AND role = 'agent'
               AND created_at > now() - interval '30 minutes'
               AND content = $3
               AND (NOT $4::bool OR NOT EXISTS (
                     SELECT 1 FROM public.agent_runs r
                      WHERE r.message_id = conversations.id))
             ORDER BY created_at DESC LIMIT 1""",
        user_id, agent_id, texto, so_sem_run)
    if igual:
        return igual, False
    linha = await conn.fetchrow(
        f"""INSERT INTO public.conversations (agent_id, user_id, role, content, created_at, media)
            VALUES ($1, $2::uuid, 'agent', $3,
                    COALESCE(to_timestamp($4::bigint / 1000.0), now()), $5::text::jsonb)
            RETURNING {_COLUNAS}""",
        agent_id, user_id, texto, fim_ms, json.dumps(media, ensure_ascii=False) if media else None)
    return linha, True


async def _conversas_do_turno(mensagens: list, corte: int) -> list[dict]:
    """O que o agente perguntou a outros, para o bloco "Nina → Midas" (#2997).
    ⚠️ Nunca levanta: o bloco é acessório, a resposta não pode esperar por ele."""
    try:
        if not (trocas := conversas_entre_agentes(mensagens, corte, {})):
            return []
        async with sessao(role="service_role") as conn:
            nomes = {x["agent_id"]: x["name"] for x in await conn.fetch(
                "SELECT agent_id, name FROM public.agent_profiles WHERE agent_id = ANY($1::text[]) "
                "   AND name IS NOT NULL", [t["agente"] for t in trocas])}
        return conversas_entre_agentes(mensagens, corte, nomes)
    except Exception:  # noqa: BLE001
        logger.exception("Não montei a conversa entre agentes.")
        return []


async def _reservar_compactacao(run_id: str, user_id: str) -> bool:
    """Uma tentativa de compactar por pergunta, valendo entre os workers.

    O `WHERE ja_compactou = false` faz a reserva ser atômica: quem perder a
    corrida recebe `False` e não entra no laço de compactar e reenviar.
    """
    async with sessao(role="authenticated", user_id=user_id) as conn:
        return await conn.fetchval(
            """UPDATE public.agent_runs SET ja_compactou = true
                WHERE run_id = $1 AND ja_compactou = false
            RETURNING true""", run_id) or False


async def _apontar_run(run_id: str, destino: str, user_id: str) -> None:
    async with sessao(role="authenticated", user_id=user_id) as conn:
        await conn.execute(
            "UPDATE public.agent_runs SET redireciona_para = $2 WHERE run_id = $1",
            run_id, destino)


class _JaGravado(Exception):
    """Outra chamada gravou a resposta primeiro; desfaz o INSERT desta."""


_FALHA_DE_COMPACTACAO = re.compile(
    r"auto-?compaction could not recover|não foi possível recuperar.*compacta", re.I)

# Quanto o gateway segura a conexão por chamada. 20s dá resposta quase imediata
# na maioria dos turnos e ainda deixa o navegador refazer o pedido antes de
# qualquer proxy considerar a conexão ociosa.
_ESPERA_MS = 20_000


class ComandoIn(BaseModel):
    comando: str = Field(min_length=1)


async def _so_o_dono_aciona_bot(agent_id: str, usuario: Usuario) -> None:
    """Bot pessoal só é acionado pelo DONO nas portas que não gravam `agent_runs`.

    ⚠️ A guarda do MCP de e-mail enxerga turno pela `agent_runs`. O `/comando`
    (e a `pergunta-avulsa` da Arena, aposentada em 09/12/2026) manda ao gateway sem gravar run: o admin
    perguntaria ao `erick-bot` pelos e-mails do Erick enquanto ele tivesse um
    turno aberto, e a resposta voltaria a quem perguntou (revisão final,
    05/11/2026). Especialista não tem dono: segue como antes.
    """
    async with sessao(role="service_role") as conn:
        dono = await conn.fetchval(
            "SELECT dono_id::text FROM public.agent_profiles WHERE agent_id = $1",
            normalizar_agent_id(agent_id))
    if dono and dono != usuario.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            "Este é o Guardi de outra pessoa; só ela o aciona por aqui.")


@router.post("/{agent_id}/comando", status_code=status.HTTP_202_ACCEPTED)
async def comando(
    agent_id: str,
    dados: ComandoIn,
    usuario: Usuario = Depends(agente_visivel),
):
    """Manda um comando de barra (`/stop`, `/new`, `/compact`) para a sessão.

    **Não há lista de comandos permitidos, e é de propósito.** Quem interpreta
    a barra é o próprio OpenClaw; uma allowlist aqui só criaria uma segunda
    lista para manter em dia e faria comando novo do gateway nascer bloqueado.
    O que se exige é que comece com `/` — texto normal tem caminho próprio, e
    passar por aqui pularia a persistência da conversa.

    Vai para a **mesma sessão** do chat da pessoa, senão o `/stop` pararia uma
    sessão que não é a que está rodando na tela.

    Dispara e devolve 202 sem esperar: o `/stop` só vale se chegar depressa, e
    a tela não usa a resposta para nada — ela observa o efeito na conversa.
    """
    await _so_o_dono_aciona_bot(agent_id, usuario)
    texto = dados.comando.strip()
    if texto.split()[:1] != ["/stop"]:  # parar um turno não é conversar
        await _exige_feedback_do_guardi(agent_id, usuario)
    if not texto.startswith("/"):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Isto não é um comando. Comando começa com barra, ex.: /stop.",
        )

    # ⚠️ **Parar vale também para o coletor de respostas.** Sem isto, quem
    # apertava Parar e fechava o app recebia depois a resposta que mandou
    # parar — gravada pelo coletor, com push. Antes do gateway: a vontade de
    # parar vale mesmo se o gateway recusar o comando.
    if texto.split()[0].lower() == "/stop":
        await _encerrar_coleta(usuario.id, agent_id)

    c = await cfg.carregar()
    if not c.configurado:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Gateway não configurado."
        )

    try:
        await obter_cliente(c.url, c.token).chamar(
            "chat.send",
            {
                "agentId": agent_id,
                "sessionKey": _chave_sessao(agent_id, usuario.id),
                "message": texto,
                "idempotencyKey": f"cmd-{uuid4()}",
            },
        )
    except ErroGateway as e:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, f"O comando não chegou ao agente: {e}"
        )

    logger.info("Comando %s em %s por %s", texto.split()[0], agent_id, usuario.id)
    return {"ok": True}


async def _encerrar_coleta(user_id: str, agent_id: str) -> None:
    """Tira do coletor os runs abertos desta pessoa com este agente. Nunca levanta."""
    try:
        async with sessao(role="authenticated", user_id=user_id) as conn:
            await conn.execute(
                """UPDATE public.agent_runs SET coleta_encerrada_em = now()
                    WHERE user_id = $1::uuid AND agent_id = $2
                      AND message_id IS NULL AND coleta_encerrada_em IS NULL""",
                user_id, agent_id)
    except Exception as e:  # noqa: BLE001 — sem a 024 o /stop continua parando
        logger.warning("Não encerrei a coleta de %s/%s: %s", user_id, agent_id, e)


_JANELA_AUDIO = timedelta(minutes=30)


def _recente(created_at: str, agora: datetime | None = None) -> bool:
    """Resposta recuperada só ganha resumo em áudio se for dos últimos 30 min.

    O `/recuperar` pode trazer dezenas de respostas órfãs antigas de uma vez:
    áudio para todas seria rajada de chamadas e áudio que ninguém vai ouvir.
    """
    try:
        quando = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return False
    return (agora or datetime.now(timezone.utc)) - quando <= _JANELA_AUDIO


def _audio_se_nova(linha, nova: bool, agent_id: str, user_id: str, texto: str) -> None:
    """Dispara o resumo em áudio só para resposta recém-gravada.

    Se o `/recuperar` gravou antes, ele já disparou — um segundo disparo daria
    dois players na mesma mensagem (`_gravar_resposta` devolve `nova=False`).
    """
    if not nova:
        return
    # Falha do provedor (PK-13): sem áudio de "não consegui responder", e o
    # administrador avisado quando a falha exige alguém agir (saldo, acesso).
    if classe_da_falha(texto):
        voz_entrega.disparar(alerta_provedor.avisar_se_preciso(texto, agent_id))
        return
    voz_entrega.disparar(voz_entrega.audio_da_conversa(str(linha["id"]), agent_id, user_id, texto))


@router.get("/{agent_id}/reply", response_model=RespostaOut)
async def resposta(
    agent_id: str,
    run_id: str = Query(),
    usuario: Usuario = Depends(agente_visivel),
):
    """Espera a resposta do agente e grava quando ela vier.

    Devolve `executando` quando o tempo de espera acaba antes do agente — é o
    sinal para a tela chamar de novo. Chamar repetidamente é o uso normal.

    A rota é casca: valida o run e marca que a tela está perguntando. O miolo
    é `colher_resposta`, que o coletor de respostas (`app/coletor_respostas.py`)
    também usa quando a tela fechou — uma leitura só do `chat.history`.
    """
    # A tela continua perguntando pelo run que ela conhece; se houve compactação
    # no meio, seguimos a seta até o run que está de fato respondendo.
    registro = await _seguir_run(run_id, usuario.id)
    if registro is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Não encontrei este envio. Mande a mensagem de novo.",
        )
    run_id = registro["run_id"]

    # Já respondida por outra chamada em voo? Devolve a mesma, sem gravar de novo.
    if registro["message_id"] and (pronta := await _mensagem_gravada(
            registro["message_id"], usuario.id)):
        return RespostaOut(status="pronta", message=pronta)

    agente_do_run, chave, seq_antes = (
        registro["agent_id"], registro["session_key"], registro["seq_antes"])
    if agente_do_run != agent_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Este envio é de outro agente.")

    c = await cfg.carregar()
    if not c.configurado:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Gateway não configurado.")

    await _marcar_tela(run_id, usuario.id)
    return await colher_resposta(c, agent_id, run_id, chave, seq_antes, usuario.id)


@router.get("/{agent_id}/andamento")
async def andamento(
    agent_id: str,
    run_id: str = Query(),
    usuario: Usuario = Depends(agente_visivel),
) -> dict:
    """O que o agente está fazendo neste turno — a faixa acima do campo (PK-21).

    Leitura só: um `chat.history` com textos curtos (as ferramentas não
    precisam do corpo). Não grava nada nem disputa a trava do `/reply`. Falha
    do gateway devolve lista vazia — a faixa é acessório, não pode virar erro.
    """
    registro = await _seguir_run(run_id, usuario.id)
    if registro is None or registro["agent_id"] != agent_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Envio não encontrado.")
    c = await cfg.carregar()
    if not c.configurado:
        return {"acoes": []}
    try:
        hist = await obter_cliente(c.url, c.token).chamar(
            "chat.history", {"sessionKey": registro["session_key"], "limit": 40, "maxChars": 200})
    except ErroGateway as e:
        logger.info("Andamento de %s indisponível: %s", run_id, e)
        return {"acoes": []}
    mensagens = hist.get("messages") or []
    criado = registro.get("criado_em")
    corte = _corte_da_resposta(mensagens, registro["seq_antes"],
                               int(criado.timestamp() * 1000) if criado else None)
    async with sessao(role="service_role") as conn:
        nomes = {x["agent_id"]: x["name"] for x in await conn.fetch(
            "SELECT agent_id, name FROM public.agent_profiles WHERE name IS NOT NULL")}
    return {"acoes": acoes_do_turno(mensagens, corte, nomes)}


_avisou_sem_coluna_da_tela = False


async def _marcar_tela(run_id: str, user_id: str) -> None:
    """Carimba que a tela está esperando este run — o coletor deixa ele em paz.

    ⚠️ **Nunca derruba o `/reply`.** A coluna vem da `024`; se o código subir
    antes dela (já aconteceu com a `016` em 18/09 e o chat ficou duas semanas
    quebrado), o pior que acontece é o coletor disputar o run com a tela — e a
    gravação já é protegida contra bolha dobrada. Loga uma vez e segue.
    """
    global _avisou_sem_coluna_da_tela
    try:
        async with sessao(role="authenticated", user_id=user_id) as conn:
            await conn.execute(
                "UPDATE public.agent_runs SET tela_perguntou_em = now() WHERE run_id = $1",
                run_id)
    except asyncpg.UndefinedColumnError:
        if not _avisou_sem_coluna_da_tela:
            _avisou_sem_coluna_da_tela = True
            logger.warning("agent_runs.tela_perguntou_em não existe — aplicar a 024.")
    except Exception as e:  # noqa: BLE001 — carimbo é acessório
        logger.warning("Não marquei a tela do run %s: %s", run_id, e)


async def colher_resposta(c, agent_id: str, run_id: str, chave: str, seq_antes: int,
                          user_id: str, *, espera_ms: int = _ESPERA_MS,
                          levantar_erro_gateway: bool = False) -> RespostaOut:
    """O miolo do `/reply`: espera o run, lê o histórico e grava a resposta.

    ⚠️ **Uma cópia só.** A tela (pelo `/reply`) e o coletor de respostas chamam
    isto. Os defeitos do `chat.history` (corte de 8.000, fatia velha, piso que
    vira teto, sessão limpa) moram aqui e nas funções que isto chama; duas
    cópias divergiriam. Grava, dispara o áudio e, se o contexto estourou,
    compacta e reenvia — o coletor faz tudo o que a tela faria.

    `run_id` já é o run seguido (`_seguir_run`); `c` é a config do gateway já
    conferida como configurada. `levantar_erro_gateway` é do coletor: para ele
    falha de rede é "tente de novo", e `erro` é "desista" — a tela recebe as
    duas como `erro`, como sempre.
    """
    # A trava serializa as chamadas do mesmo run; a conferência de dentro pega
    # quem entrou na fila antes de a primeira gravar.
    async with _TRAVA_DO_RUN.setdefault(run_id, asyncio.Lock()):
        de_novo = await _seguir_run(run_id, user_id)
        if de_novo is not None and de_novo["message_id"] and (
                pronta := await _mensagem_gravada(de_novo["message_id"], user_id)):
            return RespostaOut(status="pronta", message=pronta)

        # Recurso para a aba Erros: varredura/pedido/recado não têm tela.
        recurso = "varredura" if run_id.startswith(PREFIXOS_SILENCIOSOS) else "chat"

        def _rastro(motivo: str, detalhe: str | None = None) -> None:
            erros_de_pedido.disparar(recurso, motivo, agent_id=agent_id, user_id=user_id,
                                     detalhe=detalhe, run_id=run_id)

        espera = obter_cliente_de_espera(c.url, c.token)
        try:
            r = await espera.chamar("agent.wait", {"runId": run_id, "timeoutMs": espera_ms})
        except ErroGateway as e:
            if levantar_erro_gateway:
                raise
            _rastro("gateway", str(e))
            return RespostaOut(status="erro", detalhe=str(e))

        if r.get("status") == "timeout":
            # `timeoutPhase: queue` com `providerStarted: false` significa que o
            # gateway nem começou — pode ser fila ou run que já não existe. Nos dois
            # casos a tela pergunta de novo; o limite de tentativas é dela.
            return RespostaOut(status="executando")

        cliente = obter_cliente(c.url, c.token)
        try:
            hist = await cliente.chamar(
                "chat.history",
                {"sessionKey": chave, "limit": 40,
                 "maxChars": _MAX_CHARS_HISTORICO})
        except ErroGateway as e:
            if levantar_erro_gateway:
                raise
            _rastro("gateway", str(e))
            return RespostaOut(status="erro", detalhe=str(e))

        mensagens = hist.get("messages") or []
        # Quando enviamos: é o que deixa cortar pela própria pergunta se o topo
        # vier abaixo do piso (09/12/2026, ver `_corte_da_resposta`).
        criado = de_novo.get("criado_em") if de_novo is not None else None
        enviado_ms = int(criado.timestamp() * 1000) if criado else None
        corte = _corte_da_resposta(mensagens, seq_antes, enviado_ms)
        if corte != seq_antes:
            logger.info("Sessão %s: corte %d → %d (recomeço ou topo abaixo do piso).",
                        chave, seq_antes, corte)
        # O run da retomada do pedido com volta (30/11/2026) também pode
        # terminar em `NO_REPLY`: mesma regra, vazio é silêncio.
        varredura = run_id.startswith(PREFIXOS_SILENCIOSOS)
        texto = _texto_da_resposta(mensagens, corte, recuo=not varredura)
        # O topo do que ACABAMOS de ler. É o piso do próximo envio — ver
        # `_piso_do_seq`. Sem guardá-lo, o corte fica esperando o
        # `chat.history` com `limit=5` acertar, e numa sessão longa ele não
        # acerta: foi assim que a resposta anterior voltou colada em 08/09/2026.
        seq_depois = _maior_seq(mensagens)

        # ⚠️ **A falha de compactação não é resposta: é manutenção nossa.**
        # Compacta, reenvia a mesma pergunta e aponta este run para o novo. A
        # tela segue perguntando pelo run antigo e recebe a resposta de verdade.
        if texto and _FALHA_DE_COMPACTACAO.search(texto):
            # ⚠️ **Quem perde a reserva NÃO grava o texto.** Antes, perder a
            # corrida (tela e coletor no mesmo run, em workers diferentes)
            # fazia cair no caminho normal e gravar "auto-compaction could not
            # recover" como resposta — com push e áudio. Quem ganhou está
            # compactando e vai apontar este run para o novo.
            if not await _reservar_compactacao(run_id, user_id):
                return RespostaOut(status="executando")
            novo = await _compactar_e_reenviar(cliente, agent_id, chave, hist, user_id, run_id)
            if novo:
                await _apontar_run(run_id, novo, user_id)
                logger.info("Compactei %s e reenviei a pergunta (run %s → %s)",
                            chave, run_id, novo)
                return RespostaOut(status="executando")
            # Não conseguiu compactar: melhor dizer que não deu do que colar na
            # conversa um texto que manda a pessoa digitar /compact.
            _rastro("compactacao")
            return RespostaOut(
                status="erro",
                detalhe="A conversa ficou grande demais e eu não consegui reduzi-la "
                        "sozinho. Comece uma nova conversa no botão acima.",
            )

        if texto and run_id.startswith("hsos-varredura-radar-") and classe_da_falha(texto):
            # Na 10.34 run morto chega com o texto fixo do OpenClaw (já traduzido):
            # não é o vigia do dia, não vai ao Nicholson nem vira "já avisado".
            from app.varredura import radar_vigia
            try:
                async with sessao(role="service_role") as conn:
                    await radar_vigia.ao_silencio(conn, run_id, explicito=False)
            except Exception:  # noqa: BLE001 — o fechamento de 30 min cobre
                logger.exception("Vigia do Radar: não gravei a falha do run %s.", run_id)
            _rastro(classe_da_falha(texto) or "desconhecida")
            return RespostaOut(status="erro", detalhe="Vigia do Radar: falha do provedor.")
        if texto and run_id.startswith("hsos-varredura-radar-"):
            from app.varredura import radar_vigia
            try:
                async with sessao(role="service_role") as conn:
                    retido = await radar_vigia.reter_sem_data(conn, run_id, texto)
            except Exception:  # noqa: BLE001 — na dúvida não entrega: o coletor volta
                logger.exception("Vigia do Radar: não conferi as datas do run %s.", run_id)
                return RespostaOut(status="executando")
            if retido:
                return RespostaOut(status="erro", detalhe="Vigia do Radar: item sem data, retido.")
        if not texto and varredura:
            # `NO_REPLY` da tarde sem novidade: o coletor encerra o run e nada
            # vai para a conversa. O registro já está na `varreduras`.
            from app.varredura import radar_vigia
            if run_id.startswith(radar_vigia.PREFIXO_RUN):
                # O vigia do Radar não tem registro: o silêncio é gravado aqui,
                # separando o `NO_REPLY` (nada_novo) do run morto (erro + alerta).
                try:
                    async with sessao(role="service_role") as conn:
                        await radar_vigia.ao_silencio(
                            conn, run_id, explicito=_terminou_em_no_reply(mensagens, corte))
                except Exception:  # noqa: BLE001 — o fechamento de 30 min cobre
                    logger.exception("Vigia do Radar: não gravei o silêncio do run %s.", run_id)
            return RespostaOut(status="erro", detalhe="Varredura sem texto a entregar.")
        if not texto:
            _rastro("sem_texto")
            return RespostaOut(
                status="erro",
                detalhe="O agente terminou sem escrever a resposta. Ele pode já ter feito "
                "parte do que você pediu: confira antes de pedir de novo.",
            )

        # ⚠️ **A reserva do `message_id` é o que impede a resposta dobrada entre
        # workers.** O INSERT e a reserva vão na MESMA transação: quem perder a
        # corrida encontra `message_id` já preenchido, levanta `_JaGravado`, e o
        # rollback desfaz o INSERT — em vez de deixar na conversa uma segunda
        # mensagem idêntica, que foi o que o CEO recebeu em 20/08.
        entre_agentes = await _conversas_do_turno(mensagens, corte)
        try:
            async with sessao(role="authenticated", user_id=user_id) as conn:
                async with conn.transaction():
                    linha, nova = await _gravar_resposta(conn, agent_id, user_id, texto,
                                                       so_sem_run=True, media=entre_agentes)
                    ganhou = await conn.fetchval(
                        """UPDATE public.agent_runs
                              SET message_id = $2, seq_depois = $3
                            WHERE run_id = $1 AND message_id IS NULL
                        RETURNING true""",
                        run_id, linha["id"], seq_depois)
                    if not ganhou:
                        raise _JaGravado
        except _JaGravado:
            outra = await _seguir_run(run_id, user_id)
            pronta = await _mensagem_gravada(outra["message_id"], user_id) if outra else None
            if pronta:
                logger.info("Outra chamada já gravou o run %s; devolvendo a dela.", run_id)
                # ⚠️ O `/recuperar` da tela pode gravar antes do coletor — e o
                # turno do setor do Midas é na sessão do Erick, que abre essa
                # conversa de manhã. Sem isto, a linha ficava `rodando` e o
                # Financeiro não recebia o repasse (30/11/2026).
                if varredura:
                    await _quadro_entregue(run_id, texto)
                return RespostaOut(status="pronta", message=pronta)
            return RespostaOut(status="executando")

        saida = _para_saida(linha)
        # A falha do provedor chega como resposta gravada ("⚠️ Não consegui…"):
        # para a pessoa é erro, e é o caso mais comum (PK-13).
        if nova and (classe := classe_da_falha(texto)):
            _rastro(classe)
        # Resumo em áudio, depois do commit e em segundo plano — o texto não
        # espera. Só se a resposta for nova: se o `/recuperar` gravou antes, ele
        # já disparou o áudio, e disparar de novo daria dois.
        _audio_se_nova(linha, nova, agent_id, user_id, texto)
        # Vai para o próprio usuário: é ele quem tem a conversa aberta, e assim uma
        # segunda aba do mesmo dono também recebe a resposta.
        hub.publicar(topico_usuario(user_id), "resposta-agente",
                     {"agent_id": agent_id, "message": saida.model_dump()})
        logger.info("Resposta de %s gravada (run %s, %d chars)", agent_id, run_id, len(texto))
        if nova and not classe_da_falha(texto):
            await velocidade.gravar(
                run_id=run_id, message_id=saida.id, agent_id=agent_id, user_id=user_id,
                rotina=varredura, mensagens=mensagens, corte=corte, enviado_ms=enviado_ms)
        if varredura:
            await _quadro_entregue(run_id, texto)
        return RespostaOut(status="pronta", message=saida)


PREFIXO_VARREDURA = "hsos-varredura-"
# Runs sem ninguém do outro lado: texto sem recuo, vazio/NO_REPLY = silêncio.
# `hsos-recado-` é o turno mudo do Guardi e a volta ao agente (spec 2026-12-08).
PREFIXOS_SILENCIOSOS = (PREFIXO_VARREDURA, "hsos-pedido-", "hsos-recado-")


async def _quadro_entregue(run_id: str, texto: str = "") -> None:
    """O quadro da Nina (e a semana financeira do Midas) vira `entregue` quando
    a resposta é gravada.

    Eles não passam pelo `varredura_registrar` (não têm números), então sem
    isto ficavam `rodando` até o fechamento os marcar `sem_registro`. Só toca
    `tipo IN ('quadro','financeiro')`: as do Guardi são fechadas pelo registro. Best-effort — a
    resposta já está gravada e publicada; perder o status é um log.
    """
    try:
        async with sessao(role="service_role") as conn:
            linha = await conn.fetchrow(
                """UPDATE public.varreduras
                      SET status = 'entregue', entregue_em = now()
                    WHERE run_id = $1
                      AND tipo IN ('quadro', 'financeiro', 'financeiro_setor', 'radar_diario', 'radar_semanal')
                      AND status = 'rodando'
                RETURNING id::text AS id, tipo, dia""",
                run_id)
            # As pendências do Financeiro seguem para o Guardi do setor
            # (spec 2026-11-30): o texto do Midas é o que vai, verbatim.
            if linha and linha["tipo"] == "financeiro_setor":
                from app.varredura import financeiro_setor
                n = await financeiro_setor.ao_entregar_setor(conn, linha["id"], linha["dia"], texto)
                logger.info("Pendências do Financeiro de %s: %d repasse(s) semeado(s).",
                            linha["dia"], n)
            # Vigia do Radar: o texto vira "já avisado" de amanhã e vai em cópia.
            if linha and linha["tipo"] in ("radar_diario", "radar_semanal"):
                from app.varredura import radar_vigia
                n = await radar_vigia.ao_entregar(conn, linha["id"], texto)
                logger.info("Vigia do Radar entregue (%s): %d cópia(s).", linha["tipo"], n)
    except Exception:  # noqa: BLE001 — acessório à resposta
        logger.exception("Não marquei o quadro do run %s como entregue.", run_id)


# ─────────────────────────────────────────────────────────────────────────────
# Resposta que chega por conta própria — portado de `agent-reply-webhook`
# ─────────────────────────────────────────────────────────────────────────────
#
# O agente empurra a resposta quando termina, em vez de esperar alguém buscar.
# Continua fazendo sentido depois da portagem do chat: o `/reply` só grava
# quando a tela está aberta perguntando. Se o usuário fechou a aba durante uma
# tarefa longa, é este webhook que salva a resposta.


class RespostaDoAgenteIn(BaseModel):
    agent_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    # Uma string ou várias — o agente pode quebrar a resposta em pedaços.
    content: str | list[str] = ""
    status: str = "completed"
    error: str | None = None


# Emojis que abrem mensagem de andamento ("🔄 Analisando…"). São status, não
# resposta: gravá-los como mensagem enche a conversa de ruído.
_HEARTBEAT = re.compile(
    r"^\s*(?:🔄|✅|⏳|🔍|⚙️|📥|📤|🎬|📝|🎯|🧠|🟢|🟡|🔴|▶️|⏱️|🚀|📊|💾|🔎|📡|⌛|✨|🛠️|🧪)"
)


# ⚠️ **Bastidor em texto puro passava pelo `_HEARTBEAT`, que só olha emoji.**
#
# Medido na conversa do CEO de 24 a 30/08/2026: 1,8 bolha de agente por
# pergunta, 22 delas só preâmbulo ("Vou consultar…") e 15 falando dele em
# terceira pessoa — *"O CEO pergunta sobre a origem dos leads"*. Ele estava
# lendo o agente pensar sobre ele.
#
# ⚠️ **Descartar a mensagem inteira seria errado, e foi medido.** Das 24 que
# começam com monólogo, 5 trazem a resposta no mesmo bloco: *"O CEO pergunta
# quem está melhor no mês. […] Vou responder direto. / Nicholson, o destaque do
# mês é o Eduardo Luna."* Por isso a regra apara parágrafos do começo em vez de
# julgar o bloco. Rodada contra as 137 respostas da semana: 41 seriam aparadas,
# 25 são bastidor puro e **nenhuma perde texto com R$ ou tabela**.
#
# Só no começo, de propósito: "Vou consultar setembro se você quiser" no fim é
# o agente falando com quem perguntou — isso é resposta.
_BASTIDOR = re.compile(r"""^\s*(
    o\s+ceo\b | o\s+pedido\s*[:é] | a\s+pergunta\s+(é|foi)\b |
    vou\s+(verificar\s+quem|montar\s+a\s+resposta|come[çc]ar|abrir\s+a\s+skill
           |consultar|buscar|apurar|olhar|rodar|medir|ver\b) |
    deixa?\s+eu\s+(entender|ver|conferir|abrir|come[çc]ar|pegar) |
    entendi\s+a\s+r[ée]gua | preciso\s+entender | primeiro,?\s+deixa
)""", re.I | re.X)


# ⚠️ **E o `/reply` NÃO chama isto de propósito. Medido em 09/09/2026, antes de
# "corrigir o esquecimento".**
#
# Os chamadores são o `/recuperar` e o webhook, e não o caminho normal. Parece
# esquecimento — o bastidor aparece na tela justamente pelo `/reply`, e em
# 08/09/2026 o CEO recebeu 24 bolhas para 17 perguntas, três delas só anúncio
# ("Vou acionar os agentes…", "Vou checar se o Flow e o Atlas já terminaram").
#
# Rodando a regra sobre as **371** respostas de agente já gravadas:
#
#   apara 70 · **some por completo 40** · nenhum corte leva dado (os "números"
#   nos cortes são o ano, "agosto/2026")
#
# **Onze por cento viraria tela vazia.** No `/recuperar` e no webhook descartar é
# barato: um é reconstrução depois do fato, o outro é push sem ninguém esperando.
# No `/reply` a tela está aberta aguardando, e mensagem que some vira
# "O agente terminou sem produzir texto" — trocar ruído por erro é piorar.
#
# Ampliar a regex não resolve: com os verbos de delegação que faltam
# (`acionar`, `checar`, `pedir`, `revalidar`…) sobe para 75 aparadas e **44**
# desaparecidas. O ganho é 5 respostas em 371; o custo, mais quatro telas vazias.
#
# **O lugar de consertar isto é o agente, não o aparador.** O `AGENTS.md` da
# `nina` tem a seção "Bastidor não é resposta"; se ela emite um anúncio como
# turno próprio, é lá que se corrige — e a conferência é perguntar a ela.
def _aparar_bastidor(texto: str) -> str:
    """Tira a narração de bastidor do começo. Vazio = o bloco era só bastidor."""
    paragrafos = [p for p in re.split(r"\n\s*\n", texto or "") if p.strip()]
    i = 0
    while i < len(paragrafos) and _BASTIDOR.match(paragrafos[i]):
        i += 1
    return "\n\n".join(paragrafos[i:]).strip()


@router.post("/webhook/resposta", status_code=status.HTTP_201_CREATED)
async def resposta_do_agente(
    dados: RespostaDoAgenteIn,
    _: None = Depends(exige_segredo("AGENT_REPLY_WEBHOOK_SECRET")),
):
    """Grava a resposta que o agente empurrou.

    Falha vira mensagem visível com ⚠️, não silêncio: o usuário precisa saber
    que a tarefa terminou mal, e uma conversa que simplesmente para é pior que
    um erro explícito.
    """
    if dados.status == "failed":
        partes = [f"⚠️ {(dados.error or '').strip() or 'Não foi possível concluir a tarefa.'}"]
    else:
        bruto = dados.content if isinstance(dados.content, list) else [dados.content]
        partes = [p.strip() for p in bruto if isinstance(p, str) and p.strip()]
        # Mensagem de andamento não vira linha na conversa.
        partes = [p for p in partes if not _HEARTBEAT.match(p)]
        # Nem a narração de bastidor — e quando ela é o bloco todo, some.
        partes = [x for p in partes if (x := _aparar_bastidor(p))]

    if not partes:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Sem conteúdo para gravar (vazio, ou só mensagens de andamento).",
        )

    async with sessao(role="service_role") as conn:
        gravadas = []
        for i, texto in enumerate(partes):
            # Milissegundos crescentes: sem isso as partes teriam o mesmo
            # `created_at` e a tela poderia mostrá-las fora de ordem.
            linha = await conn.fetchrow(
                f"""
                INSERT INTO public.conversations (agent_id, user_id, role, content, created_at)
                VALUES ($1, $2::uuid, 'agent', $3, now() + ($4 || ' milliseconds')::interval)
                RETURNING {_COLUNAS}
                """,
                dados.agent_id, dados.user_id, texto, str(i),
            )
            gravadas.append(_para_saida(linha))

    for m in gravadas:
        hub.publicar(topico_usuario(dados.user_id), "resposta-agente",
                     {"agent_id": dados.agent_id, "message": m.model_dump()})
    logger.info("Webhook gravou %d mensagem(ns) de %s", len(gravadas), dados.agent_id)
    return {"gravadas": len(gravadas)}


def conferir_alvo_da_dm(alvo: str, eu: str) -> None:
    """Recusa DM consigo mesmo (10/11/2026).

    ⚠️ O `find_or_create_dm` casa `cm1` e `cm2` na MESMA linha quando o alvo é
    quem chama, e devolveria uma DM qualquer da pessoa. A conversa consigo
    mesmo é outra coisa: `GET /channels/pessoal`.
    """
    if str(alvo) == str(eu):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Para anotar para você, use a sua conversa pessoal, no topo da lista.",
        )


class DmIn(BaseModel):
    target_user_id: str
    target_name: str = ""


@router.post("/dm/abrir")
async def abrir_dm(dados: DmIn, usuario: Usuario = Depends(usuario_atual)):
    """Devolve o canal de DM com a pessoa, criando-o se ainda não existir.

    ⚠️ **Aberta de novo em 01/09/2026.** Esta rota exigiu `administrador` entre
    17/08 e 01/09, quando a conversa entre pessoas tinha saído do produto — o
    chefe voltou atrás e a empresa inteira entrou. DM é livre entre todas as
    pessoas; o que é do administrador é criar canal de grupo (ver a 015).

    A decisão de achar-ou-criar fica na função `find_or_create_dm` do banco, e é
    onde tem que ficar: dois cliques quase simultâneos em "conversar" criariam
    dois canais se a verificação e a criação fossem passos separados aqui.
    """
    # Import local: `channels.py` importa `_texto_da_resposta` deste módulo no
    # topo do arquivo, e um `from app.routers.channels import traduzir_hs001`
    # aqui em cima criaria import circular (confirmado tentando — quebra o
    # `import app.routers.conversations` sozinho, antes de qualquer rota).
    from app.routers.channels import traduzir_hs001

    conferir_alvo_da_dm(dados.target_user_id, usuario.id)
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        try:
            canal = await conn.fetchval(
                "SELECT public.find_or_create_dm($1::uuid, $2)",
                dados.target_user_id, dados.target_name,
            )
        except asyncpg.PostgresError as erro:
            # ⚠️ O `find_or_create_dm` é SECURITY DEFINER e insere em
            # `channel_members` direto, então o trigger da 014 alcança ele.
            # Sem esta tradução, abrir DM com agente sem acesso viraria 500.
            traduzido = traduzir_hs001(erro)
            if traduzido is not None:
                raise traduzido from erro
            raise
    if canal is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Não foi possível abrir a conversa.")
    return {"channel_id": str(canal)}
