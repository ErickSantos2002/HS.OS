"""Servidor MCP `hsos-recado-<agente>` — quem pode preparar recado.

⚠️ O MCP é chamado pelo MODELO, e o modelo pode ter lido uma página plantada
(o Radar tem `web_fetch`). Por isso quem pede vem do crachá do turno, e sessão
de pessoa não basta: o setor do Midas e o vigia do Radar rodam na sessão do
Erick, com a mesma chave. Cada teste aqui é uma porta que, aberta, deixaria um
recado sair em nome do CEO sem ele ter pedido.
"""
import asyncio
from contextlib import asynccontextmanager

import pytest
from fastapi import HTTPException

from app import recados as rc
from app.cracha import Cracha
from app.recados import Pessoa
from app.routers import mcp_recado as m

NICH = "83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c"
LIDI = "11111111-1111-1111-1111-111111111111"
RUN = "hsos-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab"
TIME = [Pessoa("u-ellen", "Ellen Souza", "ellen@hs.com", "ellen-bot"),
        Pessoa("u-ana1", "Ana Souza", "ana@hs.com", "ana-bot"),
        Pessoa("u-ana2", "Ana Lima", "ana.lima@hs.com", "analima-bot"),
        Pessoa(NICH, "Nicholson Pimentel", "nich@hs.com", "nicholson-bot")]
ARGS = {"destinatarios": ["Ellen"], "assunto": "TIC Trens", "texto": "Cobrar a TIC.",
        "pede_resposta": False}


class Conn:
    def __init__(self, run_existe=True, remetentes=(NICH,), acesso=True):
        self.run_existe, self.lista, self.acesso = run_existe, list(remetentes), acesso

    async def fetchval(self, sql, *a):
        if sql == m.SQL_RUN_DA_PESSOA:
            return self.run_existe
        if sql == rc.SQL_CONFIG:
            return {"remetentes": self.lista}
        if sql == m.SQL_PODE_VER:
            return self.acesso
        raise AssertionError(sql)

    async def fetch(self, sql, *a):
        if sql == rc.SQL_PESSOAS:
            return [{"id": p.id, "nome": p.nome, "email": p.email, "agent_id": p.guardi} for p in TIME]
        raise AssertionError(sql)


def _rodar(monkeypatch, cracha, conn=None, args=None, agente="midas"):
    conn = conn or Conn()
    feitos = []

    async def ler(a, agent_id):
        return {k: v for k, v in a.items() if k != "_cracha"}, cracha

    @asynccontextmanager
    async def sessao(**_):
        yield conn

    async def preparar(c, agent_id, remetente, dest, assunto, texto, pede, agora):
        feitos.append((agent_id, remetente, [p.id for p in dest], assunto, texto, pede))
        return "r-1"
    monkeypatch.setattr(m, "ler_cracha", ler)
    monkeypatch.setattr(m, "sessao", sessao)
    monkeypatch.setattr(rc, "preparar", preparar)
    texto, erro = asyncio.run(m.executar(agente, "preparar_recado", dict(args or ARGS)))
    return texto, erro, feitos


def _cr(pessoa=NICH, run=RUN, agente="midas"):
    return Cracha(agente, f"agent:{agente}:hsos-{pessoa}", run, pessoa)


def test_prepara_e_avisa_que_nao_enviou(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr())
    assert not erro
    assert feitos == [("midas", NICH, ["u-ellen"], "TIC Trens", "Cobrar a TIC.", False)]
    assert "envi" not in texto.lower().replace("enviar", "")  # nunca "enviei"/"enviado"
    assert "Enviar" in texto


def test_remetente_vem_do_cracha_nao_do_argumento(monkeypatch):
    args = {**ARGS, "remetente": LIDI}
    texto, erro, feitos = _rodar(monkeypatch, _cr(), args=args)
    assert not erro and feitos[0][1] == NICH


def test_sem_cracha_recusa(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, None)
    assert erro and not feitos


def test_cracha_de_outro_agente_recusa(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(agente="nina"))
    assert erro and not feitos


@pytest.mark.parametrize("run", ["hsos-varredura-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab",
                                 "hsos-recado-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab", ""])
def test_run_automatico_na_sessao_da_pessoa_recusa(monkeypatch, run):
    """O vigia do Radar roda na sessão do Erick: o crachá é válido e a pessoa
    é o Erick — só o run diz que ninguém está do outro lado."""
    texto, erro, feitos = _rodar(monkeypatch, _cr(run=run))
    assert erro and not feitos


def test_run_de_pessoa_sem_linha_em_agent_runs_recusa(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(), conn=Conn(run_existe=False))
    assert erro and not feitos


def test_quem_nao_e_remetente_recusa(monkeypatch):
    """A Lidisay fala com o bruce, mas não manda recado."""
    texto, erro, feitos = _rodar(monkeypatch, _cr(pessoa=LIDI, agente="bruce"), agente="bruce")
    assert erro and not feitos
    texto, erro, feitos = _rodar(monkeypatch, _cr(), conn=Conn(acesso=False))
    assert erro and not feitos


def test_ambiguo_nao_grava_nada_e_devolve_candidatos(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(), args={**ARGS, "destinatarios": ["Ellen", "Ana"]})
    assert erro and not feitos
    assert "Ana Souza" in texto and "Ana Lima" in texto


def test_remetente_nao_manda_para_si(monkeypatch):
    texto, erro, feitos = _rodar(monkeypatch, _cr(), args={**ARGS, "destinatarios": ["Nicholson"]})
    assert erro and not feitos


@pytest.mark.parametrize("ruim", [{"destinatarios": []}, {"destinatarios": ["x"] * 11},
                                  {"assunto": ""}, {"assunto": "a" * 201},
                                  {"texto": " "}, {"texto": "a" * 4001}])
def test_limites(monkeypatch, ruim):
    texto, erro, feitos = _rodar(monkeypatch, _cr(), args={**ARGS, **ruim})
    assert erro and not feitos


def test_agente_fora_da_lista_e_404():
    with pytest.raises(HTTPException) as e:
        m.conferir_agente("erick-bot")
    assert e.value.status_code == 404
    m.conferir_agente("midas")


def test_ferramentas_do_guardi_recusam_em_turno_de_recado(monkeypatch):
    """O turno mudo leva um texto escrito por um especialista: nele o Guardi
    não manda e-mail nem mexe em sistema, nem que o texto peça."""
    from app.routers import mcp_bot, mcp_email
    cr = Cracha("ellen-bot", "agent:ellen-bot:hsos-u-ellen",
                "hsos-recado-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab", "u-ellen")

    async def ler(a, agent_id):
        return a, cr
    for mod in (mcp_email, mcp_bot):
        monkeypatch.setattr(mod, "ler_cracha", ler)

        @asynccontextmanager
        async def explode(**_):
            raise AssertionError("não devia abrir o banco")
            yield
        monkeypatch.setattr(mod, "sessao", explode)
        nome = "email_caixas" if mod is mcp_email else "memoria_ler"
        texto, erro = asyncio.run(mod.executar("ellen-bot", nome, {}))
        assert erro and "recado" in texto.lower(), mod.__name__


def test_sem_cracha_turno_de_recado_aberto_nao_conta_como_conversa():
    """Revisão de segurança (08/12): sem crachá (plugin fora, segredo ausente),
    e-mail, bot e anexos deduzem "a pessoa está conversando" por `agent_runs` —
    e o turno mudo do recado é um run aberto na sessão dela. Falha fechada: run
    de recado aberto = ninguém usa ferramenta pela dedução."""
    from app.routers.mcp_anexos import algum_turno_aberto
    humano = {"message_id": None, "idade_s": 10.0, "run_id": RUN}
    recado = {"message_id": None, "idade_s": 5.0,
              "run_id": "hsos-recado-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab"}
    assert algum_turno_aberto([humano])
    assert not algum_turno_aberto([recado])
    assert not algum_turno_aberto([humano, recado])
    assert algum_turno_aberto([humano, {**recado, "message_id": "m-1"}])


def test_turno_de_recado_ja_encerrado_nao_trava_por_30_minutos():
    """Revisão final (I-1): o turno mudo responde NO_REPLY em segundos, nunca
    ganha `message_id` e só tem a coleta encerrada. Contá-lo como aberto
    travava os anexos da pessoa pela janela inteira (30 min)."""
    from app.routers.mcp_anexos import algum_turno_aberto
    humano = {"message_id": None, "idade_s": 10.0, "run_id": RUN, "coleta_encerrada_em": None}
    recado_fechado = {"message_id": None, "idade_s": 60.0, "coleta_encerrada_em": "2026-12-08T10:00:05Z",
                      "run_id": "hsos-recado-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab"}
    assert algum_turno_aberto([humano, recado_fechado])


def test_com_cracha_sem_run_turno_de_recado_aberto_ainda_recusa(monkeypatch):
    """Revisão final (I-2): se o plugin carimbar o run vazio (ou outro id), o
    crachá do turno mudo pareceria do dono — e-mail e sistemas liberados num
    texto escrito pelo especialista. A trava olha também o banco: run de recado
    aberto daquela pessoa com aquele Guardi = recusa. Falha fechada."""
    from app.routers import mcp_bot, mcp_email, mcp_anexos
    ellen = "22222222-2222-2222-2222-222222222222"
    cr = Cracha("ellen-bot", f"agent:ellen-bot:hsos-{ellen}", "", ellen)

    async def ler(a, agent_id):
        return a, cr

    class C:
        async def fetchval(self, sql, *a):
            assert sql == mcp_anexos.SQL_RECADO_EM_CURSO
            return True

    @asynccontextmanager
    async def sessao(**_):
        yield C()
    for mod in (mcp_email, mcp_bot):
        monkeypatch.setattr(mod, "ler_cracha", ler)
        monkeypatch.setattr(mod, "sessao", sessao)
        nome = "email_caixas" if mod is mcp_email else "memoria_ler"
        texto, erro = asyncio.run(mod.executar("ellen-bot", nome, {}))
        assert erro and "recado" in texto.lower(), mod.__name__


def test_coletor_que_desistiu_nao_solta_a_trava():
    """Revisão de segurança (08/12): o coletor também encerra quando DESISTE
    (3 falhas de gateway) — sem saber se o turno acabou. Só o fechamento limpo
    (sem tentativa falha) solta a trava; desistência mantém até a janela."""
    from app.routers.mcp_anexos import algum_turno_aberto
    humano = {"message_id": None, "idade_s": 10.0, "run_id": RUN, "coleta_encerrada_em": None,
              "coleta_tentativas": 0}
    desistiu = {"message_id": None, "idade_s": 60.0, "coleta_encerrada_em": "2026-12-08T10:00:05Z",
                "coleta_tentativas": 3, "run_id": "hsos-recado-0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab"}
    assert not algum_turno_aberto([humano, desistiu])
    assert algum_turno_aberto([humano, {**desistiu, "coleta_tentativas": 0}])
