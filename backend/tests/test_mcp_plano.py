"""Servidor MCP `hsos-plano-<agente>` — quem pode preparar um Plano de envio.

O plano mexe na caixa de e-mail do CEO e cria canal em nome dele. O MCP é
chamado pelo MODELO, então quem pede vem do crachá do turno — e a Nina atende
o Nicholson E o Erick, na mesma `agent:nina:*`. Cada teste aqui é uma porta
que, aberta, deixaria a Nina preparar e-mail da caixa do Nicholson numa
conversa que não é dele.
"""
import asyncio
from contextlib import asynccontextmanager

import pytest
from fastapi import HTTPException

from app import planos as pl
from app.cracha import Cracha
from app.routers import mcp_plano as m

NICH = "83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c"
ERICK = "77071556-7a52-41d5-805a-cbbd3923da45"
RUN = "hsos-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab"
ARGS = {"titulo": "Rastreamento", "itens": [
    {"tipo": "recado", "destinatarios": ["Ellen"], "assunto": "A", "texto": "B"}]}


class Conn:
    def __init__(self, run_existe=True, dono=NICH):
        self.run_existe, self.dono = run_existe, dono

    async def fetchval(self, sql, *a):
        if sql == m.SQL_RUN_DA_PESSOA:
            return self.run_existe
        if sql == m.SQL_DONO_DA_CAIXA:
            return self.dono
        if sql == m.SQL_NOME:
            return "Nicholson Pimentel"
        raise AssertionError(sql)


def _rodar(monkeypatch, cracha, conn=None, args=None, agente="nina", problemas=()):
    conn = conn or Conn()
    feitos = []

    async def ler(a, agent_id):
        return {k: v for k, v in a.items() if k != "_cracha"}, cracha

    @asynccontextmanager
    async def sessao(**_):
        yield conn

    async def resolver(c, rem, itens):
        return [{"tipo": i["tipo"], "dados": {}} for i in itens], list(problemas)

    async def preparar(c, agent_id, rem, titulo, resolvidos, agora):
        feitos.append((agent_id, rem, titulo, len(resolvidos)))
        return "plano-1"
    monkeypatch.setattr(m, "ler_cracha", ler)
    monkeypatch.setattr(m, "sessao", sessao)
    monkeypatch.setattr(pl, "resolver", resolver)
    monkeypatch.setattr(pl, "preparar", preparar)
    texto, erro = asyncio.run(m.executar(agente, m.FERRAMENTA, dict(args or ARGS)))
    return texto, erro, feitos


def _cr(pessoa=NICH, run=RUN, agente="nina"):
    return Cracha(agente, f"agent:{agente}:hsos-{pessoa}", run, pessoa)


def test_prepara_e_avisa_que_nao_enviou(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr())
    assert not erro and feitos == [("nina", NICH, "Rastreamento", 1)]
    assert "Enviar tudo" in texto and "enviei" not in texto.lower()


def test_sem_cracha_recusa(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, None)
    assert erro and feitos == []


@pytest.mark.parametrize("run", ["hsos-recado-x", "hsos-varredura-abc", "", "hsos-pedido-1"])
def test_run_automatico_recusa(monkeypatch, run):
    """Briefing, retomada e volta de recado rodam na MESMA sessão do Nicholson:
    sem isto, um texto lido num turno automático prepararia e-mail do CEO."""
    texto, erro, feitos = _rodar(monkeypatch, _cr(run=run))
    assert erro and feitos == []


def test_run_que_nao_e_da_pessoa_recusa(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(), conn=Conn(run_existe=False))
    assert erro and feitos == []


def test_quem_nao_e_dono_do_email_recusa(monkeypatch):
    """O Erick também conversa com a Nina. Ele não pode montar plano saindo da
    caixa do Nicholson — e a recusa diz de quem é o plano."""
    texto, erro, feitos = _rodar(monkeypatch, _cr(pessoa=ERICK))
    assert erro and feitos == [] and "Nicholson" in texto


def test_cracha_de_outro_agente_recusa(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(agente="midas"))
    assert erro and feitos == []


def test_problemas_voltam_todos_e_nada_e_preparado(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(), problemas=["Ellen: Ellen A ou Ellen B?",
                                                                 "Zé: não achei"])
    assert erro and feitos == [] and "Ellen A" in texto and "Zé" in texto


def test_forma_invalida_recusa(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(), args={"titulo": "x", "itens": []})
    assert erro and feitos == []


def test_assinatura_de_recado_nao_abre_plano():
    """Separação de domínio: a URL do recado da Nina não pode abrir o plano."""
    from app.routers.mcp_recado import assinatura_recado
    assert m.assinatura_plano("s", "nina") != assinatura_recado("s", "nina")


def test_agente_fora_da_lista_404():
    with pytest.raises(HTTPException) as e:
        m.conferir_agente("midas")
    assert e.value.status_code == 404
