"""Canais, membros e mensagens de canal — substitui `use-channels.ts`.

É o chat entre pessoas (e agentes) da instalação, separado do chat um-a-um com
agente, que vive em `/conversations`.

⚠️ **O tempo real fica pendente.** O hook assinava `postgres_changes` em três
eventos (INSERT, UPDATE e DELETE de `channel_messages`) e era isso que trocava a
mensagem otimista pela persistida. Sem Realtime, o `POST` passa a **devolver a
linha gravada** para a tela fazer essa troca sozinha — foi assim que
`/conversations` resolveu o mesmo problema. Mensagem de outra pessoa continua só
aparecendo ao recarregar até o Realtime ser portado.
"""

import asyncio
import json
import logging
import re
from datetime import datetime
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app import voz_entrega
from app.agentes.regras_base import CARIMBO_CANAL, com_carimbo
from app.database import sessao
from app.dependencies import Usuario, exige_papel, normalizar_agent_id, usuario_atual
from app.gateway import config as cfg
from app.previas import texto_da_previa
from app.recibos import eh_uuid
from app.gateway.client import (ErroGateway, chave_de_sessao, obter_cliente,
                                obter_cliente_de_espera)
from app.realtime import hub, topico_canal
from app import alerta_provedor
from app import erros_de_pedido
from app.gateway.falhas import classe_da_falha
from app.routers.conversations import _MAX_CHARS_HISTORICO, _texto_da_resposta

import asyncpg


def traduzir_hs001(erro: Exception) -> HTTPException | None:
    """O erro do trigger da 014, virado 403 com o texto que ele já traz.

    O trigger é a defesa e o Python é a cortesia: quando a validação daqui
    deixa passar um caminho que ninguém previu, é este tradutor que evita a
    pessoa receber um 500 com SQL dentro.

    ⚠️ `erro.message`, não `str(erro)`. `str()` de um `PostgresError` inclui o
    `DETAIL` (`pessoa=<uuid>;agente=<id>`) que o trigger anexa para quem for
    ler o log — e um 403 não é log, é resposta para a própria pessoa. `.message`
    devolve só a frase da `RAISE EXCEPTION`, sem o detalhe interno.
    """
    if isinstance(erro, asyncpg.PostgresError) and getattr(erro, "sqlstate", None) == "HS001":
        return HTTPException(status.HTTP_403_FORBIDDEN, getattr(erro, "message", str(erro)))
    return None


def traduzir_rls(erro: Exception) -> HTTPException | None:
    """A negativa de RLS na inserção de membro, virada 403.

    A policy `Users join allowed channels` só deixa o criador do canal (ou
    super_admin) inserir OUTRA pessoa; quem tenta e não é dono cai em
    `insufficient_privilege` (`42501`). Sem isto, adicionar alguém a um DM que
    não se criou vira 500 em vez de 403 — a checagem de "sou membro" que
    `adicionar_membros` já faz não cobre este caso, porque em DM ela não exige
    ser o criador, só estar dentro.
    """
    if isinstance(erro, asyncpg.PostgresError) and getattr(erro, "sqlstate", None) == "42501":
        return HTTPException(
            status.HTTP_403_FORBIDDEN, "Você não tem permissão para adicionar estes membros."
        )
    return None


async def _bots_pessoais_entre(conn, agent_ids: list[str]) -> list[str]:
    """Quais destes ids são bot pessoal (`agent_profiles.dono_id IS NOT NULL`).

    ⚠️ Bot pessoal não entra em canal. Posto num canal, ele responde a quem
    estiver lá — e o bot trabalha para uma pessoa só (por ora, só o
    administrador conversa com ele). Spec 2026-11-05-bots-pessoais-cascas.
    """
    if not agent_ids:
        return []
    linhas = await conn.fetch(
        "SELECT agent_id FROM public.agent_profiles "
        " WHERE agent_id = ANY($1::text[]) AND dono_id IS NOT NULL",
        list(dict.fromkeys(agent_ids)),
    )
    return [l["agent_id"] for l in linhas]


async def _agentes_desconhecidos(conn, agent_ids: list[str]) -> list[str]:
    """Quais destes ids (já normalizados) não têm linha em `agent_profiles`.

    `pode_ver_agente` libera agente sem perfil de propósito — é a regra que
    deixa `GET /agents` exibir um agente recém-sincronizado do gateway e ainda
    sem configuração de acesso. Essa mesma regra falha aberto se for usada
    para *autorizar* entrada em canal: um id inventado ou mal digitado também
    "libera". Por isso quem exige agente conhecido é este portão — a função de
    acesso continua igual, ela é para exibição, não para isto.
    """
    if not agent_ids:
        return []
    linhas = await conn.fetch(
        "SELECT agent_id FROM public.agent_profiles WHERE agent_id = ANY($1::text[])",
        list(dict.fromkeys(agent_ids)),
    )
    conhecidos = {l["agent_id"] for l in linhas}
    return [a for a in dict.fromkeys(agent_ids) if a not in conhecidos]


# A mesma consulta que `_primeiro_par_sem_acesso` roda — extraída para
# constante porque `scripts/provar_invariante.py` a importa daqui para provar
# contra um banco de verdade, em vez de copiar o texto (duas cópias divergem
# sem avisar ninguém; ver o script para o motivo de ele existir).
SQL_PAR_SEM_ACESSO = """
    WITH humanos AS (
        SELECT user_id FROM public.channel_members
         WHERE channel_id = $1::uuid AND member_type = 'human'
        UNION
        SELECT unnest($2::text[])
    ), agentes AS (
        SELECT user_id FROM public.channel_members
         WHERE channel_id = $1::uuid AND member_type = 'agent'
        UNION
        SELECT unnest($3::text[])
    )
    SELECT COALESCE(NULLIF(p.full_name, ''), p.email, h.user_id) AS pessoa,
           COALESCE(ap.name, a.user_id)                          AS agente
      FROM humanos h
      CROSS JOIN agentes a
      LEFT JOIN public.profiles p ON p.id::text = h.user_id
      LEFT JOIN public.agent_profiles ap ON ap.agent_id = a.user_id
     WHERE NOT public.pode_ver_agente(h.user_id::uuid, a.user_id)
     LIMIT 1
"""


# A forma do INSERT de membro, escrita uma vez só — as duas rotas que gravam
# membro usam esta constante, e `scripts/provar_criacao_de_canal.py` a importa
# daqui em vez de copiar o texto.
#
# ⚠️ **`ON CONFLICT DO NOTHING` sem alvo, e isso não é descuido.** Nomear o alvo
#    (`ON CONFLICT (channel_id, user_id)`) faz o Postgres sondar o índice único,
#    e a sondagem exige SELECT na tabela. A policy de SELECT de `channel_members`
#    é `is_public_channel(...) OR is_channel_member(...)`: num canal privado
#    recém-criado o criador ainda não é membro — é a própria linha que ele está
#    inserindo. Com o alvo, `POST /channels` dava 500 para o administrador, que
#    desde a 015 é o único que pode criar canal: ninguém criava canal nenhum
#    (produção, 02/09/2026). Sem o alvo o efeito é o mesmo — só existe um índice
#    único aqui além da PK, e a PK é `gen_random_uuid()`.
SQL_INSERIR_MEMBRO = """
    INSERT INTO public.channel_members (channel_id, user_id, member_type)
    VALUES ($1::uuid, $2, $3)
    ON CONFLICT DO NOTHING
"""


SQL_INSERIR_MEMBRO_ESCRITOR = """
    INSERT INTO public.channel_members (channel_id, user_id, member_type, pode_escrever)
    VALUES ($1::uuid, $2, $3, $4)
    ON CONFLICT DO NOTHING
"""


async def _primeiro_par_sem_acesso(
    conn, channel_id: str, user_ids: list[str], agent_ids: list[str]
) -> tuple[str, str] | None:
    """O primeiro par (pessoa, agente) do canal que não fecha, com nomes.

    O par pode ser entre quem entra e quem JÁ está no canal — por isso a
    consulta une as duas listas com os membros de hoje antes de cruzar. Validar
    só quem entra deixaria passar exatamente o caso que motivou a regra.
    """
    for uid in user_ids:
        try:
            UUID(uid)
        except (ValueError, AttributeError, TypeError):
            # `user_ids` chega cru do corpo do request. Sem isto, um id mal
            # formado só aparece dentro do `::uuid` da consulta como `22P02`
            # — 500 em vez do 400 que uma entrada ruim merece.
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, f"'{uid}' não é um id de pessoa válido."
            )
    linha = await conn.fetchrow(SQL_PAR_SEM_ACESSO, channel_id, user_ids, agent_ids)
    return (linha["pessoa"], linha["agente"]) if linha else None


def frase_de_quem_escreve(nomes: list[str]) -> str:
    """O aviso no lugar da caixa de texto, e o `detail` da recusa — o mesmo
    texto nos dois, para a pessoa não ler uma coisa na tela e outra no erro."""
    if not nomes:
        return "Só o administrador envia mensagens neste canal."
    lista = nomes[0] if len(nomes) == 1 else ", ".join(nomes[:-1]) + " e " + nomes[-1]
    return f"Só {lista} {'envia' if len(nomes) == 1 else 'enviam'} mensagens neste canal."


async def _recusar_quem_nao_escreve(conn, channel_id: str, user_id: str) -> None:
    """Canal de avisos: 403 com os nomes de quem escreve.

    ⚠️ A trava de verdade é a policy de INSERT da 021 (`pode_escrever_no_canal`).
    Isto existe para a recusa dizer QUEM escreve, e para cobrir as rotas que não
    inserem mensagem mas agem como se escrevessem — acionar agente e notificar.
    Fora de canal de avisos não decide nada: quem não é membro segue esbarrando
    onde sempre esbarrou.
    """
    if await conn.fetchval("SELECT public.pode_escrever_no_canal($1::uuid, $2)",
                           channel_id, user_id):
        return
    if not await conn.fetchval(
            "SELECT so_alguns_escrevem FROM public.channels WHERE id = $1::uuid", channel_id):
        return
    linhas = await conn.fetch(
        """SELECT COALESCE(NULLIF(p.full_name, ''), p.email) AS nome
             FROM public.channel_members m JOIN public.profiles p ON p.id::text = m.user_id
            WHERE m.channel_id = $1::uuid AND m.pode_escrever ORDER BY 1""",
        channel_id,
    )
    raise HTTPException(status.HTTP_403_FORBIDDEN,
                        frase_de_quem_escreve([l["nome"] for l in linhas]))


def _conferir_escritores(so_alguns: bool, escritores: list[str], humanos: list[str],
                         tipo: str, papel: str) -> None:
    """As regras de configurar o canal de avisos, sem banco."""
    if not so_alguns and not escritores:
        return
    if papel != "administrador":
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            "Só o administrador escolhe quem envia mensagens num canal.")
    if tipo == "dm":
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            "Conversa direta não tem quem escreve e quem só lê.")
    fora = [e for e in escritores if e not in set(humanos)]
    if fora:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            "Quem envia mensagens precisa ser membro do canal.")


async def _recusar_desativados(conn, user_ids: list[str]) -> None:
    """Recusa, com nome, quem tem a conta desativada.

    ⚠️ Em 30/10/2026 o canal "Geral" nasceu com a Cláudia e a Karolaine dentro,
    as duas desativadas: o seletor lista todo perfil e nenhuma rota que grava
    membro olhava o status. Olha `profiles.status`, que a desativação grava junto
    com `auth.users.is_active` desde 20/10 — e que o `authenticated` enxerga.
    """
    if not user_ids:
        return
    linhas = await conn.fetch(
        "SELECT COALESCE(NULLIF(full_name, ''), email) AS nome FROM public.profiles "
        " WHERE id::text = ANY($1::text[]) AND status <> 'active' ORDER BY 1",
        user_ids,
    )
    if linhas:
        nomes = ", ".join(l["nome"] for l in linhas)
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Conta desativada não entra em canal: {nomes}.",
        )


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/channels", tags=["channels"])

# Quanto se espera pelo agente numa menção. Bem mais que os 20s do chat: em
# canal ninguém está olhando a tela esperando, e a alternativa a esperar é
# publicar o aviso de falha para um agente que ainda vai responder.
_ESPERA_CANAL_MS = 140_000

# Tarefas de resposta em voo. O asyncio só guarda referência fraca — sem este
# conjunto o coletor de lixo pode encerrar a tarefa no meio da resposta.
_TAREFAS: set[asyncio.Task] = set()

_TIPOS = {"public", "private", "dm"}
# Canais cujos membros ninguém mexe: DM tem duas pessoas por construção; a
# conversa pessoal (035), uma só — pôr alguém nela é ler as anotações da dona.
TIPOS_SEM_MEMBROS = {"dm", "pessoal"}
_TIPOS_MEMBRO = {"human", "agent"}
_PAGINA = 200

# ⚠️ **A foto de quem escreveu é a ATUAL, não a do dia do envio.** A mensagem
# grava `author_avatar` no INSERT, e até 20/10/2026 era isso que voltava: quem
# trocava a foto continuava com a antiga (ou com a letra) em tudo que já tinha
# escrito. Agora é a do perfil, com a gravada como recuo — agente não tem
# perfil. A subconsulta não usa alias de `m.` fora do recuo de propósito: as
# rotas de escrita reaproveitam isto num RETURNING com `.replace('m.', '')`.
_COLUNAS_MSG = """
    m.id::text AS id, m.channel_id::text AS channel_id, m.author_id,
    m.author_type::text AS author_type, m.author_name,
    COALESCE((SELECT pf.avatar_url FROM public.profiles pf
               WHERE pf.id::text = m.author_id AND m.author_type::text = 'human'),
             m.author_avatar) AS author_avatar,
    m.content, m.thread_id::text AS thread_id, m.audio_url, m.attachments, m.encaminhada,
    to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS created_at,
    to_char(m.edited_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS edited_at,
    to_char(m.deleted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS deleted_at
"""


# "Apagar para mim" (022): some só para quem escondeu. Entra em TODA leitura de
# mensagem do canal — lista, thread, arquivos — e na busca (`chat_extras`); a
# mensagem que volta por um caminho esquecido é o defeito típico deste recurso.
# ⚠️ Depende do alias `m` e de rodar como `authenticated` (é o `auth.uid()`).
_VISIVEL_PARA_MIM = (
    "NOT EXISTS (SELECT 1 FROM public.mensagens_ocultas o "
    "WHERE o.message_id = m.id AND o.user_id = auth.uid())"
)


class CanalOut(BaseModel):
    id: str
    name: str
    description: str | None = None
    type: str
    # Canal de avisos: só os escolhidos (e o administrador) enviam.
    so_alguns_escrevem: bool = False
    created_by: str
    created_at: str


class CanalIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    type: str = "public"
    # Ids de pessoas e de agentes que entram junto com o canal. Separados porque
    # `channel_members.member_type` distingue os dois, e `user_id` da tabela é
    # `text` justamente para caber agent_id.
    member_ids: list[str] = []
    agent_ids: list[str] = []
    # Canal de avisos (spec 2026-10-30). `escritores`: pessoas, entre os
    # membros, que enviam além do administrador.
    so_alguns_escrevem: bool = False
    escritores: list[str] = []


class MembroOut(BaseModel):
    channel_id: str
    user_id: str
    member_type: str
    joined_at: str
    pode_escrever: bool = False


class MensagemCanalOut(BaseModel):
    id: str
    channel_id: str
    author_id: str
    author_type: str
    author_name: str
    author_avatar: str | None = None
    content: str
    thread_id: str | None = None
    audio_url: str | None = None
    attachments: list[dict] | None = None
    created_at: str
    edited_at: str | None = None
    deleted_at: str | None = None
    # Encaminhada (047, 27/11/2026): a tela mostra "↪ Encaminhada".
    encaminhada: bool = False


class MensagemCanalIn(BaseModel):
    content: str = ""
    author_type: str = "human"
    author_name: str | None = None
    author_avatar: str | None = None
    audio_url: str | None = None
    attachments: list[dict] | None = None
    thread_id: str | None = None
    # Aceitos por compatibilidade com o front, que os manda — mas quem assina é
    # o token e o perfil (PK-48, `autor_da_mensagem`). `author_id` diferente do
    # usuário, ou `author_type` de agente, é recusado.
    author_id: str | None = None


def _msg_saida(linha) -> MensagemCanalOut:
    d = dict(linha)
    bruto = d.get("attachments")
    if bruto:
        d["attachments"] = json.loads(bruto) if isinstance(bruto, str) else bruto
    return MensagemCanalOut(**d)


def _instante(valor: str | None, campo: str) -> datetime | None:
    if valor is None:
        return None
    try:
        return datetime.fromisoformat(valor)
    except ValueError:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, f"`{campo}` precisa ser um timestamp ISO válido."
        )


@router.get("", response_model=list[CanalOut])
async def listar(usuario: Usuario = Depends(usuario_atual)):
    """Canais que este usuário enxerga — o RLS decide quais.

    Ordem crescente de criação, como no hook: a lista lateral fica estável e
    canal novo aparece no fim, em vez de embaralhar tudo a cada criação.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            """
            SELECT id::text AS id, name, description, type::text AS type, so_alguns_escrevem,
                   created_by::text AS created_by,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS created_at
              FROM public.channels ORDER BY created_at
            """
        )
    return [CanalOut(**dict(l)) for l in linhas]


@router.post("", response_model=CanalOut, status_code=status.HTTP_201_CREATED)
async def criar(dados: CanalIn, usuario: Usuario = Depends(exige_papel("administrador"))):
    """Cria o canal e as associações numa transação só.

    ⚠️ **Só administrador cria canal** (decisão do Erick, 01/09/2026). A outra
    metade da regra está na policy da `015` — fechar só aqui deixaria o banco
    aberto a quem chamasse por fora.

    No hook eram quatro chamadas independentes: cria o canal, adiciona o criador,
    adiciona as pessoas, adiciona os agentes. Cada uma podia falhar sozinha, e o
    log do erro era um `console.error` — dava para acabar com canal criado sem
    membro nenhum, inclusive sem o criador, e portanto invisível para todo mundo
    por causa do próprio RLS.
    """
    if dados.type not in _TIPOS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"type inválido. Use um de: {', '.join(sorted(_TIPOS))}.",
        )

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linha = await criar_canal(conn, usuario.id, usuario.papel, dados.name, dados.description,
                                  dados.type, dados.member_ids, dados.agent_ids,
                                  dados.so_alguns_escrevem, dados.escritores)
    return CanalOut(**linha)


async def criar_canal(conn, criador_id: str, papel: str, nome: str, descricao: str | None,
                      tipo: str, member_ids: list[str], agent_ids: list[str],
                      so_alguns: bool, escritores: list[str]) -> dict:
    """Cria o canal e as associações numa transação só, na conexão de quem chama.

    A rota abre como `authenticated` (a policy da 015 é a segunda metade do
    "só admin cria"); o Plano de envio da Nina abre como `service_role`, porque
    o Nicholson é `colaborador` — o clique dele no cartão é a autorização.
    """
    humanos = [criador_id] + [m for m in member_ids if m != criador_id]
    _conferir_escritores(so_alguns, escritores, humanos,
                         tipo, papel)
    escritores = set(escritores) if so_alguns else set()

    async with conn.transaction():
        linha = await conn.fetchrow(
            """
            INSERT INTO public.channels (name, description, type, created_by, so_alguns_escrevem)
            VALUES ($1, $2, $3::public.channel_type, $4::uuid, $5)
            RETURNING id::text AS id, name, description, type::text AS type,
                      so_alguns_escrevem, created_by::text AS created_by,
                      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS created_at
            """,
            nome, descricao or None, tipo, criador_id,
            so_alguns,
        )
        canal_id = linha["id"]

        # ⚠️ Normalizado ANTES de checar e ANTES de gravar — é a mesma
        # forma que vai para o `INSERT` logo abaixo. Normalizar só na
        # checagem e gravar o valor cru divergiria checagem de dado.
        agentes_norm = [normalizar_agent_id(a) for a in agent_ids]

        desconhecidos = await _agentes_desconhecidos(conn, agentes_norm)
        if desconhecidos:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, f"Agente {desconhecidos[0]} não existe."
            )
        bots = await _bots_pessoais_entre(conn, agentes_norm)
        if bots:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"{bots[0]} é um Guardi (assistente pessoal) e não entra em canal.",
            )

        # O criador entra sempre e primeiro (`humanos`, acima): sem ele o
        # RLS esconde o canal do próprio autor.
        membros = [(u, "human") for u in humanos]
        membros += [(a, "agent") for a in agentes_norm]

        # ⚠️ Checagem prévia, com nome — a mesma que `adicionar_membros` usa
        # (Tarefa 4). O canal acabou de nascer e ainda não tem UM membro
        # sequer, então o par sai inteiro das listas que vieram no request:
        # sem isto, quem esbarra na recusa lê "Alguém neste canal não tem
        # acesso ao agente X" (o trigger da 014, que só enxerga quem já
        # está inserido) em vez de saber quem é "alguém".
        await _recusar_desativados(conn, humanos)
        par = await _primeiro_par_sem_acesso(conn, canal_id, humanos, agentes_norm)
        if par is not None:
            pessoa, agente = par
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                f"{pessoa} não tem acesso ao agente {agente}. "
                "Libere o acesso na tela do agente antes de juntar os dois no mesmo canal.",
            )

        # ⚠️ O trigger da 014 continua aqui, e continua importando: a
        # checagem acima é cortesia (nomeia o par para quem lê a tela); o
        # trigger é a defesa. Ver `_primeiro_par_sem_acesso` também nesse
        # caso: um caminho que insira em `channel_members` por fora desta
        # rota (`find_or_create_dm`, por exemplo) não passa pelo Python.
        try:
            for membro_id, tipo in membros:
                await conn.execute(SQL_INSERIR_MEMBRO_ESCRITOR, canal_id, membro_id, tipo,
                                   membro_id in escritores)
        except asyncpg.PostgresError as erro:
            traduzido = traduzir_hs001(erro)
            if traduzido is not None:
                raise traduzido from erro
            raise
    logger.info("Canal %s criado por %s com %d membros", canal_id, criador_id, len(membros))
    return dict(linha)


class CanalEdicaoIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    type: str
    # Ausente = não mexe. Só o administrador manda estes dois.
    so_alguns_escrevem: bool | None = None
    escritores: list[str] | None = None


@router.patch("/{channel_id}", response_model=CanalOut)
async def editar(
    channel_id: str,
    dados: CanalEdicaoIn,
    usuario: Usuario = Depends(usuario_atual),
):
    """Renomeia o canal, troca entre público e privado e, para o administrador,
    configura o canal de avisos (quem envia mensagens)."""
    if dados.type not in _TIPOS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"type inválido. Use um de: {', '.join(sorted(_TIPOS))}.",
        )
    mexe_escrita = dados.so_alguns_escrevem is not None or dados.escritores is not None
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        if mexe_escrita:
            humanos = [r["user_id"] for r in await conn.fetch(
                "SELECT user_id FROM public.channel_members "
                " WHERE channel_id = $1::uuid AND member_type = 'human'", channel_id)]
            if usuario.papel != "administrador":
                raise HTTPException(status.HTTP_403_FORBIDDEN,
                                    "Só o administrador escolhe quem envia mensagens num canal.")
            _conferir_escritores(bool(dados.so_alguns_escrevem), dados.escritores or [],
                                 humanos, dados.type, usuario.papel)
        linha = await conn.fetchrow(
            """
            UPDATE public.channels
               SET name = $2, description = $3, type = $4::public.channel_type,
                   so_alguns_escrevem = COALESCE($5, so_alguns_escrevem)
             WHERE id = $1::uuid
            RETURNING id::text AS id, name, description, type::text AS type,
                      so_alguns_escrevem, created_by::text AS created_by,
                      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS created_at
            """,
            channel_id, dados.name.strip(), (dados.description or "").strip() or None,
            dados.type, dados.so_alguns_escrevem,
        )
        if linha is not None and dados.escritores is not None:
            # A lista é a configuração inteira: quem não veio deixa de escrever.
            await conn.execute(
                "UPDATE public.channel_members SET pode_escrever = (user_id = ANY($2::text[])) "
                " WHERE channel_id = $1::uuid AND member_type = 'human'",
                channel_id, dados.escritores,
            )
    if linha is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Canal não encontrado.")
    return CanalOut(**dict(linha))


class InterlocutorOut(BaseModel):
    channel_id: str
    user_id: str
    full_name: str | None = None
    email: str | None = None
    avatar_url: str | None = None
    status: str | None = None


@router.get("/pessoal")
async def conversa_pessoal(usuario: Usuario = Depends(usuario_atual)):
    """A conversa consigo mesmo de quem chama, criada na primeira vez (035).

    ⚠️ **Antes de `GET /{channel_id}`**, senão "pessoal" vira id de canal.

    Achar-ou-criar mora na função `minha_conversa_pessoal()` do banco: uma por
    pessoa pelo índice único, e ela repõe a membresia de quem foi desativado e
    voltou. A tela chama ao carregar a lista — para a pessoa, a conversa
    "existe desde sempre".
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        canal = await conn.fetchval("SELECT public.minha_conversa_pessoal()")
    return {"channel_id": str(canal)}


@router.get("/dms/interlocutores", response_model=list[InterlocutorOut])
async def interlocutores(usuario: Usuario = Depends(usuario_atual)):
    """Com quem eu falo em cada DM minha, já com o perfil da pessoa junto.

    ⚠️ **Antes de `GET /{channel_id}`**, senão "dms" vira id de canal.

    A tela fazia isto em duas consultas e um `Map` no navegador: buscar os
    membros de todas as DMs, descobrir quem não sou eu, e então buscar os
    perfis. O join é do banco — é literalmente para o que ele serve, e assim a
    lista de ids não faz a volta pela rede no meio do caminho.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            """
            SELECT m.channel_id::text AS channel_id, m.user_id,
                   p.full_name, p.email, p.avatar_url, p.status
              FROM public.channel_members m
              JOIN public.channels c ON c.id = m.channel_id AND c.type = 'dm'
              LEFT JOIN public.profiles p ON p.id::text = m.user_id
             WHERE m.member_type = 'human'
               AND m.user_id <> $1
               AND EXISTS (
                     SELECT 1 FROM public.channel_members meu
                      WHERE meu.channel_id = m.channel_id AND meu.user_id = $1
                   )
            """,
            usuario.id,
        )
    return [InterlocutorOut(**dict(l)) for l in linhas]


class AgenteDeDmOut(BaseModel):
    channel_id: str
    agent_id: str


@router.get("/dms/agentes", response_model=list[AgenteDeDmOut])
async def agentes_de_dm(usuario: Usuario = Depends(usuario_atual)):
    """Qual DM minha pertence a qual agente.

    ⚠️ **Antes de `GET /{channel_id}`**, senão "dms" vira id de canal.

    A tela montava isso com duas consultas — achar os canais onde o agente é
    membro, depois cruzar com os canais onde eu sou — e um `Set` no meio. O
    cruzamento é do banco.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            """
            SELECT a.channel_id::text AS channel_id, a.user_id AS agent_id
              FROM public.channel_members a
             WHERE a.member_type = 'agent'
               AND EXISTS (
                     SELECT 1 FROM public.channel_members eu
                      WHERE eu.channel_id = a.channel_id
                        AND eu.user_id = $1 AND eu.member_type = 'human'
                   )
            """,
            usuario.id,
        )
    return [AgenteDeDmOut(**dict(l)) for l in linhas]


class MembrosDeCanaisOut(BaseModel):
    channel_id: str
    agents: list[str] = []
    humans: list[str] = []


@router.get("/membros", response_model=list[MembrosDeCanaisOut])
async def membros_dos_meus_canais(usuario: Usuario = Depends(usuario_atual)):
    """Os membros de todos os canais de que participo, agrupados por canal.

    ⚠️ **Antes de `GET /{channel_id}`.**

    Existe para a detecção de canal fantasma — DM cujo agente já não existe. A
    tela pedia os membros de vários canais de uma vez e agrupava; agrupar aqui
    poupa a volta e o `Record` intermediário.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            """
            SELECT m.channel_id::text AS channel_id,
                   -- ⚠️ `COALESCE(..., '{}')` por fora: quando o FILTER não casa
                   -- com nada, o `array_agg` devolve **NULL**, não array vazio —
                   -- e o `array_remove` de NULL continua NULL. Sem isto, canal
                   -- só de gente responde 500 na validação do `list[str]`.
                   COALESCE(array_remove(array_agg(m.user_id) FILTER (WHERE m.member_type = 'agent'), NULL), '{}') AS agents,
                   COALESCE(array_remove(array_agg(m.user_id) FILTER (WHERE m.member_type = 'human'), NULL), '{}') AS humans
              FROM public.channel_members m
             WHERE EXISTS (
                     SELECT 1 FROM public.channel_members eu
                      WHERE eu.channel_id = m.channel_id AND eu.user_id = $1
                   )
             GROUP BY m.channel_id
            """,
            usuario.id,
        )
    return [MembrosDeCanaisOut(**dict(l)) for l in linhas]


@router.delete("/{channel_id}", status_code=status.HTTP_204_NO_CONTENT)
async def excluir(channel_id: str, usuario: Usuario = Depends(usuario_atual)):
    """Apaga o canal. Quem pode é decidido pelo RLS, não por regra daqui."""
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        marca = await conn.execute(
            "DELETE FROM public.channels WHERE id = $1::uuid", channel_id
        )
    if marca.rsplit(" ", 1)[-1] == "0":
        # Zero linhas pode ser inexistente ou sem permissão. Não distinguir é
        # deliberado: dizer "existe mas você não pode" entrega a existência.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Canal não encontrado.")


class SilenciarIn(BaseModel):
    silenciado: bool


@router.get("/silenciados", response_model=list[str])
async def silenciados(usuario: Usuario = Depends(usuario_atual)):
    """Os canais que eu silenciei (spec 2026-11-03, `025_silenciar_canal.sql`).

    Silenciar corta push, som e notificação local — e só isso: o sininho e as
    não lidas continuam (esclarecimento 5). A tela usa esta lista para o ícone
    na lista e para calar o som.
    """
    async with sessao(role="service_role") as conn:
        linhas = await conn.fetch(
            "SELECT channel_id::text AS channel_id FROM public.channel_members "
            " WHERE user_id = $1 AND silenciado ORDER BY channel_id",
            usuario.id,
        )
    return [l["channel_id"] for l in linhas]


class PreviaOut(BaseModel):
    channel_id: str
    texto: str
    autor_id: str
    autor_nome: str
    autor_tipo: str
    created_at: str


# Uma linha por canal de que sou membro: a última mensagem de nível de cima
# que EU ainda vejo. ⚠️ `LATERAL ... LIMIT 1` por canal, não `DISTINCT ON`
# sobre a tabela: o `DISTINCT ON` ordenava TODAS as mensagens dos meus canais
# para ficar com uma de cada. O LATERAL para na primeira de cada canal —
# barato com o índice `channel_messages (channel_id, created_at DESC) WHERE
# thread_id IS NULL` (sugerido, ainda não criado).
SQL_PREVIAS = f"""
    SELECT eu.channel_id::text AS channel_id, m.author_id, m.author_name,
           m.author_type::text AS author_type, m.content, m.audio_url,
           m.attachments, m.deleted_at IS NOT NULL AS apagada,
           to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS created_at
      FROM public.channel_members eu
      JOIN LATERAL (
            SELECT m.* FROM public.channel_messages m
             WHERE m.channel_id = eu.channel_id
               AND m.thread_id IS NULL
               AND {_VISIVEL_PARA_MIM}
             ORDER BY m.created_at DESC
             LIMIT 1
           ) m ON true
     WHERE eu.user_id = $1
"""


@router.get("/previas", response_model=list[PreviaOut])
async def previas(usuario: Usuario = Depends(usuario_atual)):
    """A última mensagem de cada conversa minha, para a lista do celular.

    ⚠️ **Antes de `/{channel_id}/…`.** Ver `app/previas.py` para o texto (sem
    markdown, 120 caracteres) e para o porquê de as não lidas não virem daqui.
    "Apagar para mim" vale aqui também: a prévia não pode mostrar o que a
    pessoa tirou da conversa.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(SQL_PREVIAS, usuario.id)
    saida = []
    for l in linhas:
        anexos = l["attachments"]
        if isinstance(anexos, str):
            anexos = json.loads(anexos)
        saida.append(PreviaOut(
            channel_id=l["channel_id"],
            texto=texto_da_previa(l["content"], anexos, l["audio_url"], l["apagada"], l["author_type"]),
            autor_id=l["author_id"],
            autor_nome=l["author_name"] or "",
            autor_tipo=l["author_type"],
            created_at=l["created_at"],
        ))
    return saida


@router.put("/{channel_id}/silenciar", status_code=status.HTTP_204_NO_CONTENT)
async def silenciar(channel_id: str, dados: SilenciarIn,
                    usuario: Usuario = Depends(usuario_atual)):
    """Silencia ou reativa um canal **para mim**.

    Como service_role porque a `channel_members` não tem policy de UPDATE para
    `authenticated`; o `user_id = $2` do token é o que garante que cada um só
    mexe na própria linha. Quem não é membro recebe 404.
    """
    if not eh_uuid(channel_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Você não é membro deste canal.")
    async with sessao(role="service_role") as conn:
        r = await conn.execute(
            "UPDATE public.channel_members SET silenciado = $3 "
            " WHERE channel_id = $1::uuid AND user_id = $2",
            channel_id, usuario.id, dados.silenciado,
        )
    if r.endswith(" 0"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Você não é membro deste canal.")


@router.get("/{channel_id}/members", response_model=list[MembroOut])
async def membros(channel_id: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            """
            SELECT channel_id::text AS channel_id, user_id, member_type, pode_escrever,
                   to_char(joined_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || 'Z' AS joined_at
              FROM public.channel_members WHERE channel_id = $1::uuid
             ORDER BY joined_at
            """,
            channel_id,
        )
    return [MembroOut(**dict(l)) for l in linhas]


@router.put("/{channel_id}/members/me", status_code=status.HTTP_204_NO_CONTENT)
async def entrar(channel_id: str, usuario: Usuario = Depends(usuario_atual)):
    """Entra no canal. Repetir não é erro — era `upsert ignoreDuplicates`."""
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        # ⚠️ **Quem já é membro não tenta inserir de novo — achado religando o
        # DM entre pessoas em 01/09/2026.** A policy "Users join allowed
        # channels" só libera self-insert em canal PÚBLICO; num DM (onde o
        # `find_or_create_dm` já colocou as duas pessoas dentro), o
        # `ON CONFLICT DO NOTHING` não salva: o Postgres avalia o `WITH CHECK`
        # da policy ANTES de decidir se há conflito, e reprova mesmo a
        # inserção que resultaria em nada. Sem este atalho, a outra pessoa do
        # DM recebia 500 só de abrir uma conversa em que já está — o `ChatPage`
        # entra em todo canal selecionado com este PUT, e o ramo `kind:
        # "person"` nunca tinha rodado para expor isto.
        ja_membro = await conn.fetchval(
            "SELECT true FROM public.channel_members WHERE channel_id = $1::uuid AND user_id = $2",
            channel_id, usuario.id,
        )
        if ja_membro:
            return
        try:
            await conn.execute(SQL_INSERIR_MEMBRO, channel_id, usuario.id, "human")
        except asyncpg.PostgresError as erro:
            # ⚠️ Quarta rota que insere em `channel_members` — o trigger da
            # 014 já a alcança sozinho (é o canal público com agente que este
            # usuário não pode ver). O que faltava era só a tradução: sem
            # isto, entrar num canal assim vira 500 com SQL dentro.
            traduzido = traduzir_hs001(erro)
            if traduzido is not None:
                raise traduzido from erro
            raise


@router.get("/{channel_id}/messages", response_model=list[MensagemCanalOut])
async def mensagens(
    channel_id: str,
    usuario: Usuario = Depends(usuario_atual),
    limite: int = Query(default=_PAGINA, ge=1, le=500),
    desde: str | None = Query(
        default=None,
        description="Timestamp ISO. Traz deste ponto em diante — usado ao abrir uma "
        "mensagem antiga e precisar do trecho contíguo até agora.",
    ),
):
    """Mensagens do canal, em ordem cronológica.

    Só o nível de cima: `thread_id IS NULL`. As respostas de thread são
    carregadas à parte, pelo painel de thread — era assim no hook, e trazer tudo
    junto misturaria resposta com mensagem principal na tela.
    """
    condicoes = ["m.channel_id = $1::uuid", "m.thread_id IS NULL", _VISIVEL_PARA_MIM]
    args: list = [channel_id]

    corte = _instante(desde, "desde")
    if corte is not None:
        condicoes.append(f"m.created_at >= ${len(args) + 1}")
        args.append(corte)
        ordem, limite_sql = "ASC", ""
    else:
        # Sem corte, queremos as últimas: ordena decrescente, limita, e a
        # inversão vem depois. Ordenar crescente traria as primeiras do canal.
        ordem, limite_sql = "DESC", f"LIMIT ${len(args) + 1}"
        args.append(limite)

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"SELECT {_COLUNAS_MSG} FROM public.channel_messages m "
            f"WHERE {' AND '.join(condicoes)} "
            f"ORDER BY m.created_at {ordem} {limite_sql}",
            *args,
        )
    saida = [_msg_saida(l) for l in linhas]
    return saida if corte is not None else list(reversed(saida))


def nome_de_quem_envia(perfil, usuario: Usuario) -> str:
    """O nome que assina: o do perfil, ou o e-mail — nunca o que veio no corpo."""
    return ((perfil or {}).get("full_name") or "").strip() or usuario.email


def autor_da_mensagem(dados: MensagemCanalIn, usuario: Usuario, perfil) -> tuple[str, str, str, str | None]:
    """`(author_type, author_id, author_name, author_avatar)` de quem posta pela API.

    ⚠️ **PK-48 (24/11/2026): o corpo não escolhe o autor.** Antes, pessoa podia
    mandar `author_type="agent"` com `author_id`/`author_name` livres e postar
    como a `nina`; e o `author_name` humano do corpo era honrado — escrever como
    "Nicholson" fazia o agente do canal ler o pedido como do CEO
    (`_montar_pedido` mostra esse nome). Mensagem de agente só nasce em
    `_publicar_do_agente`, com `service_role`; por esta rota, só pessoa, e o
    nome e a foto são os do perfil dela.
    """
    if dados.author_type not in _TIPOS_MEMBRO:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"author_type inválido. Use um de: {', '.join(sorted(_TIPOS_MEMBRO))}.",
        )
    if dados.author_type != "human":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Mensagem de agente não é enviada por esta rota."
        )
    if (dados.author_id or usuario.id) != usuario.id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Não é possível enviar mensagem em nome de outra pessoa."
        )
    return "human", usuario.id, nome_de_quem_envia(perfil, usuario), (perfil or {}).get("avatar_url")


@router.post("/{channel_id}/messages", response_model=MensagemCanalOut,
             status_code=status.HTTP_201_CREATED)
async def enviar(
    channel_id: str,
    dados: MensagemCanalIn,
    usuario: Usuario = Depends(usuario_atual),
):
    """Grava a mensagem e devolve a linha persistida.

    Devolver a linha é o que substitui o Realtime: a tela adiciona a mensagem de
    forma otimista com um id temporário e troca pelo que volta daqui. Sem isso,
    a bolha otimista ficaria para sempre e duplicaria ao recarregar.

    O nome e o avatar do autor humano são resolvidos **aqui** quando não vierem.
    O hook fazia uma consulta extra a `profiles` no navegador só para isso, e a
    justificativa dele era evitar resposta de thread sem avatar.
    """
    # Recusa antes de abrir sessão: tipo errado ou autor alheio não toca o banco.
    autor_da_mensagem(dados, usuario, {})
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        await _recusar_quem_nao_escreve(conn, channel_id, usuario.id)
        perfil = await conn.fetchrow(
            "SELECT full_name, avatar_url FROM public.profiles WHERE id = $1::uuid", usuario.id
        )
        tipo, autor, nome, avatar = autor_da_mensagem(dados, usuario, perfil)

        linha = await conn.fetchrow(
            f"""
            INSERT INTO public.channel_messages
                (channel_id, author_id, author_type, author_name, author_avatar,
                 content, audio_url, attachments, thread_id)
            VALUES ($1::uuid, $2, $3::public.author_type, $4, $5, $6, $7, $8::text::jsonb,
                    NULLIF($9, '')::uuid)
            RETURNING {_COLUNAS_MSG.replace('m.', '')}
            """,
            channel_id, autor, tipo, nome, avatar,
            dados.content, dados.audio_url,
            json.dumps(dados.attachments) if dados.attachments else None,
            dados.thread_id or "",
        )
    saida = _msg_saida(linha)
    # Avisa quem está com o canal aberto. Publicar **depois** da transação é
    # essencial: avisar antes faria a tela buscar uma mensagem que ainda não
    # está visível para outra conexão.
    hub.publicar(topico_canal(channel_id), "mensagem", saida.model_dump())
    return saida


@router.get("/{channel_id}/messages/{message_id}", response_model=MensagemCanalOut)
async def mensagem(
    channel_id: str,
    message_id: str,
    usuario: Usuario = Depends(usuario_atual),
):
    """Uma mensagem pelo id.

    Existe para o link direto vindo da busca: a tela precisa saber o horário da
    mensagem alvo para então carregar o trecho contíguo dali até agora, com
    `?desde=`. Sem isto teria que varrer páginas para trás até topar com ela.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linha = await conn.fetchrow(
            f"SELECT {_COLUNAS_MSG} FROM public.channel_messages m "
            f"WHERE m.id = $1::uuid AND m.channel_id = $2::uuid",
            message_id, channel_id,
        )
    if linha is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mensagem não encontrada.")
    return _msg_saida(linha)


# ─────────────────────────────────────────────────────────────────────────────
# Resposta de agente no canal — portado de `channel-agent-reply`
# ─────────────────────────────────────────────────────────────────────────────

# Respostas que o gateway devolve quando não tem o que dizer. Publicá-las no
# canal era ruído — pior, ruído com cara de resposta.
_RESPOSTAS_VAZIAS = {
    "no response from openclaw.", "no response from openclaw",
    "sem resposta do agente.", "no response from",
}

# Quantas mensagens de contexto o agente recebe. Eram 10 e viraram 30 na edge:
# com 10 o agente perdia o pedido original quando a conversa andava no meio da
# resposta e respondia à mensagem errada.
_CONTEXTO = 30

_AVISO_FALHA = (
    "⚠️ Não consegui responder agora (o gateway falhou ou expirou). "
    "Tente mencionar novamente em instantes."
)


def _nome_de_exibicao(agent_id: str) -> str:
    normal = normalizar_agent_id(agent_id)
    return " ".join(p.capitalize() for p in re.split(r"[-_\s]+", normal) if p) or normal


_MARCA_GATILHO = "➡️ RESPONDA A ESTA MENSAGEM"

# Preenchimento para gatilho sem texto E sem anexo com id — sobra o áudio e o
# anexo antigo (bucket público, sem id). Genérico e verdadeiro nos dois casos.
_SEM_TEXTO = "[mensagem sem texto — provavelmente áudio ou anexo antigo]"


def _itens_de_anexos(attachments) -> list:
    """O JSON `attachments` da mensagem como lista (o driver o devolve em string)."""
    itens = attachments
    if isinstance(itens, str):
        try:
            itens = json.loads(itens)
        except ValueError:
            return []
    return itens if isinstance(itens, list) else []


def _ids_de_anexos(historico) -> list[str]:
    """Ids de anexo citados no histórico, só os que são UUID de verdade.

    Quem decide se o id vale é a tabela (`SQL_ANEXOS_DO_CANAL`); aqui só se
    evita que um id malformado estoure o `$1::uuid[]`.
    """
    ids: list[str] = []
    for m in historico:
        bruto = m.get("attachments") if hasattr(m, "get") else None
        for a in _itens_de_anexos(bruto):
            if not isinstance(a, dict) or not a.get("id"):
                continue
            try:
                ids.append(str(UUID(str(a["id"]))))
            except ValueError:
                continue
    return list(dict.fromkeys(ids))


# ⚠️ O JSON `attachments` é do cliente. Sem conferir o id contra a tabela, um
# membro do canal A gravaria o id de um anexo do canal B e, se o agente também
# está em B, o `ler_anexo` despejaria B em A (confused deputy).
SQL_ANEXOS_DO_CANAL = """
    SELECT id::text AS id, caminho, nome, mime, tamanho, contexto,
           channel_id::text AS channel_id, agent_id, dono_conversa::text AS dono_conversa
      FROM public.anexos
     WHERE id = ANY($1::uuid[]) AND contexto = 'canal' AND channel_id = $2::uuid
"""


def _linhas_de_anexo(attachments, anexos_do_canal=None) -> list[str]:
    """As linhas `[anexo: …]` das mensagens, só para id confirmado na tabela.

    Nome, tamanho e tipo vêm da TABELA, nunca do JSON do cliente. Anexo sem id
    (bucket público antigo) ou com id fora do dict não vira linha.
    """
    from app.anexos import linha_de_anexo

    anexos_do_canal = anexos_do_canal or {}
    linhas = []
    for a in _itens_de_anexos(attachments):
        if not isinstance(a, dict) or not a.get("id"):
            continue
        confirmado = anexos_do_canal.get(str(a["id"]))
        if confirmado is not None:
            linhas.append(linha_de_anexo(confirmado))
    return linhas


def _montar_pedido(historico: list, gatilho, anexos_do_canal=None) -> str:
    """Monta o texto mandado ao agente, marcando qual mensagem é o gatilho.

    Função pura (só string a partir do que já foi buscado) de propósito: é a
    única forma de testar a montagem do pedido sem banco e sem gateway. Até
    aqui o texto listava as 30 mensagens e dizia "responda à última", sem
    marcar qual linha era essa — o agente tinha que adivinhar pela posição, e
    numa medição em produção ele adivinhou a mensagem anterior à certa.

    Compara por identidade (`m is gatilho`), não por conteúdo ou por
    `created_at`: histórico pode repetir autor e texto entre mensagens
    diferentes (ex.: duas pessoas mandando "oi" em sequência), e `gatilho` é a
    própria referência escolhida por `_responder_no_canal` — não uma cópia.

    ⚠️ **O gatilho nunca pode ficar de fora, mesmo sem texto.** O filtro de
    conteúdo vazio abaixo é o mesmo de sempre e continua valendo para o resto
    do histórico — mas se ele comesse a linha do gatilho, a instrução abaixo
    prometeria uma marca que não existe em lugar nenhum do texto, e o agente
    ficaria tão perdido quanto antes desta função existir. Achado numa rodada
    de correção depois de medir que `ChannelChat.tsx` manda mensagem de canal
    só-anexo com `content=""` pelo caminho normal da tela.
    """
    linhas = []
    for m in historico:
        eh_gatilho = m is gatilho
        conteudo = (m["content"] or "").strip()
        anexos = _linhas_de_anexo(
            m.get("attachments") if hasattr(m, "get") else None, anexos_do_canal
        )
        if anexos:
            conteudo = (conteudo + " " if conteudo else "") + " ".join(anexos)
        if not conteudo:
            if not eh_gatilho:
                continue
            conteudo = _SEM_TEXTO
        autor = m["author_name"] or m["author_id"]
        prefixo = f"{_MARCA_GATILHO} " if eh_gatilho else ""
        linhas.append(f"{prefixo}{autor}: {conteudo}")
    return (
        "Você está no canal e foi mencionado. Responda à mensagem marcada com "
        f'"{_MARCA_GATILHO}" — as demais são só contexto da conversa.\n'
        "Anexos aparecem entre colchetes com um identificador; para ler, use a "
        "ferramenta ler_anexo com ele.\n\n"
        "--- conversa recente ---\n" + "\n".join(linhas)
    )


def _chave_do_canal(agent_id: str, channel_id: str) -> str:
    """Sessão nova a cada resposta do agente no canal.

    De propósito nova: o contexto vai inteiro na mensagem, então uma sessão
    persistente receberia a mesma conversa de novo a cada menção. A edge era
    stateless pelo mesmo motivo.

    ⚠️ **Isto já foi `f"channel:{channel_id}:{agent_id}:{uuid4()}"`, e por isso
    mencionar um agente num canal NUNCA funcionou.** O gateway confere o agente
    contra a chave e recusa o `chat.send` — o canal recebia o aviso de falha 8
    segundos depois, sem sessão nenhuma nascer do outro lado. O `channel_id`
    continua na chave, agora no sufixo, para dar para achar a sessão pelo canal
    ao depurar. Ver `chave_de_sessao`.
    """
    return chave_de_sessao(agent_id, f"canal-{channel_id}-{uuid4()}")


async def _responder_no_canal(channel_id: str, agent_id: str) -> None:
    """Roda em segundo plano: monta o contexto, pergunta ao agente, publica.

    ⚠️ **Nunca levanta.** É uma tarefa solta — exceção aqui não chega a
    requisição nenhuma, só morreria no log do asyncio. Falha vira uma mensagem
    visível no canal, e o motivo é que silêncio é indistinguível de "o agente
    está pensando": a pessoa fica esperando para sempre.
    """
    nome = _nome_de_exibicao(agent_id)
    try:
        async with sessao(role="service_role") as conn:
            historico = await conn.fetch(
                """
                SELECT author_name, author_type, author_id, content, attachments,
                       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || 'Z' AS created_at
                  FROM public.channel_messages
                 WHERE channel_id = $1::uuid
                 ORDER BY created_at DESC
                 LIMIT $2
                """,
                channel_id, _CONTEXTO,
            )
        historico = list(reversed(historico))
        if not historico:
            return

        # Marco de deduplicação: se já existir resposta deste agente depois da
        # última mensagem de quem não é ele, outra chamada já respondeu. Duas
        # menções quase simultâneas disparavam duas tarefas.
        gatilho = next((m for m in reversed(historico) if m["author_id"] != agent_id), None)
        if gatilho is None:
            return
        marco = gatilho["created_at"]

        # O contexto vai como texto porque o `chat.send` manda uma mensagem a um
        # agente configurado — não existe array de `messages` como havia no
        # /v1/chat/completions que a edge usava.
        anexos_do_canal: dict = {}
        ids = _ids_de_anexos(historico)
        if ids:
            from app.anexos import Anexo
            async with sessao(role="service_role") as conn:
                linhas_ax = await conn.fetch(SQL_ANEXOS_DO_CANAL, ids, channel_id)
            anexos_do_canal = {r["id"]: Anexo.de_linha(r) for r in linhas_ax}
        pedido = _montar_pedido(historico, gatilho, anexos_do_canal)

        c = await cfg.carregar()
        if not c.configurado:
            logger.warning("Menção a %s em %s ignorada: gateway não configurado.", agent_id, channel_id)
            return

        chave = _chave_do_canal(agent_id, channel_id)
        run_id = f"hsos-{uuid4()}"
        cliente = obter_cliente(c.url, c.token)
        espera = obter_cliente_de_espera(c.url, c.token)

        texto = ""
        falha_gateway = None
        try:
            await cliente.chamar("chat.send", {
                "agentId": agent_id, "sessionKey": chave,
                "message": com_carimbo(pedido, CARIMBO_CANAL), "idempotencyKey": run_id,
            })
            r = await espera.chamar("agent.wait", {"runId": run_id, "timeoutMs": _ESPERA_CANAL_MS})
            if r.get("status") != "timeout":
                # `maxChars` pelo mesmo motivo do chat: sem ele o gateway corta
                # em 8.000 e o corte entra na mensagem do canal como texto.
                hist = await cliente.chamar(
                    "chat.history",
                    {"sessionKey": chave, "limit": 20,
                     "maxChars": _MAX_CHARS_HISTORICO})
                texto = _texto_da_resposta(hist.get("messages") or [], 0)
        except ErroGateway as e:
            logger.warning("Agente %s falhou em %s: %s", agent_id, channel_id, e)
            falha_gateway = str(e)

        if texto.strip().lower() in _RESPOSTAS_VAZIAS:
            logger.info("Resposta vazia de %s em %s descartada.", agent_id, channel_id)
            texto = ""

        await _publicar_do_agente(channel_id, agent_id, nome, texto or _AVISO_FALHA, marco)
        # Rastro para a aba Erros: o aviso de falha no canal e a falha do
        # provedor chegaram a todo mundo do canal.
        motivo = ("gateway" if falha_gateway else "sem_resposta") if not texto \
            else classe_da_falha(texto)
        if motivo:
            erros_de_pedido.disparar("canal", motivo, agent_id=agent_id,
                                     detalhe=falha_gateway, run_id=run_id)
        # Saldo acabado ou acesso recusado também calam o agente no canal (PK-13).
        if classe_da_falha(texto):
            await alerta_provedor.avisar_se_preciso(texto, agent_id)
    except Exception:  # noqa: BLE001
        logger.exception("Resposta de %s em %s morreu", agent_id, channel_id)
    finally:
        async with sessao(role="service_role") as conn:
            await conn.execute(
                "UPDATE public.channel_agent_activity SET finished_at = now(), updated_at = now() "
                " WHERE channel_id = $1::uuid AND agent_id = $2",
                channel_id, agent_id,
            )


def _merece_audio(texto: str) -> bool:
    """O aviso de que o agente não respondeu não vira resumo falado para o canal."""
    return texto != _AVISO_FALHA and not classe_da_falha(texto)


async def publicar_como_agente(conn, channel_id: str, agent_id: str, nome: str,
                               texto: str) -> MensagemCanalOut:
    """Grava a mensagem do agente e notifica os humanos do canal. Devolve a
    saída para quem chama publicar no tempo real DEPOIS do commit (`hub`).
    Usada pela resposta de agente e pelo Plano de envio da Nina (spec 2026-12-09)."""
    linha = await conn.fetchrow(
        f"""
        INSERT INTO public.channel_messages
            (channel_id, author_id, author_type, author_name, content)
        VALUES ($1::uuid, $2, 'agent', $3, $4)
        RETURNING {_COLUNAS_MSG.replace('m.', '')}
        """,
        channel_id, agent_id, nome, texto,
    )
    # Notifica quem é gente. Agente não recebe notificação — ele não tem
    # tela para olhar, e as linhas só encheriam a tabela.
    await conn.execute(
        """
        INSERT INTO public.notifications (user_id, channel_id, author_name, content_preview)
        SELECT user_id::uuid, $1::uuid, $2, $3
          FROM public.channel_members
         WHERE channel_id = $1::uuid AND member_type = 'human'
        """,
        channel_id, nome, texto[:100],
    )
    return _msg_saida(linha)


async def _publicar_do_agente(
    channel_id: str, agent_id: str, nome: str, texto: str, marco: str
) -> None:
    """Grava a mensagem do agente, a menos que ele já tenha respondido depois do marco.

    ⚠️ O marco vai como `$3::text::timestamptz`, não `$3::timestamptz`. Com o
    cast direto o asyncpg deduz timestamptz do parâmetro e recusa a string com
    `expected a datetime.date or datetime.datetime instance` — mesma armadilha
    do `::jsonb`. O `::text::` no meio é o que faz o Postgres converter.
    """
    async with sessao(role="service_role") as conn:
        ja = await conn.fetchval(
            """
            SELECT 1 FROM public.channel_messages
             WHERE channel_id = $1::uuid AND author_id = $2 AND author_type = 'agent'
               AND created_at > $3::text::timestamptz
             LIMIT 1
            """,
            channel_id, agent_id, marco,
        )
        if ja:
            logger.info("Duplicata evitada: %s já respondeu em %s.", agent_id, channel_id)
            return

        saida = await publicar_como_agente(conn, channel_id, agent_id, nome, texto)

    hub.publicar(topico_canal(channel_id), "mensagem", saida.model_dump())
    logger.info("Agente %s respondeu em %s.", agent_id, channel_id)
    # Resumo em áudio: um por resposta, para todos do canal — quem desligou a
    # preferência só não vê o player. Em segundo plano, fora da transação.
    if _merece_audio(texto):
        voz_entrega.disparar(voz_entrega.audio_do_canal(saida.id, channel_id, agent_id, texto))


@router.post("/{channel_id}/agentes/{agent_id}/responder",
             status_code=status.HTTP_202_ACCEPTED)
async def acionar_agente(
    channel_id: str,
    agent_id: str,
    usuario: Usuario = Depends(usuario_atual),
):
    """Aciona um agente para responder no canal. Devolve 202 na hora.

    A resposta leva de segundos a minutos e não cabe numa requisição — a tela
    fica sabendo pelo WebSocket, como qualquer outra mensagem do canal.

    Marca `channel_agent_activity` **antes** de soltar a tarefa: é o que faz o
    canal inteiro ver que o agente está trabalhando. Antes disso só quem
    mencionou via o indicador, e para os outros o canal parecia parado.
    """
    agente = normalizar_agent_id(agent_id)
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        canal = await conn.fetchval(
            "SELECT 1 FROM public.channels WHERE id = $1::uuid", channel_id
        )
        if not canal:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Canal não encontrado.")

        # Chamar o agente é falar no canal — canal de avisos fecha para quem lê.
        await _recusar_quem_nao_escreve(conn, channel_id, usuario.id)
        pode = await conn.fetchval(
            "SELECT public.pode_ver_agente($1::uuid, $2)", usuario.id, agente
        )
        if not pode:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "Você não tem acesso a este agente."
            )

    async with sessao(role="service_role") as conn:
        await conn.execute(
            """
            INSERT INTO public.channel_agent_activity
                (channel_id, agent_id, started_at, updated_at, passo, finished_at)
            VALUES ($1::uuid, $2, now(), now(), NULL, NULL)
            ON CONFLICT (channel_id, agent_id) DO UPDATE
                SET started_at = now(), updated_at = now(),
                    passo = NULL, finished_at = NULL
            """,
            channel_id, agente,
        )

    # `create_task` e não `BackgroundTasks`: o BackgroundTasks só começa depois
    # da resposta ser enviada, e queremos o agente andando enquanto o 202 volta.
    tarefa = asyncio.create_task(_responder_no_canal(channel_id, agente))
    _TAREFAS.add(tarefa)  # sem referência forte o coletor pode matar a tarefa no meio
    tarefa.add_done_callback(_TAREFAS.discard)
    return {"ok": True, "status": "processando"}


@router.get("/{channel_id}/arquivos", response_model=list[MensagemCanalOut])
async def arquivos(
    channel_id: str,
    usuario: Usuario = Depends(usuario_atual),
    limite: int = Query(default=500, ge=1, le=1000),
):
    """Só as mensagens do canal que carregam anexo — é o painel de arquivos.

    Filtrar aqui e não na tela importa: um canal ativo tem milhares de
    mensagens e o painel precisa de umas dezenas. Trazer tudo para peneirar no
    navegador era o que fazia o painel demorar a abrir em canal movimentado.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"""
            SELECT {_COLUNAS_MSG}
              FROM public.channel_messages m
             WHERE m.channel_id = $1::uuid
               AND m.attachments IS NOT NULL
               AND jsonb_array_length(m.attachments) > 0
               AND m.deleted_at IS NULL AND {_VISIVEL_PARA_MIM}
             ORDER BY m.created_at DESC
             LIMIT $2
            """,
            channel_id, limite,
        )
    return [_msg_saida(l) for l in linhas]


class NotificacaoIn(BaseModel):
    # Aceito e IGNORADO (PK-48): o nome do aviso sai do perfil. Fica opcional
    # para o front que ainda o manda não levar 422.
    author_name: str | None = None
    content_preview: str = ""
    message_id: str | None = None


@router.post("/{channel_id}/notificar", status_code=status.HTTP_204_NO_CONTENT)
async def notificar(
    channel_id: str,
    dados: NotificacaoIn,
    usuario: Usuario = Depends(usuario_atual),
):
    """Avisa os outros humanos do canal que há mensagem nova.

    Quem envia **não** se notifica, e agente nenhum recebe notificação — ele não
    tem tela para olhar e as linhas só encheriam a tabela. Era o mesmo filtro
    que a tela aplicava; aqui ele acompanha o INSERT, sem a lista de
    destinatários voltar pela rede antes.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        # ⚠️ `author_name` e o resumo vêm do corpo: sem isto, quem só lê o canal
        # de avisos mandaria notificação a todos assinando como quem quisesse.
        await _recusar_quem_nao_escreve(conn, channel_id, usuario.id)
        # ⚠️ PK-48: o nome do aviso também sai do perfil. Do corpo, dava para
        # mandar "Nova mensagem de Nicholson" a todo o canal.
        perfil = await conn.fetchrow(
            "SELECT full_name FROM public.profiles WHERE id = $1::uuid", usuario.id
        )
        await conn.execute(
            """
            INSERT INTO public.notifications
                (user_id, channel_id, message_id, author_name, content_preview)
            SELECT m.user_id::uuid, $1::uuid, NULLIF($2,'')::uuid, $3, $4
              FROM public.channel_members m
             WHERE m.channel_id = $1::uuid
               AND m.member_type = 'human'
               AND m.user_id <> $5
            """,
            channel_id, dados.message_id or "", nome_de_quem_envia(perfil, usuario),
            dados.content_preview[:100], usuario.id,
        )


# ─────────────────────────────────────────────────────────────────────────────
# Threads
# ─────────────────────────────────────────────────────────────────────────────


@router.get("/{channel_id}/threads", response_model=list[MensagemCanalOut])
async def threads(
    channel_id: str,
    usuario: Usuario = Depends(usuario_atual),
    limite: int = Query(default=1000, ge=1, le=2000),
):
    """Todas as respostas de thread do canal, em ordem cronológica.

    A tela deriva daqui a contagem e o último autor de cada thread. Ela faz essa
    agregação porque também precisa da lista de autores para buscar avatares —
    agregar no servidor devolveria menos e obrigaria a uma segunda consulta.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"""
            SELECT {_COLUNAS_MSG}
              FROM public.channel_messages m
             WHERE m.channel_id = $1::uuid AND m.thread_id IS NOT NULL
               AND m.deleted_at IS NULL AND {_VISIVEL_PARA_MIM}
             ORDER BY m.created_at
             LIMIT $2
            """,
            channel_id, limite,
        )
    return [_msg_saida(l) for l in linhas]


@router.get("/{channel_id}/threads/{raiz_id}", response_model=list[MensagemCanalOut])
async def thread(
    channel_id: str,
    raiz_id: str,
    usuario: Usuario = Depends(usuario_atual),
    limite: int = Query(default=200, ge=1, le=500),
):
    """As mensagens de uma thread."""
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            f"""
            SELECT {_COLUNAS_MSG}
              FROM public.channel_messages m
             WHERE m.channel_id = $1::uuid AND m.thread_id = $2::uuid
               AND m.deleted_at IS NULL AND {_VISIVEL_PARA_MIM}
             ORDER BY m.created_at
             LIMIT $3
            """,
            channel_id, raiz_id, limite,
        )
    return [_msg_saida(l) for l in linhas]


# ─────────────────────────────────────────────────────────────────────────────
# Editar, apagar e membros
# ─────────────────────────────────────────────────────────────────────────────


class EdicaoMensagemIn(BaseModel):
    content: str = Field(min_length=1)


@router.patch("/{channel_id}/messages/{message_id}", response_model=MensagemCanalOut)
async def editar_mensagem(
    channel_id: str,
    message_id: str,
    dados: EdicaoMensagemIn,
    usuario: Usuario = Depends(usuario_atual),
):
    """Edita a própria mensagem, carimbando `edited_at`.

    O `author_id = $3` no WHERE não é redundância do RLS: é o que garante que
    editar mensagem alheia responda 404 em vez de depender de a policy estar
    escrita como se espera.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        # Canal de avisos: quem deixou de escrever (ou escreveu antes de o canal
        # virar de avisos) não reescreve o que já mandou. Apagar continua livre.
        await _recusar_quem_nao_escreve(conn, channel_id, usuario.id)
        linha = await conn.fetchrow(
            f"""
            UPDATE public.channel_messages m SET
                content = $4, edited_at = now()
             WHERE m.id = $2::uuid AND m.channel_id = $1::uuid AND m.author_id = $3
               AND m.deleted_at IS NULL
            RETURNING {_COLUNAS_MSG.replace('m.', '')}
            """,
            channel_id, message_id, usuario.id, dados.content,
        )
    if linha is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Mensagem não encontrada ou não é sua."
        )
    saida = _msg_saida(linha)
    hub.publicar(topico_canal(channel_id), "mensagem-editada", saida.model_dump())
    return saida


@router.delete("/{channel_id}/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def apagar_mensagem(
    channel_id: str,
    message_id: str,
    usuario: Usuario = Depends(usuario_atual),
):
    """Apaga a própria mensagem. **Exclusão lógica.**

    A linha fica porque outras podem referenciá-la como raiz de thread — apagar
    de verdade levaria as respostas junto, e "a conversa sumiu" é pior do que
    "esta mensagem foi removida".
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        achado = await conn.fetchval(
            "UPDATE public.channel_messages SET deleted_at = now() "
            " WHERE id = $2::uuid AND channel_id = $1::uuid AND author_id = $3 "
            "   AND deleted_at IS NULL RETURNING id",
            channel_id, message_id, usuario.id,
        )
    if achado is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Mensagem não encontrada ou não é sua."
        )
    hub.publicar(topico_canal(channel_id), "mensagem-removida", {"id": message_id})


@router.post("/{channel_id}/messages/{message_id}/apagar-para-mim",
             status_code=status.HTTP_204_NO_CONTENT)
async def apagar_para_mim(channel_id: str, message_id: str,
                          usuario: Usuario = Depends(usuario_atual)):
    """Esconde a mensagem só para quem pede — o autor não fica sabendo.

    O INSERT parte de `channel_messages` sob RLS: só esconde o que a pessoa
    enxerga. Repetir é inócuo.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        achou = await conn.fetchval(
            """WITH alvo AS (
                   SELECT m.id FROM public.channel_messages m
                    WHERE m.id = $2::uuid AND m.channel_id = $1::uuid)
               , ins AS (
                   INSERT INTO public.mensagens_ocultas (user_id, message_id)
                   SELECT $3::uuid, id FROM alvo
                   ON CONFLICT DO NOTHING)
               SELECT true FROM alvo""",
            channel_id, message_id, usuario.id,
        )
    if not achou:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mensagem não encontrada.")


@router.delete("/{channel_id}/messages/{message_id}/apagar-para-mim",
               status_code=status.HTTP_204_NO_CONTENT)
async def desfazer_apagar_para_mim(channel_id: str, message_id: str,
                                   usuario: Usuario = Depends(usuario_atual)):
    """O "Desfazer" do aviso. Só mexe na linha de quem pede (RLS)."""
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        await conn.fetchval(
            "DELETE FROM public.mensagens_ocultas "
            " WHERE user_id = $2::uuid AND message_id = $1::uuid RETURNING true",
            message_id, usuario.id,
        )


class LimparOut(BaseModel):
    limpo_em: datetime
    quantas: int


class DesfazerLimparIn(BaseModel):
    limpo_em: datetime


@router.post("/{channel_id}/limpar", response_model=LimparOut)
async def limpar_conversa(channel_id: str, usuario: Usuario = Depends(usuario_atual)):
    """"Limpar conversa": esconde para quem pede TODA mensagem do canal (27/11/2026).

    É o "Apagar para mim" em lote — some só para ela; o outro lado continua com
    o histórico, como no WhatsApp. Usa a mesma `mensagens_ocultas` de propósito:
    lista, threads, arquivos, prévias e busca já a filtram, e um filtro novo
    seria uma leitura esquecida devolvendo a conversa limpa.

    Só DM e grupo: a conversa pessoal e a com agente ficam de fora (decisão do
    Erick). Inclui respostas de thread. O `now()` da transação é o `criado_em`
    de todas as linhas — é ele que o "Desfazer" usa para achar o lote.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        try:
            linha = await conn.fetchrow(
                """
                WITH canal AS (
                    SELECT c.id FROM public.channels c
                      JOIN public.channel_members m
                        ON m.channel_id = c.id AND m.user_id = $2 AND m.member_type = 'human'
                     WHERE c.id = $1::uuid AND c.type::text IN ('dm', 'public', 'private'))
                , ins AS (
                    INSERT INTO public.mensagens_ocultas (user_id, message_id)
                    SELECT $2::uuid, msg.id
                      FROM public.channel_messages msg JOIN canal ON canal.id = msg.channel_id
                    ON CONFLICT DO NOTHING
                    RETURNING 1)
                SELECT now() AS limpo_em, (SELECT count(*) FROM ins)::int AS quantas FROM canal
                """,
                channel_id, usuario.id,
            )
        except asyncpg.DataError:
            linha = None
        if linha is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversa não encontrada.")
        # Contador de não lidas de uma conversa vazia seria número sem mensagem.
        await conn.execute(
            "UPDATE public.notifications SET read = true "
            " WHERE user_id = $1::uuid AND channel_id = $2::uuid AND NOT read",
            usuario.id, channel_id,
        )
    return LimparOut(limpo_em=linha["limpo_em"], quantas=linha["quantas"])


@router.post("/{channel_id}/limpar/desfazer", status_code=status.HTTP_204_NO_CONTENT)
async def desfazer_limpar_conversa(channel_id: str, dados: DesfazerLimparIn,
                                   usuario: Usuario = Depends(usuario_atual)):
    """O "Desfazer" do aviso: tira só o lote daquele limpar (mesmo `criado_em`).

    Mensagem escondida uma a uma antes continua escondida. As notificações não
    voltam a não lidas — já tinham sido vistas como limpas.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        await conn.execute(
            """
            DELETE FROM public.mensagens_ocultas o
             USING public.channel_messages m
             WHERE o.message_id = m.id AND m.channel_id = $1::uuid
               AND o.user_id = $2::uuid AND o.criado_em = $3
            """,
            channel_id, usuario.id, dados.limpo_em,
        )


@router.delete("/{channel_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remover_membro(
    channel_id: str,
    user_id: str,
    usuario: Usuario = Depends(usuario_atual),
):
    """Tira alguém do canal. Serve também para sair sozinho.

    ⚠️ **DM não perde gente** — 29/10/2026. O `POST` já recusava DM desde 02/09,
    mas o `DELETE` ficou só com a RLS herdada, que deixa quem criou o canal (e o
    admin) tirar o outro, e cada um tirar a si mesmo. O painel de membros
    oferecia a lixeira na conversa do Erick com a Lidisay: um clique e sobrava
    uma DM de uma pessoa só, que a tela de DM não sabe desenhar. É o espelho do
    guarda do `adicionar_membros` — DM tem duas pessoas por construção.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        tipo = await conn.fetchval(
            "SELECT c.type::text FROM public.channels c WHERE c.id = $1::uuid", channel_id
        )
        if tipo in TIPOS_SEM_MEMBROS:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "A sua conversa pessoal é só sua." if tipo == "pessoal" else
                "Uma conversa direta é entre duas pessoas — ninguém sai nem é removido dela.",
            )
        marca = await conn.execute(
            "DELETE FROM public.channel_members WHERE channel_id = $1::uuid AND user_id = $2",
            channel_id, user_id,
        )
    if marca.rsplit(" ", 1)[-1] == "0":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Membro não encontrado neste canal.")


class MembrosIn(BaseModel):
    user_ids: list[str] = []
    agent_ids: list[str] = []


@router.post("/{channel_id}/members", status_code=status.HTTP_204_NO_CONTENT)
async def adicionar_membros(
    channel_id: str,
    dados: MembrosIn,
    usuario: Usuario = Depends(usuario_atual),
):
    """Acrescenta pessoas e agentes ao canal. Quem já está é ignorado.

    ⚠️ **Até 01/09/2026 esta rota não tinha checagem NENHUMA.** Qualquer pessoa
    autenticada adicionava qualquer pessoa ou agente a qualquer canal — com 4
    pessoas de confiança nunca teve consequência; com 26 dentro, é o caminho
    mais curto para furar o `allowed_user_ids`: basta me pôr num canal onde o
    agente está.

    Três guardas, e as três importam:

    - **ser membro do canal** — quem está fora não mexe em quem está dentro;
    - **administrador para canal que não é DM** — canal de grupo é do admin
      (decisão do Erick, 01/09/2026), e quem cria também é quem chama;
    - **o invariante** — nenhum par pessoa×agente sem acesso, contando quem já
      está no canal.
    """
    # ⚠️ Normalizado ANTES de checar e ANTES de gravar — é a mesma forma que
    # vai para o `INSERT` logo abaixo. Ver `normalizar_agent_id`.
    agentes_norm = [normalizar_agent_id(a) for a in dados.agent_ids]
    membros = [(u, "human") for u in dados.user_ids] + [(a, "agent") for a in agentes_norm]
    if not membros:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Nenhum membro informado.")

    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        tipo = await conn.fetchval(
            "SELECT c.type::text FROM public.channels c WHERE c.id = $1::uuid", channel_id
        )
        if tipo is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Canal não encontrado.")

        sou_membro = await conn.fetchval(
            "SELECT EXISTS (SELECT 1 FROM public.channel_members "
            " WHERE channel_id = $1::uuid AND user_id = $2 AND member_type = 'human')",
            channel_id, usuario.id,
        )
        if not sou_membro:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "Só quem está no canal adiciona alguém a ele."
            )

        # ⚠️ **DM não recebe gente** — achado do Passo 1 da Tarefa 8, 02/09/2026.
        # Antes, `dm` era isento do guarda de admin, e um colaborador punha uma
        # terceira pessoa dentro de uma conversa de dois: virava canal de grupo
        # sem passar por "só admin cria canal de grupo", e ainda com
        # `type = 'dm'`, que a tela de DM não sabe desenhar (o
        # `GET /channels/dms/interlocutores` passa a devolver dois peers para o
        # mesmo canal). DM tem duas pessoas por construção — quem o cria é o
        # `find_or_create_dm`, não esta rota.
        if tipo in TIPOS_SEM_MEMBROS:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "A sua conversa pessoal é só sua." if tipo == "pessoal" else
                "Uma conversa direta é entre duas pessoas. "
                "Para incluir mais gente, peça ao administrador um canal.",
            )

        if usuario.papel != "administrador":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Só o administrador adiciona pessoas a um canal.",
            )

        desconhecidos = await _agentes_desconhecidos(conn, agentes_norm)
        if desconhecidos:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, f"Agente {desconhecidos[0]} não existe."
            )
        bots = await _bots_pessoais_entre(conn, agentes_norm)
        if bots:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"{bots[0]} é um Guardi (assistente pessoal) e não entra em canal.",
            )

        await _recusar_desativados(conn, dados.user_ids)
        par = await _primeiro_par_sem_acesso(conn, channel_id, dados.user_ids, agentes_norm)
        if par is not None:
            pessoa, agente = par
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                f"{pessoa} não tem acesso ao agente {agente}. "
                "Libere o acesso na tela do agente antes de juntar os dois no mesmo canal.",
            )

        try:
            for membro_id, tipo_membro in membros:
                await conn.execute(SQL_INSERIR_MEMBRO, channel_id, membro_id, tipo_membro)
        except asyncpg.PostgresError as erro:
            traduzido = traduzir_hs001(erro) or traduzir_rls(erro)
            if traduzido is not None:
                raise traduzido from erro
            raise


@router.get("/{channel_id}/agentes-trabalhando")
async def agentes_trabalhando(channel_id: str, usuario: Usuario = Depends(usuario_atual)):
    """Quais agentes estão trabalhando neste canal agora, e em que passo.

    "Agora" é `finished_at IS NULL`. O `POST /channels/{id}/agentes/{id}/responder`
    marca a linha ao começar e a fecha no fim, inclusive quando falha.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        linhas = await conn.fetch(
            "SELECT agent_id, passo FROM public.channel_agent_activity "
            " WHERE channel_id = $1::uuid AND finished_at IS NULL",
            channel_id,
        )
    return [dict(l) for l in linhas]
