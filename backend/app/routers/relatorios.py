"""Relatórios que o agente gera — hoje só o de vendedores do HSGrowth.

O Erick vinha rodando `~/projetos/relatorios-hsgrowth/vendedores.py` na mão e
mandando a planilha por WhatsApp. Aqui ela vira duas coisas: um endpoint para a
tela e uma ferramenta MCP para o `atlas`, que é quem responde por funil.

⚠️ **A régua de negócio NÃO mora aqui.** `app/relatorios/vendedores.py` é cópia
fiel do script do Erick; este arquivo só resolve conexão, armazenamento e
permissão. Mudança de régua acontece lá primeiro — ver o cabeçalho de lá.

⚠️ **O arquivo vai para o bucket PRIVADO**, no mesmo caminho de PDF e DOCX:
`generated-documents/<usuário>/<id>.xlsx`, com registro em
`generated_documents`. A planilha traz card a card com nome de cliente, valor e
link; não é coisa para URL que qualquer um abre.
"""

import json
import logging
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel

from app.config import settings
from app.database import sessao
from app.dependencies import Usuario, usuario_atual
from app.integracoes import exige_segredo
from app.relatorios import compradores
from app.relatorios import inadimplencia as inad
from app.relatorios import financeiro_operacional as fin_op
from app.sistemas import datacore
from app.relatorios import vendedores as gerador
from app.routers.integracoes import _url_do_banco
from app import armazenamento as arm
from app import pagina_em_blocos

logger = logging.getLogger(__name__)
router = APIRouter(tags=["relatorios"])

_MIN_DIAS, _MAX_DIAS = 1, 365


class RelatorioOut(BaseModel):
    documento_id: str
    nome: str
    dias: int
    vendedores: int
    cards_parados: int
    tamanho_bytes: int


async def _dsn_do_conector(conn, chave: str, nome: str) -> str:
    """Conexão de leitura tirada do conector cadastrado em `integrations`."""
    linha = await conn.fetchrow(
        "SELECT * FROM public.integrations WHERE key_name = $1 LIMIT 1", chave)
    if linha is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            f"O conector do {nome} não está cadastrado em Conectores.",
        )
    cred = linha["credentials"]
    return _url_do_banco(linha, json.loads(cred) if isinstance(cred, str) else cred, True)


async def _dsn_hsgrowth(conn) -> str:
    """Conexão de leitura do HSGrowth, tirada do conector cadastrado.

    ⚠️ **Não é variável de ambiente, de propósito.** A credencial já está em
    `integrations`, mantida pela tela de Conectores — duplicá-la no `.env` criaria
    dois lugares para trocar a senha e um deles ficaria para trás.
    """
    linha = await conn.fetchrow(
        "SELECT * FROM public.integrations WHERE key_name = 'HSGROWTH_DB' LIMIT 1"
    )
    if linha is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "O conector do HSGrowth não está cadastrado em Conectores.",
        )
    cred = linha["credentials"]
    return _url_do_banco(linha, json.loads(cred) if isinstance(cred, str) else cred, True)


async def _gerar_e_guardar(dono_id: str, dias: int, agente: str | None) -> RelatorioOut:
    """Roda o relatório e grava como documento do `dono_id`."""
    if not _MIN_DIAS <= dias <= _MAX_DIAS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"`dias` precisa estar entre {_MIN_DIAS} e {_MAX_DIAS}.",
        )

    async with sessao(role="service_role") as conn:
        dsn = await _dsn_hsgrowth(conn)

    try:
        # ⚠️ Roda numa thread: `gerar` usa psycopg síncrono e openpyxl, e segurar
        # o loop por dezenas de segundos travaria todo mundo — inclusive a espera
        # da resposta de quem estiver conversando com outro agente.
        import anyio
        dados, nome, resumo = await anyio.to_thread.run_sync(gerador.gerar, dsn, dias)
    except Exception as e:  # noqa: BLE001
        logger.warning("Relatório de vendedores falhou: %s", e)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, f"Não consegui montar a planilha: {e}"
        )

    doc_id = str(uuid4())
    caminho = f"{dono_id}/{doc_id}.xlsx"
    k = arm.chave("generated-documents", caminho)
    await arm.gravar(k, dados,
                     "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    try:
        async with sessao(role="service_role") as conn:
            await conn.execute(
                """
                INSERT INTO public.generated_documents
                    (id, user_id, agent_id, title, doc_type, storage_path, size_bytes)
                VALUES ($1::uuid, $2::uuid, $3, $4, 'xlsx', $5, $6)
                """,
                doc_id, dono_id, agente,
                f"Vendedores — últimos {dias} dias ({resumo['data']})",
                caminho, len(dados),
            )
    except Exception:
        # Arquivo órfão no R2 não aparece em lugar nenhum e ocupa espaço para
        # sempre — mesma decisão do `gerar_documento`.
        await arm.apagar(k)
        raise

    logger.info("Relatório de vendedores (%dd) gerado para %s por %s — %d bytes",
                dias, dono_id, agente or "tela", len(dados))
    return RelatorioOut(documento_id=doc_id, nome=nome, dias=dias,
                        vendedores=resumo["vendedores"],
                        cards_parados=resumo["cards_parados"],
                        tamanho_bytes=len(dados))


@router.post("/relatorios/vendedores", response_model=RelatorioOut,
             status_code=status.HTTP_201_CREATED)
async def vendedores(
    dias: int = Query(default=gerador.DIAS_PADRAO, description="Janela em dias."),
    usuario: Usuario = Depends(usuario_atual),
):
    """Gera a planilha de vendedores e guarda como documento meu."""
    return await _gerar_e_guardar(usuario.id, dias, None)


# ─────────────────────────────────────────────────────────────────────────────
# A mesma coisa, para o agente
# ─────────────────────────────────────────────────────────────────────────────

_FERRAMENTAS = [{
    "name": "publicar_pagina",
    "description": (
        "Publica uma página (textos, tabelas, indicadores e gráficos) e devolve um LINK que qualquer pessoa abre, sem "
        "login. Use quando pedirem um relatório para MANDAR a alguém — vendedor, "
        "SDR, time de serviços — que não usa o HS.OS. NÃO escreva o arquivo no "
        "seu workspace: o caminho do seu disco não é alcançável por ninguém."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "titulo": {"type": "string", "description": "Nome da página, curto."},
            "blocos": {"type": "array", "items": {"type": "object"},
                       "description": pagina_em_blocos.DESCRICAO},
            "html": {"type": "string",
                     "description": "Só se os blocos não derem conta. HTML completo, "
                                    "servido como está. Página longa em HTML estoura o "
                                    "seu limite de saída e se perde: prefira `blocos`."},
            "solicitante": {"type": "string",
                            "description": "Id de quem pediu: o `hsos-<id>` da sua "
                                           "chave de sessão, sem o prefixo."},
            "dias_de_validade": {"type": "integer",
                                 "description": "Depois disso o link diz 'expirado'. "
                                                "Sem isso ele vale para sempre, e "
                                                "qualquer pessoa que o receba abre. "
                                                "USE SEMPRE que a página tiver nome de "
                                                "cliente, nome de contato, valor de "
                                                "negócio ou carteira de uma pessoa — 7 "
                                                "dias serve. Só omita para página sem "
                                                "dado nominal."},
        },
        "required": ["titulo", "solicitante"],
    },
}, {
    "name": "relatorio_vendedores",
    "description": (
        "Gera a planilha de vendedores do HSGrowth (esforço, cards travados e "
        "negócios ganhos) e a guarda em Documentos, no nome de quem pediu. "
        "Devolve o nome do arquivo e os números do resumo. É a MESMA régua que o "
        "Erick usa — não recalcule nada por conta própria."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "dias": {"type": "integer",
                     "description": "Janela em dias. O padrão é 30, que é o que se usa."},
            "solicitante": {"type": "string",
                            "description": "Id da pessoa que pediu, o `hsos-<id>` da sua "
                                           "chave de sessão sem o prefixo. Obrigatório: "
                                           "sem ele a ferramenta recusa."},
        },
        "required": ["solicitante"],
    },
}]


_FERRAMENTAS.append({
    "name": "compradores_produto",
    "description": (
        "Lista TODAS as empresas que compraram um produto num período, com "
        "unidades e valor, e guarda a planilha em Documentos, no nome de quem "
        "pediu. Devolve o total (empresas, unidades, valor), o top 10 e as "
        "devoluções abatidas. USE SEMPRE que pedirem lista de compradores, "
        "ranking de clientes de um produto ou 'todas as empresas que compraram': "
        "NÃO escreva a lista você mesmo — lista longa passa do seu limite de "
        "resposta e o turno inteiro se perde. A régua é a do DataCoreHS "
        "(gold.fato_vendas, a mesma da skill faturamento: só venda, item exato, "
        "devolução abatida só quando a origem está no fato); não recalcule. "
        "A planilha vai para Documentos; não há link público."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "produto": {"type": "string",
                        "description": "Descrição EXATA do item na nota, ex.: "
                                       "'BAFÔMETRO PHOEBUS'. Não é busca por "
                                       "trecho: confira o nome antes se tiver dúvida."},
            "inicio": {"type": "string", "description": "Data inicial, AAAA-MM-DD."},
            "fim": {"type": "string",
                    "description": "Data final, AAAA-MM-DD. Sem ela, vai até hoje."},
            "abater_devolucoes": {"type": "boolean",
                                  "description": "Padrão: sim."},
            "agrupar": {"type": "string", "enum": list(compradores.MODOS),
                        "description": "raiz_cnpj (padrão) junta filiais. nome "
                                       "também junta raízes com o MESMO nome. "
                                       "Grupo econômico com nomes diferentes "
                                       "(Rumo Malha Sul × Malha Paulista) não é "
                                       "juntado: se pedirem, diga quais somou."},
            "solicitante": {"type": "string",
                            "description": "Id de quem pediu: o `hsos-<id>` da sua "
                                           "chave de sessão, sem o prefixo."},
        },
        "required": ["produto", "inicio", "solicitante"],
    },
})


_FERRAMENTAS.append({
    "name": "inadimplencia",
    "description": (
        "Inadimplência e recebíveis vencidos, com os números do DataCoreHS (a mesma "
        "régua da tela Inadimplência: até 30 dias é atraso, depois inadimplência; "
        "faixas; status de cobrança). USE SEMPRE que perguntarem de inadimplência, "
        "inadimplentes, atraso de clientes ou cobrança — NÃO calcule do banco "
        "(tiny.contas_receber não tem a régua) e não recalcule o que voltar. "
        "modo=resumo: totais, faixas, cobrança e a taxa mensal. modo=lista: todas as "
        "empresas numa planilha em Documentos; você recebe totais e as 10 maiores — "
        "não escreva a lista você mesmo. A planilha vai para Documentos; não há link público. "
        "modo=fila: \"quem eu cobro hoje?\" — a fila de cobrança do dia, com o motivo e o contato. "
        "modo=pagos_no_banco: o que já entrou no banco e falta baixar no Tiny (títulos). "
        "modo=lancar_no_tiny: o que saiu do banco e falta lançar no Tiny, com onde lançar. "
        "Esses três são as listas da tela do Financeiro: repita o texto, não recalcule."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "modo": {"type": "string",
                     "enum": ["resumo", "lista", "fila", "pagos_no_banco", "lancar_no_tiny"]},
            "faixa": {"type": "string", "enum": ["atraso", "31_60", "61_90", "90_mais"],
                      "description": "Só uma faixa de atraso. Sem ela, todas."},
            "status": {"type": "array", "items": {"type": "string"},
                       "description": "Status de cobrança: sem_contato, em_contato, respondeu, "
                                      "promessa, quebrada, negociacao, contestado, juridico, perda."},
            "busca": {"type": "string", "description": "Nome ou CNPJ do cliente (só no modo lista). Cada CNPJ (filial) é uma empresa; a raiz de 8 dígitos traz o grupo inteiro."},
            "incluir_atraso": {"type": "boolean",
                               "description": "Lista também quem está só em atraso (1 a 30 dias). "
                                              "Padrão: não, só inadimplentes."},
            "solicitante": {"type": "string",
                            "description": "Id de quem pediu: o `hsos-<id>` da sua chave de sessão, "
                                           "sem o prefixo."},
        },
        "required": ["modo", "solicitante"],
    },
})


def _filtros_de_inadimplencia(args: dict) -> list[tuple[str, str]]:
    """Os filtros como a API do DataCore aceita (`status` repetido)."""
    p: list[tuple[str, str]] = []
    if args.get("faixa"):
        p.append(("faixa", str(args["faixa"])))
    for st in args.get("status") or []:
        p.append(("status", str(st)))
    return p


# modo → (rota, parâmetros, texto). As listas da tela do Financeiro no DataCore
# (spec 2026-12-17-midas-open-finance): a rota, não o gold, para o número bater.
_MODOS_OPERACIONAIS = {
    "fila": ("/inadimplencia/fila-do-dia", None, fin_op.texto_da_fila),
    "pagos_no_banco": ("/inadimplencia/pagos-no-banco", None, fin_op.texto_pagos_no_banco),
    "lancar_no_tiny": ("/contas_pagar/lancar-no-tiny",
                       [("prioridade", "alta"), ("prioridade", "media")], fin_op.texto_lancar_no_tiny),
}


async def _inadimplencia(dono_id: str, args: dict) -> str:
    modo = args.get("modo") or "resumo"
    if modo in _MODOS_OPERACIONAIS:
        caminho, params, texto = _MODOS_OPERACIONAIS[modo]
        return texto(await datacore.chamar_como_financeiro("GET", caminho, params=params, dono=dono_id))
    filtros = _filtros_de_inadimplencia(args)
    if (args.get("modo") or "resumo") == "resumo":
        r = await datacore.chamar_como_financeiro("GET", "/inadimplencia/resumo", params=filtros, dono=dono_id)
        ind = await datacore.chamar_como_financeiro("GET", "/inadimplencia/indicadores", dono=dono_id)
        return inad.texto_do_resumo(r, ind)

    extra = list(filtros)
    if args.get("busca"):
        extra.append(("busca", str(args["busca"])[:120]))
    if args.get("incluir_atraso"):
        extra.append(("incluir_atraso", "true"))

    async def pagina(offset: int) -> dict:
        return await datacore.chamar_como_financeiro(
            "GET", "/inadimplencia/empresas",
            params=extra + [("limite", str(inad.PAGINA)), ("offset", str(offset))], dono=dono_id)

    empresas = await inad.todas_as_empresas(pagina)
    if not empresas:
        return "Nenhuma empresa com esses filtros no DataCoreHS.\n\n" + inad.RODAPE

    import anyio
    dados = await anyio.to_thread.run_sync(inad.planilha, empresas)
    hoje = datetime.now(timezone.utc)
    titulo = f"Inadimplência — {hoje:%d/%m/%Y}"
    doc_id = str(uuid4())
    caminho = f"{dono_id}/{doc_id}.xlsx"
    k = arm.chave("generated-documents", caminho)
    await arm.gravar(k, dados, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    try:
        async with sessao(role="service_role") as conn:
            await conn.execute(
                """INSERT INTO public.generated_documents
                       (id, user_id, agent_id, title, doc_type, storage_path, size_bytes)
                   VALUES ($1::uuid, $2::uuid, $3, $4, 'xlsx', $5, $6)""",
                doc_id, dono_id, datacore.AGENTE_FINANCEIRO, titulo, caminho, len(dados))
    except Exception:
        await arm.apagar(k)
        raise

    texto = inad.texto_da_lista(empresas, f"{titulo}.xlsx")
    return texto


def _data(valor, campo: str):
    try:
        return datetime.strptime(str(valor).strip(), "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            f"`{campo}` precisa ser AAAA-MM-DD (veio {valor!r}).")


async def _compradores_e_guardar(dono_id: str, args: dict, agente: str | None) -> str:
    """Roda o relatório de compradores, guarda em Documentos e devolve o resumo."""
    produto = str(args.get("produto") or "").strip()
    if not produto:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Falta o `produto`.")
    inicio = _data(args.get("inicio"), "inicio")
    fim = _data(args["fim"], "fim") if args.get("fim") else datetime.now().date()
    if fim < inicio:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "`fim` antes de `inicio`.")
    modo = args.get("agrupar") or "raiz_cnpj"
    if modo not in compradores.MODOS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            f"`agrupar` é um de: {', '.join(compradores.MODOS)}.")
    abater = args.get("abater_devolucoes", True) is not False

    async with sessao(role="service_role") as conn:
        dsn = await _dsn_do_conector(conn, "DATACOREHS_DB", "DataCoreHS")

    import anyio
    try:
        dados, nome, r = await anyio.to_thread.run_sync(
            compradores.gerar, dsn, produto, inicio, fim, abater, modo)
    except Exception as e:  # noqa: BLE001
        logger.warning("Relatório de compradores falhou: %s", e)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY,
                            f"Não consegui montar a planilha: {e}")

    if not r["empresas"]:
        return (f"Nenhuma venda de **{produto}** entre {inicio:%d/%m/%Y} e "
                f"{fim:%d/%m/%Y}. Confira se a descrição do item está exata — "
                "a busca não é por trecho.")

    doc_id = str(uuid4())
    caminho = f"{dono_id}/{doc_id}.xlsx"
    k = arm.chave("generated-documents", caminho)
    await arm.gravar(k, dados,
                     "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    try:
        async with sessao(role="service_role") as conn:
            await conn.execute(
                """
                INSERT INTO public.generated_documents
                    (id, user_id, agent_id, title, doc_type, storage_path, size_bytes)
                VALUES ($1::uuid, $2::uuid, $3, $4, 'xlsx', $5, $6)
                """,
                doc_id, dono_id, agente,
                f"Compradores de {produto} — {inicio:%d/%m/%Y} a {fim:%d/%m/%Y}",
                caminho, len(dados),
            )
    except Exception:
        await arm.apagar(k)
        raise

    def brl(v):
        return f"R$ {v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")

    top = "\n".join(f"{i}. {n} — {u} un · {brl(v)}"
                     for i, (n, u, v) in enumerate(r["top"], 1))
    abat = (f"Devoluções abatidas: {', '.join(r['abatidas'])} ({r['devolvidas']} un)."
            if r["abatidas"] else "Nenhuma devolução abatida no período.")
    logger.info("Compradores de %s (%s a %s) gerado para %s — %d empresas",
                produto, inicio, fim, dono_id, r["empresas"])
    return (f"Planilha **{nome}** guardada em **Documentos** (não há link público).\n\n"
            f"**{r['empresas']} empresas · {r['liquidas']} unidades líquidas · "
            f"{brl(r['valor_liquido'])}** ({inicio:%d/%m/%Y} a {fim:%d/%m/%Y}; "
            f"{r['brutas']} vendidas).\n{abat}\n\nTop 10:\n{top}\n\n"
            "A lista completa, o ano a ano e as devoluções (com o motivo de cada "
            "decisão) estão na planilha. Não reescreva a lista na resposta.")


def _resposta(ident, resultado=None, erro=None):
    corpo = {"jsonrpc": "2.0", "id": ident}
    corpo["error"] = erro if erro else None
    if erro is None:
        corpo["result"] = resultado
        del corpo["error"]
    return corpo


def _uuid_ou_none(texto: str | None) -> str | None:
    """O `solicitante` como uuid, ou None se ele não for um.

    ⚠️ Sessão que não nasceu de uma pessoa (cron, `sessions_send`, conferência
    aberta à mão) manda outra coisa, e até 01/10/2026 isso ia direto para o
    `$1::uuid` — o cast estourava como 500. Ver `tests/test_solicitante.py`.
    """
    pedido = (texto or "").strip()
    if pedido.startswith("hsos-"):
        pedido = pedido[len("hsos-"):]
    try:
        return str(UUID(pedido))
    except ValueError:
        return None


# ⚠️ PK-03 (24/11/2026): sem `solicitante` válido a ferramenta RECUSA — não cai
# mais no administrador mais antigo. Três das quatro ferramentas daqui gravam
# arquivo com dado financeiro nos Documentos do dono; no DN.OS esse mesmo
# desenho mandou o painel de uma pessoa para a conta de outra. A recusa ensina
# o agente a achar o id, e todo turno vindo do HS.OS tem a chave com ele.
_SEM_SOLICITANTE = (
    "Faltou o `solicitante`: o id da pessoa que pediu, que é o que vem depois de "
    "`hsos-` na sua chave de sessão (`agent:<você>:hsos-<id>`). Chame de novo com "
    "ele. Sem uma pessoa pedindo (cron, teste), não publique nem gere arquivo — "
    "o resultado iria parar na conta de alguém que não pediu."
)


async def _dono_do_pedido(conn, solicitante: str | None) -> str | None:
    """A pessoa que pediu, se o id existir em `profiles`; senão `None`.

    Até 24/11/2026 caía no administrador mais antigo — ver `_SEM_SOLICITANTE`.
    A wiki (`mcp_wiki._dono`) mantém o recuo de propósito: é o caminho dos
    briefings, e o documento vai para a base que todos leem.
    """
    pedido = _uuid_ou_none(solicitante)
    if not pedido:
        return None
    return await conn.fetchval(
        "SELECT id::text FROM public.profiles WHERE id = $1::uuid", pedido)


async def _publicar_pagina(ident, args: dict):
    """Publica o HTML e devolve o link público.

    ⚠️ **Isto existe porque o agente não tinha como entregar arquivo.** Em
    20/08/2026 o CEO pediu três vezes um relatório para mandar aos vendedores, e
    recebeu três vezes um caminho do disco da VPS do gateway
    (`MEDIA:/root/.openclaw/workspace-atlas/…`), com o agente afirmando que havia
    anexado. Ninguém alcança aquele caminho, e a tela não renderiza `MEDIA:`.

    O destino certo já existia: `artifacts_published` + a rota pública
    `/artifact/:id`. Os vendedores **não são usuários do HS.OS** — só três
    pessoas têm login — então salvar em Documentos não os alcançaria.

    ⚠️ **O link é público para quem o tiver.** O id é um UUID que não se
    adivinha, mas não há senha: quem receber, abre. Para relatório com nome de
    cliente e valor, use `dias_de_validade`.
    """
    titulo = str(args.get("titulo") or "").strip()
    html = str(args.get("html") or "").strip()
    if args.get("blocos"):
        try:
            html = pagina_em_blocos.montar(args["blocos"])
        except pagina_em_blocos.BlocosInvalidos as e:
            return _resposta(ident, {"content": [{"type": "text",
                "text": f"Não publiquei. {e}"}], "isError": True})
    if not titulo or not html:
        return _resposta(ident, {"content": [{"type": "text",
            "text": "Preciso de `titulo` e `blocos` para publicar."}], "isError": True})

    dias = args.get("dias_de_validade")
    expira = None
    if isinstance(dias, int) and dias > 0:
        expira = datetime.now(timezone.utc) + timedelta(days=dias)

    async with sessao(role="service_role") as conn:
        dono = await _dono_do_pedido(conn, args.get("solicitante"))
        if not dono:
            return _resposta(ident, {"content": [{"type": "text",
                "text": _SEM_SOLICITANTE}],
                "isError": True})

        # Mesmo HTML já publicado por essa pessoa devolve o link que existe. É a
        # regra que o `POST /artefatos/publicados` já usa: republicar duas vezes
        # deixaria dois links vivos para a mesma coisa, e o primeiro — que já
        # pode ter sido enviado — viraria órfão em silêncio.
        linha = await conn.fetchrow(
            "SELECT id::text AS id FROM public.artifacts_published "
            " WHERE created_by = $1::uuid AND html_content = $2 "
            " ORDER BY created_at DESC LIMIT 1", dono, html)
        reaproveitado = linha is not None
        if not linha:
            linha = await conn.fetchrow(
                """
                INSERT INTO public.artifacts_published
                    (title, html_content, created_by, is_public, expires_at)
                VALUES ($1, $2, $3::uuid, true, $4)
                RETURNING id::text AS id
                """, titulo, html, dono, expira)

    base = (settings.FRONTEND_URL or "").split(",")[0].strip().rstrip("/")
    url = f"{base}/artifact/{linha['id']}"
    logger.info("Página publicada %s (%s) para %s%s",
                linha["id"], titulo, dono, " [reaproveitada]" if reaproveitado else "")

    validade = (f"\n\nO link expira em {dias} dia(s)." if expira else
                "\n\nO link não expira. Quem tiver o endereço abre — não mande "
                "para fora de quem deve ver.")
    return _resposta(ident, {"content": [{"type": "text",
        "text": f"**{titulo}** publicado.\n\n{url}\n\n"
                f"Qualquer pessoa abre esse link, sem login.{validade}"}]})


@router.post("/mcp/relatorios")
async def mcp_relatorios(
    request: Request,
    corpo: dict = Body(...),
    _: None = Depends(exige_segredo("GUARDRAILS_API_TOKEN")),
):
    """Servidor MCP dos relatórios: vendedores (atlas), compradores e inadimplência (midas) e
    página publicada.

    ⚠️ **Quem enxerga cada ferramenta é decidido no gateway.** O corte é feito na configuração do
    gateway (`tools.deny` por agente), não aqui — é onde os outros conectores já
    são cortados, e ter duas travas em lugares diferentes acaba com uma delas
    desatualizada.
    """
    metodo = corpo.get("method")
    ident = corpo.get("id")

    if metodo == "initialize":
        return _resposta(ident, {
            "protocolVersion": "2024-11-05",
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "hsos-relatorios", "version": "1.0.0"},
        })
    if metodo == "tools/list":
        return _resposta(ident, {"tools": _FERRAMENTAS})
    if metodo != "tools/call":
        return _resposta(ident, erro={"code": -32601, "message": f"método {metodo}"})

    args = (corpo.get("params") or {}).get("arguments") or {}
    nome = (corpo.get("params") or {}).get("name")

    if nome == "publicar_pagina":
        return await _publicar_pagina(ident, args)

    if nome == "inadimplencia":
        async with sessao(role="service_role") as conn:
            dono = await _dono_do_pedido(conn, args.get("solicitante"))
        if not dono:
            return _resposta(ident, {"content": [{"type": "text",
                "text": _SEM_SOLICITANTE}], "isError": True})
        try:
            texto = await _inadimplencia(dono, args)
        except datacore.ErroSistema as e:
            return _resposta(ident, {"content": [{"type": "text",
                "text": f"Não consegui ler a inadimplência: {e}. Não estime por conta própria."}],
                "isError": True})
        return _resposta(ident, {"content": [{"type": "text", "text": texto}]})

    if nome == "compradores_produto":
        async with sessao(role="service_role") as conn:
            dono = await _dono_do_pedido(conn, args.get("solicitante"))
        if not dono:
            return _resposta(ident, {"content": [{"type": "text",
                "text": _SEM_SOLICITANTE}],
                "isError": True})
        try:
            texto = await _compradores_e_guardar(dono, args, datacore.AGENTE_FINANCEIRO)
        except HTTPException as e:
            return _resposta(ident, {"content": [{"type": "text",
                "text": f"Não consegui gerar: {e.detail}"}], "isError": True})
        return _resposta(ident, {"content": [{"type": "text", "text": texto}]})

    if nome != "relatorio_vendedores":
        return _resposta(ident, erro={"code": -32602, "message": "ferramenta desconhecida"})

    dias = int(args.get("dias") or gerador.DIAS_PADRAO)
    async with sessao(role="service_role") as conn:
        dono = await _dono_do_pedido(conn, args.get("solicitante"))
    if not dono:
        return _resposta(ident, {"content": [{"type": "text",
            "text": _SEM_SOLICITANTE}],
            "isError": True})

    try:
        r = await _gerar_e_guardar(dono, dias, "atlas")
    except HTTPException as e:
        return _resposta(ident, {"content": [{"type": "text",
            "text": f"Não consegui gerar: {e.detail}"}], "isError": True})

    texto = (f"Planilha **{r.nome}** pronta e guardada em Documentos.\n\n"
             f"- {r.vendedores} vendedores na janela de {r.dias} dias\n"
             f"- {r.cards_parados} cards parados no total\n"
             f"- {r.tamanho_bytes // 1024} KB\n\n"
             "Ela está em **Documentos**, no HS.OS — não é link público.")
    return _resposta(ident, {"content": [{"type": "text", "text": texto}]})
