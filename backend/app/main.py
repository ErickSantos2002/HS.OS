import asyncio
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.auth.router import router as auth_router
from app.config import settings
from app.erros import instalar_tratamento_de_erros
from app.registro import RegistroMiddleware
from app import push_envio
from app.escuta_banco import escutar
from app.escritorio.log_sem_query import instalar as instalar_log_sem_query
from app.log_sem_credencial import instalar as instalar_log_sem_credencial, sem_credencial
from app.escritorio.presenca import vigiar as vigiar_escritorio
from app.coletor_metricas import rodar as rodar_metricas
from app.coletor_respostas import rodar as rodar_coletor_respostas
from app.disparador_lembretes import rodar as rodar_disparador_lembretes
from app.guardiao_backups import rodar as rodar_guardiao_backups
from app.coletor_uso import rodar as rodar_coletor
from app.vigia_sessoes import rodar as rodar_vigia
from app.database import banco_no_ar, close_db, init_db, manter_conexao
from app.gateway.client import encerrar_cliente
from app.routers.agent_export import router as agent_export_router
from app.routers.agents import router as agents_router
from app.routers.ficha import router as ficha_router
from app.routers.bots_pessoais import router as bots_pessoais_router
from app.routers.email import router as email_router
from app.routers.acoes import router as acoes_router
from app.routers.meu_bot import router as meu_bot_router
from app.routers.agenda import router as agenda_router
from app.routers.mcp_email import router as mcp_email_router
from app.routers.mcp_recado import router as mcp_recado_router
from app.routers.mcp_estudio import router as mcp_estudio_router
from app.routers.mcp_plano import router as mcp_plano_router
from app.routers.mcp_bot import router as mcp_bot_router
from app.routers.anexos import router as anexos_router
from app.routers.artefatos import router as artefatos_router
from app.routers.branding import router as branding_router
from app.routers.channels import router as channels_router
from app.routers.chat_extras import router as chat_extras_router
from app.routers.recibos import router as recibos_router
from app.routers.coletor import router as coletor_router
from app.routers.estudio import router as estudio_router
from app.routers.estudio_ponte import router as estudio_ponte_router
from app.routers.escritorio import router as escritorio_router
from app.routers.escritorio_wa import router as escritorio_wa_router
from app.routers.conversations import router as conversations_router
from app.routers.gateway import router as gateway_router
from app.routers.llm import router as llm_router
from app.routers.mcp_alerta import router as mcp_alerta_router
from app.routers.backups import router as backups_router
from app.routers.cifra import router as cifra_router
from app.routers.encaminhar import router as encaminhar_router
from app.routers.pedidos import router as pedidos_router
from app.routers.recados import router as recados_router
from app.routers.planos import router as planos_router
from app.routers.feedback import router as feedback_router
from app.routers.mcp_anexos import router as mcp_anexos_router
from app.routers.mcp_wiki import router as mcp_wiki_router
from app.routers.integracoes import router as integracoes_router
from app.routers.ia import router as ia_router
from app.routers.push import router as push_router
from app.routers.gifs import router as gifs_router
from app.routers.conversas_marcadas import router as conversas_marcadas_router
from app.routers.relatorios import router as relatorios_router
from app.routers.profiles import router as profiles_router
from app.routers.uso import router as uso_router
from app.routers.warroom import router as warroom_router
from app.routers.times import router as times_router
from app.routers.wiki import router as wiki_router
from app.routers.skills import router as skills_router
from app.routers.storage import router as storage_router
from app.routers.ws import router as ws_router, sinalizar_desligamento

# Conforme os domínios forem portados das Edge Functions (backend/supabase/),
# registre os routers aqui. Um router por domínio, mesmo padrão do TalentHS:
#


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    # Subiu antes do Postgres? Segue tentando, sem prender a subida.
    parar_banco = asyncio.Event()
    banco = asyncio.create_task(manter_conexao(parar_banco))

    # Sem VAPID o push fica desligado — e o log diz isso uma vez, aqui.
    push_envio.ligado()

    # A escuta do banco é o que substitui o `postgres_changes`. Roda numa
    # conexão dedicada, fora do pool, e reconecta sozinha — ver
    # `app/escuta_banco.py`.
    parar_escuta = asyncio.Event()
    escuta = asyncio.create_task(escutar(parar_escuta))

    # O consumo do gateway é estado vivo: sessão podada leva o histórico junto.
    # Este laço copia para `usage_events`, e a partir daí o `/consumo` prefere a
    # tabela sozinho. Desligar: `COLETOR_USO_SEGUNDOS=0`.
    parar_coletor = asyncio.Event()
    coletor = asyncio.create_task(rodar_coletor(parar_coletor))

    # ⚠️ **A sessão `main` não tem quem olhe por ela.** A auto-compactação mora
    # no `/reply`, que só roda com alguém esperando resposta na tela; a sessão
    # que os agentes usam entre si acumula até travar, e travada derruba todo
    # `sessions_send` para aquele agente. Este vigia compacta antes de estourar
    # — depois do estouro a compactação recusa. Desligar: `VIGIA_SESSOES_SEGUNDOS=0`.
    parar_vigia = asyncio.Event()
    vigia = asyncio.create_task(rodar_vigia(parar_vigia))

    # ⚠️ **As quatro tabelas de `/monitoring` nunca tiveram uma linha.** Quem as
    # enchia era um coletor na VPS chamando `POST /coletor/estatisticas`, e em
    # 31/08/2026 se confirmou que ele não existe mais — sumiu na migração. O
    # webhook continua de pé; este laço é o caminho de dentro, que não depende
    # de máquina nem segredo à parte. Desligar: `COLETOR_METRICAS_SEGUNDOS=0`.
    parar_metricas = asyncio.Event()
    metricas = asyncio.create_task(rodar_metricas(parar_metricas))

    # Quem está no EscritorioHS agora: assina o WebSocket de administração do
    # WorkAdventure, uma conexão por worker. Sem ESCRITORIO_ADMIN_SOCKETS_TOKEN
    # não sobe, e `/escritorio/presenca` diz `conectado: false`.
    parar_escritorio = asyncio.Event()
    escritorio = asyncio.create_task(vigiar_escritorio(parar_escritorio))

    # ⚠️ **Resposta de agente só era gravada com a tela aberta.** Este laço
    # busca no gateway a resposta de quem perguntou e fechou o app, pelo mesmo
    # miolo do `/reply` — e a gravação dispara o push. Ver
    # `app/coletor_respostas.py`. Desligar: `COLETOR_RESPOSTAS_SEGUNDOS=0`.
    parar_respostas = asyncio.Event()
    respostas = asyncio.create_task(rodar_coletor_respostas(parar_respostas))

    # Lembretes do Guardi: o recado sai mesmo com o gateway fora, e o turno do
    # agente entra por `disparar_turno`. Ver `app/disparador_lembretes.py`.
    # Desligar: `DISPARADOR_LEMBRETES_SEGUNDOS=0`.
    parar_lembretes = asyncio.Event()
    lembretes = asyncio.create_task(rodar_disparador_lembretes(parar_lembretes))

    # ⚠️ **O backup do banco falhou 80 dias sem ninguém saber** (08/09 a
    # 26/11/2026). Este laço avisa o administrador quando um backup falha ou
    # para de rodar. Ver `app/guardiao_backups.py`.
    # Desligar: `GUARDIAO_BACKUPS_SEGUNDOS=0`.
    parar_backups = asyncio.Event()
    guardiao_backups = asyncio.create_task(rodar_guardiao_backups(parar_backups))

    yield

    parar_banco.set()
    banco.cancel()
    parar_backups.set()
    guardiao_backups.cancel()

    parar_lembretes.set()
    lembretes.cancel()
    parar_respostas.set()
    respostas.cancel()
    parar_escuta.set()
    parar_coletor.set()
    parar_vigia.set()
    parar_metricas.set()
    parar_escritorio.set()
    escuta.cancel()
    coletor.cancel()
    vigia.cancel()
    metricas.cancel()
    escritorio.cancel()
    # A conexão com o gateway é persistente; fechar no shutdown evita deixar
    # socket pendurado no OpenClaw a cada reinício.
    # Antes de tudo: solta os WebSockets abertos, senão o shutdown
    # gracioso espera por eles para sempre.
    sinalizar_desligamento()
    await encerrar_cliente()
    await close_db()


logger = logging.getLogger(__name__)
# Token Microsoft e token da sala chegam na query das rotas do escritório.
instalar_log_sem_query()
# E o token de login na do `/ws`, entre outras.
instalar_log_sem_credencial()

# ⚠️ **Lido uma vez, no import.** `APP_VERSION` vem do build arg `GIT_SHA` que o
# EasyPanel já mandava e o Dockerfile ignorava. Fora de container não existe, e
# `"dev"` é a resposta honesta — melhor que fingir uma versão.
#
# Sete caracteres porque é o que se digita: bate com o `git log --oneline` e com
# o que o painel mostra, sem obrigar ninguém a comparar quarenta hexadecimais.
_VERSAO = (os.environ.get("APP_VERSION") or "dev")[:7]

# Distingue "acabou de subir" de "está de pé há dias" — a segunda pergunta que
# se faz depois de um deploy, logo depois de "qual versão".
_INICIADO_EM = datetime.now(timezone.utc)

app = FastAPI(
    title="HS.OS API",
    description="API da plataforma de agentes de IA HS.OS",
    version="0.1.0",
    lifespan=lifespan,
)

# Em produção o front vive em hsos.healthsafetytech.com e a API em
# hsosapi.healthsafetytech.com — domínios diferentes, então toda chamada é
# cross-origin e o CORS deixa de ser detalhe. `FRONTEND_URL` aceita uma lista
# separada por vírgula para o caso de haver mais de uma origem legítima.
#
# A lista é explícita de propósito: com `allow_credentials=True` o navegador
# recusa `allow_origins=["*"]`, e um curinga aqui seria convite para qualquer
# site chamar a API com o token da vítima.
_origens = [o.strip().rstrip("/") for o in settings.FRONTEND_URL.split(",") if o.strip()]
_origens += ["http://localhost:8080", "http://localhost:5173"]

# ⚠️ **O CORS é montado aqui junto com a captura de erro, e a ordem importa.**
# Um 500 que sai sem `Access-Control-Allow-Origin` é bloqueado pelo navegador
# antes de a aplicação ver o status, e a tela acusa queda de rede em vez do
# defeito real — em 18/09/2026 isso mandou uma investigação inteira para rede,
# firewall e túnel enquanto faltava uma coluna no banco. `app/erros.py` explica
# por que `@app.exception_handler(Exception)` não resolve.
# Antes do tratamento de erros: assim fica por dentro dele e do CORS.
app.add_middleware(RegistroMiddleware)
instalar_tratamento_de_erros(app, _origens)


@app.get("/health")
async def health():
    """Vivo, e **qual versão**.

    ⚠️ **Sem a versão aqui não há como saber de fora qual commit está rodando**,
    e isso já custou tempo: em 17/08/2026 um deploy do EasyPanel construiu o
    commit anterior (o push não tinha saído), falhou pelo mesmo erro de antes, e
    a única pista foi o `GIT_SHA` no log do build — que só quem está no painel
    enxerga. Do lado de fora, backend novo e backend velho respondiam idênticos.

    O `GIT_SHA` já era mandado pelo EasyPanel como build arg e o Dockerfile o
    ignorava; agora ele vira `APP_VERSION` na imagem. Rodando fora de container
    o valor não existe e vem `"dev"` — o que é informação, não falha.

    Expor o SHA num endpoint aberto é deliberado e conversado (19/08/2026): o
    repositório é privado, o hash não abre nada, e o custo de não saber o que
    está no ar é maior. `iniciado_em` entra junto porque distingue "subiu agora"
    de "está de pé há dias" — as duas perguntas que se faz depois de um deploy.

    `banco` é do worker que respondeu. Fora do ar, segue 200 de propósito: com
    503 o Docker reiniciaria a API em laço, e reiniciar não traz o banco.
    """
    return {
        "status": "ok",
        "service": "hsos-api",
        "versao": _VERSAO,
        "iniciado_em": _INICIADO_EM.isoformat(),
        "banco": banco_no_ar(),
    }


@app.exception_handler(RequestValidationError)
async def registrar_validacao(request: Request, exc: RequestValidationError):
    """Loga qual campo o FastAPI recusou, e por quê.

    Sem isto um 422 não deixa rastro nenhum: o log de acesso mostra
    "422 Unprocessable Content" e mais nada, então o defeito só existe na tela
    de quem tentou. Em 13/08/2026 isso custou uma investigação inteira para um
    "Input should be a valid string" cujo campo ninguém sabia.

    ⚠️ **Nunca logamos o valor recebido.** O `input` do Pydantic viria junto, e
    numa rota de conector isso é senha em texto puro no log. O nome do campo e a
    razão bastam para achar o defeito.
    """
    campos = [
        {"campo": ".".join(str(p) for p in (e.get("loc") or [])), "erro": e.get("msg")}
        for e in exc.errors()
    ]
    logger.warning(
        "422 em %s %s — %s",
        request.method, sem_credencial(request.url.path),
        "; ".join(f"{c['campo']}: {c['erro']}" for c in campos) or "(sem detalhe)",
    )
    return JSONResponse(status_code=422, content={"detail": exc.errors()})


# Antes do de agentes: `/agents/bots-pessoais` não pode ser lido como `/agents/{id}`.
app.include_router(bots_pessoais_router)
app.include_router(agents_router)
app.include_router(ficha_router)
app.include_router(email_router)
app.include_router(acoes_router)
app.include_router(meu_bot_router)
app.include_router(agenda_router)
app.include_router(mcp_email_router)
app.include_router(mcp_recado_router)
app.include_router(mcp_plano_router)
app.include_router(mcp_estudio_router)
app.include_router(mcp_bot_router)
app.include_router(anexos_router)
app.include_router(artefatos_router)
app.include_router(agent_export_router)
app.include_router(auth_router)
app.include_router(branding_router)
app.include_router(coletor_router)
app.include_router(escritorio_router)
app.include_router(escritorio_wa_router)
app.include_router(conversations_router)
app.include_router(channels_router)
app.include_router(chat_extras_router)
app.include_router(recibos_router)
app.include_router(gateway_router)
app.include_router(ia_router)
app.include_router(integracoes_router)
app.include_router(llm_router)
app.include_router(mcp_alerta_router)
app.include_router(mcp_anexos_router)
app.include_router(mcp_wiki_router)
app.include_router(profiles_router)
app.include_router(push_router)
app.include_router(relatorios_router)
app.include_router(skills_router)
app.include_router(storage_router)
app.include_router(uso_router)
app.include_router(warroom_router)
app.include_router(times_router)
app.include_router(wiki_router)
app.include_router(ws_router)
app.include_router(gifs_router)
app.include_router(conversas_marcadas_router)
app.include_router(backups_router)
app.include_router(cifra_router)
app.include_router(encaminhar_router)
app.include_router(pedidos_router)
app.include_router(recados_router)
app.include_router(planos_router)
app.include_router(feedback_router)
app.include_router(estudio_router)
app.include_router(estudio_ponte_router)
