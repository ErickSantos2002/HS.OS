"""O dono da CAIXA separado do dono do BOT (spec 2026-12-09-nina-plano-de-envio).

A Nina passa a mandar e-mail da caixa do Nicholson. Reaproveitar o
`agent_profiles.dono_id` para isso faria a Nina ser tratada como Guardi em todo
canto que lê "tem dono = é Guardi" — `_bots_pessoais_entre` a recusaria em
canal, a varredura a pegaria, as listas a mostrariam. Por isso o e-mail lê um
campo próprio, `email_dono_id`, e estes testes trancam que é ESSE que vale.
"""
import asyncio

from app.cracha import Cracha
from app.email import contas
from app.routers import mcp_email as m

NICH = "83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c"


class _Conn:
    def __init__(self, linha=None, valor=None):
        self.linha, self.valor, self.sql = linha, valor, []

    async def fetchval(self, sql, *a):
        self.sql.append(sql)
        return self.valor if "email_dono_id" in sql else None

    async def fetchrow(self, sql, *a):
        self.sql.append(sql)
        return self.linha if "email_dono_id" in sql else None


def test_bot_com_email_le_email_dono_id():
    """Sem isto o "Conectar e-mail" não abre para o Nicholson: ele não tem
    Guardi, e o `dono_id` da Nina é nulo de propósito."""
    assert asyncio.run(contas.bot_com_email_do(_Conn(valor="nina"), NICH)) == "nina"


def test_contexto_do_email_usa_email_dono_id(monkeypatch):
    """A Nina tem `email_dono_id` = Nicholson e `dono_id` nulo. O contexto do
    e-mail tem de achar o dono pela caixa, ou o plano nunca acha a conta."""
    async def token(*_):
        return "tok", "nicholson@hs.com"

    async def caixas(*_):
        return None, []
    monkeypatch.setattr(m.contas, "access_token", token)
    monkeypatch.setattr(m.contas, "caixas", caixas)
    linha = {"dono_id": NICH, "full_name": "Nicholson Pimentel", "email_ligado": True, "e_guardi": True}
    cr = Cracha(agente="nina", sessao=f"agent:nina:hsos-{NICH}", run="r", pessoa=NICH)
    ctx = asyncio.run(m._contexto(_Conn(linha=linha), "nina", cr))
    assert ctx["dono"] == NICH and ctx["conta"] == "nicholson@hs.com"


def test_servidor_de_email_e_so_de_guardi():
    """O `hsos-email-*` cai na DEDUÇÃO por `agent_runs` quando o turno vem sem
    crachá de pessoa. Num Guardi isso serve (ele tem um dono); na Nina, que
    atende o Nicholson e o Erick, a dedução poderia dar a caixa do CEO à
    conversa errada. A Nina usa o e-mail SÓ pelo Plano de envio, que exige
    crachá — o servidor de e-mail recusa agente que não é Guardi, mesmo que
    alguém publique a entrada por engano (revisão de segurança, 09/12)."""
    import pytest
    linha = {"dono_id": NICH, "full_name": "Nicholson Pimentel", "email_ligado": True, "e_guardi": False}
    with pytest.raises(m._Recusa):
        asyncio.run(m._contexto(_Conn(linha=linha), "nina", None))


def test_guardi_novo_herda_o_dono_da_caixa():
    """A 059 copia `dono_id` → `email_dono_id` UMA vez. Sem algo que mantenha
    isso, o próximo Guardi criado nasceria sem dono de caixa: `--ligar-email`
    diria "ok", o "Conectar e-mail" sumiria e o `hsos-email-*` recusaria — sem
    erro nenhum, só o usuário final descobriria (revisão final, 09/12). O
    trigger na própria 059 cobre todo caminho que grava `dono_id`."""
    import pathlib
    sql = (pathlib.Path(__file__).resolve().parents[1] / "migrations" / "059_plano_de_envio.sql").read_text()
    assert "CREATE OR REPLACE FUNCTION public.email_dono_segue_dono()" in sql
    assert "BEFORE INSERT OR UPDATE OF dono_id ON public.agent_profiles" in sql
    assert "NEW.email_dono_id := NEW.dono_id" in sql
