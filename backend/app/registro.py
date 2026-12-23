"""Registro de quem mudou o quê (PK-43, #2834, migração 066).

Um ponto só: o middleware olha toda chamada que muda acesso, papel, rotina,
skill, conector, agente ou configuração e, se ela deu certo, grava uma linha.
Rota nova de administrador entra em `REGRAS` ou em `DISPENSADAS` (há teste).

⚠️ **Só entram os campos declarados na regra.** Pelo corpo dessas rotas passam
senha de banco, chave de provedor e senha de pessoa; delas fica só "alterado".

⚠️ É o que o HS.OS viu. Mudança feita por script no gateway ou direto no banco
não passa por aqui.
"""
from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field

import asyncpg

from app.auth.security import ler_token
from app.database import sessao

logger = logging.getLogger(__name__)

_MAX_CORPO = 2_000_000
_MAX_VALOR = 500


@dataclass(frozen=True)
class Regra:
    assunto: str
    acao: str
    campos: tuple[str, ...] = ()
    segredos: tuple[str, ...] = ()       # registrados como "alterado", sem o valor
    antes: str | None = None             # SELECT por $1 = primeiro parâmetro do caminho
    alvo_do_corpo: str | None = None     # criação: o nome ainda não está no banco
    so_se_mudou: bool = False
    estado: tuple[str, ...] = ()         # do banco, para rota sem corpo


_AGENTE = "SELECT name, model, status, department, role, leader_id, is_leader, access_type, allowed_user_ids " \
          "FROM public.agent_profiles WHERE agent_id = $1"
_CONECTOR = "SELECT name, agents_using, db_host, db_base, db_somente_leitura FROM public.integrations WHERE id::text = $1"
_PESSOA = "SELECT r.role::text AS role, p.status, p.departamento, p.cargo FROM public.profiles p " \
          "LEFT JOIN public.user_roles r ON r.user_id = p.id WHERE p.id::text = $1"
_CAMPOS_CONECTOR = ("name", "agents_using", "db_host", "db_base", "db_somente_leitura")

REGRAS: dict[tuple[str, str], Regra] = {
    ("PUT", "/agents/{agent_id}/acesso"): Regra(
        "acesso", "mudou quem usa o agente", ("access_type", "allowed_user_ids"), antes=_AGENTE),
    ("PUT", "/estudio/acesso"): Regra("acesso", "mudou quem usa o HS.Estúdio", ("usuarios",)),
    ("PUT", "/email/caixas/{user_id}"): Regra("acesso", "mudou as caixas de e-mail da pessoa", ("caixas",)),
    ("PATCH", "/profiles/{user_id}"): Regra(
        "pessoas", "mudou o cadastro da pessoa", ("role", "status", "departamento", "cargo"), antes=_PESSOA, so_se_mudou=True),
    ("POST", "/profiles"): Regra("pessoas", "criou a conta", ("email", "role", "departamento", "cargo"), alvo_do_corpo="nome"),
    ("POST", "/profiles/{user_id}/senha"): Regra("pessoas", "definiu outra senha", segredos=("senha",)),
    ("DELETE", "/profiles/{user_id}"): Regra("pessoas", "apagou a conta", antes=_PESSOA),
    ("POST", "/agents/bots-pessoais"): Regra("agentes", "criou Guardis", ("user_ids",)),
    ("POST", "/agents"): Regra("agentes", "criou o agente", ("model", "access_type", "allowed_user_ids", "integrations_used"),
                               alvo_do_corpo="name"),
    ("PATCH", "/agents/{agent_id}"): Regra(
        "agentes", "editou o agente",
        ("name", "model", "status", "department", "role", "leader_id", "is_leader", "access_type", "allowed_user_ids"),
        antes=_AGENTE, so_se_mudou=True),
    ("DELETE", "/agents/{agent_id}"): Regra("agentes", "apagou o agente"),
    ("PUT", "/agents/{agent_id}/arquivos/{nome}"): Regra("agentes", "editou o arquivo do agente"),
    ("POST", "/agents/leadership/sync"): Regra("agentes", "mudou quem lidera"),
    ("POST", "/agents/{agent_id}/crons"): Regra("rotinas", "criou a rotina", ("name", "expression"), alvo_do_corpo="name"),
    ("PATCH", "/agents/{agent_id}/crons/{cron_id}"): Regra("rotinas", "ligou ou desligou a rotina", ("enabled",)),
    ("DELETE", "/agents/{agent_id}/crons/{cron_id}"): Regra("rotinas", "apagou a rotina"),
    ("PUT", "/skills/{slug}/agentes"): Regra("skills", "mudou quem usa a skill", ("agent_ids",)),
    ("POST", "/skills"): Regra("skills", "criou a skill", ("agent_ids", "is_default"), alvo_do_corpo="name"),
    ("PATCH", "/skills/{skill_id}"): Regra("skills", "editou a skill", ("name", "is_default")),
    ("PUT", "/skills/por-slug/{slug}"): Regra("skills", "gravou a skill", ("agent_ids",)),
    ("POST", "/skills/{skill_id}/agentes"): Regra("skills", "deu a skill a agentes", ("agent_ids",)),
    ("DELETE", "/skills/{skill_id}/agentes/{agent_id}"): Regra("skills", "tirou a skill do agente"),
    ("DELETE", "/skills/{skill_id}"): Regra("skills", "apagou a skill"),
    ("POST", "/integracoes/conectores"): Regra(
        "conectores", "criou o conector", _CAMPOS_CONECTOR, ("credentials",), alvo_do_corpo="name"),
    ("PATCH", "/integracoes/conectores/{conector_id}"): Regra(
        "conectores", "editou o conector", _CAMPOS_CONECTOR, ("credentials",), antes=_CONECTOR),
    ("DELETE", "/integracoes/conectores/{conector_id}"): Regra("conectores", "apagou o conector"),
    ("POST", "/integracoes/conectores/{conector_id}/publicar-banco"): Regra(
        "conectores", "publicou o banco para os agentes ligados a ele", antes=_CONECTOR, estado=("agents_using",)),
    ("PUT", "/gateway/config"): Regra("configuração", "mudou o endereço ou a chave do gateway", ("url",), ("token",)),
    ("POST", "/gateway/manutencao/{acao}"): Regra("configuração", "rodou manutenção no gateway"),
    ("POST", "/cifra/recifrar"): Regra("configuração", "passou os dados cifrados para a chave atual", ("aplicar",)),
    ("POST", "/llm/provedores"): Regra(
        "configuração", "gravou o provedor de IA", ("base_url",), ("api_key",), alvo_do_corpo="provider_type"),
    ("POST", "/llm/provedores/remover"): Regra("configuração", "removeu o provedor de IA", alvo_do_corpo="provider_type"),
    ("PUT", "/configuracoes/{chave}"): Regra(
        "configuração", "mudou a configuração", ("value",),
        antes="SELECT value FROM public.app_settings WHERE key = $1"),
    ("DELETE", "/configuracoes/{chave}"): Regra("configuração", "apagou a configuração"),
}

DISPENSADAS: dict[tuple[str, str], str] = {
    ("POST", "/agents/sync"): "só relê o gateway",
    ("POST", "/agents/test-model"): "teste, não grava",
    ("POST", "/agents/{agent_id}/briefing"): "pede uma mensagem ao agente",
    ("PUT", "/agents/{agent_id}/arquivos-espelhados"): "cópia automática do que está no gateway",
    ("POST", "/agents/{agent_id}/ficha/proposta"): "a proposta não é gravada; salvar passa pelo PATCH",
    ("PUT", "/branding"): "aparência",
    ("DELETE", "/conversations/{agent_id}"): "limpa a própria conversa",
    ("POST", "/channels"): "canal é conversa, e já diz quem criou",
    ("POST", "/integracoes/validar-token"): "teste, não grava",
    ("POST", "/integracoes/onboarding-empresa"): "pede uma mensagem aos agentes",
    ("PUT", "/integracoes/empresa/perfil"): "texto sobre a empresa, sem acesso",
    ("POST", "/integracoes/conectores/{conector_id}/testar-banco"): "teste, não grava",
    ("POST", "/llm/descobrir"): "só lista modelos",
    ("POST", "/storage/faxina"): "limpeza de arquivo órfão",
    ("POST", "/uso/varrer-contexto"): "só relê o gateway",
    ("POST", "/pedidos/{pedido_id}/andamento"): "o pedido guarda quem respondeu",
    ("POST", "/pedidos/{pedido_id}/responder"): "o pedido guarda quem respondeu",
    ("POST", "/pedidos/{pedido_id}/resolver"): "o pedido guarda quem respondeu",
}

# Caminho literal antes do que tem parâmetro: `/agents/sync` não é `/agents/{id}`.
_PADROES = [(m, re.compile("^" + re.sub(r"\{(\w+)\}", r"(?P<\1>[^/]+)", p) + "/?$"), REGRAS.get((m, p)))
            for m, p in sorted({**REGRAS, **DISPENSADAS}, key=lambda c: c[1].count("{"))]

_NOMES = {
    "agent_id": "SELECT COALESCE(name, agent_id) FROM public.agent_profiles WHERE agent_id = $1",
    "user_id": "SELECT COALESCE(NULLIF(full_name, ''), email) FROM public.profiles WHERE id::text = $1",
    "conector_id": "SELECT name FROM public.integrations WHERE id::text = $1",
    "skill_id": "SELECT name FROM public.skills WHERE id::text = $1",
    "cron_id": "SELECT name FROM public.agent_crons WHERE id::text = $1",
}
_LISTAS_DE_PESSOA = ("allowed_user_ids", "user_ids", "usuarios")


def achar(metodo: str, caminho: str) -> tuple[Regra, dict] | None:
    for m, padrao, regra in _PADROES:
        if m == metodo and (achado := padrao.match(caminho)):
            return (regra, achado.groupdict()) if regra else None
    return None


def _simples(v):
    if isinstance(v, (list, tuple)):
        return [_simples(x) for x in v]
    if isinstance(v, dict) or v is None or isinstance(v, (bool, int, float)):
        return v
    return str(v)


def _curto(v):
    return v if len(json.dumps(v, ensure_ascii=False)) <= _MAX_VALOR else "(longo demais para mostrar)"


def detalhes(regra: Regra, antes: dict, corpo: dict) -> dict | None:
    """`{campo: [antes, depois]}` do que mudou. `None` = não vale registrar."""
    saida: dict = {}
    for campo in regra.campos:
        if campo not in corpo:
            continue
        a, d = _simples(antes.get(campo)), _simples(corpo[campo])
        if a != d and not (campo in antes and not a and not d):
            saida[campo] = [_curto(a), _curto(d)]
    saida.update({c: [None, _simples(antes[c])] for c in regra.estado if antes.get(c)})
    saida.update({c: "alterado" for c in regra.segredos if corpo.get(c)})
    return None if regra.so_se_mudou and not saida else saida


# ── no caminho da chamada ────────────────────────────────────────────────────


async def _preparar(regra: Regra, params: dict, corpo: dict) -> tuple[str, dict, dict]:
    """(alvo, estado de antes, nomes das pessoas citadas). Lido ANTES da rota:
    depois de apagar, o nome não existe mais."""
    async with sessao(role="service_role") as conn:
        partes = []
        for nome, valor in params.items():
            achado = await conn.fetchval(_NOMES[nome], valor) if nome in _NOMES else None
            partes.append(str(achado or valor))
        if regra.alvo_do_corpo and corpo.get(regra.alvo_do_corpo):
            partes.append(str(corpo[regra.alvo_do_corpo]))
        antes = {}
        if regra.antes and params:
            linha = await conn.fetchrow(regra.antes, next(iter(params.values())))
            antes = dict(linha) if linha else {}
            if isinstance(antes.get("value"), str):
                antes["value"] = json.loads(antes["value"])
        ids = {str(i) for origem in (antes, corpo) for c in _LISTAS_DE_PESSOA for i in origem.get(c) or []}
        nomes = {}
        if ids:
            nomes = {r["id"]: r["nome"] for r in await conn.fetch(
                "SELECT id::text AS id, COALESCE(NULLIF(full_name, ''), email) AS nome "
                "  FROM public.profiles WHERE id::text = ANY($1::text[])", list(ids))}
    return " · ".join(partes)[:300] or "—", antes, nomes


def _com_nomes(origem: dict, nomes: dict) -> dict:
    return {c: [nomes.get(str(i), str(i)) for i in v or []] if c in _LISTAS_DE_PESSOA else v
            for c, v in origem.items()}


async def _gravar(quem: str, regra: Regra, alvo: str, det: dict) -> None:
    try:
        async with sessao(role="service_role") as conn:
            nome = await conn.fetchval(_NOMES["user_id"], quem)
            await conn.execute(
                "INSERT INTO public.registro_admin (quem, quem_nome, assunto, acao, alvo, detalhes) "
                "VALUES ($1::uuid, $2, $3, $4, $5, $6::text::jsonb)",
                quem, nome or quem, regra.assunto, regra.acao, alvo, json.dumps(det, ensure_ascii=False))
    except asyncpg.UndefinedTableError:
        logger.warning("registro_admin não existe: aplicar a migração 066.")
    except Exception:  # noqa: BLE001 — a mudança já foi feita; perder o registro é um erro no log
        logger.exception("Não registrei: %s (%s).", regra.acao, alvo)


def _quem(scope) -> str | None:
    for chave, valor in scope.get("headers") or []:
        if chave == b"authorization" and valor[:7].lower() == b"bearer ":
            try:
                return ler_token(valor[7:].decode()).get("sub")
            except Exception:  # noqa: BLE001 — quem recusa o token é a rota
                return None
    return None


class RegistroMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        achado = achar(scope["method"], scope["path"]) if scope["type"] == "http" else None
        quem = _quem(scope) if achado else None
        if not quem:
            return await self.app(scope, receive, send)
        regra, params = achado

        # O corpo é lido aqui e devolvido inteiro à rota.
        recebidas, bruto = [], b""
        while True:
            msg = await receive()
            recebidas.append(msg)
            bruto += msg.get("body", b"")
            if msg["type"] != "http.request" or not msg.get("more_body") or len(bruto) > _MAX_CORPO:
                break
        fila = iter(recebidas)

        async def _receber():
            return next(fila, None) or await receive()

        try:
            corpo = json.loads(bruto) if bruto else {}
        except ValueError:
            corpo = {}
        corpo = corpo if isinstance(corpo, dict) else {}
        try:
            alvo, antes, nomes = await _preparar(regra, params, corpo)
        except Exception:  # noqa: BLE001
            logger.exception("Registro: não li o estado anterior.")
            alvo, antes, nomes = " · ".join(params.values()) or "—", {}, {}

        status = 0

        async def _enviar(msg):
            nonlocal status
            if msg["type"] == "http.response.start":
                status = msg["status"]
            await send(msg)

        await self.app(scope, _receber, _enviar)
        if 200 <= status < 300:
            det = detalhes(regra, _com_nomes(antes, nomes), _com_nomes(corpo, nomes))
            if det is not None:
                await _gravar(quem, regra, alvo, det)


# ── a consulta ───────────────────────────────────────────────────────────────

SQL_LISTAR = """
    SELECT id, to_char(quando AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || 'Z' AS quando,
           quem_nome AS quem, assunto, acao, alvo, detalhes::text AS detalhes
      FROM public.registro_admin
     WHERE quando >= $1 AND quando < $2 AND ($3::text IS NULL OR assunto = $3)
       AND ($4::text IS NULL OR concat_ws(' ', quem_nome, acao, alvo, detalhes::text) ILIKE '%' || $4 || '%')
     ORDER BY quando DESC, id DESC LIMIT 300
"""


async def listar(conn, inicio, fim, assunto: str | None, busca: str | None) -> dict:
    busca = re.sub(r"([\\%_])", r"\\\1", busca.strip()) if busca and busca.strip() else None
    try:
        linhas = await conn.fetch(SQL_LISTAR, inicio, fim, assunto or None, busca)
    except asyncpg.UndefinedTableError:
        return {"ativo": False, "itens": []}
    return {"ativo": True, "itens": [{**dict(l), "detalhes": json.loads(l["detalhes"])} for l in linhas]}
