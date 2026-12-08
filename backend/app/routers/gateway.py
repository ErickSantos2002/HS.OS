"""Endpoints do gateway.

Todo acesso ao OpenClaw passa por aqui. O navegador nunca recebe o
`admin_token` — a configuração devolve apenas a URL e um booleano `tem_token`,
que é o que a edge function `get-gateway-status` já fazia certo e o resto do
código herdado fazia errado (ver o aviso no CLAUDE.md).
"""

import json
import logging

import httpx

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.database import sessao
from app.gateway import config as cfg
from app.gateway.client import ErroGateway, agents_list_em_cache, obter_cliente
from app.dependencies import Usuario, exige_papel, usuario_atual

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/gateway", tags=["gateway"])


class ConfigOut(BaseModel):
    url: str
    tem_token: bool
    configurado: bool
    #: Quando true, o valor vem do `.env` do servidor e gravar não muda nada.
    fixado_por_env: bool = False


class ConfigIn(BaseModel):
    url: str = Field(min_length=1, max_length=500)
    # Ausente = mantém o token atual. A tela nunca recebe o valor, então não
    # teria como devolvê-lo ao editar só a URL.
    token: str | None = Field(default=None, max_length=500)


class StatusOut(BaseModel):
    conectado: bool
    versao: str | None = None
    protocolo: int | None = None
    scopes: list[str] = []
    erro: str | None = None


async def _cliente():
    c = await cfg.carregar()
    if not c.configurado:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Gateway não configurado. Acesse Configurações → Gateway e informe URL e token.",
        )
    return obter_cliente(c.url, c.token)


@router.get("/config", response_model=ConfigOut)
async def ler_config(_: Usuario = Depends(exige_papel("administrador"))):
    c = await cfg.carregar()
    return ConfigOut(url=c.url, tem_token=bool(c.token), configurado=c.configurado,
                     fixado_por_env=c.fixado_por_env)


@router.put("/config", response_model=ConfigOut)
async def gravar_config(
    dados: ConfigIn,
    _: Usuario = Depends(exige_papel("administrador")),
):
    await cfg.gravar(dados.url, dados.token)
    c = await cfg.carregar()
    return ConfigOut(url=c.url, tem_token=bool(c.token), configurado=c.configurado,
                     fixado_por_env=c.fixado_por_env)


@router.get("/status", response_model=StatusOut)
async def status_gateway(_: Usuario = Depends(exige_papel("administrador"))):
    """Não levanta erro quando o gateway está fora: a tela precisa mostrar
    'desconectado' com o motivo, não uma página de erro."""
    c = await cfg.carregar()
    if not c.configurado:
        return StatusOut(conectado=False, erro="Gateway não configurado.")
    try:
        cliente = obter_cliente(c.url, c.token)
        await cliente.chamar("sessions.list", {"limit": 1})
        info = cliente.info_servidor
        return StatusOut(
            conectado=True,
            versao=(info.get("server") or {}).get("version"),
            protocolo=info.get("protocol"),
            scopes=(info.get("auth") or {}).get("scopes") or [],
        )
    except ErroGateway as e:
        return StatusOut(conectado=False, erro=str(e))


@router.get("/models")
async def listar_modelos(_: Usuario = Depends(usuario_atual)):
    """Modelos que o gateway serve, no formato que o seletor do chat espera.

    ⚠️ **Não é repasse.** Até 10/08/2026 esta rota devolvia a resposta crua do
    `models.list`, que traz `{id, name, api, …}` — e o front consome
    `{id, qualifiedId, provider, label, contextWindow}`. O resultado era um
    seletor com quatro linhas em branco (`label` indefinido), chave `undefined`
    no React, e a escolha nunca aparecendo como marcada, porque a comparação é
    contra `qualifiedId`. Mesma família do `/agents` devolvendo objeto onde o
    front esperava array: a rota "funcionava" e a tela não.

    O `qualifiedId` (`provedor/modelo`) não é enfeite — é o formato que o
    `agents.update` exige. O `id` nu ele recusa.
    """
    cliente = await _cliente()
    try:
        bruto = await cliente.chamar("models.list", {"view": "configured"})
    except ErroGateway as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e))

    modelos = []
    for m in bruto.get("models", []) if isinstance(bruto, dict) else []:
        ident = m.get("id")
        if not ident:
            continue
        provedor = m.get("provider") or ""
        modelos.append({
            "id": ident,
            # Se o gateway já mandar qualificado, não qualifica de novo.
            "qualifiedId": ident if "/" in ident else f"{provedor}/{ident}" if provedor else ident,
            "provider": provedor,
            "label": m.get("name") or ident,
            "contextWindow": m.get("contextWindow"),
            "available": m.get("available", True),
        })

    # Qual modelo cada agente usa hoje. O seletor precisa disto para escrever
    # "(padrão)" no modelo certo em vez de um rótulo genérico — e falhar aqui
    # não pode derrubar a lista, que é a parte essencial.
    padroes: dict[str, str] = {}
    try:
        ags = await agents_list_em_cache(cliente)
        for a in ags.get("agents", []):
            modelo = a.get("model")
            # `agents.list` devolve {"primary": "anthropic/claude-sonnet-4-6"};
            # versões antigas devolvem a string nua.
            atual = modelo.get("primary") if isinstance(modelo, dict) else modelo
            if a.get("id") and atual:
                padroes[a["id"]] = atual
    except ErroGateway as e:
        logger.warning("agents.list falhou ao montar os padrões de modelo: %s", e)

    return {"models": modelos, "agentDefaults": padroes}


@router.get("/agents")
async def listar_agentes(_: Usuario = Depends(exige_papel("administrador"))):
    """Só os agentes vivos no gateway, crus. A junção com `agent_profiles`
    (metadados e controle de acesso) fica no router de agentes.

    ⚠️ PK-03 (24/11/2026): estava em "só logado" e passava por cima do
    `_pode_ver` do `GET /agents` — o colaborador via todos os agentes, os
    Guardis dos outros inclusive. Nenhum front chama esta rota.
    """
    cliente = await _cliente()
    try:
        return await agents_list_em_cache(cliente)
    except ErroGateway as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e))


@router.get("/sessions")
async def listar_sessoes(
    limit: int = 50,
    _: Usuario = Depends(exige_papel("administrador")),
):
    # ⚠️ PK-03: o `sessions.list` cru diz quem conversa com qual agente (a
    # chave da sessão leva o id da pessoa), de todos. Era aberto ao
    # colaborador; nenhum front chama esta rota.
    cliente = await _cliente()
    try:
        return await cliente.chamar("sessions.list", {"limit": limit})
    except ErroGateway as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e))


# ─────────────────────────────────────────────────────────────────────────────
# Monitoramento — portado de `monitoring-proxy`
# ─────────────────────────────────────────────────────────────────────────────


class MonitoramentoOut(BaseModel):
    agents: list = []
    health: dict | None = None
    cron: list = []
    usage: dict | None = None


@router.get("/monitoramento", response_model=MonitoramentoOut)
async def monitoramento(usuario: Usuario = Depends(exige_papel("administrador"))):
    """As quatro coleções que a tela de monitoramento desenha.

    Vêm das tabelas, não do gateway: quem fala com ele é o coletor, e a tela lê
    o que ficou gravado. É o que o hook já fazia com quatro consultas do
    navegador — junta-se aqui porque a tela sempre precisa das quatro.
    """
    async with sessao(role="authenticated", user_id=usuario.id) as conn:
        agentes = await conn.fetch(
            "SELECT * FROM public.agent_stats ORDER BY collected_at DESC LIMIT 200"
        )
        saude = await conn.fetchrow(
            "SELECT * FROM public.gateway_health ORDER BY collected_at DESC LIMIT 1"
        )
        cron = await conn.fetch("SELECT * FROM public.cron_jobs ORDER BY name")
        uso = await conn.fetchrow("SELECT * FROM public.usage_daily ORDER BY date DESC LIMIT 1")

    def limpar(linha):
        # `default=str` porque são tabelas de coleta com uuid, timestamp e
        # numeric misturados — enumerar tipo a tipo de quatro tabelas que mudam
        # com o coletor não se paga.
        return json.loads(json.dumps(dict(linha), default=str))

    return MonitoramentoOut(
        agents=[limpar(l) for l in agentes],
        health=limpar(saude) if saude else None,
        cron=[limpar(l) for l in cron],
        usage=limpar(uso) if uso else None,
    )


# Caminhos REST de manutenção no gateway. ⚠️ **Os dois respondem 404 nesta
# versão** (2026.7.1-2) — conferido ao vivo. A tela já tratava isso: o botão
# avisa "não disponível" em vez de dar erro. Ficam aqui porque a alternativa
# seria apagar o botão de uma função que volta quando o gateway expuser a rota.
_MANUTENCAO = {
    "restart": ("api/monitoring/gateway/restart", 15, "Endpoint de restart não disponível no gateway."),
    "cleanup-chrome": ("api/monitoring/cleanup-chrome", 10, "Endpoint de limpeza não disponível."),
}


_SQL_RUNS_ATIVOS = """
    SELECT agent_id, count(*)::int AS n
      FROM public.agent_runs
     WHERE message_id IS NULL
       AND coleta_encerrada_em IS NULL
       AND criado_em > now() - interval '15 minutes'
     GROUP BY agent_id ORDER BY n DESC, agent_id
"""


async def _recusa_por_runs_ativos(conn) -> str | None:
    """A mensagem de recusa se houver resposta em andamento; `None` se livre.

    ⚠️ PK-10 (24/11/2026): reiniciar no meio de um turno derruba a resposta
    que alguém está esperando. "Em andamento" é a regra do `SQL_FECHAR` da
    varredura. Ver `tests/test_reinicio_seguro.py`.
    """
    linhas = await conn.fetch(_SQL_RUNS_ATIVOS)
    if not linhas:
        return None
    total = sum(l["n"] for l in linhas)
    quem = ", ".join(f"{l['agent_id']} ({l['n']})" for l in linhas[:6])
    return (f"Há {total} resposta(s) em andamento — {quem}. Reiniciar agora as "
            "derrubaria. Espere terminarem e tente de novo; em emergência, "
            "chame com `?forcar=true`.")


@router.post("/manutencao/{acao}")
async def manutencao(acao: str, forcar: bool = False,
                     _: Usuario = Depends(exige_papel("administrador"))):
    """Reinicia o gateway ou limpa os Chrome órfãos. Só `administrador`.

    Rota REST, não JSON-RPC: é manutenção do processo do gateway, fora do
    protocolo que os agentes usam.

    404 do gateway devolve **200 com `success: false`**, não erro. É a diferença
    entre "esta versão não tem o botão" e "o botão falhou", e a tela mostra
    mensagens diferentes para cada uma.
    """
    if acao not in _MANUTENCAO:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Ação desconhecida. Use: {', '.join(sorted(_MANUTENCAO))}.",
        )
    caminho, segundos, aviso = _MANUTENCAO[acao]

    if acao == "restart" and not forcar:
        async with sessao(role="service_role") as conn:
            recusa = await _recusa_por_runs_ativos(conn)
        if recusa:
            return {"success": False, "error": recusa}

    c = await cfg.carregar()
    if not c.configurado:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Gateway não configurado.")

    base = c.url.replace("wss://", "https://").replace("ws://", "http://").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=segundos) as cliente:
            r = await cliente.post(
                f"{base}/{caminho}",
                headers={"Authorization": f"Bearer {c.token}", "Content-Type": "application/json"},
            )
    except httpx.TimeoutException:
        return {"success": False, "error": f"O gateway não respondeu em {segundos}s."}
    except httpx.HTTPError as e:
        return {"success": False, "error": f"Não foi possível falar com o gateway: {e}"}

    if r.status_code == 404:
        return {"success": False, "error": aviso}
    if r.status_code >= 400:
        return {"success": False, "error": f"O gateway respondeu {r.status_code}.",
                "detail": r.text[:500]}
    try:
        return r.json()
    except ValueError:
        return {"success": True}


@router.get("/monitoramento/historico")
async def historico_de_saude(
    _: Usuario = Depends(exige_papel("administrador")),
    limite: int = 100,
):
    """As últimas coletas de saúde do gateway, para o gráfico da aba Gateway."""
    async with sessao(role="service_role") as conn:
        linhas = await conn.fetch(
            "SELECT * FROM public.gateway_health ORDER BY collected_at DESC LIMIT $1",
            min(max(limite, 1), 1000),
        )
    return json.loads(json.dumps([dict(l) for l in linhas], default=str))
