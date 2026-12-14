"""Regras do Guardi no ChamadosHS — puras, sem rede nem banco.

Spec `docs/superpowers/specs/2026-12-14-guardi-chamadoshs-design.md` (card
#2795). O contrato foi combinado com a sessão do ChamadosHS em 14/12/2026:

- o token de agente lá é SEMPRE solicitante — só os chamados que o dono abriu;
- `POST /chamados` tem DOIS corpos: TI (título obrigatório, categoria opcional)
  e QUALIDADE (título opcional, gerado lá; categoria proibida, nem `null`);
- os mínimos de texto são os de lá: título 10, descrição 20.

O que valida aqui é o que lá seria recusado no clique, depois de a pessoa já
ter confirmado: recusar antes do cartão deixa o Guardi perguntar o que falta.
Testado em `tests/test_guardi_chamadoshs.py`.
"""
from __future__ import annotations

import re

SETORES = ("TI", "QUALIDADE")
PRIORIDADES = ("Baixa", "Média", "Alta", "Crítica")
STATUS = ("Aberto", "Em Andamento", "Aguardando", "Resolvido", "Fechado")
AVALIAVEIS = ("Resolvido", "Fechado")

MIN_TITULO, TETO_TITULO = 10, 200
MIN_DESCRICAO, TETO_DESCRICAO = 20, 4000
TETO_COMENTARIO = 4000
TETO_LINHA = 120
PAGINA = 30
TETO_TEXTO_CHAMADO = 1500   # descrição e solução no retorno de um chamado


def _sem_acento(t: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn").lower()


def _escolha(valor, opcoes: tuple[str, ...], campo: str) -> str:
    """Casa sem caixa nem acento ("media" → "Média", "em andamento" →
    "Em Andamento"); fora da lista, recusa nomeando as válidas."""
    alvo = _sem_acento(str(valor or "").strip())
    for o in opcoes:
        if _sem_acento(o) == alvo:
            return o
    raise ValueError(f"{campo} inválido(a): use {', '.join(opcoes)}")


def uma_linha(texto, teto: int = TETO_LINHA) -> str:
    """Texto do ChamadosHS no cartão: uma linha, com teto. Um título com quebra
    desenharia uma linha falsa no cartão que o dono confirma."""
    t = re.sub(r"\s+", " ", str(texto or "")).strip()
    return t if len(t) <= teto else t[: teto - 1].rstrip() + "…"


def chamado_id(v) -> int:
    """Um segmento do caminho: só inteiro positivo (`1/../x` escaparia de rota)."""
    if isinstance(v, bool):
        raise ValueError("id do chamado inválido: é o número do chamado")
    if isinstance(v, int):
        n = v
    elif isinstance(v, str) and v.strip().isdigit():
        n = int(v.strip())
    else:
        raise ValueError("id do chamado inválido: é o número do chamado (veja em chamadoshs_meus)")
    if n <= 0:
        raise ValueError("id do chamado inválido: é o número do chamado")
    return n


def setor(v) -> str:
    if v is None or str(v).strip() == "":
        raise ValueError("falta o setor: TI ou QUALIDADE — pergunte ao seu dono para quem é o chamado")
    return _escolha(v, SETORES, "setor")


def _texto(v, campo: str, minimo: int, teto: int) -> str:
    t = str(v or "").strip() if isinstance(v, str) else ""
    if len(t) < minimo:
        raise ValueError(f"{campo} curto demais: o ChamadosHS pede pelo menos {minimo} caracteres")
    if len(t) > teto:
        raise ValueError(f"{campo} longo demais: até {teto} caracteres")
    return t


def corpo_abrir(args: dict) -> dict:
    """O corpo do `POST /chamados`, montado por lista fixa: `solicitante_id`,
    `urgencia`, `status` e responsável nunca entram (lá são 400 para o assistente,
    e quem abre é sempre o dono, pelo token)."""
    s = setor(args.get("setor"))
    corpo: dict = {"setor_destino": s}
    titulo = args.get("titulo")
    if s == "TI" or (titulo is not None and str(titulo).strip()):
        corpo["titulo"] = _texto(titulo if titulo is not None else "", "título", MIN_TITULO, TETO_TITULO)
    corpo["descricao"] = _texto(args.get("descricao"), "descrição", MIN_DESCRICAO, TETO_DESCRICAO)
    cat = args.get("categoria_id")
    if cat is not None:
        if s != "TI":
            raise ValueError("categoria só existe para chamado da TI — a Qualidade não usa: abra sem categoria")
        if isinstance(cat, bool) or not (isinstance(cat, int) or (isinstance(cat, str) and cat.strip().isdigit())):
            raise ValueError("categoria_id inválida: use o id de chamadoshs_categorias")
        corpo["categoria_id"] = int(cat)
    if args.get("prioridade") not in (None, ""):
        corpo["prioridade"] = _escolha(args.get("prioridade"), PRIORIDADES, "prioridade")
    return corpo


def comentario(v) -> str:
    t = v.strip() if isinstance(v, str) else ""
    if not t:
        raise ValueError("comentário vazio")
    if len(t) > TETO_COMENTARIO:
        raise ValueError(f"comentário longo demais: até {TETO_COMENTARIO} caracteres")
    return t


def nota(v) -> int:
    if isinstance(v, int) and not isinstance(v, bool):
        n = v
    elif isinstance(v, str) and v.strip().isdigit():
        n = int(v.strip())
    else:
        raise ValueError("nota inválida: de 1 a 5")
    if not 1 <= n <= 5:
        raise ValueError("nota inválida: de 1 a 5")
    return n


# ── conferências sobre o chamado lido antes do cartão ────────────────────────

def conferir_nao_cancelado(c: dict) -> None:
    if c.get("cancelado"):
        raise ValueError(f"o chamado {c.get('protocolo') or c.get('id')} já está cancelado")


def conferir_avaliavel(c: dict) -> None:
    conferir_nao_cancelado(c)
    if c.get("status") not in AVALIAVEIS:
        raise ValueError(f"o chamado está \"{c.get('status')}\": só dá para avaliar quando estiver "
                         "resolvido ou fechado")


def rotulo(c: dict) -> str:
    """"CH-2026-0042 · Impressora do 2º andar", numa linha com teto."""
    return uma_linha(f"{c.get('protocolo') or ('chamado ' + str(c.get('id')))} · {c.get('titulo') or ''}")


def link(base: str, cid) -> str:
    return f"{str(base).rstrip('/')}/chamados/{int(cid)}"


# ── leitura ──────────────────────────────────────────────────────────────────

def params_da_lista(args: dict) -> tuple[list[tuple[str, str]], int]:
    """(query do `GET /chamados`, offset). O nosso `offset` vira o `skip` de lá;
    a página é fixa. Filtro de pessoa não existe: lá o agente só vê os do dono."""
    params: list[tuple[str, str]] = []
    if args.get("status") not in (None, ""):
        params.append(("status", _escolha(args["status"], STATUS, "status")))
    if args.get("setor") not in (None, ""):
        params.append(("setor_destino", setor(args["setor"])))
    off = args.get("offset", 0)
    if isinstance(off, bool) or not isinstance(off, (int, str)) or not str(off).strip().isdigit():
        raise ValueError("offset inválido: use o proximo_offset do retorno")
    off = int(off)
    params += [("skip", str(off)), ("limit", str(PAGINA))]
    return params, off


def _quando(iso) -> str:
    """ISO do ChamadosHS (já em Brasília, sem fuso) → "14/12/2026 09:05"."""
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})", str(iso or ""))
    return f"{m[3]}/{m[2]}/{m[1]} {m[4]}:{m[5]}" if m else ""


def texto_da_lista(lista, offset: int, base: str) -> str:
    itens = lista if isinstance(lista, list) else []
    if not itens:
        return "Nenhum chamado com esses filtros entre os que você abriu (cancelados e arquivados não entram)."
    linhas = []
    for c in itens:
        if not isinstance(c, dict):
            continue
        partes = [rotulo(c), str(c.get("status") or ""), str(c.get("setor_destino") or ""),
                  f"prioridade {c.get('prioridade')}" if c.get("prioridade") else "",
                  f"aberto em {_quando(c.get('data_abertura'))}" if c.get("data_abertura") else ""]
        linhas.append("- " + " · ".join(p for p in partes if p) + f" — id {c.get('id')} — {link(base, c.get('id'))}")
    if len(itens) >= PAGINA:
        linhas.append(f"proximo_offset: {offset + PAGINA}")
    return "\n".join(linhas)


def _corte(t, teto: int = TETO_TEXTO_CHAMADO) -> str:
    t = str(t or "").strip()
    return t if len(t) <= teto else t[:teto] + "…[cortado]"


def texto_do_chamado(c: dict, comentarios, base: str) -> str:
    linhas = [f"Chamado {rotulo(c)} — id {c.get('id')}",
              f"Status: {c.get('status')} · setor {c.get('setor_destino')} · prioridade {c.get('prioridade')}"
              + (" · CANCELADO" if c.get("cancelado") else ""),
              f"Aberto em {_quando(c.get('data_abertura'))}" if c.get("data_abertura") else "",
              f"Descrição: {_corte(c.get('descricao'))}"]
    if c.get("solucao"):
        linhas.append(f"Solução: {_corte(c.get('solucao'))}")
    if c.get("avaliacao"):
        linhas.append(f"Sua avaliação: {c.get('avaliacao')} de 5")
    coments = [x for x in (comentarios if isinstance(comentarios, list) else []) if isinstance(x, dict)]
    if coments:
        linhas.append("Comentários:")
        for x in coments:
            quem = "você" if x.get("usuario_id") == c.get("solicitante_id") else "atendimento"
            linhas.append(f"- {_quando(x.get('created_at'))} {quem}: {_corte(x.get('comentario'), 800)}")
    else:
        linhas.append("Sem comentários.")
    linhas.append(f"Abrir no ChamadosHS: {link(base, c.get('id'))}")
    return "\n".join(l for l in linhas if l)


def texto_das_categorias(lista) -> str:
    itens = [c for c in (lista if isinstance(lista, list) else []) if isinstance(c, dict)]
    if not itens:
        return "Nenhuma categoria ativa (a categoria é opcional: dá para abrir sem)."
    return "Categorias da TI (opcionais; a Qualidade não usa):\n" + "\n".join(
        f"- {c.get('id')}: {uma_linha(c.get('nome'), 80)}"
        + (f" — {uma_linha(c.get('descricao'), 120)}" if c.get("descricao") else "") for c in itens)
