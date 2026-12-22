"""Página publicada a partir de blocos de dado (PK-25, #2816).

O agente manda a lista de blocos; aqui ela é conferida e vira o conteúdo da
página. Quem desenha é a `PublicArtifactPage`, com os mesmos componentes do
chat (`graficos.ts`, `blocos.ts`), então nada do que o agente escreve executa no
navegador de quem abre o link.

⚠️ A conferência é antes de publicar porque a página costuma ser enviada para
fora na hora: bloco torto seria um buraco que o agente não vê.
"""
from __future__ import annotations

import json

MAX_BLOCOS = 60
MAX_TAMANHO = 400_000

# tipo → campo sem o qual não há o que desenhar.
CAMPOS = {
    "texto": "texto", "tabela": "linhas",
    "kpis": "itens", "comparacao": "itens", "progresso": "itens",
    "linha-do-tempo": "eventos", "agenda": "eventos", "callout": "texto",
    "barra": "dados", "barra-horizontal": "dados", "empilhada": "dados", "linha": "dados",
    "area": "dados", "pizza": "dados", "rosca": "dados", "treemap": "dados", "dispersao": "dados",
    "funil": "etapas", "gauge": "valor", "radar": "series", "heatmap": "valores",
    "sankey": "links", "organograma": "raiz",
}

DESCRICAO = (
    "A página, em ordem, como lista de blocos de DADO. O HS.OS desenha no padrão visual da H&S; "
    "não escreva HTML nem cor. Cada bloco tem `tipo` e, se quiser, `titulo`:\n"
    "- texto {texto: markdown}\n"
    "- tabela {colunas: [..], linhas: [[..]]}\n"
    "- kpis {itens: [{rotulo, valor, prefixo?, sufixo?, variacao?, nota?}]}\n"
    "- barra | barra-horizontal | empilhada | linha | area | pizza | rosca "
    "{dados: [{nome, valor}], prefixo?, sufixo?, leitura?}\n"
    "- funil {etapas: [{nome, valor}]} · gauge {valor, max?, meta?}\n"
    "- comparacao {a, b, itens: [{metrica, a, b}]} · progresso {itens: [{nome, concluido}]}\n"
    "- linha-do-tempo {eventos: [{data, titulo, descricao?, estado?}]} · "
    "callout {nivel: info|sucesso|alerta|erro, texto}\n"
    "Também valem agenda, radar, treemap, heatmap, sankey, dispersao e organograma, no mesmo "
    "formato do bloco ```chart do chat."
)


class BlocosInvalidos(ValueError):
    """O texto é para o agente ler e corrigir."""


def montar(blocos) -> str:
    if isinstance(blocos, str):
        try:
            blocos = json.loads(blocos)
        except ValueError:
            blocos = None
    if not isinstance(blocos, list) or not blocos:
        raise BlocosInvalidos("`blocos` precisa ser uma lista com pelo menos um bloco.")
    if len(blocos) > MAX_BLOCOS:
        raise BlocosInvalidos(f"São {len(blocos)} blocos; o máximo é {MAX_BLOCOS}.")
    for n, b in enumerate(blocos, 1):
        _conferir(n, b)
    conteudo = json.dumps({"hsos_pagina": 1, "blocos": blocos}, ensure_ascii=False)
    if len(conteudo) > MAX_TAMANHO:
        raise BlocosInvalidos("A página ficou grande demais. Resuma ou divida em duas.")
    return conteudo


def _conferir(n: int, b) -> None:
    if not isinstance(b, dict):
        raise BlocosInvalidos(f"O bloco {n} não é um objeto com `tipo`.")
    tipo = b.get("tipo")
    campo = CAMPOS.get(tipo) if isinstance(tipo, str) else None
    if campo is None:
        raise BlocosInvalidos(f"O bloco {n} tem tipo {tipo!r}, que não existe. "
                              f"Use um destes: {', '.join(CAMPOS)}.")
    if b.get(campo) in (None, "", [], {}):
        raise BlocosInvalidos(f"O bloco {n} ({tipo}) está sem `{campo}`.")
    if tipo == "tabela":
        colunas, linhas = b.get("colunas"), b["linhas"]
        if not isinstance(colunas, list) or not colunas or not isinstance(linhas, list):
            raise BlocosInvalidos(f"O bloco {n} (tabela) precisa de `colunas` e `linhas` em lista.")
        for i, linha in enumerate(linhas, 1):
            if not isinstance(linha, list) or len(linha) != len(colunas):
                raise BlocosInvalidos(f"No bloco {n} (tabela), a linha {i} não tem "
                                      f"{len(colunas)} valores, um por coluna.")
