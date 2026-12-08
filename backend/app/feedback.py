"""Feedback obrigatório dos colaboradores — spec `docs/superpowers/specs/2026-12-08-feedback-obrigatorio-design.md`.

Duas pesquisas (HS.OS e Guardi), nota 0–10 e comentário de pelo menos 20
caracteres. A rodada é ligada por `app_settings.feedback` =
`{rodada, inicio, aviso_dias, isentos}`; ausente = nada muda. Depois do `inicio`
há `aviso_dias` de aviso e então bloqueio: o HS.OS inteiro (na tela) e a
conversa com o Guardi (na tela e no servidor, `guardi_bloqueado`).

⚠️ Isento (Nicholson e Erick, decisão de 08/12) nunca bloqueia.
A parte de cima é pura; a de baixo fala com o banco.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta

PESQUISAS = ("hsos", "guardi")
MIN_COMENTARIO = 20
MAX_COMENTARIO = 4000
CHAVE = "feedback"
_OK = {"hsos": "ok", "guardi": "ok", "prazo": None}


def _rodada(cfg) -> tuple[str, datetime, int, set[str]] | None:
    if not isinstance(cfg, dict):
        return None
    try:
        rodada = str(cfg["rodada"]).strip()
        inicio = datetime.fromisoformat(str(cfg["inicio"]))
        dias = int(cfg.get("aviso_dias", 2))
    except (KeyError, TypeError, ValueError):
        return None
    isentos = cfg.get("isentos") or []
    # Config estranha = desligada, nunca "trava todo mundo": `isentos` como
    # texto viraria um conjunto de letras e o CEO deixaria de ser isento.
    if not rodada or inicio.tzinfo is None or not 0 <= dias <= 60 or not isinstance(isentos, list):
        return None
    return rodada, inicio, dias, {str(x).strip().lower() for x in isentos}


def estado(cfg, agora: datetime, user_id: str, respondidas: set[str], tem_guardi: bool) -> dict:
    """`ok | aviso | bloqueado` por pesquisa, e o prazo do bloqueio."""
    r = _rodada(cfg)
    if r is None:
        return dict(_OK)
    _, inicio, dias, isentos = r
    if str(user_id).lower() in isentos or agora < inicio:
        return dict(_OK)
    prazo = inicio + timedelta(days=dias)
    fase = "aviso" if agora < prazo else "bloqueado"
    return {
        "hsos": "ok" if "hsos" in respondidas else fase,
        "guardi": "ok" if ("guardi" in respondidas or not tem_guardi) else fase,
        "prazo": prazo.isoformat(),
    }


def validar(pesquisa: str, nota, comentario: str) -> tuple[int, str]:
    if pesquisa not in PESQUISAS:
        raise ValueError("Pesquisa desconhecida.")
    if isinstance(nota, bool) or not isinstance(nota, int) or not 0 <= nota <= 10:
        raise ValueError("A nota vai de 0 a 10.")
    c = (comentario or "").strip()
    if len(c) < MIN_COMENTARIO:
        raise ValueError(f"Escreva pelo menos {MIN_COMENTARIO} caracteres no comentário.")
    if len(c) > MAX_COMENTARIO:
        raise ValueError(f"O comentário vai até {MAX_COMENTARIO} caracteres.")
    return nota, c


# ── Banco ────────────────────────────────────────────────────────────────────

SQL_CONFIG = "SELECT value FROM public.app_settings WHERE key = $1"
SQL_RESPONDIDAS = "SELECT pesquisa FROM public.feedbacks WHERE user_id = $1::uuid AND rodada = $2"
SQL_TEM_GUARDI = "SELECT EXISTS (SELECT 1 FROM public.agent_profiles WHERE dono_id = $1::uuid)"
SQL_EH_GUARDI_DELE = ("SELECT EXISTS (SELECT 1 FROM public.agent_profiles "
                      "WHERE agent_id = $1 AND dono_id = $2::uuid)")
SQL_INSERIR = """
    INSERT INTO public.feedbacks (user_id, pesquisa, rodada, nota, comentario)
    VALUES ($1::uuid, $2, $3, $4, $5)
    ON CONFLICT (user_id, pesquisa, rodada) DO NOTHING
    RETURNING id
"""
SQL_RESPOSTAS = """
    SELECT f.pesquisa, f.nota, f.comentario, f.criado_em, f.user_id::text AS user_id,
           COALESCE(p.full_name, p.email, '') AS nome
      FROM public.feedbacks f LEFT JOIN public.profiles p ON p.id = f.user_id
     WHERE f.rodada = $1
     ORDER BY f.criado_em DESC
"""
# Quem deve responder: login ativo, fora dos isentos. Tem Guardi = deve as duas.
SQL_PUBLICO = """
    SELECT u.id::text AS user_id, COALESCE(p.full_name, p.email, '') AS nome,
           EXISTS (SELECT 1 FROM public.agent_profiles ap WHERE ap.dono_id = u.id) AS tem_guardi
      FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
     WHERE u.is_active
"""


async def config(conn):
    v = await conn.fetchval(SQL_CONFIG, CHAVE)
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            return None
    return v


async def estado_de(conn, user_id: str, agora: datetime) -> dict:
    cfg = await config(conn)
    r = _rodada(cfg)
    if r is None:
        return dict(_OK)
    feitas = {x["pesquisa"] for x in await conn.fetch(SQL_RESPONDIDAS, user_id, r[0])}
    return estado(cfg, agora, user_id, feitas, bool(await conn.fetchval(SQL_TEM_GUARDI, user_id)))


async def guardi_bloqueado(conn, agent_id: str, user_id: str, agora: datetime) -> bool:
    """A pessoa está mandando mensagem ao PRÓPRIO Guardi com a avaliação vencida?"""
    if not await conn.fetchval(SQL_EH_GUARDI_DELE, agent_id, user_id):
        return False
    return (await estado_de(conn, user_id, agora))["guardi"] == "bloqueado"


async def responder(conn, user_id: str, pesquisa: str, nota: int, comentario: str,
                    agora: datetime) -> bool | None:
    """True = gravou; False = já tinha respondido; None = sem rodada ligada."""
    r = _rodada(await config(conn))
    if r is None or agora < r[1]:
        return None
    return bool(await conn.fetchval(SQL_INSERIR, user_id, pesquisa, r[0], nota, comentario))


async def resultados(conn) -> dict:
    cfg = await config(conn)
    r = _rodada(cfg)
    if r is None:
        return {"rodada": None, "respostas": [], "pendentes": [], "medias": {}}
    rodada, _, _, isentos = r
    respostas = [dict(x) for x in await conn.fetch(SQL_RESPOSTAS, rodada)]
    feitas = {(x["user_id"], x["pesquisa"]) for x in respostas}
    pendentes = []
    for p in await conn.fetch(SQL_PUBLICO):
        if p["user_id"].lower() in isentos:
            continue
        faltam = [q for q in PESQUISAS
                  if (p["user_id"], q) not in feitas and (q == "hsos" or p["tem_guardi"])]
        if faltam:
            pendentes.append({"nome": p["nome"], "faltam": faltam})
    medias = {}
    for q in PESQUISAS:
        notas = [x["nota"] for x in respostas if x["pesquisa"] == q]
        medias[q] = {"media": round(sum(notas) / len(notas), 1) if notas else None, "n": len(notas)}
    return {"rodada": rodada, "respostas": respostas, "pendentes": pendentes, "medias": medias}
