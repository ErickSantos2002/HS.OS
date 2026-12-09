"""Canais no Plano de envio da Nina (spec 2026-12-09-nina-plano-de-envio).

A Nina cria canal e escreve em canal a pedido do Nicholson, que é
`colaborador`. Estes testes trancam o tamanho dessa porta: ela escreve só onde
ELE já escreve, nunca numa conversa direta (DM vai por recado, decisão do
Erick), e a rota da tela continua só do administrador.
"""
import asyncio
import inspect

from app import canais
from app.routers import channels

NICH = "u-nich"


def _linha(id, nome, tipo="private", so_alguns=False, escreve=True):
    return {"id": id, "name": nome, "type": tipo, "so_alguns_escrevem": so_alguns,
            "pode_escrever": escreve}


class Conn:
    def __init__(self, meus=(), todos=()):
        self.meus, self.todos = list(meus), list(todos)

    async def fetch(self, sql, *a):
        if sql == canais.SQL_CANAIS_DO_REMETENTE:
            assert a[0] == NICH
            return self.meus
        if sql == canais.SQL_NOMES_DE_CANAL:
            return [{"name": n} for n in self.todos]
        raise AssertionError(sql)


def _achar(conn, pedido):
    return asyncio.run(canais.canal_do_remetente(conn, NICH, pedido))


def test_canal_por_nome_sem_acento_e_por_id():
    conn = Conn(meus=[_linha("c1", "Comercial Serviços")])
    assert _achar(conn, "comercial servicos")[0]["id"] == "c1"
    assert _achar(conn, "c1")[0]["id"] == "c1"


def test_canal_dm_e_recusado():
    """Escrever como a Nina dentro da DM Nicholson ↔ Ellen é a "DM em nome
    dele" que o Erick trocou pelo recado pelo Guardi."""
    conn = Conn(meus=[_linha("d1", "Ellen", tipo="dm")])
    canal, erro = _achar(conn, "Ellen")
    assert canal is None and "conversa direta" in erro and "recado" in erro


def test_canal_de_que_ele_nao_e_membro_nao_casa():
    """A consulta só traz canal em que o Nicholson é membro; o resto não existe
    para o plano — a Nina não ganha um canal que ele mesmo não vê."""
    canal, erro = _achar(Conn(meus=[]), "Diretoria")
    assert canal is None and "Diretoria" in erro


def test_canal_so_alguns_sem_ser_escritor_recusa():
    """Canal de avisos: se ele só lê ali, a Nina também não escreve por ele."""
    conn = Conn(meus=[_linha("a1", "Avisos", so_alguns=True, escreve=False)])
    canal, erro = _achar(conn, "Avisos")
    assert canal is None and "não escreve" in erro


def test_canal_ambiguo_lista_candidatos():
    conn = Conn(meus=[_linha("c1", "Comercial"), _linha("c2", "comercial")])
    canal, erro = _achar(conn, "Comercial")
    assert canal is None and "c1" in erro and "c2" in erro


def test_nome_repetido_detectado():
    """`canal_criar` com nome que já existe daria dois "Rastreamento" na
    barra lateral e a próxima mensagem iria para um deles por sorte."""
    conn = Conn(todos=["Rastreamento Serviços"])
    assert asyncio.run(canais.canal_existe(conn, "rastreamento servicos"))
    assert not asyncio.run(canais.canal_existe(conn, "outro"))


def test_rota_criar_canal_continua_so_admin():
    """O plano é a ÚNICA porta de não-admin para criar canal; a rota da tela
    segue fechada (decisão de 01/09/2026)."""
    dep = inspect.signature(channels.criar).parameters["usuario"].default
    assert "administrador" in repr(dep.dependency.__closure__[0].cell_contents) \
        or "administrador" in inspect.getsource(channels.criar).split("\n")[1]


def test_criar_canal_e_publicar_existem_como_funcoes():
    assert inspect.iscoroutinefunction(channels.criar_canal)
    assert inspect.iscoroutinefunction(channels.publicar_como_agente)
