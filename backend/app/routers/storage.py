"""Arquivos — substitui o `supabase.storage`.

Guarda no Cloudflare R2 (ver `app/armazenamento.py`), com o bucket lógico como
prefixo da chave. Ler é 302 para URL assinada; enviar é `PUT` assinado direto do
navegador. Os buckets são os
mesmos que o código herdado usa, com a mesma divisão entre público e privado:

| bucket                | quem lê                                             |
|-----------------------|-----------------------------------------------------|
| `agent-files`         | qualquer um — avatares aparecem em `<img>` sem token |
| `audio-messages`      | **ninguém por caminho** — aposentado em 13/10/2026; áudio novo vai para `anexos` |
| `wiki-uploads`        | qualquer um — imagem dentro de documento             |
| `company-docs`        | autenticado                                          |
| `generated-documents` | **só o dono** — um diretório por pessoa               |
| `anexos`              | só quem participa da conversa — ver `app/routers/anexos.py` |

**Por que os três primeiros são públicos:** a tela os usa em `src` de tag HTML,
e o navegador não manda o cabeçalho `Authorization` nesse caso. Era assim no
Supabase (`getPublicUrl`) e mudar isso quebraria avatar, áudio e imagem de wiki
de uma vez. O caminho carrega um id difícil de adivinhar — é a mesma proteção
que havia antes, nem mais nem menos.

Escrever exige autenticação em **todos** os buckets, inclusive nos públicos.
"""

import io
import logging
import mimetypes
import re
import time
from datetime import datetime, timedelta, timezone
from html import escape
from uuid import uuid4

import jwt
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, Field

from typing import TYPE_CHECKING

from app import armazenamento as arm
from app.armazenamento import (BUCKETS_PRIVADOS as _PRIVADOS, BUCKETS_PUBLICOS as _PUBLICOS,
                               TAMANHO_MAXIMO as _TAMANHO_MAXIMO, Objeto)
from app.config import settings
from app.database import sessao
from app.dependencies import Usuario, exige_papel, usuario_atual

if TYPE_CHECKING:
    from app.routers.anexos import AnexoOut

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/storage", tags=["storage"])

_URL_PUBLICA_S = 3600
_URL_PRIVADA_S = 300
_PUT_S = 900
_AUDIENCIA_TICKET = "hsos-upload"


def _validar_tamanho(tamanho: int) -> None:
    if tamanho <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Arquivo vazio — confira se ele foi exportado direito.")
    if tamanho > _TAMANHO_MAXIMO:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"Arquivo acima do limite de {_TAMANHO_MAXIMO // (1024 * 1024)} MB.",
        )


def emitir_ticket(dados: dict, usuario_id: str, segundos: int = _PUT_S) -> str:
    """O que o `iniciar` autorizou, assinado — o `concluir` não confia no cliente."""
    # `aud` é o que separa o ticket do token de login: o `ler_token` do login
    # decodifica sem `audience`, e o PyJWT recusa token que traz `aud` assim.
    corpo = {**dados, "sub": usuario_id, "uso": "upload", "aud": _AUDIENCIA_TICKET,
             "exp": datetime.now(timezone.utc) + timedelta(seconds=segundos)}
    return jwt.encode(corpo, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def ler_ticket(ticket: str, usuario_id: str) -> dict:
    # O campo `uso` é o que impede o token de login de passar por ticket: o
    # login é assinado com o mesmo segredo, mas não carrega `uso: "upload"`.
    try:
        corpo = jwt.decode(ticket, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM],
                           audience=_AUDIENCIA_TICKET)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Envio expirado ou inválido. Tente anexar de novo.")
    if corpo.get("uso") != "upload" or corpo.get("sub") != usuario_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Envio expirado ou inválido. Tente anexar de novo.")
    return corpo


# Buckets que só o servidor grava (documentos gerados e relatórios). Nenhuma
# tela escreve lá; permitir ao cliente deixaria qualquer pessoa autenticada
# gravar na pasta de outra.
_SO_SERVIDOR_ESCREVE = {"generated-documents", "audio-messages", "ponto-historico", "estudio"}


def _cliente_pode_escrever(bucket: str) -> bool:
    return bucket not in _SO_SERVIDOR_ESCREVE


def _exigir_escrita_do_cliente(bucket: str) -> None:
    if not _cliente_pode_escrever(bucket):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Este bucket é gravado só pelo servidor.")


def _conferir_extracao(bucket: str, caminho: str, usuario_id: str) -> None:
    if bucket == "anexos":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Use o fluxo de anexos.")
    if bucket in _PRIVADOS and not _pode_ler_privado(bucket, caminho, usuario_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Arquivo não encontrado.")


def _conferir_remocao(bucket: str, caminho: str, usuario_id: str) -> None:
    if bucket in _PRIVADOS and not _pode_ler_privado(bucket, caminho, usuario_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Arquivo não encontrado.")


def _conferir_conclusao(obj: Objeto | None, tamanho: int) -> None:
    if obj is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "O arquivo não chegou ao armazenamento. O envio pelo navegador falhou — tente de novo.",
        )
    if obj.tamanho != tamanho:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"O arquivo chegou com {obj.tamanho} bytes, e o esperado era {tamanho}. Tente de novo.",
        )


class ArquivoOut(BaseModel):
    bucket: str
    path: str
    url: str
    size: int


# ─────────────────────────────────────────────────────────────────────────────
# Extração de texto — metade determinística do `extract-file-text`
# ─────────────────────────────────────────────────────────────────────────────
#
# ⚠️ A edge fazia **duas** coisas: extrair o texto (determinístico) e depois
# mandá-lo para `parse-company-context`, que usa LLM para virar campos do
# `company_profile`. Só a primeira está aqui.
#
# A segunda depende do **Lovable AI Gateway** (`LOVABLE_API_KEY`,
# `google/gemini-2.5-flash`) — dependência da plataforma de origem, que é
# justamente o que a migração existe para remover. Trocar de provedor custa
# dinheiro e é decisão do Erick; ver `docs/ROADMAP.md`.

_LIMITE_TEXTO = 50_000


class TextoExtraidoOut(BaseModel):
    text: str
    caracteres: int
    truncado: bool


@router.post("/extrair-texto/{bucket}/{caminho:path}", response_model=TextoExtraidoOut)
async def extrair_texto(
    bucket: str,
    caminho: str,
    usuario: Usuario = Depends(usuario_atual),
):
    """Texto de um arquivo já enviado. Aceita `.txt`, `.md`, `.pdf` e `.docx`.

    ⚠️ Declarado **antes** do upload genérico: `POST /storage/{bucket}/{caminho}`
    casaria com esta URL, tomando `extrair-texto` como nome de bucket.

    Recebe o caminho no storage em vez do arquivo porque é assim que a tela já
    trabalha: ela sobe o documento primeiro e depois pede o processamento,
    mandando só `storagePath`.
    """
    _conferir_extracao(bucket, caminho, str(usuario.id))
    k = arm.chave(bucket, caminho)
    dados = await arm.ler(k)
    if dados is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Arquivo não encontrado.")

    ext = caminho.rsplit(".", 1)[-1].lower() if "." in caminho else ""
    try:
        if ext in ("txt", "md"):
            texto = dados.decode("utf-8", errors="replace")
        elif ext == "pdf":
            from pypdf import PdfReader

            leitor = PdfReader(io.BytesIO(dados))
            texto = "\n".join((p.extract_text() or "") for p in leitor.pages)
        elif ext == "docx":
            import docx

            texto = "\n".join(p.text for p in docx.Document(io.BytesIO(dados)).paragraphs)
        else:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Formato não suportado: .{ext}. Envie txt, md, pdf ou docx.",
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.warning("Falha ao extrair texto de %s: %s", k, e)
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Não foi possível ler o arquivo: {e}",
        )

    if not texto.strip():
        # PDF de imagem escaneada cai aqui: tem páginas, não tem texto. Dizer
        # "sem texto extraível" é mais útil que devolver string vazia.
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Arquivo sem texto extraível. Se for um PDF escaneado, ele precisa de OCR.",
        )

    truncado = len(texto) > _LIMITE_TEXTO
    return TextoExtraidoOut(
        text=texto[:_LIMITE_TEXTO], caracteres=len(texto), truncado=truncado
    )


# ─────────────────────────────────────────────────────────────────────────────
# Acesso a documento gerado — portado de `sign-generated-document`
# ─────────────────────────────────────────────────────────────────────────────


class DocumentoOut(BaseModel):
    url: str
    title: str | None = None
    doc_type: str | None = None


@router.get("/documento/{documento_id}", response_model=DocumentoOut)
async def documento_gerado(
    documento_id: str,
    usuario: Usuario = Depends(usuario_atual),
):
    """Devolve o endereço de um documento gerado, se ele for do usuário.

    ⚠️ Declarado **antes** do upload e do download genéricos — é a quarta rota
    deste módulo com prefixo fixo, e todas precisam vir antes de
    `/storage/{bucket}/{caminho}`, senão `documento` vira nome de bucket.

    A edge criava uma URL assinada de 1 hora do Supabase Storage. Aqui não há
    assinatura: `generated-documents` é bucket privado, servido por
    `/storage/privado/...`, que já exige o token do usuário em cada request.
    ⚠️ **O efeito de segurança NÃO é o mesmo, e este comentário afirmava que
    era.** A URL assinada do Supabase valia para **um arquivo** durante uma hora;
    o token vale para **o bucket inteiro**. Enquanto a conferência de dono
    existia só aqui, ela gate descobrir o caminho — não ler o arquivo, que
    `/storage/privado/…` servia a qualquer pessoa autenticada. Corrigido em
    31/08/2026: a mesma regra de dono passou a valer lá, em `_pode_ler_privado`.

    Também atualiza o cabeçalho do módulo: `generated-documents` não é
    "autenticado", é **do dono**.

    A conferência de dono acontece aqui e não pelo RLS porque a leitura roda
    como `service_role` para poder olhar a linha antes de decidir.
    """
    async with sessao(role="service_role") as conn:
        linha = await conn.fetchrow(
            "SELECT user_id::text AS user_id, storage_path, title, doc_type "
            "FROM public.generated_documents WHERE id = $1::uuid",
            documento_id,
        )
    if linha is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Documento não encontrado.")
    if linha["user_id"] and linha["user_id"] != usuario.id:
        # 404, não 403: quem não é dono também não deveria descobrir que o
        # documento existe.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Documento não encontrado.")

    caminho = (linha["storage_path"] or "").lstrip("/")
    if not caminho:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "O documento existe no banco mas não tem arquivo associado.",
        )
    return DocumentoOut(
        url=f"/storage/privado/generated-documents/{caminho}",
        title=linha["title"],
        doc_type=linha["doc_type"],
    )


# ─────────────────────────────────────────────────────────────────────────────
# Gerar PDF/DOCX — portado de `generate-document`
# ─────────────────────────────────────────────────────────────────────────────
#
# O agente escreve uma tag no chat com a definição do documento; a tela extrai
# e chama aqui. A definição é uma lista de seções — deliberadamente pobre, para
# o agente conseguir produzir sem errar o formato.

_NIVEIS = {"H1": 0, "H2": 1, "H3": 2}


class SecaoIn(BaseModel):
    heading: str | None = None
    text: str | None = None
    bold: bool = False


class DefinicaoIn(BaseModel):
    title: str | None = None
    sections: list[SecaoIn] = []


class DocumentoIn(BaseModel):
    type: str = Field(description="pdf ou docx")
    title: str = Field(default="Documento", max_length=200)
    agent_id: str | None = None
    definition: DefinicaoIn


class DocumentoGeradoOut(BaseModel):
    id: str
    title: str
    doc_type: str
    size_bytes: int
    created_at: str


def _montar_docx(definicao: DefinicaoIn) -> bytes:
    from docx import Document as Docx

    doc = Docx()
    if definicao.title:
        doc.add_heading(definicao.title, level=0)
    for secao in definicao.sections:
        if secao.heading in _NIVEIS:
            doc.add_heading(secao.text or "", level=_NIVEIS[secao.heading] + 1)
            continue
        if not secao.text:
            continue
        # Tópico vira lista do Word e `**x**` vira negrito: os asteriscos e os
        # hífens apareciam crus no documento.
        topico = re.match(r"^[-*•]\s+(.+)$", secao.text)
        paragrafo = doc.add_paragraph(style="List Bullet" if topico else None)
        for i, pedaco in enumerate(re.split(r"\*\*(.+?)\*\*", topico.group(1) if topico else secao.text)):
            if pedaco:
                paragrafo.add_run(pedaco).bold = secao.bold or bool(i % 2)

    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


def _montar_pdf(definicao: DefinicaoIn) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    estilos = getSampleStyleSheet()
    partes = []
    if definicao.title:
        partes += [Paragraph(escape(definicao.title), estilos["Title"]), Spacer(1, 12)]
    for secao in definicao.sections:
        if secao.heading in _NIVEIS:
            partes += [
                Paragraph(escape(secao.text or ""), estilos[f"Heading{_NIVEIS[secao.heading] + 1}"]),
                Spacer(1, 6),
            ]
            continue
        if not secao.text:
            continue
        # `escape` porque o reportlab interpreta um mini-HTML no parágrafo: um
        # `<` no texto do agente quebraria a geração inteira.
        texto = escape(secao.text)
        partes += [
            Paragraph(f"<b>{texto}</b>" if secao.bold else texto, estilos["BodyText"]),
            Spacer(1, 6),
        ]

    buffer = io.BytesIO()
    SimpleDocTemplate(buffer, pagesize=A4).build(partes or [Spacer(1, 1)])
    return buffer.getvalue()


@router.post("/documentos/gerar", response_model=DocumentoGeradoOut,
             status_code=status.HTTP_201_CREATED)
async def gerar_documento(dados: DocumentoIn, usuario: Usuario = Depends(usuario_atual)):
    """Gera o arquivo, grava no bucket privado e registra em `generated_documents`.

    O arquivo vai para `generated-documents/<usuário>/<id>.<ext>` — a pasta por
    usuário é o que sustenta o download privado, que confere o dono pelo
    primeiro segmento do caminho.

    Se o registro no banco falhar, o arquivo é apagado. Arquivo órfão no R2
    não aparece em lugar nenhum e só ocupa espaço para sempre.
    """
    if dados.type not in ("pdf", "docx"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Tipo inválido. Use pdf ou docx.")
    if not dados.definition.sections and not dados.definition.title:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "A definição do documento está vazia."
        )

    try:
        bytes_ = _montar_pdf(dados.definition) if dados.type == "pdf" else _montar_docx(dados.definition)
    except Exception as e:  # noqa: BLE001
        logger.warning("Geração de %s falhou: %s", dados.type, e)
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Não foi possível gerar o documento: {e}",
        )

    doc_id = str(uuid4())
    caminho = f"{usuario.id}/{doc_id}.{dados.type}"
    k = arm.chave("generated-documents", caminho)
    mime = "application/pdf" if dados.type == "pdf" else \
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    await arm.gravar(k, bytes_, mime)

    try:
        async with sessao(role="service_role") as conn:
            linha = await conn.fetchrow(
                """
                INSERT INTO public.generated_documents
                    (id, user_id, agent_id, title, doc_type, storage_path, size_bytes)
                VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7)
                RETURNING id::text AS id, title, doc_type, size_bytes,
                          to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || 'Z' AS created_at
                """,
                doc_id, usuario.id, dados.agent_id, dados.title, dados.type,
                caminho, len(bytes_),
            )
    except Exception:
        await arm.apagar(k)
        raise

    logger.info("Documento %s (%s, %d bytes) gerado por %s",
                doc_id, dados.type, len(bytes_), usuario.id)
    return DocumentoGeradoOut(**dict(linha))


class InicioIn(BaseModel):
    bucket: str
    caminho: str = ""
    mime: str = "application/octet-stream"
    tamanho: int
    # Só o bucket `anexos` usa: o caminho dele é decidido no servidor, a partir
    # do nome e do contexto da conversa (ver `app/routers/anexos.py`).
    nome: str | None = None
    contexto: str | None = None
    channel_id: str | None = None
    agent_id: str | None = None


class InicioOut(BaseModel):
    url_put: str
    ticket: str
    expira_em: int
    # O Content-Type exato que foi assinado no PUT. O cliente tem que mandar
    # este, e não o `arquivo.type` cru, senão o R2 responde 403.
    mime: str = "application/octet-stream"


class ConclusaoIn(BaseModel):
    ticket: str


@router.post("/upload/iniciar", response_model=InicioOut)
async def iniciar_upload(dados: InicioIn, usuario: Usuario = Depends(usuario_atual)):
    """Autoriza um envio e devolve o `PUT` assinado para o navegador subir direto.

    O backend não vê os bytes — é o que mantém a VPS fora do caminho de um
    arquivo de 100 MB. O que ele vê é o pedido, e é aqui que bucket, caminho e
    tamanho são conferidos.

    ⚠️ Declarado **antes** do upload genérico, pela mesma razão das outras
    rotas de prefixo fixo.
    """
    if dados.bucket == "anexos":
        # Import tardio: `routers/anexos.py` importa daqui.
        from app.routers.anexos import iniciar_anexo
        return await iniciar_anexo(dados, usuario)
    _exigir_escrita_do_cliente(dados.bucket)
    _validar_tamanho(dados.tamanho)
    k = arm.chave(dados.bucket, dados.caminho)
    url = await arm.url_put(k, dados.mime, dados.tamanho, _PUT_S)
    ticket = emitir_ticket(
        {"bucket": dados.bucket, "caminho": k.split("/", 1)[1], "tamanho": dados.tamanho},
        usuario.id,
    )
    return InicioOut(url_put=url, ticket=ticket, expira_em=_PUT_S, mime=dados.mime)


@router.post("/upload/concluir", response_model=None)
async def concluir_upload(dados: ConclusaoIn, usuario: Usuario = Depends(usuario_atual)) -> "ArquivoOut | AnexoOut":
    """Confere no R2 que o objeto chegou com o tamanho autorizado.

    ⚠️ É o único ponto em que o servidor vê o que chegou de fato. Se o PUT
    morreu no navegador (CORS errado é o caso clássico), é aqui que a pessoa
    recebe uma mensagem que aponta para o envio — e não um anexo quebrado.
    """
    t = ler_ticket(dados.ticket, usuario.id)
    if t["bucket"] == "anexos":
        from app.routers.anexos import concluir_anexo
        return await concluir_anexo(t, usuario)
    k = arm.chave(t["bucket"], t["caminho"])
    obj = await arm.cabecalho(k)
    try:
        _conferir_conclusao(obj, int(t["tamanho"]))
    except HTTPException:
        if obj is not None:
            await arm.apagar(k)
        raise
    return ArquivoOut(bucket=t["bucket"], path=t["caminho"],
                      url=f"/storage/{t['bucket']}/{t['caminho']}", size=obj.tamanho)


@router.post("/{bucket}/{caminho:path}", response_model=ArquivoOut,
             status_code=status.HTTP_201_CREATED)
async def enviar(
    bucket: str,
    caminho: str,
    arquivo: UploadFile = File(...),
    _: Usuario = Depends(usuario_atual),
):
    """Grava o arquivo. Sobrescreve se já existir.

    Sobrescrever é o padrão porque era o que o código herdado pedia
    (`upsert: true` no avatar) e porque o caminho já identifica o dono — o
    avatar de um agente é sempre `avatars/<id>.png`. Sem isso, trocar a foto
    criaria arquivo novo e deixaria lixo para sempre.

    Continua existindo para avatar e arquivo pequeno; o que é grande sobe pelo
    `PUT` assinado de `/upload/iniciar`.
    """
    if bucket == "anexos":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Use o fluxo de anexos.")
    _exigir_escrita_do_cliente(bucket)
    k = arm.chave(bucket, caminho)
    pedacos, tamanho = [], 0
    while pedaco := await arquivo.read(1024 * 1024):
        tamanho += len(pedaco)
        if tamanho > _TAMANHO_MAXIMO:
            # Interrompe durante a leitura: acumular 100 MB em memória para
            # depois recusar é o mesmo erro que antes enchia o disco.
            _validar_tamanho(tamanho)
        pedacos.append(pedaco)
    _validar_tamanho(tamanho)
    mime = arquivo.content_type or mimetypes.guess_type(caminho)[0] or "application/octet-stream"
    await arm.gravar(k, b"".join(pedacos), mime)

    logger.info("Arquivo %s gravado (%d bytes)", k, tamanho)
    return ArquivoOut(bucket=bucket, path=k.split("/", 1)[1],
                      url=f"/storage/{k}", size=tamanho)


@router.get("/listar/{bucket}/{prefixo:path}")
async def listar(bucket: str, prefixo: str, usuario: Usuario = Depends(usuario_atual)) -> dict:
    """Nomes dos arquivos sob um prefixo. Existe para não sondar por 404.

    ⚠️ **O motivo é concreto e foi medido no navegador em 10/08/2026.** O
    carregador de avatares descobria a foto de cada agente por força bruta:
    para cada um, tentava `avatars/<id>.png`, `.jpg`, `.jpeg` e `.webp` até uma
    carregar. Com 13 ids na lista e duas passadas, isso somava **72 requisições
    404 em toda carga de página** — e o console é justamente onde a gente lê os
    erros de verdade quando algo quebra. Enterrar os erros reais debaixo de 72
    falsos é caro de um jeito que não aparece em nenhuma métrica.

    Devolve só nomes, nunca conteúdo, e só de bucket público — quem lista já
    poderia baixar cada arquivo um a um.
    """
    if bucket not in _PUBLICOS:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"Listagem disponível apenas para buckets públicos: {', '.join(sorted(_PUBLICOS))}.",
        )
    # `arm.chave` é quem impede travessia (`../`); para prefixo vazio ela
    # levantaria 400, por isso o ramo. Atenção à precedência: o `+ "/"` precisa
    # valer só para o ramo com prefixo.
    if (prefixo or "").strip("/"):
        prefixo_k = arm.chave(bucket, prefixo) + "/"
    else:
        prefixo_k = f"{bucket}/"
    itens = await arm.listar(prefixo_k)
    return {"arquivos": sorted(i["nome"] for i in itens)}


# ⚠️ **A conferência de dono existia numa porta e faltava na outra.**
#
# `GET /storage/documento/{id}` confere que a linha em `generated_documents` é de
# quem pediu, e devolve 404 em vez de 403 para o não-dono nem descobrir que o
# documento existe. Só que ele então entrega uma URL
# `/storage/privado/generated-documents/…` que, até 31/08/2026, servia o arquivo
# a **qualquer pessoa autenticada**: a checagem gate descobrir o caminho, não ler.
#
# E o caminho é adivinhável por construção — `{user_id}/{doc_id}.{tipo}`, escrito
# vinte linhas acima, com o `user_id` visível em várias telas.
#
# O docstring de lá afirmava que o efeito de segurança era "o mesmo — melhor,
# até" que a URL assinada do Supabase. Não era, e vale registrar a forma do erro:
# a URL assinada valia para **um arquivo**; o token vale para **o bucket**.
#
# ⚠️ **Sem exceção para administrador**, porque a porta que já funcionava não tem.
# Duas regras diferentes para o mesmo arquivo é o que produz o próximo buraco.
_DIRETORIO_POR_PESSOA = {"generated-documents"}


def _pode_ler_privado(bucket: str, caminho: str, usuario_id: str) -> bool:
    """Quem pede pode ler este arquivo?

    `company-docs` é da empresa por desenho (ver o cabeçalho do módulo) e segue
    valendo para qualquer pessoa autenticada. `generated-documents` guarda um
    diretório por pessoa, e o dono é o primeiro segmento do caminho.
    """
    if bucket in ("anexos", "audio-messages"):
        # Anexo tem regra própria — participar da conversa — e porta própria
        # (`GET /anexos/{id}/url`). Duas regras para o mesmo arquivo é o que
        # produz o próximo buraco.
        return False
    if bucket in ("ponto-historico", "estudio"):
        # Histórico da régua de ponto (`mcp_anexos.py`) e cópia do HS.Estúdio
        # (`estudio/copia.py`): só o servidor lê. Não há porta para ninguém,
        # nem administrador.
        return False
    if bucket not in _DIRETORIO_POR_PESSOA:
        return True
    dono = (caminho or "").lstrip("/").split("/")[0]
    # Falha fechada: caminho sem diretório de pessoa não tem dono declarado, e
    # tratar isso como "de todos" faria um caminho malformado virar chave mestra.
    return bool(dono) and "/" in caminho.lstrip("/") and dono == usuario_id


# Foto servida pelo próprio backend, sem redirecionamento (08/12/2026, item
# 4.5 do cartão 2880). O `GET /storage/{bucket}/…` responde 302 para a URL
# assinada do R2; um `fetch` em modo CORS que segue esse 302 chega ao R2 com
# `Origin: null`, que o R2 não aceita — então nada no navegador consegue LER a
# foto (canvas, "baixar como imagem"), só mostrá-la. Aqui os bytes saem da
# nossa origem, com o CORS da API. Só fotos: um bucket, uma pasta, extensões de
# imagem e teto de tamanho — não é atalho para baixar qualquer arquivo.
_FOTO = re.compile(r"avatars/[\w./-]+\.(png|jpe?g|webp|gif)", re.IGNORECASE)
_FOTO_MAX = 5 * 1024 * 1024


def caminho_de_foto(bucket: str, caminho: str) -> bool:
    return bucket == "agent-files" and ".." not in caminho and bool(_FOTO.fullmatch(caminho))


@router.get("/foto/{bucket}/{caminho:path}")
async def baixar_foto(bucket: str, caminho: str):
    if not caminho_de_foto(bucket, caminho):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Foto não encontrada.")
    dados = await arm.ler(arm.chave(bucket, caminho))
    if dados is None or len(dados) > _FOTO_MAX:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Foto não encontrada.")
    mime = mimetypes.guess_type(caminho)[0] or "application/octet-stream"
    return Response(dados, media_type=mime, headers={"Cache-Control": "public, max-age=300"})


@router.get("/privado/{bucket}/{caminho:path}")
async def baixar_privado(
    bucket: str,
    caminho: str,
    usuario: Usuario = Depends(usuario_atual),
):
    """Serve arquivo de bucket privado, exigindo token.

    ⚠️ Declarado **antes** do handler genérico de propósito: o FastAPI casa na
    ordem de definição, e `/storage/privado/x/y` casaria com
    `/storage/{bucket}/{caminho}` — com `bucket="privado"` — se viesse depois.
    """
    if bucket not in _PRIVADOS:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Bucket não é privado — use /storage/{bucket}/…"
        )
    # 404 e não 403, igual à porta de `/documento/{id}`: quem não é dono também
    # não deveria descobrir que o arquivo existe.
    if not _pode_ler_privado(bucket, caminho, str(usuario.id)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Arquivo não encontrado.")
    k = arm.chave(bucket, caminho)
    nome = caminho.rsplit("/", 1)[-1]
    # ⚠️ O `fetch` do front segue o 302 sozinho, mas o `Authorization` não vai
    # para outra origem — e a URL assinada não precisa dele.
    return RedirectResponse(await arm.url_get(k, _URL_PRIVADA_S, nome_download=nome),
                            status_code=status.HTTP_302_FOUND)


@router.get("/{bucket}/{caminho:path}")
async def baixar(bucket: str, caminho: str):
    """Serve o arquivo.

    Sem dependência de autenticação na assinatura porque os buckets públicos
    precisam responder a `<img src>`. Os privados conferem o token na mão, logo
    abaixo — o `Depends` obrigatório fecharia os dois casos junto.
    """
    k = arm.chave(bucket, caminho)
    if bucket in _PRIVADOS:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Este bucket é privado. Use o endpoint autenticado.",
        )
    # Não há `HEAD` antes do redirecionamento, de propósito: o carregador de
    # avatares faz dezenas destas por página, e o R2 já responde 404 ao objeto
    # que não existe.
    return RedirectResponse(
        await arm.url_get(k, _URL_PUBLICA_S),
        status_code=status.HTTP_302_FOUND,
        # Menor que a validade da assinatura (1 h): o navegador reaproveita o
        # redirecionamento por 5 min e nunca segue uma URL já vencida. Curto
        # também porque avatar é sobrescrito no mesmo caminho.
        headers={"Cache-Control": "public, max-age=300"},
    )


@router.delete("/{bucket}/{caminho:path}", status_code=status.HTTP_204_NO_CONTENT)
async def remover(bucket: str, caminho: str, usuario: Usuario = Depends(usuario_atual)):
    """Apaga o arquivo. Apagar o que não existe não é erro.

    O `remove()` do Supabase também não reclamava, e a tela usa isso para
    limpar variantes (`.png` e `.jpg`) sem saber qual existe.
    """
    if bucket == "anexos":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Anexo não se apaga por esta porta.")
    _conferir_remocao(bucket, caminho, str(usuario.id))
    await arm.apagar(arm.chave(bucket, caminho))


# ─────────────────────────────────────────────────────────────────────────────
# Faxina de anexos vencidos — portado de `cleanup-expired-files`
# ─────────────────────────────────────────────────────────────────────────────

# 30 dias. Anexo de chat é material de trabalho de uma conversa, não arquivo
# permanente — guardar para sempre enche o disco com coisa que ninguém abre.
_VALIDADE_SEGUNDOS = 30 * 24 * 60 * 60

# `uploadFileToStorage` grava como `<pasta>/<timestamp>_<nome>`. A idade sai do
# nome, não do mtime do arquivo: cópia e restauração de backup mudam o mtime e
# apagariam anexo recente por engano.
_CARIMBO = re.compile(r"^(\d{10,13})_")


class FaxinaOut(BaseModel):
    removidos: int
    examinados: int


@router.post("/faxina", response_model=FaxinaOut)
async def faxina(_: Usuario = Depends(exige_papel("administrador"))):
    """Apaga anexos com mais de 30 dias do bucket `agent-files`.

    Só `agent-files`: avatar de agente vive nele também, mas em `avatars/`, e
    esses **não** têm carimbo no nome — a regra do carimbo os protege sozinha.
    """
    limite_ms = (time.time() - _VALIDADE_SEGUNDOS) * 1000
    removidos = examinados = 0
    for item in await arm.listar("agent-files/", recursivo=True):
        examinados += 1
        m = _CARIMBO.match(item["nome"])
        if not m:
            continue
        carimbo = int(m.group(1))
        # 10 dígitos é segundo, 13 é milissegundo — o JS grava em ms.
        if len(m.group(1)) == 10:
            carimbo *= 1000
        if carimbo < limite_ms:
            await arm.apagar(item["chave"])
            removidos += 1

    logger.info("Faxina: %d removidos de %d examinados", removidos, examinados)
    return FaxinaOut(removidos=removidos, examinados=examinados)
