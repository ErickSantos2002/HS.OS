"""Os arquivos do Midas com o Open Finance (spec 2026-12-17-midas-open-finance).

O Midas dizia, no `IDENTITY.md`, que "saldo em conta, extrato bancário" não
chegavam a ele — e recusaria os dados que o DataCore passou a dar em dez/2026.
As mudanças são pares (antigo → novo) aplicados ao repo e, pelo script
`scripts/midas-open-finance.py`, aos arquivos VIVOS, que divergem do repo
(blocos gerados, o `TOOLS.md` fundido no fim do `AGENTS.md` desde a 2026.10.34).
O que se tranca: repo e pares batem; aplicar é idempotente; âncora sumida vira
pendência nomeada sem derrubar os outros pares.
"""
from app.agentes.midas import arquivos_do_midas
from app.agentes import midas_open_finance as mof


def test_pares_batem_com_o_repo():
    arq = arquivos_do_midas({})
    for nome, antigo, novo in mof.EDICOES:
        assert novo in arq[nome], (nome, novo[:60])
        if antigo not in novo:  # par de inserção mantém a âncora
            assert antigo not in arq[nome], (nome, antigo[:60])


def test_aplicar_e_idempotente():
    nome, antigo, novo = mof.EDICOES[0]
    texto = "antes\n" + antigo + "\ndepois"
    um, pend = mof.aplicar(texto, [(nome, antigo, novo)])
    assert novo in um and not pend
    dois, pend2 = mof.aplicar(um, [(nome, antigo, novo)])
    assert dois == um and not pend2


def test_ancora_ausente_vira_pendencia_sem_quebrar_os_outros():
    pares = [("AGENTS.md", "não existe aqui", "x"), ("AGENTS.md", "troca isto", "por aquilo")]
    texto, pend = mof.aplicar("começo troca isto fim", pares)
    assert texto == "começo por aquilo fim"
    assert len(pend) == 1 and "não existe aqui" in pend[0]


def test_ancora_repetida_nao_e_trocada_as_cegas():
    texto, pend = mof.aplicar("a X b X", [("AGENTS.md", "X", "Y")])
    assert texto == "a X b X" and pend and "2 vezes" in pend[0]


def test_midas_nao_recusa_mais_saldo():
    ident = arquivos_do_midas({})["IDENTITY.md"]
    assert "Saldo em conta, extrato bancário, maquininha:** não chegam a mim" not in ident
    assert "Saldo em conta não chega a mim" not in ident
    assert "Open Finance" in ident
    agents = arquivos_do_midas({})["AGENTS.md"]
    assert "Fora desta versão: saldo em conta e extrato" not in agents


def test_agents_aponta_as_skills_novas_e_os_modos():
    a = arquivos_do_midas({})["AGENTS.md"]
    for slug in ("caixa-pelo-banco", "banco-sem-tiny", "posicao-financeira"):
        assert f"`{slug}`" in a, slug
    for modo in ("fila", "lancar_no_tiny", "pagos_no_banco"):
        assert modo in a, modo
    t = arquivos_do_midas({})["TOOLS.md"]
    for tab in ("gold.semana_pelo_banco", "gold.banco_sem_tiny", "gold.divida_posicao"):
        assert tab in t, tab
    assert "toda madrugada" not in t


def test_agents_nao_recusa_extrato_nem_limita_o_resumo():
    """Revisão de 17/12: o IDENTITY dizia que o extrato chega e o AGENTS seguia
    com "não tenho … extrato bancário" e com o resumo diário preso a duas
    consultas — duas ordens contrárias à do turno das 8h."""
    arq = arquivos_do_midas({})
    a = arq["AGENTS.md"]
    assert "nem extrato bancário" not in a + arq["TOOLS.md"]
    assert "do dia\" (skill `contas-receber`) + \"Ritmo e projeção\"; nenhum número fora delas" not in a
    assert "siga a instrução do\n  turno" in a


def test_planejar_e_tudo_ou_nada():
    """Revisão de 17/12: gravar o IDENTITY ("o extrato chega") sem os ponteiros
    do AGENTS deixa o Midas sabendo do dado sem saber qual skill abrir."""
    vivos = {"AGENTS.md": "sem âncora nenhuma", "IDENTITY.md": mof.EDICOES[0][1]}
    novos, problemas = mof.planejar(vivos, teto=40_000)
    assert novos == {} and problemas


def test_planejar_recusa_acima_do_teto():
    _, antigo, _ = mof.EDICOES[0]
    novos, problemas = mof.planejar({"IDENTITY.md": antigo + "x" * 39_990}, teto=40_000,
                                    pares=[mof.EDICOES[0]])
    assert novos == {} and any("teto" in p for p in problemas)


def test_planejar_so_devolve_o_que_muda():
    _, antigo, novo = mof.EDICOES[0]
    novos, problemas = mof.planejar({"IDENTITY.md": novo}, teto=40_000, pares=[mof.EDICOES[0]])
    assert novos == {} and problemas == []
