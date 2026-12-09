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


# ── Leitura do e-mail do Nicholson (09/12) ─────────────────────────────────
# A caixa é a do CEO e a Nina também conversa com o Erick: ler tem a MESMA
# trava do plano — crachá, turno vindo da tela, pessoa = dono da caixa.

def _ler(monkeypatch, cracha, nome="email_listar", args=None, conn=None):
    from app.routers import mcp_email
    conn = conn or Conn()
    chamadas = []

    async def ler(a, agent_id):
        return {k: v for k, v in a.items() if k != "_cracha"}, cracha

    @asynccontextmanager
    async def sessao(**_):
        yield conn

    async def caixa(c, dono, primeiro):
        chamadas.append(("caixa", dono))
        return {"dono": dono, "primeiro": primeiro, "access": "tok", "conta": "nich@hs.com", "extras": []}

    async def rodar(c, agent_id, n, a, ctx):
        chamadas.append((n, agent_id, ctx["dono"], a))
        return "lista"
    monkeypatch.setattr(m, "ler_cracha", ler)
    monkeypatch.setattr(m, "sessao", sessao)
    monkeypatch.setattr(mcp_email, "caixa_do_dono", caixa)
    monkeypatch.setattr(mcp_email, "_rodar", rodar)
    texto, erro = asyncio.run(m.executar("nina", nome, dict(args or {"limite": 5})))
    return texto, erro, chamadas


def test_servidor_lista_as_quatro_ferramentas():
    from app.routers.integracoes import FERRAMENTAS_PLANO
    assert tuple(f["name"] for f in m.FERRAMENTAS) == FERRAMENTAS_PLANO


@pytest.mark.parametrize("nome", ["email_caixas", "email_listar", "email_ler"])
def test_nicholson_le_o_proprio_email(monkeypatch, nome):
    texto, erro, chamadas = _ler(monkeypatch, _cr(), nome)
    assert not erro and texto == "lista"
    assert chamadas[0] == ("caixa", NICH) and chamadas[1][:3] == (nome, "nina", NICH)


def test_leitura_sem_cracha_recusa(monkeypatch):
    _, erro, chamadas = _ler(monkeypatch, None)
    assert erro and chamadas == []


def test_leitura_na_conversa_do_erick_recusa(monkeypatch):
    texto, erro, chamadas = _ler(monkeypatch, _cr(pessoa=ERICK))
    assert erro and chamadas == [] and "Nicholson" in texto


def test_leitura_em_turno_automatico_recusa(monkeypatch):
    _, erro, chamadas = _ler(monkeypatch, _cr(run="hsos-varredura-abc"))
    assert erro and chamadas == []


def test_marcar_lido_e_preparar_avulso_nao_existem_aqui(monkeypatch):
    """Só leitura: marcar lido mexe na caixa dele, e preparar avulso furaria o
    cartão do plano."""
    for nome in ("email_marcar_lido", "email_preparar", "email_enviar_para_mim"):
        _, erro, chamadas = _ler(monkeypatch, _cr(), nome)
        assert erro and chamadas == []


def test_cracha_invalido_recusa_sem_convidar_a_repetir(monkeypatch):
    """O `ler_cracha` levanta o `_Recusa` do `mcp_email`: caía no "Falha
    interna… tente de novo", que convida a Nina a repetir (revisão, 09/12)."""
    from app.routers import mcp_email

    async def ler(a, agent_id):
        raise mcp_email._Recusa("Não consegui confirmar de quem é esta conversa; não uso a ferramenta.")
    monkeypatch.setattr(m, "ler_cracha", ler)
    for nome in (m.FERRAMENTA, "email_listar"):
        texto, erro = asyncio.run(m.executar("nina", nome, dict(ARGS)))
        assert erro and "confirmar" in texto and "Tente de novo" not in texto
