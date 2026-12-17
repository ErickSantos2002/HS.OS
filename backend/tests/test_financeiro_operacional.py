"""Fila de cobrança, pagos no banco e lançar no Tiny — modos da ferramenta
`inadimplencia` (spec 2026-12-17-midas-open-finance).

O DataCore ganhou com o Open Finance três listas operacionais: quem cobrar
hoje, o que já entrou no banco e falta baixar no Tiny, e o que saiu do banco e
falta lançar no Tiny. São as listas da TELA do Financeiro, e o Midas as lê pelas
mesmas rotas — não pelo `gold` — porque o número que vai ao Leandro e à Lidisay
tem de bater com o que eles veem lá (a régua da rota é outra: desde 01/10, sem
dívida, tarifa nem IOF; e o "falta baixar" do gold é por movimento e só muda
com o dbt). O que se tranca:
- o texto é montado aqui, com os números da rota: o modelo não recalcula;
- banco parado vem ANTES da lista e a lista vazia nunca vira "nada a fazer";
- a descrição do extrato (texto livre do banco) não vai no texto.
"""
from datetime import date

from app.relatorios import financeiro_operacional as fo


def _saida(**kw):
    base = dict(transacao_id="t1", data=date(2026, 12, 1), dias_parado=16, valor=12345.6,
                banco="Itaú", contraparte="Logística Alfa", documento="11.222.333/0001-81",
                descricao="PIX ENVIADO XYZ", natureza="fornecedor",
                categoria_sugerida="6.8 Serviços Aduaneiros", categoria_sugerida_peso=100.0,
                prioridade="alta", titulo_provavel=None)
    base.update(kw)
    return base


def _lancar(**kw):
    base = dict(lancar=[_saida()],
                talvez_lancadas=[_saida(transacao_id="t2", contraparte="Beta",
                                        titulo_provavel={"id": 8703, "valor": 500.0,
                                                         "vencimento": "2026-12-05",
                                                         "fornecedor": "Beta"})],
                totais=[{"prioridade": "alta", "quantidade": 1, "valor": 12345.6},
                        {"prioridade": "media", "quantidade": 0, "valor": 0.0}],
                conciliacao_rodada_em="2026-12-17T09:00:00+00:00", bancos_parados=[])
    base.update(kw)
    return base


def _item_fila(**kw):
    base = dict(empresa="11222333000181", nome="Alfa", documento="11.222.333/0001-81",
                grupo="11222333", cnpjs_no_grupo=1, motivo="promessa_hoje",
                explicacao="Prometeu pagar hoje (17/12).", valor_vencido=1000.0,
                valor_inadimplente=0.0, titulos=2, maior_atraso=12, status="promessa",
                promessa_data="2026-12-17", ultimo_contato=None,
                fone="(81) 99999-0000", email="fin@alfa.com.br")
    base.update(kw)
    return base


def test_fila_diz_quantos_de_quantos_e_a_explicacao():
    r = {"dia": "2026-12-17", "total_candidatos": 148,
         "itens": [_item_fila(), _item_fila(empresa="x", nome="Beta",
                                             explicacao="Passou de 30 dias de atraso.",
                                             motivo="virou_inadimplente")]}
    t = fo.texto_da_fila(r)
    assert "2 de 148" in t
    assert "Prometeu pagar hoje (17/12)." in t and "Passou de 30 dias de atraso." in t
    assert "(81) 99999-0000" in t and "fin@alfa.com.br" in t
    assert t.endswith(fo.RODAPE_OPERACIONAL)


def test_fila_so_sem_contato_avisa_que_ninguem_registra():
    r = {"dia": "2026-12-17", "total_candidatos": 2,
         "itens": [_item_fila(motivo="sem_contato"), _item_fila(empresa="y", motivo="sem_contato")]}
    assert "ninguém está registrando contato" in fo.texto_da_fila(r)


def test_fila_vazia_diz_que_nao_ha_quem_cobrar():
    t = fo.texto_da_fila({"dia": "2026-12-17", "total_candidatos": 0, "itens": []})
    assert "ninguém na fila" in t.lower()


def test_lancar_lista_com_categoria_e_peso_e_sem_descricao():
    t = fo.texto_lancar_no_tiny(_lancar())
    assert "6.8 Serviços Aduaneiros (100%" in t
    assert "Logística Alfa" in t and "16 dias" in t
    assert "PIX ENVIADO XYZ" not in t
    assert "conferir a conta 8703" in t
    assert "alta: 1" in t


def test_lancar_sem_historico_diz_que_nao_ha_sugestao():
    t = fo.texto_lancar_no_tiny(_lancar(lancar=[_saida(categoria_sugerida=None,
                                                       categoria_sugerida_peso=None)]))
    assert "sem sugestão" in t


def test_banco_parado_vem_antes_e_lista_vazia_nao_e_limpa():
    r = _lancar(lancar=[], talvez_lancadas=[], totais=[],
                bancos_parados=[{"banco": "Itaú", "atualizado_em": "2026-12-07T13:00:00+00:00"}])
    t = fo.texto_lancar_no_tiny(r)
    assert t.startswith("⚠️") and "Itaú" in t and "07/12" in t
    assert "nada para lançar" not in t.lower()


def test_lista_vazia_sem_banco_parado_diz_nada_com_a_data():
    t = fo.texto_lancar_no_tiny(_lancar(lancar=[], talvez_lancadas=[], totais=[]))
    assert "nada para lançar" in t.lower() and "17/12" in t


def test_pagos_diz_de_quando_e_o_tiny_e_o_total_da_rota():
    r = {"titulos": [dict(id=1, cliente="Gama", documento=None, numero="123", historico=None,
                          nota=None, vencimento="2026-12-10", valor=900.0, pago_em="2026-12-11",
                          banco="Santander", descricao="TED RECEBIDA GAMA",
                          fora_da_baixa_automatica=None)],
         "quantidade": 7, "valor": 54321.0,
         "conciliacao": {"atualizada": True, "bancos_parados": []},
         "tiny_lido_em": "2026-12-17T12:30:00+00:00"}
    t = fo.texto_pagos_no_banco(r)
    assert "a lista reflete o Tiny de 17/12 09:30" in t  # hora de São Paulo
    assert "7 títulos" in t and "54.321,00" in t
    assert "Gama" in t and "TED RECEBIDA GAMA" not in t


def test_pagos_com_banco_parado_avisa_antes():
    r = {"titulos": [], "quantidade": 0, "valor": 0.0,
         "conciliacao": {"atualizada": False,
                         "bancos_parados": [{"banco": "Bradesco", "atualizado_em": None}]},
         "tiny_lido_em": None}
    t = fo.texto_pagos_no_banco(r)
    assert t.startswith("⚠️") and "Bradesco" in t and "nada para baixar" not in t.lower()


def test_lista_longa_mostra_as_maiores_e_conta_o_resto():
    muitas = [_saida(transacao_id=str(i), contraparte=f"F{i}", valor=float(i)) for i in range(1, 31)]
    t = fo.texto_lancar_no_tiny(_lancar(lancar=muitas, talvez_lancadas=[]))
    assert "F30" in t and "F1 " not in t and "e mais 10" in t


def test_ferramenta_tem_os_modos_novos():
    from app.routers import relatorios
    f = next(x for x in relatorios._FERRAMENTAS if x["name"] == "inadimplencia")
    assert f["inputSchema"]["properties"]["modo"]["enum"] == [
        "resumo", "lista", "fila", "pagos_no_banco", "lancar_no_tiny"]
    d = f["description"].lower()
    assert "quem eu cobro hoje" in d and "lançar no tiny" in d and "baixar" in d


def test_modo_novo_pede_a_rota_certa(monkeypatch):
    import asyncio
    from app.routers import relatorios
    from app.sistemas import datacore
    chamadas = []

    async def falso(metodo, caminho, params=None, dono=None, **_):
        chamadas.append((caminho, params))
        return {"dia": "2026-12-17", "itens": [], "total_candidatos": 0}

    monkeypatch.setattr(datacore, "chamar_como_financeiro", falso)
    asyncio.run(relatorios._inadimplencia("u1", {"modo": "fila"}))
    assert chamadas[0][0] == "/inadimplencia/fila-do-dia"
    chamadas.clear()

    async def falso_lancar(metodo, caminho, params=None, dono=None, **_):
        chamadas.append((caminho, params))
        return _lancar()

    monkeypatch.setattr(datacore, "chamar_como_financeiro", falso_lancar)
    asyncio.run(relatorios._inadimplencia("u1", {"modo": "lancar_no_tiny"}))
    assert chamadas[0][0] == "/contas_pagar/lancar-no-tiny"
    assert ("prioridade", "alta") in chamadas[0][1] and ("prioridade", "media") in chamadas[0][1]


def test_explicacao_sem_ponto_nao_cola_na_frase_seguinte():
    """A `explicacao` do DataCore vem sem ponto final ("…nunca foi contatada"),
    e o texto saía "nunca foi contatada Vencido R$ …" (medido em 17/12/2026)."""
    r = {"dia": "2026-12-17", "total_candidatos": 1,
         "itens": [_item_fila(explicacao="R$ 100 inadimplentes; nunca foi contatada")]}
    assert "nunca foi contatada. Vencido" in fo.texto_da_fila(r)
