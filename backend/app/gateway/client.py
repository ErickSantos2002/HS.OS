"""Cliente do OpenClaw Gateway.

O gateway fala **WebSocket com JSON-RPC**, não REST — o código herdado do dn.os
chamava `${url}/api/health` e `${url}/v1/models`, caminhos que não existem mais
(devolvem 404 e o HTML do painel). O contrato abaixo foi levantado testando ao
vivo contra o gateway 2026.7.1-2.

Identidade importa: só `client.id="gateway-client"` + `client.mode="backend"`
recebe os scopes de operador. Qualquer outra combinação conecta e é negada em
todo método com "missing scope: operator.read". Os scopes concedidos são os que
o cliente pediu — ver `SCOPES` abaixo.

Este módulo é o único ponto do sistema que conhece o token do gateway. Nada
disso pode vazar para a resposta de um endpoint.
"""

import asyncio
import copy
import time
import json
import logging
import uuid
from typing import Any

import websockets

from app.gateway import agentes_config

logger = logging.getLogger(__name__)

PROTOCOLO = 4
TIMEOUT_RPC = 30  # a doc define 30s como padrão por requisição
TIMEOUT_HANDSHAKE = 15
# Resposta mais lenta que isto vai para o log com o tamanho: é a única medida da
# vazão do túnel. Em 16–18/12/2026 (#2973) ela faltou, e a causa ficou deduzida.
LENTA_S = 5.0

# Scopes pedidos no handshake. O gateway não infere o que o cliente precisa: ele
# concede exatamente o que foi pedido, e nega o resto método a método.
#
# `operator.admin` está aqui porque sem ele `agents.update` responde
# "missing scope: operator.admin" — a leitura funcionava e mascarou a falta até
# a primeira escrita (Lote 2b). Pedir a mais é inofensivo quando o gateway não
# concede: ele devolve só o subconjunto autorizado, e `_garantir_conexao`
# registra o que veio.
SCOPES = ["operator.read", "operator.write", "operator.admin"]
SCOPE_MINIMO = "operator.read"


class ErroGateway(Exception):
    """Falha vinda do gateway ou da conexão com ele."""

    def __init__(self, mensagem: str, codigo: str | None = None):
        super().__init__(mensagem)
        self.codigo = codigo


# Trecho do erro da 10.34 (`session-work-start`). Confira num upgrade.
_ARQUIVADA = "is archived. Restore it"


class ClienteGateway:
    """Conexão persistente com o gateway, com reconexão sob demanda.

    Uma instância por processo. `chamar()` serializa as requisições sob um lock:
    o protocolo correlaciona resposta por `id`, mas ler do socket em paralelo
    exigiria um demultiplexador — desnecessário para o volume atual, e uma peça
    a menos para dar errado.
    """

    def __init__(self, url: str, token: str):
        self.url = self._normalizar(url)
        self._token = token
        self._ws: Any = None
        self._lock = asyncio.Lock()
        self.info_servidor: dict[str, Any] = {}
        self.scopes: list[str] = []

    @staticmethod
    def _normalizar(url: str) -> str:
        """Aceita http(s):// ou ws(s):// e devolve sempre o esquema WebSocket."""
        url = (url or "").strip().rstrip("/")
        if url.startswith("https://"):
            return "wss://" + url[len("https://"):]
        if url.startswith("http://"):
            return "ws://" + url[len("http://"):]
        return url

    async def _garantir_conexao(self) -> None:
        if self._ws is not None and self._ws.state.name == "OPEN":
            return

        logger.info("Conectando ao gateway em %s", self.url)
        self._ws = await websockets.connect(self.url, max_size=None, open_timeout=TIMEOUT_HANDSHAKE)

        # O gateway abre com um desafio antes de aceitar o connect.
        await asyncio.wait_for(self._ws.recv(), TIMEOUT_HANDSHAKE)

        pedido = {
            "type": "req",
            "id": str(uuid.uuid4()),
            "method": "connect",
            "params": {
                "minProtocol": PROTOCOLO,
                "maxProtocol": PROTOCOLO,
                # Esta identidade é o que concede os scopes de operador.
                "client": {
                    "id": "gateway-client",
                    "version": "0.1.0",
                    "platform": "linux",
                    "mode": "backend",
                },
                "role": "operator",
                "scopes": SCOPES,
                "auth": {"token": self._token},
            },
        }
        await self._ws.send(json.dumps(pedido))

        # Eventos podem chegar antes da resposta; ignoramos até achar o "res".
        while True:
            msg = json.loads(await asyncio.wait_for(self._ws.recv(), TIMEOUT_HANDSHAKE))
            if msg.get("type") != "res":
                continue
            if not msg.get("ok"):
                erro = msg.get("error") or {}
                await self.fechar()
                raise ErroGateway(
                    erro.get("message", "Gateway recusou a conexão."), erro.get("code")
                )
            self.info_servidor = msg.get("payload") or {}
            break

        escopos = (self.info_servidor.get("auth") or {}).get("scopes") or []
        self.scopes = list(escopos)
        if SCOPE_MINIMO not in escopos:
            await self.fechar()
            raise ErroGateway(
                "Gateway conectou sem permissão de leitura. Verifique o token "
                f"(scopes recebidos: {escopos or 'nenhum'})."
            )
        faltando = [s for s in SCOPES if s not in escopos]
        if faltando:
            # Não é erro: a leitura segue funcionando. Mas a escrita vai falhar
            # lá na frente com "missing scope", e sem este aviso o sintoma
            # aparece longe da causa.
            logger.warning(
                "Gateway não concedeu os scopes %s — métodos de escrita vão falhar.",
                faltando,
            )
        logger.info(
            "Gateway conectado: versão %s, scopes %s",
            (self.info_servidor.get("server") or {}).get("version"),
            escopos,
        )

    async def chamar(self, metodo: str, params: dict | None = None) -> dict:
        """Executa um método RPC e devolve o payload. Reconecta uma vez se a
        conexão tiver morrido em silêncio — o gateway fecha com código 4000
        quando o cliente fica calado além de 2× o `tickIntervalMs`."""
        if metodo in ESCRITAS_QUE_MUDAM_A_LISTA:
            # Antes E depois: antes, para quem ler durante a escrita não pegar
            # o cache; depois (no `finally`), porque erro logo após um
            # `config.patch` não quer dizer que não gravou.
            invalidar_agents_list()
            try:
                return await self._chamar(metodo, params)
            finally:
                invalidar_agents_list()
        try:
            return await self._chamar(metodo, params)
        except ErroGateway as e:
            if metodo != "chat.send" or _ARQUIVADA not in str(e):
                raise
            if not await self._desarquivar(params or {}):
                raise
            return await self._chamar(metodo, params)

    async def _desarquivar(self, envio: dict) -> bool:
        """Tira do arquivo a conversa de um `chat.send` recusado.

        ⚠️ O gateway arquiva conversa parada há 30 dias (`age-retention`) e
        recusa mensagem nela. Mora aqui porque são oito caminhos até o
        `chat.send`. A memória da conversa fica: só a marca de arquivada sai.
        """
        alvo = {"key": envio.get("sessionKey"), "agentId": envio.get("agentId")}
        try:
            s = (await self._chamar("sessions.describe", alvo)).get("session") or {}
            await self._chamar("sessions.patch", {
                **alvo, "expectedSessionId": s.get("sessionId"), "archived": False})
        except ErroGateway as e:
            logger.warning("Não consegui restaurar a conversa %s: %s", alvo["key"], e)
            return False
        logger.info("Conversa %s estava arquivada; restaurei.", alvo["key"])
        return True

    async def _chamar(self, metodo: str, params: dict | None) -> dict:
        async with self._lock:
            for tentativa in (1, 2):
                try:
                    await self._garantir_conexao()
                    return await self._executar(metodo, params or {})
                except (websockets.ConnectionClosed, ConnectionError, asyncio.TimeoutError) as exc:
                    self._descartar_conexao()
                    if tentativa == 2:
                        raise ErroGateway(f"Gateway indisponível: {exc}") from exc
                    logger.warning("Conexão com o gateway caiu (%s), reconectando…", exc)
        raise ErroGateway("Gateway indisponível.")

    def _descartar_conexao(self) -> None:
        """Larga a conexão derrubando o socket, sem o fechamento educado.

        ⚠️ Só apontar `_ws` para None deixava o socket aberto: o resto de uma
        resposta grande seguia na fila do túnel, e o handshake da reconexão
        esperava atrás dele até estourar (#2973). `close()` não serve: ele
        espera a resposta do outro lado pelo mesmo caminho entupido.
        """
        transporte = getattr(self._ws, "transport", None)
        self._ws = None
        if transporte is not None:
            transporte.abort()

    async def _executar(self, metodo: str, params: dict) -> dict:
        rid = str(uuid.uuid4())
        inicio = time.monotonic()
        await self._ws.send(json.dumps({"type": "req", "id": rid, "method": metodo, "params": params}))

        while True:
            bruto = await asyncio.wait_for(self._ws.recv(), TIMEOUT_RPC)
            msg = json.loads(bruto)
            # Eventos de broadcast chegam misturados; só nos interessa nosso id.
            if msg.get("type") != "res" or msg.get("id") != rid:
                continue
            durou = time.monotonic() - inicio
            if durou >= LENTA_S:
                logger.warning("Gateway lento: %s levou %.1f s para %d kB.",
                               metodo, durou, len(bruto) // 1000)
            if msg.get("ok"):
                return msg.get("payload") or {}
            erro = msg.get("error") or {}
            raise ErroGateway(erro.get("message", "Erro no gateway."), erro.get("code"))

    async def fechar(self) -> None:
        if self._ws is not None:
            try:
                await self._ws.close()
            except Exception:  # noqa: BLE001 — fechar não pode derrubar nada
                pass
            self._ws = None


# ── Cache do `agents.list` ───────────────────────────────────────────────
#
# ⚠️ **Na 2026.10.34 cada `agents.list` custa 1,0–1,8 s de CPU no gateway.** O
# `GET /agents` chamava a cada requisição, e o front consulta por aba a cada
# 60 s. No pico de 07/12/2026 foram 34 por minuto, o event loop do gateway
# chegou a 97% e um turno ficou 3 minutos sem começar. Do nosso lado, o
# `chamar` segura o lock do cliente durante o RPC: cada lista lenta também
# enfileirava o `chat.send` do mesmo worker.
#
# Só para LEITURA de tela e de job periódico. Quem decide a partir da lista
# (sincronizar, conferir agente antes de `cron.add`, montar o roster) segue
# chamando direto. Por worker; erro não fica guardado.
TTL_AGENTS_LIST = 20.0
ESCRITAS_QUE_MUDAM_A_LISTA = frozenset({
    "agents.create", "agents.update", "agents.delete", "config.patch", "config.apply",
})
_lista_cache: dict | None = None
_lista_em: float = 0.0
_lista_geracao = 0
_lista_voo: asyncio.Task | None = None
# A última lista BOA, para a tela não esperar o gateway travado (17/12/2026,
# cartão #2973): não é apagada pela escrita — só serve como reserva, e só a
# quem passa `espera`. Velha demais não serve.
RESERVA_MAX_S = 600.0
_lista_reserva: dict | None = None
_lista_reserva_em: float = 0.0


def invalidar_agents_list() -> None:
    """A geração impede que uma leitura em voo durante a escrita grave a
    lista de antes da escrita depois de a escrita ter apagado o cache."""
    global _lista_cache, _lista_geracao, _lista_voo
    _lista_cache = None
    _lista_geracao += 1
    _lista_voo = None


async def _buscar_lista(cliente, geracao: int) -> dict:
    global _lista_cache, _lista_em
    payload = await cliente.chamar("agents.list", {})
    global _lista_reserva, _lista_reserva_em
    if geracao == _lista_geracao:
        _lista_cache, _lista_em = payload, time.monotonic()
    _lista_reserva, _lista_reserva_em = payload, time.monotonic()
    return payload


async def agents_list_em_cache(cliente, espera: float | None = None) -> dict:
    """O payload do `agents.list`, de no máximo `TTL_AGENTS_LIST` segundos
    atrás. Chamadas simultâneas esperam a mesma ida ao gateway. Devolve uma
    cópia: quem recebe pode mexer sem estragar o cache.

    Com `espera` (só TELA): o gateway que não responde nesse prazo, ou falha,
    cede lugar à última lista boa de até `RESERVA_MAX_S` — a ida segue em
    segundo plano e renova o cache. Sem reserva, vira `ErroGateway` rápido."""
    global _lista_voo
    if _lista_cache is not None and time.monotonic() - _lista_em < TTL_AGENTS_LIST:
        return copy.deepcopy(_lista_cache)
    voo = _lista_voo
    if voo is None or voo.done() or voo.get_loop() is not asyncio.get_running_loop():
        voo = asyncio.get_running_loop().create_task(_buscar_lista(cliente, _lista_geracao))
        _lista_voo = voo
    try:
        if espera is None:
            return copy.deepcopy(await asyncio.shield(voo))
        try:
            return copy.deepcopy(await asyncio.wait_for(asyncio.shield(voo), espera))
        except (asyncio.TimeoutError, ErroGateway) as e:
            if _lista_reserva is not None and time.monotonic() - _lista_reserva_em <= RESERVA_MAX_S:
                logger.warning("agents.list sem resposta (%s): a tela usa a lista de %.0f s atrás.",
                               type(e).__name__, time.monotonic() - _lista_reserva_em)
                return copy.deepcopy(_lista_reserva)
            if isinstance(e, ErroGateway):
                raise
            raise ErroGateway(f"O gateway não respondeu em {espera:.0f} s.") from None
    finally:
        if _lista_voo is voo and voo.done():
            _lista_voo = None


# ── Instância única ──────────────────────────────────────────────────────
_cliente: ClienteGateway | None = None
_cliente_espera: ClienteGateway | None = None


def obter_cliente(url: str, token: str) -> ClienteGateway:
    """Reaproveita a conexão enquanto a configuração não mudar."""
    global _cliente
    if _cliente is None or _cliente.url != ClienteGateway._normalizar(url) or _cliente._token != token:
        _cliente = ClienteGateway(url, token)
    return _cliente


# ⚠️ **Teto de 20.000 caracteres por arquivo dos sete, e o gateway trunca em
# SILÊNCIO quando passa.** O aviso existe só no log do serviço:
#
#   [agent/embedded] workspace bootstrap file AGENTS.md is 21813 chars
#   (limit 20000); truncating in injected context
#
# O `agents.files.set` aceita, o `agents.files.get` devolve o arquivo inteiro, e
# a tela não diz nada. Levantado em 09/09/2026 ao estourar o `AGENTS.md` da
# `nina` — o corte é no FIM, que é onde mora o "como eu respondo".
#
# Mora aqui porque é fato do protocolo, e são três os lugares que escrevem
# nesses arquivos: a distribuição do contexto da empresa, o roster automático e
# o PUT da tela.
#
# ⚠️ **20.000 é o PADRÃO, não o teto de todo agente** (PK-12, 25/11/2026). O
# gateway aceita `agents.list[].bootstrapMaxChars` por agente (e
# `agents.defaults.bootstrapMaxChars` para todos); a `nina` tem o dela. Quem
# confere tem que perguntar o teto daquele agente com `teto_do_agente` — usar a
# constante direto recusaria o que o gateway aceita.
TETO_ARQUIVO_AGENTE = 20_000


def excede_o_teto(conteudo: str, teto: int = TETO_ARQUIVO_AGENTE) -> bool:
    """Se este conteúdo será truncado pelo gateway ao entrar no contexto."""
    return len(conteudo) > teto


def teto_na_config(parsed: dict, agent_id: str) -> int:
    """O `bootstrapMaxChars` que vale para o agente: o dele, o padrão da config, o do gateway."""
    agentes = (parsed.get("agents") or {})
    proprio = agentes_config.agente(parsed, agent_id) or {}
    for v in (proprio.get("bootstrapMaxChars"), (agentes.get("defaults") or {}).get("bootstrapMaxChars")):
        if isinstance(v, int) and not isinstance(v, bool) and v > 0:
            return v
    return TETO_ARQUIVO_AGENTE


_teto_cache: dict[str, tuple[int, float]] = {}


async def teto_do_agente(cliente, agent_id: str) -> int:
    """O teto vivo daquele agente, lido do `config.get` (guardado por 60 s).

    Gateway fora → o padrão de 20.000: não saber o teto não pode virar "sem teto",
    e o menor é o que nunca deixa o gateway cortar em silêncio.
    """
    import time
    agora = time.monotonic()
    guardado = _teto_cache.get(agent_id)
    if guardado and agora - guardado[1] < 60:
        return guardado[0]
    try:
        r = await cliente.chamar("config.get", {})
    except ErroGateway:
        return TETO_ARQUIVO_AGENTE
    payload = r.get("payload") if isinstance(r.get("payload"), dict) else r
    parsed = payload.get("parsed") or payload.get("sourceConfig") or {}
    teto = teto_na_config(parsed, agent_id)
    _teto_cache[agent_id] = (teto, agora)
    return teto


# ⚠️ **Na 2026.10.34 os "sete arquivos" viraram cinco** (upgrade de 04/12/2026,
# levantado no ensaio com o estado de produção). `TOOLS.md` e `HEARTBEAT.md`
# saíram: o `openclaw doctor --fix` funde o `TOOLS.md` no FIM do `AGENTS.md` e
# importa o `HEARTBEAT.md` para o monitor de heartbeat, e `agents.files.get/set`
# passam a recusar os dois (`unsupported file`). E o `USER.md` ganhou teto FIXO
# de 4.000 caracteres — `bootstrapMaxChars` só consegue baixá-lo.
#
# O backend vai ao ar antes do gateway subir, então tudo aqui funciona nas duas
# versões, decidindo pelo comportamento e não por número de versão: na 2026.7.1
# o `agents.files.list` devolve os sete, até os ausentes (`missing: true`); na
# 10.34 não devolve `TOOLS.md`.
APOSENTADOS = ("TOOLS.md", "HEARTBEAT.md")
TETO_USER_MD = 4_000
_TITULO_FUNDIDO = {"TOOLS.md": "## Ferramentas", "HEARTBEAT.md": "## Turnos do sistema"}


async def tools_aposentado(cliente, agent_id: str) -> bool:
    """Se o gateway já não tem `TOOLS.md`/`HEARTBEAT.md` (2026.10.34+).

    Na dúvida (gateway fora), `False`: é o comportamento de hoje, e quem grava
    vai receber o erro do próprio gateway em vez de fundir à toa.
    """
    try:
        r = await cliente.chamar("agents.files.list", {"agentId": agent_id})
    except Exception:  # noqa: BLE001 — gateway fora ou dublê de teste sem o método
        return False
    nomes = {f.get("name") for f in r.get("files") or []}
    return bool(nomes) and "TOOLS.md" not in nomes


def fundir_aposentados(arquivos: dict[str, str]) -> dict[str, str]:
    """Os arquivos sem `TOOLS.md`/`HEARTBEAT.md`, com o conteúdo deles no fim do `AGENTS.md`.

    Mesmo lugar onde o `doctor` põe o que migra, para que um agente criado
    depois do upgrade fique igual a um que foi migrado. O título `# TOOLS.md`
    do arquivo velho vira uma seção do `AGENTS.md`; arquivo vazio ou só com
    título não vira seção nenhuma.
    """
    saida = {k: v for k, v in arquivos.items() if k not in APOSENTADOS}
    partes = [saida.get("AGENTS.md", "").rstrip()]
    for nome in APOSENTADOS:
        corpo = arquivos.get(nome) or ""
        linhas = corpo.strip().splitlines()
        if linhas and linhas[0].lstrip("# ").strip() == nome:
            linhas = linhas[1:]
        texto = "\n".join(linhas).strip()
        if texto:
            partes.append(f"{_TITULO_FUNDIDO[nome]}\n\n{texto}")
    if len(partes) > 1 or "AGENTS.md" in saida:
        saida["AGENTS.md"] = "\n\n".join(p for p in partes if p) + "\n"
    return saida


def teto_do_arquivo(nome: str, teto_do_agente_: int, aposentado: bool) -> int:
    """O teto de um arquivo: o do agente, e no `USER.md` da 10.34 no máximo 4.000."""
    if nome == "USER.md" and aposentado:
        return min(teto_do_agente_, TETO_USER_MD)
    return teto_do_agente_


def chave_de_sessao(agent_id: str, sufixo: str) -> str:
    """A chave de sessão do gateway: `agent:<agentId>:<sufixo>`.

    ⚠️ **A forma não é escolha nossa.** O gateway extrai o agente da própria
    chave e a confere contra o `agentId` do `chat.send`; qualquer outra coisa é
    recusada com `agentId "X" does not match session key "Y"`, antes de o agente
    rodar. E sem `agentId` é pior: ele aceita a chave crua e manda para o agente
    padrão, que foi como uma sondagem acabou falando com a `nina` por engano.

    Mora aqui, e não num dos routers, porque **três** lugares montam chave e só
    um sabia da regra. Os outros dois montavam `channel:…` e `arena:…`:
    mencionar um agente num canal nunca funcionou (o canal recebia
    "⚠️ Não consegui responder agora" 8 segundos depois, sem sessão nenhuma
    nascer no gateway — medido em produção em 02/09/2026) e a Arena devolvia 502.
    A forma é conferida em `backend/tests/test_chave_de_sessao.py`.

    O `sufixo` é quem decide se a sessão tem memória: o mesmo sufixo devolve a
    mesma sessão (a DM com agente quer isso), um sufixo novo abre outra (canal e
    Arena querem isso, porque mandam o contexto inteiro na mensagem).
    """
    return f"agent:{agent_id}:{sufixo}"


def obter_cliente_de_espera(url: str, token: str) -> ClienteGateway:
    """Conexão **separada**, só para chamadas que ficam penduradas.

    `agent.wait` segura a resposta até o agente terminar — é o long-poll que dá
    ao chat sensação de tempo real sem WebSocket. O problema é que `chamar()`
    serializa tudo sob um lock por conexão: uma espera de 20s na conexão
    principal congelaria `agents.list`, `models.list` e todo o resto pelo mesmo
    tempo, para todo mundo.

    Por isso as esperas vivem numa segunda conexão. O gateway aceita várias, e o
    custo é uma sessão WebSocket a mais.
    """
    global _cliente_espera
    if (
        _cliente_espera is None
        or _cliente_espera.url != ClienteGateway._normalizar(url)
        or _cliente_espera._token != token
    ):
        _cliente_espera = ClienteGateway(url, token)
    return _cliente_espera


async def encerrar_cliente() -> None:
    """Fecha as duas conexões no desligamento. Esquecer a de espera deixaria um
    WebSocket aberto a cada reinício, e o gateway acumularia sessões zumbis."""
    global _cliente, _cliente_espera
    if _cliente is not None:
        await _cliente.fechar()
        _cliente = None
    if _cliente_espera is not None:
        await _cliente_espera.fechar()
        _cliente_espera = None


MARCA_DO_USER_INICIO = "<!-- veio-do-user:inicio -->"
MARCA_DO_USER_FIM = "<!-- veio-do-user:fim -->"


def caber_no_user(user: str, agents: str, teto_user: int = TETO_USER_MD) -> tuple[str, str]:
    """Move seções `## ` do FIM do `USER.md` para o fim do `AGENTS.md` até o `USER.md` caber.

    ⚠️ 2026.10.34: `USER.md` tem teto fixo de 4.000 e o corte é calado e no fim.
    Mover inteiras as últimas seções preserva o texto palavra por palavra — só
    muda o arquivo que o carrega, e os dois entram no contexto em todo turno.
    Vão entre marcas, para uma segunda passada não duplicar e para dar para
    desfazer. Se nem tirando tudo menos o título couber, devolve como veio: aí é
    caso de enxugar à mão, não de mover.
    """
    if len(user) <= teto_user:
        return user, agents
    import re
    secoes = re.split(r"(?m)^(?=## )", user)
    cabeca, corpo = secoes[0], secoes[1:]
    movidas: list[str] = []
    while corpo and len(cabeca + "".join(corpo)) > teto_user:
        movidas.insert(0, corpo.pop())
    novo_user = (cabeca + "".join(corpo)).rstrip() + "\n"
    if len(novo_user) > teto_user or not movidas:
        return user, agents
    bloco = "\n".join([MARCA_DO_USER_INICIO, "".join(movidas).strip(), MARCA_DO_USER_FIM])
    i, f = agents.find(MARCA_DO_USER_INICIO), agents.find(MARCA_DO_USER_FIM)
    if i != -1 and f > i:
        anterior = agents[i + len(MARCA_DO_USER_INICIO):f].strip()
        bloco = "\n".join([MARCA_DO_USER_INICIO, "".join(movidas).strip() + "\n\n" + anterior,
                           MARCA_DO_USER_FIM])
        novo_agents = agents[:i].rstrip() + "\n\n" + bloco + agents[f + len(MARCA_DO_USER_FIM):]
    else:
        novo_agents = agents.rstrip() + "\n\n" + bloco + "\n"
    return novo_user, novo_agents
