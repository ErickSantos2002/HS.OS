"""Quem recebe o push e o que ele diz — sem banco (spec 2026-11-03, B1).

Puro de propósito: o `push_envio` busca os membros e a linha da mensagem, e
estas funções decidem. Testado em `tests/test_push_regras.py`.

| evento                       | destinatário                                          |
|------------------------------|-------------------------------------------------------|
| resposta de agente (conversa)| a pessoa da conversa                                  |
| mensagem em DM               | o outro membro humano                                 |
| mensagem em canal/grupo      | humanos, menos o autor e quem silenciou               |
| menção em canal              | o mencionado, mesmo com o canal silenciado            |
| resposta em thread           | quem está na thread (mãe + quem respondeu), menos o autor |

Agente nunca recebe: a lista de membros que chega aqui já é só de humanos.
"""
import re
import unicodedata
from dataclasses import dataclass
from urllib.parse import urlsplit

from urllib3.util import parse_url

# O mesmo do `EVERYONE_MENTION_REGEX` da tela (`channel-notifications.ts`).
_TODOS = re.compile(r"(^|\s)@todos\b", re.I | re.U)

_TETO_PREVIA = 140

# Até onde a varredura de menções olha — ver `mencionados`.
_TETO_CARACTERES = 10_000
_TETO_ARROBAS = 50


@dataclass(frozen=True)
class Membro:
    user_id: str
    nome: str
    silenciado: bool = False


def _normalizar(texto: str) -> str:
    """Sem acento e em minúscula, como o `normalizeMentionValue` da tela.

    ⚠️ Remover os diacríticos depois do NFD muda o comprimento da string; quem
    compara posições tem que normalizar o texto inteiro antes, nunca pedaços.
    """
    decomposto = unicodedata.normalize("NFD", texto or "")
    return "".join(c for c in decomposto if not unicodedata.combining(c)).lower()


def menciona_todos(conteudo: str) -> bool:
    return bool(_TODOS.search(conteudo or ""))


def mencionados(conteudo: str, membros: list[tuple[str, str]]) -> set[str]:
    """`@Nome` → os user_ids daquele nome (esclarecimento 2).

    Em cada `@`, vence o nome **mais longo** que casar ali com fronteira depois
    (`@Ana Paula` não acorda a Ana); nome repetido notifica todos os homônimos.
    """
    texto = _normalizar(conteudo)
    por_nome: dict[str, set[str]] = {}
    for uid, nome in membros:
        n = _normalizar(nome).strip()
        if n:
            por_nome.setdefault(n, set()).add(uid)
    nomes = sorted(por_nome, key=len, reverse=True)

    # ⚠️ **Trabalho limitado de propósito.** O conteúdo vem de quem escreve, e
    # a varredura roda num worker que atende todo mundo: uma mensagem com cem
    # mil "@" fatiando o texto a cada um era O(n²). Compara por índice, sem
    # cópia, e para nos primeiros `_TETO_ARROBAS` dentro dos primeiros
    # `_TETO_CARACTERES` — menção de verdade está no começo de mensagem humana.
    texto = texto[:_TETO_CARACTERES]
    achados: set[str] = set()
    for i, m in enumerate(re.finditer("@", texto)):
        if i >= _TETO_ARROBAS:
            break
        inicio = m.end()
        for n in nomes:
            if not texto.startswith(n, inicio):
                continue
            fim = inicio + len(n)
            if fim < len(texto) and (texto[fim].isalnum() or texto[fim] == "_"):
                continue
            achados |= por_nome[n]
            break
    return achados


def destinatarios_canal(autor_id: str, membros: list[Membro], conteudo: str,
                        participantes_thread: set[str] | None) -> set[str]:
    """Quem recebe uma mensagem de canal, DM ou thread.

    `participantes_thread` é `None` fora de thread; dentro, é o autor da mãe e
    quem já respondeu. Menção e `@todos` furam o silenciar (esclarecimento 2).
    """
    humanos = {m.user_id for m in membros}
    if menciona_todos(conteudo):
        return humanos - {autor_id}

    chamados = mencionados(conteudo, [(m.user_id, m.nome) for m in membros])
    if participantes_thread is None:
        base = {m.user_id for m in membros if not m.silenciado}
    else:
        base = {m.user_id for m in membros
                if m.user_id in participantes_thread and not m.silenciado}
    return (base | (chamados & humanos)) - {autor_id}


# ── endpoint da inscrição ───────────────────────────────────────────────────
#
# ⚠️ **SSRF.** O `endpoint` vem do navegador (`PUT /push/inscricao`) e o
# servidor faz POST nele a cada mensagem. Aceitar qualquer URL deixava qualquer
# pessoa logada fazer o backend chamar a bridge do Swarm (172.18.0.1) ou o
# túnel do gateway (127.0.0.1:18789). A allowlist é de HOST, não de IP: os
# serviços de push são poucos e conhecidos, e não é preciso resolver DNS.

_HOSTS_DE_PUSH = (
    "fcm.googleapis.com",                # Chrome, Edge, Android
    "updates.push.services.mozilla.com",  # Firefox
    "push.services.mozilla.com",
    "push.apple.com",                    # Safari / iOS (web.push.apple.com)
    "notify.windows.com",                # Edge legado / WNS (wns2-*.notify.windows.com)
)


# ⚠️ **Forma estrita primeiro, e só depois o parser.** O `urlsplit` (que
# confere) e o urllib3 (que o `requests` do pywebpush usa para conectar)
# discordam em URL torta: em `https://evil.com\@fcm.googleapis.com/` um vê o
# host fcm e o outro pode conectar em evil.com. A regex recusa de saída
# contrabarra, espaço, controle, `%` e `@` na autoridade, e host em maiúscula —
# os endpoints reais dos quatro serviços nunca têm nada disso.
_FORMA_DO_ENDPOINT = re.compile(
    r"^https://([a-z0-9-]+\.)+[a-z]{2,}(:443)?/[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]*$")


def endpoint_de_push_valido(url: str | None) -> bool:
    """`https`, sem usuário na URL, porta só 443, host da allowlist ou subdomínio
    dela (com o ponto: `evilpush.apple.com` não passa), e os dois parsers
    concordando sobre o host."""
    if not isinstance(url, str) or not _FORMA_DO_ENDPOINT.fullmatch(url):
        return False
    try:
        partes = urlsplit(url)
        porta = partes.port
        host_urllib3 = (parse_url(url).host or "").lower()
    except ValueError:
        return False
    if partes.scheme != "https" or "@" in partes.netloc:
        return False
    if porta not in (None, 443):
        return False
    host = (partes.hostname or "").lower()
    if not host or host != host_urllib3:
        return False
    return any(host == h or host.endswith("." + h) for h in _HOSTS_DE_PUSH)


# ── prévia ──────────────────────────────────────────────────────────────────

_IMAGEM = re.compile(r"!\[([^\]]*)\]\([^)]*\)")
_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_TAG = re.compile(r"<[^>]+>")
_MARCAS = re.compile(r"(\*\*|__|~~|`+|\*)")
_INICIO_DE_LINHA = re.compile(r"^\s{0,3}(#{1,6}\s+|>\s?|[-+]\s+|\d+\.\s+)", re.M)
# O id da mensagem citada (`lib/citacao.ts`, 30/11/2026): serve ao clique, não a quem lê.
_ID_DA_CITADA = re.compile(r" \{#[0-9a-f]{8}\}")


def previa(conteudo: str | None, anexos: list | None = None, audio: bool = False) -> str:
    """Até 140 caracteres, sem markdown nem HTML.

    Mensagem só com anexo vira "📎 arquivo"; só com áudio, "🎤 áudio" — senão a
    notificação chegaria em branco e a pessoa abriria o app para ver o nada.
    """
    t = _ID_DA_CITADA.sub("", conteudo or "")
    t = _IMAGEM.sub(r"\1", t)
    t = _LINK.sub(r"\1", t)
    t = _TAG.sub("", t)
    t = _INICIO_DE_LINHA.sub("", t)
    t = _MARCAS.sub("", t)
    t = " ".join(t.split())
    if not t:
        if anexos:
            return "📎 arquivo"
        if audio:
            return "🎤 áudio"
        return ""
    if len(t) > _TETO_PREVIA:
        t = t[:_TETO_PREVIA - 1].rstrip() + "…"
    return t


# ── payload ─────────────────────────────────────────────────────────────────
#
# ⚠️ Sem `notification_id` (esclarecimento 1): o push nasce da mensagem, não do
# sininho. O "Marcar como lida" do SW marca a conversa pelo `channel_id`, e na
# conversa com agente nem aparece — por isso o payload dela não leva canal.
#
# `conversa` é a chave que o SW compara com a conversa aberta na tela para não
# notificar quem está olhando; `tag` agrupa uma notificação por conversa.

# ⚠️ Só o nosso storage. `avatar_url` do perfil é gravado pela própria pessoa;
# aceitar qualquer `https` faria o celular de QUEM RECEBE buscar um endereço de
# fora a cada mensagem — o dono do endereço ficaria sabendo o IP e a hora em
# que cada colega foi notificado (revisão de segurança de 08/12/2026). Mesmo
# host do `validar_avatar` do `meu_bot`.
_FOTO_NOSSA = re.compile(r"https://hsosapi\.healthsafetytech\.com/storage/[\w./-]+\.(?:png|jpe?g|webp|gif)(?:\?[\w=&.-]*)?")


def _foto(url: str | None) -> dict:
    """A foto de quem mandou como ícone da notificação (PK-28, item 3.2 do
    cartão 2880). O sistema operacional baixa o ícone sem o nosso login, e a
    rota `/storage/...` redireciona para um link assinado do R2. Fora do nosso
    storage, ou sem foto, o service worker usa o ícone do app."""
    return {"icon": url} if url and _FOTO_NOSSA.fullmatch(url) else {}


def payload_canal(*, canal_id: str, canal_nome: str, tipo: str, autor: str,
                  conteudo: str, anexos: list | None, audio: bool,
                  thread_id: str | None, foto: str | None = None) -> dict:
    titulo = autor if tipo == "dm" or not canal_nome else f"{autor} em #{canal_nome}"
    url = f"/chat?channel={canal_id}" + (f"&thread={thread_id}" if thread_id else "")
    payload = {
        "title": titulo,
        "body": previa(conteudo, anexos, audio),
        "url": url,
        "tag": f"thread:{thread_id}" if thread_id else f"canal:{canal_id}",
        "conversa": f"canal:{canal_id}",
        "channel_id": canal_id,
        **_foto(foto),
    }
    # A resposta rápida da notificação usa isto: sem ele, responder a uma
    # thread pela notificação postava na raiz do canal.
    if thread_id:
        payload["thread_id"] = thread_id
    return payload


def payload_agente(*, agent_id: str, agente_nome: str, conteudo: str,
                   anexos: list | None = None, foto: str | None = None) -> dict:
    return {
        **_foto(foto),
        "title": agente_nome or agent_id,
        "body": previa(conteudo, anexos),
        "url": f"/chat?agent={agent_id}",
        "tag": f"agente:{agent_id}",
        "conversa": f"agente:{agent_id}",
    }


def item_de_lembrete(media) -> dict | None:
    """O item `{"type": "lembrete", …}` do recado do disparador, se houver.

    É o que separa o recado do lembrete da resposta comum do Guardi: só ele sai
    com `payload_lembrete`.
    """
    if not isinstance(media, list):
        return None
    for item in media:
        if isinstance(item, dict) and item.get("type") == "lembrete" and item.get("id"):
            return item
    return None


def cala_push(media) -> bool:
    """`True` para a linha "A Nina pediu um resumo" (`varredura_pedida`) e
    para o cartão marcado `silencioso` — os do aviso de ausência, que saem
    junto de um recado que já tocou (26/11/2026).

    É registro na conversa, não recado: acordar o celular do dono por ela seria
    ruído. A resposta comum do Guardi (e o lembrete) seguem com push.
    """
    if not isinstance(media, list):
        return False
    return any(isinstance(i, dict) and (i.get("type") == "varredura_pedida"
                                        or (i.get("type") == "acao_aprovacao" and i.get("silencioso") is True))
               for i in media)


def payload_lembrete(*, lembrete_id: str, titulo: str, instrucao: str | None,
                     aviso_em: str, de_novo: bool, acoes: dict | None) -> dict:
    """O push do recado do lembrete (spec 2026-11-13, "Camada 1").

    ⚠️ **Sem `conversa`**: o SW não cala lembrete para quem está olhando a
    conversa — lembrete toca sempre (quem está olhando também recebe a janela).
    `tag` por lembrete: o re-aviso substitui a notificação velha em vez de
    empilhar. `acoes` são os tokens de "adiar" e "feito"; sem o segredo, vem
    `None` e o SW mostra a notificação sem os botões.
    """
    payload = {
        "tipo": "lembrete",
        "lembrete_id": lembrete_id,
        "aviso_em": aviso_em,
        "title": f"⏰ {titulo}" + (" (de novo)" if de_novo else ""),
        "body": previa(instrucao) or "Lembrete do seu Guardi.",
        "url": "/agenda",
        "tag": f"lembrete:{lembrete_id}",
    }
    if acoes:
        payload["acoes"] = acoes
    return payload
