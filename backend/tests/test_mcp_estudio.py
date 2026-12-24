"""Servidor MCP `hsos-estudio-cora`: o que a Cora alcança no motor de vídeo.

⚠️ Quem chama é o MODELO, e ele leu falas de vídeo e nomes de arquivo que vieram
de fora. Quem pediu sai do crachá, nunca de argumento; o motor não sabe de quem é
cada projeto, então quem separa uma pessoa da outra é esta rota. O banco falso
guarda dono e turno de verdade, para o teste de isolamento ter o que vazar.
"""
import asyncio
import json
import re
from contextlib import asynccontextmanager
from pathlib import Path

import pytest
from fastapi import HTTPException

from app.anexos import Anexo
from app.cracha import Cracha
from app.estudio import acesso, servico, turnos
from app.routers import mcp_estudio as m
from app.routers.mcp_recado import SQL_RUN_DA_PESSOA

ANA = "22222222-2222-2222-2222-222222222222"
BIA = "33333333-3333-3333-3333-333333333333"
T_ANA, T_BIA, T_AUTO = (f"0b7c3f7e-1d2a-4c3b-9e8f-00000000000{i}" for i in (1, 2, 3))
ANEXO = "44444444-4444-4444-4444-444444444444"


def cracha(pessoa=ANA, turno=T_ANA, prefixo="hsos-", agente="cora"):
    return Cracha(agente, f"agent:cora:hsos-{pessoa}", f"{prefixo}{turno}", pessoa)


AUTO = cracha(turno=T_AUTO, prefixo="hsos-estudio-")


class Banco:
    def __init__(self):
        self.projetos = {"da-ana": ANA, "da-bia": BIA, "outro-da-ana": ANA}
        self.turnos = {T_AUTO: dict(turn_id=T_AUTO, user_id=ANA, projeto_id="da-ana", tipo="automatico", session_key="s")}
        self.runs = {(f"hsos-{T_ANA}", ANA), (f"hsos-{T_BIA}", BIA), (f"hsos-estudio-{T_AUTO}", ANA)}
        self.reenvio = {}
        self.no_meio = None
        self.usa = {ANA, BIA}

    async def fetchval(self, sql, *a):
        if sql == SQL_RUN_DA_PESSOA:
            return (a[0], a[1]) in self.runs
        if sql == m.SQL_PESSOA_NO_MEIO:
            return self.no_meio
        if "estudio_pode_usar" in sql:
            return a[0] in self.usa
        if "estudio_pode_ver" in sql:
            return self.projetos.get(a[1]) == a[0]
        raise AssertionError(sql)

    async def fetch(self, sql, *a):
        assert sql == m.SQL_VISIVEIS
        return [{"projeto_id": p} for p, dono in self.projetos.items() if dono == a[0]]

    async def fetchrow(self, sql, *a):
        assert sql == m.SQL_AUTOMATICO
        t = self.turnos.get(self.reenvio.get(a[0], a[0]).removeprefix("hsos-estudio-"))
        return t if t and t["user_id"] == a[1] else None

    async def execute(self, sql, *a):
        if sql == m.SQL_ANOTAR:
            turno, pessoa, projeto, sessao, _quando = a
            t = self.turnos.setdefault(turno, dict(turn_id=turno, user_id=pessoa, projeto_id=None, tipo="pessoa", session_key=sessao))
            t["projeto_id"] = projeto or t["projeto_id"]
        elif sql == m.SQL_VISTO:
            self.turnos[a[0]]["visto"] = a[1]
        elif sql == m.SQL_CRIAR:
            assert a[0] not in self.projetos
            self.projetos[a[0]] = a[1]
        elif sql == m.SQL_DESFAZER:
            self.projetos.pop(a[0])
        else:
            raise AssertionError(sql)


@pytest.fixture
def cena(monkeypatch):
    class C:
        banco, cr, enviados = Banco(), cracha(), []
        resposta = ([{"type": "text", "text": '{"ok": true}'}], False)
        anexo = Anexo(ANEXO, "conversa/x/y/v.mp4", "v.mp4", "video/mp4", 10, "conversa_agente", None, "cora", ANA)
        listados = [{"projeto": p, "nome": p, "etapa": "final", "duracao": 9, "atualizado": "z", "base": "https://segredo"}
                    for p in ("da-ana", "da-bia", "sem-dono")]

        def pedir(self, **args):
            return asyncio.run(m.executar("cora", "editar_video", args))

    c = C()

    async def ler(args, agent_id):
        return {k: v for k, v in args.items() if k != "_cracha"}, c.cr

    @asynccontextmanager
    async def sessao(**_):
        yield c.banco

    async def ferramenta(args, **_):
        c.enviados.append(args)
        if isinstance(c.resposta, Exception):
            raise c.resposta
        return c.resposta

    async def chamar(acao, corpo, **_):
        assert acao == "listar"
        return {"projetos": c.listados}

    async def buscar(conn, anexo_id):
        return c.anexo if anexo_id == ANEXO else None

    async def url_get(chave, segundos, *_):
        return f"https://r2.exemplo/{chave}?s={segundos}"

    monkeypatch.setattr(m, "ler_cracha", ler)
    monkeypatch.setattr(m, "sessao", sessao)
    monkeypatch.setattr(m.servico, "chamar_ferramenta", ferramenta)
    monkeypatch.setattr(m.servico, "chamar", chamar)
    monkeypatch.setattr(m, "buscar_anexo", buscar)
    monkeypatch.setattr(m.arm, "url_get", url_get)
    return c


def texto(r):
    return r[0][0]["text"]


# ── quem está pedindo ────────────────────────────────────────────────────────
@pytest.mark.parametrize("cr", [
    None,
    Cracha("cora", "agent:cora:main", f"hsos-{T_ANA}", None),      # sessão sem pessoa
    cracha(turno=T_BIA),                                             # run é da Bia
    cracha(turno="0b7c3f7e-1d2a-4c3b-9e8f-999999999999"),            # run que ninguém enviou
    cracha(prefixo="hsos-recado-"), cracha(prefixo="hsos-lembrete-"),
    cracha(agente="nina"),
])
def test_sem_pessoa_confirmada_no_turno_nada_roda(cena, cr):
    cena.cr = cr
    r = cena.pedir(acao="ler", projeto="da-ana")
    assert r[1] is True and cena.enviados == []


def test_pessoa_fora_da_lista_do_estudio_nao_usa(cena):
    cena.banco.usa.clear()
    r = cena.pedir(acao="catalogo")
    assert r[1] is True and "acesso" in texto(r) and cena.enviados == []


def test_o_modelo_nao_escolhe_turno_autor_nem_campo_interno(cena):
    cena.pedir(acao="ler", projeto="da-ana", turn_id=T_BIA, autor="nicholson", pela_tela=True, quem_id=BIA,
               id="da-bia", usuario=BIA, caminho="/etc/passwd")
    assert cena.enviados == [{"acao": "ler", "projeto": "da-ana", "turn_id": T_ANA, "autor": "cora"}]


# ── uma pessoa não alcança o vídeo da outra ─────────────────────────────────
@pytest.mark.parametrize("acao", sorted(m.ACOES_DA_CORA - {"novo", "listar", "catalogo"}))
def test_ana_nao_alcanca_projeto_da_bia_com_as_duas_em_turno(cena, acao):
    cena.banco.turnos[T_BIA] = dict(turn_id=T_BIA, user_id=BIA, projeto_id="da-bia", tipo="pessoa", session_key="s")
    alheio = cena.pedir(acao=acao, projeto="da-bia")
    inexistente = cena.pedir(acao=acao, projeto="nao-existe")
    assert alheio[1] is True and cena.enviados == []
    assert alheio == inexistente, "a recusa não pode contar que o projeto existe"
    assert cena.pedir(acao=acao)[1] is True, "sem projeto o motor procuraria em todos"


def test_listar_mostra_so_os_dela_e_nenhum_link(cena):
    r = cena.pedir(acao="listar")
    assert [p["projeto"] for p in json.loads(texto(r))["projetos"]] == ["da-ana"]
    assert "segredo" not in texto(r) and "da-bia" not in texto(r)


@pytest.mark.parametrize("acao", ["lixeira", "apagar", "restaurar", "apagar_de_vez", "oauth_conexoes", "oauth_aprovar",
                                  "cadastrar_voz", "broll_guardar", "salvar_gosto", "regras", "", None, "toString"])
def test_acao_fora_da_lista_e_recusada(cena, acao):
    assert cena.pedir(acao=acao, projeto="da-ana")[1] is True
    assert cena.enviados == []


@pytest.mark.parametrize("trabalho", ["../../da-bia/x", "a/b", "x" * 60])
def test_id_de_trabalho_nao_vira_caminho(cena, trabalho):
    assert cena.pedir(acao="estado", projeto="da-ana", trabalho=trabalho)[1] is True
    assert cena.enviados == []


# ── projeto novo ─────────────────────────────────────────────────────────────
def test_projeto_novo_nasce_com_dono_antes_de_o_motor_saber(cena):
    cena.pedir(acao="novo", nome="Vídeo da Ação NR-35", projeto="da-bia", midias=[{"url": f"anexo:{ANEXO}"}])
    (env,) = cena.enviados
    assert re.fullmatch(r"video-da-acao-nr-35-[0-9a-f]{6}", env["id"])
    assert "projeto" not in env
    assert cena.banco.projetos[env["id"]] == ANA
    assert cena.banco.turnos[T_ANA]["projeto_id"] == env["id"]


def test_motor_recusou_o_novo_nao_fica_projeto_fantasma(cena):
    cena.resposta = ([{"type": "text", "text": '{"ok": false, "erro": "sem mídia"}'}], True)
    cena.pedir(acao="novo", nome="x")
    assert set(cena.banco.projetos) == {"da-ana", "da-bia", "outro-da-ana"}
    # sem resposta não dá para saber se nasceu: o dono fica, senão o vídeo some para ela
    cena.resposta = servico.EstudioFora("ReadTimeout")
    r = cena.pedir(acao="novo", nome="x")
    assert r[1] is True and len(cena.banco.projetos) == 4


# ── turno que o motor acordou ────────────────────────────────────────────────
def test_turno_automatico_so_no_projeto_dele(cena):
    cena.cr = AUTO
    assert cena.pedir(acao="ler", projeto="da-ana")[1] is False
    assert cena.enviados[-1]["turn_id"] == T_AUTO
    assert cena.banco.turnos[T_AUTO]["tipo"] == "automatico" and "visto" in cena.banco.turnos[T_AUTO]
    assert cena.pedir(acao="ler", projeto="outro-da-ana")[1] is True, "é dela, mas não é o deste turno"
    assert len(cena.enviados) == 1


@pytest.mark.parametrize("acao", sorted(m.ACOES_DA_CORA - m.ACOES_AUTOMATICAS))
def test_turno_automatico_nao_gasta_nem_aprova(cena, acao):
    cena.cr = AUTO
    assert cena.pedir(acao=acao, projeto="da-ana")[1] is True and cena.enviados == []
    assert not {"gerar", "propor", "novo", "anexar", "operar"} & m.ACOES_AUTOMATICAS


def test_mensagem_da_pessoa_no_meio_do_aviso_vale_como_pedido_dela(cena):
    """24/12/2026, em produção: dois vídeos seguidos, e o pedido sobre o segundo
    caiu no turno automático do primeiro. A Cora respondeu que o vídeo não existia."""
    cena.cr, cena.banco.no_meio = AUTO, f"hsos-{T_ANA}"
    assert not cena.pedir(acao="operar", projeto="outro-da-ana", operacoes=[{"tipo": "renomear"}])[1]
    assert cena.enviados[-1]["turn_id"] == T_ANA and cena.banco.turnos[T_ANA]["tipo"] == "pessoa"
    assert cena.pedir(acao="ler", projeto="da-bia")[1], "o de outra pessoa continua fechado"


def test_reenvio_por_compactacao_continua_automatico(cena):
    """O reenvio depois de compactar troca o run; perder o prefixo daria ao
    turno automático os poderes de um pedido da pessoa."""
    novo = "0b7c3f7e-1d2a-4c3b-9e8f-000000000009"
    cena.cr = cracha(turno=novo, prefixo="hsos-estudio-")
    cena.banco.runs.add((f"hsos-estudio-{novo}", ANA))
    assert cena.pedir(acao="ler", projeto="da-ana")[1] is True, "sem o vínculo, recusa"
    cena.banco.reenvio[f"hsos-estudio-{novo}"] = f"hsos-estudio-{T_AUTO}"
    assert cena.pedir(acao="ler", projeto="da-ana")[1] is False
    assert cena.pedir(acao="gerar", projeto="da-ana")[1] is True


# ── de onde vem a mídia ──────────────────────────────────────────────────────
def test_anexo_da_pessoa_vira_link_de_quatro_horas(cena):
    cena.pedir(acao="anexar", projeto="da-ana", midias=[{"url": f"anexo:{ANEXO}", "caminho": "/etc/passwd", "marca": "x"}])
    (midia,) = cena.enviados[0]["midias"]
    assert midia == {"url": "https://r2.exemplo/anexos/conversa/x/y/v.mp4?s=14400", "nome": "v.mp4"}


@pytest.mark.parametrize("url", [f"anexo:{ANEXO}", "anexo:55555555-5555-5555-5555-555555555555", "anexo:../x"])
def test_anexo_de_outra_pessoa_ou_inexistente_da_a_mesma_recusa(cena, url):
    cena.anexo = Anexo(ANEXO, "c", "v.mp4", "video/mp4", 10, "conversa_agente", None, "cora", BIA)
    r = cena.pedir(acao="anexar", projeto="da-ana", midias=[{"url": url}])
    assert r[1] is True and texto(r) == m.ANEXO_RECUSADO and cena.enviados == []


@pytest.mark.parametrize("url", [
    "http://exemplo.com/v.mp4", "file:///etc/passwd", "", None, "/var/lib/x.mp4", "https://127.0.0.1/v", "https://localhost/v",
    "https://10.0.0.5/v", "https://169.254.169.254/latest", "https://[::1]/v", "https://u:s@exemplo.com/v", "https://exemplo.com:8790/v",
    "https://erick_hsos-banco/v", "https://interno.local/v"])
def test_link_que_nao_e_https_de_fora_e_recusado(cena, url):
    r = cena.pedir(acao="anexar", projeto="da-ana", midias=[{"url": url}])
    assert r[1] is True and cena.enviados == []


def test_link_https_de_fora_passa(cena):
    cena.pedir(acao="anexar", projeto="da-ana", midias=[{"url": "https://drive.google.com/file/d/abc/view", "nome": "a.mp4"}])
    assert cena.enviados[0]["midias"] == [{"url": "https://drive.google.com/file/d/abc/view", "nome": "a.mp4"}]


# ── o que volta para o modelo ────────────────────────────────────────────────
def test_imagem_chega_como_imagem(cena):
    img = {"type": "image", "data": "aGk=", "mimeType": "image/jpeg"}
    cena.resposta = ([{"type": "text", "text": '{"ok": true, "proximo": "siga a skill dnos-estudio-direcao no dn.estudio"}'}, img], False)
    conteudo, erro = cena.pedir(acao="olhar", projeto="da-ana")
    assert erro is False and conteudo[1] == img
    assert conteudo[0]["text"] == '{"ok": true, "proximo": "siga guia_de_edicao (parte direcao) no HS.Estúdio"}'


def test_estudio_fora_vira_recado_e_nao_excecao(cena):
    cena.resposta = servico.EstudioFora("ConnectError")
    r = cena.pedir(acao="ler", projeto="da-ana")
    assert r[1] is True and "fora do ar" in texto(r) and "ConnectError" not in texto(r)
    cena.resposta = RuntimeError("senha=123")
    r = cena.pedir(acao="ler", projeto="da-ana")
    assert r[1] is True and "123" not in texto(r)


# ── a rota e o esquema ───────────────────────────────────────────────────────
def test_esquema_so_oferece_o_que_e_aceito():
    f = m.FERRAMENTAS[0]
    p = f["inputSchema"]["properties"]
    assert set(p["acao"]["enum"]) == m.ACOES_DA_CORA
    assert m.ACOES_AUTOMATICAS <= m.ACOES_DA_CORA
    assert not {"autor", "turn_id", "caminho", "ganchos", "versoes", "broll"} & set(p)
    assert set(p["midias"]["items"]["properties"]) == {"url", "nome"}
    tudo = json.dumps(f, ensure_ascii=False)
    assert not re.search(r"dn\.(estudio|os\b)|dnos-estudio-|/var/lib", tudo)
    assert len(tudo) < 70_000


def test_json_do_esquema_e_o_do_motor():
    """Gerado por `npm run motor:empacotar`; o teste do front compara o conteúdo."""
    gerado = json.loads((Path(m.__file__).parents[1] / "estudio" / "ferramenta.json").read_text(encoding="utf-8"))
    assert {"descricao", "parametros"} == set(gerado)
    assert m.ACOES_DA_CORA - {"listar"} <= set(gerado["parametros"]["properties"]["acao"]["enum"])


def test_rota_confere_assinatura_e_agente(monkeypatch):
    async def segredo(_):
        return "x" * 32
    monkeypatch.setattr(m, "ler_segredo", segredo)

    class Pedido:
        async def json(self):
            return {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
    boa = m.assinatura_estudio("x" * 32, "cora")
    r = asyncio.run(m.mcp_estudio("cora", boa, Pedido(), None))
    assert json.loads(r.body)["result"]["tools"][0]["name"] == "editar_video"
    from app.routers.mcp_recado import assinatura_recado
    for agente, ass in (("cora", "errada"), ("cora", assinatura_recado("x" * 32, "cora")),
                        ("nina", m.assinatura_estudio("x" * 32, "nina"))):
        with pytest.raises(HTTPException) as e:
            asyncio.run(m.mcp_estudio(agente, ass, Pedido(), None))
        assert e.value.status_code == 404


def test_reenvio_por_compactacao_guarda_a_origem_do_run():
    import inspect
    from app.routers import conversations as c
    assert c.run_do_reenvio(f"hsos-estudio-{T_AUTO}").startswith("hsos-estudio-")
    assert c.run_do_reenvio(f"hsos-recado-{T_AUTO}").startswith("hsos-recado-")
    novo = c.run_do_reenvio(f"hsos-{T_ANA}")
    assert re.fullmatch(r"hsos-[0-9a-f-]{36}", novo) and novo != f"hsos-{T_ANA}"
    assert re.fullmatch(r"hsos-[0-9a-f-]{36}", c.run_do_reenvio("algo-antigo"))
    assert "run_do_reenvio(run_id)" in inspect.getsource(c._compactar_e_reenviar)
