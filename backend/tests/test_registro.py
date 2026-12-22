"""O registro de quem mudou o quê (PK-43, #2834, 22/12/2026).

"Quem deu ao agente X acesso ao banco Y, e quando?" não tinha resposta: a ISO
27001 pede, e o sistema só sabia o estado atual. O risco do registro é o
contrário: guardar a senha do conector junto com a mudança.
"""
import asyncio
import json
from contextlib import asynccontextmanager

import asyncpg
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app import registro
from app.main import app as app_real
from tests.test_portas_fechadas import _rotas

ERICK = "00000000-0000-4000-8000-000000000001"


def _papeis(dep):
    for d in dep.dependencies:
        if p := getattr(d.call, "papeis", None) or _papeis(d):
            return p
    return None


def test_toda_mudanca_de_administrador_esta_registrada_ou_dispensada():
    """Rota nova que muda acesso e não se registra deixa um furo que ninguém vê
    até a auditoria perguntar."""
    faltando = []
    for r in _rotas(app_real.routes):
        for m in set(getattr(r, "methods", None) or ()) & {"POST", "PUT", "PATCH", "DELETE"}:
            if (_papeis(r.dependant) or r.path.startswith("/skills")) \
                    and (m, r.path) not in registro.REGRAS and (m, r.path) not in registro.DISPENSADAS:
                faltando.append((m, r.path))
    assert faltando == []


def test_regras_apontam_para_rotas_que_existem():
    vivas = {(m, r.path) for r in _rotas(app_real.routes) for m in getattr(r, "methods", None) or ()}
    assert set(registro.REGRAS) | set(registro.DISPENSADAS) <= vivas


def test_acha_a_regra_pelo_caminho():
    regra, params = registro.achar("PUT", "/agents/nina/acesso")
    assert regra.assunto == "acesso" and params == {"agent_id": "nina"}
    assert registro.achar("GET", "/agents/nina/acesso") is None
    assert registro.achar("POST", "/conversations/nina") is None


def test_so_entram_os_campos_declarados():
    """A senha do conector passa por este corpo."""
    regra, _ = registro.achar("PATCH", "/integracoes/conectores/c1")
    corpo = {"name": "Banco Y", "credentials": [{"key_name": "SENHA", "value": "segredo"}], "agents_using": ["nina", "midas"]}
    d = registro.detalhes(regra, {"name": "Banco Y", "agents_using": ["nina"]}, corpo)
    assert d == {"agents_using": [["nina"], ["nina", "midas"]], "credentials": "alterado"}
    assert "segredo" not in json.dumps(d)


def test_senha_de_usuario_nunca_entra():
    regra, _ = registro.achar("POST", "/profiles")
    d = registro.detalhes(regra, {}, {"email": "a@hs.test", "nome": "Ana", "senha": "abc12345", "role": "colaborador"})
    assert "abc12345" not in json.dumps(d) and d["role"] == [None, "colaborador"]


def test_edicao_que_nao_mexe_em_nada_relevante_nao_registra():
    regra, _ = registro.achar("PATCH", "/agents/nina")
    assert registro.detalhes(regra, {}, {"color": "azul"}) is None
    assert registro.detalhes(regra, {"model": "a"}, {"model": "a"}) is None


def test_publicar_o_banco_diz_para_quais_agentes():
    """A chamada não tem corpo: sem isto o registro não responderia a pergunta do cartão."""
    regra, _ = registro.achar("POST", "/integracoes/conectores/c1/publicar-banco")
    assert registro.detalhes(regra, {"name": "Banco Y", "agents_using": ["nina"]}, {}) == {"agents_using": [None, ["nina"]]}


class _Conn:
    def __init__(self, sem_tabela=False):
        self.gravados, self.sem_tabela = [], sem_tabela

    async def fetchval(self, sql, *a):
        return "Nina" if "agent_profiles" in sql else "Erick"

    async def fetchrow(self, *_):
        return {"access_type": "all", "allowed_user_ids": []}

    async def fetch(self, *_):
        return [{"id": ERICK, "nome": "Ana Teste"}]

    async def execute(self, _sql, *a):
        if self.sem_tabela:
            raise asyncpg.UndefinedTableError("não existe")
        self.gravados.append(a)


def _cliente(monkeypatch, conn, status=200):
    @asynccontextmanager
    async def _sessao(**_):
        yield conn

    monkeypatch.setattr(registro, "sessao", _sessao)
    monkeypatch.setattr(registro, "ler_token", lambda t: {"sub": ERICK} if t == "bom" else {})
    api = FastAPI()
    api.add_middleware(registro.RegistroMiddleware)

    @api.put("/agents/{agent_id}/acesso")
    async def _acesso(agent_id: str, dados: dict):
        if status != 200:
            raise HTTPException(status)
        return dados

    return TestClient(api)


CORPO = {"access_type": "specific_users", "allowed_user_ids": [ERICK]}


def test_grava_quem_o_que_e_o_antes_e_depois(monkeypatch):
    conn = _Conn()
    r = _cliente(monkeypatch, conn).put("/agents/nina/acesso", json=CORPO, headers={"Authorization": "Bearer bom"})
    assert r.json() == CORPO   # o corpo chega inteiro à rota
    quem, nome, assunto, _acao, alvo, det = conn.gravados[0]
    assert (quem, nome, assunto, alvo) == (ERICK, "Erick", "acesso", "Nina")
    assert json.loads(det) == {"access_type": ["all", "specific_users"], "allowed_user_ids": [[], ["Ana Teste"]]}


@pytest.mark.parametrize("status, token", [(403, "bom"), (502, "bom"), (200, "ruim")])
def test_o_que_nao_aconteceu_nao_e_registrado(monkeypatch, status, token):
    conn = _Conn()
    _cliente(monkeypatch, conn, status).put("/agents/nina/acesso", json=CORPO, headers={"Authorization": f"Bearer {token}"})
    assert conn.gravados == []


def test_sem_a_migracao_a_mudanca_segue(monkeypatch):
    r = _cliente(monkeypatch, _Conn(sem_tabela=True)).put(
        "/agents/nina/acesso", json=CORPO, headers={"Authorization": "Bearer bom"})
    assert r.status_code == 200


def test_listar_sem_a_tabela():
    class C:
        async def fetch(self, *_):
            raise asyncpg.UndefinedTableError("não existe")
    assert asyncio.run(registro.listar(C(), None, None, None, None)) == {"ativo": False, "itens": []}
