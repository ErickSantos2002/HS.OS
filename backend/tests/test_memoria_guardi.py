"""Memória do Guardi que se corrige (#2683).

Um Guardi parou de aprender com 42 anotações: a memória encheu sem aviso, ele
não tinha como juntar nem corrigir o que já sabia, e a única saída era a pessoa
apagar linhas à mão. Apagar pela tela regravava o arquivo só com as linhas de
lista: o resto sumia em silêncio, e o índice podia apagar a linha errada se o
Guardi anotasse algo no meio.
"""
import asyncio
from datetime import date
from contextlib import asynccontextmanager

import pytest
from fastapi import HTTPException

from app import memoria_guardi as mg
from app.dependencies import Usuario
from app.routers import acoes as rota
from app.routers import mcp_bot as m

MEM = "# MEMORY.md\nnota solta\n- 05/11/2026: prefere sexta\n- 06/11/2026: assina Erick | TI\n"


def test_trocar_so_mexe_na_linha_pedida():
    novo = mg.trocar(MEM, ["05/11/2026: prefere sexta"], "22/12/2026: prefere quinta")
    assert novo == "# MEMORY.md\nnota solta\n- 22/12/2026: prefere quinta\n- 06/11/2026: assina Erick | TI\n"


def test_juntar_varias_em_uma_e_apagar():
    assert mg.linhas(mg.trocar(MEM, mg.linhas(MEM), "x: tudo junto")) == ["x: tudo junto"]
    assert mg.trocar(MEM, ["06/11/2026: assina Erick | TI"], None) == (
        "# MEMORY.md\nnota solta\n- 05/11/2026: prefere sexta\n")


def test_achar_aceita_sem_data_e_recusa_ambiguo():
    assert mg.achar(MEM, "Prefere  sexta") == "05/11/2026: prefere sexta"
    assert mg.achar(MEM, "- 05/11/2026: prefere sexta") == "05/11/2026: prefere sexta"
    assert mg.achar(MEM, "não existe") is None
    # Pedaço que casa com duas não pode escolher uma por conta própria.
    assert mg.achar("- a: prefere sexta cedo\n- b: prefere sexta tarde\n", "prefere sexta") is None


def test_restaurar_junta_sem_repetir():
    novo, entraram = mg.juntar(MEM, "# MEMORY.md\n- 01/12/2026: Prefere sexta\n- 02/12/2026: novo\n")
    assert entraram == ["02/12/2026: novo"] and novo.startswith(MEM)


@pytest.fixture
def ferramenta(monkeypatch):
    e = {"mem": MEM}

    async def ler(bot):
        return e["mem"]

    async def gravar(bot, c):
        e["mem"] = c
    monkeypatch.setattr(m, "_ler_memoria", ler)
    monkeypatch.setattr(m, "_gravar_memoria", gravar)
    return e


def _lembrar(fato="", antigas=None):
    return asyncio.run(m._lembrar("erick-bot", fato, antigas))


def test_nao_anota_o_que_ja_sabe(ferramenta):
    assert "já estava" in _lembrar("Prefere sexta").lower()
    assert ferramenta["mem"] == MEM


def test_corrige_e_diz_o_que_saiu(ferramenta):
    r = _lembrar("prefere quinta", ["prefere sexta"])
    assert "prefere sexta" in r and "prefere quinta" in r
    assert len(mg.linhas(ferramenta["mem"])) == 2 and "sexta" not in ferramenta["mem"]


def test_apaga_quando_nao_ha_texto_novo(ferramenta):
    _lembrar("", ["prefere sexta"])
    assert mg.linhas(ferramenta["mem"]) == ["06/11/2026: assina Erick | TI"]


def test_anotacao_que_nao_acha_nao_grava_nada(ferramenta):
    with pytest.raises(m._Recusa):
        _lembrar("prefere quinta", ["prefere sexta", "inventada"])
    assert ferramenta["mem"] == MEM


def test_avisa_antes_de_encher(ferramenta):
    ferramenta["mem"] = "# MEMORY.md\n" + "".join(f"- 01/12/2026: fato {i} {'x' * 80}\n" for i in range(80))
    assert len(ferramenta["mem"]) > mg.TETO * mg.AVISO
    r = _lembrar("mais um")
    assert "%" in r and "no_lugar_de" in r


def test_cheia_ainda_deixa_juntar(ferramenta):
    """O defeito do cartão: cheia, a memória não tinha saída pelo Guardi."""
    ferramenta["mem"] = "# MEMORY.md\n" + "".join(f"- 01/12/2026: fato {i} {'x' * 80}\n" for i in range(110))
    with pytest.raises(m._Recusa, match="no_lugar_de"):
        _lembrar("y" * 200)
    _lembrar("fatos 0 e 1", mg.linhas(ferramenta["mem"])[:2])
    assert len(mg.linhas(ferramenta["mem"])) == 109


ERICK = Usuario("u-erick", "ti@healthsafetytech.com", "administrador")


@pytest.fixture
def tela(monkeypatch):
    e = {"mem": MEM}

    async def meu(usuario):
        return "erick-bot", "pip"

    async def ler(bot):
        return e["mem"]

    async def gravar(bot, c):
        e["mem"] = c
    monkeypatch.setattr(rota, "_meu_bot_com_nome", meu)
    monkeypatch.setattr(rota, "_ler_memoria", ler)
    monkeypatch.setattr(rota, "_gravar_memoria", gravar)
    return e


def test_tela_mostra_o_uso(tela):
    r = asyncio.run(rota.ver_memoria(ERICK))
    assert r["usado"] == len(MEM) and r["teto"] == mg.TETO


def test_tela_edita_uma_linha(tela):
    r = asyncio.run(rota.editar_linha_memoria(
        0, rota.LinhaMemoriaIn(atual="05/11/2026: prefere sexta", nova="prefere\nquinta"), ERICK))
    assert r["linhas"][0] == "05/11/2026: prefere quinta" and "nota solta" in tela["mem"]


def test_lista_que_mudou_nao_mexe_na_linha_errada(tela):
    for chamada in (lambda: rota.apagar_linha_memoria(0, ERICK, atual="outra coisa"),
                    lambda: rota.editar_linha_memoria(0, rota.LinhaMemoriaIn(atual="outra", nova="x"), ERICK)):
        with pytest.raises(HTTPException) as e:
            asyncio.run(chamada())
        assert e.value.status_code == 409
    assert tela["mem"] == MEM


def test_restaurar_recusa_o_que_nao_cabe(tela):
    grande = "".join(f"- 01/12/2026: item {i} {'z' * 200}\n" for i in range(80))
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.restaurar_memoria(rota.RestaurarMemoriaIn(conteudo=grande), ERICK))
    assert e.value.status_code == 409 and tela["mem"] == MEM


def test_duas_anotacoes_juntas_nao_se_apagam(ferramenta, monkeypatch):
    """O modelo chama `lembrar` duas vezes no mesmo turno: sem trava, as duas
    liam o mesmo arquivo e a última gravação levava a primeira embora."""
    async def ler(bot):
        c = ferramenta["mem"]
        await asyncio.sleep(0)
        return c
    monkeypatch.setattr(m, "_ler_memoria", ler)

    async def duas():
        await asyncio.gather(m._lembrar("erick-bot", "um fato"), m._lembrar("erick-bot", "outro fato"))
    asyncio.run(duas())
    assert "um fato" in ferramenta["mem"] and "outro fato" in ferramenta["mem"]


_TRAVA_REAL = mg._trava_do_banco      # o conftest a troca nos testes


def test_a_trava_vale_entre_os_dois_processos_da_api(monkeypatch):
    """A API roda com 2 workers: trava só em memória deixaria passar as duas
    chamadas que caíssem em processos diferentes."""
    sqls = []

    class Conn:
        async def execute(self, sql, *a):
            sqls.append((sql, a))

    @asynccontextmanager
    async def sessao(**k):
        yield Conn()
    monkeypatch.setattr(mg, "sessao", sessao)
    monkeypatch.setattr(mg, "_trava_do_banco", _TRAVA_REAL)

    async def uma():
        async with mg.trava("erick-bot"):
            pass
    asyncio.run(uma())
    assert "pg_advisory_xact_lock" in sqls[0][0] and sqls[0][1] == ("erick-bot",)


def test_data_que_o_modelo_ja_escreveu_nao_dobra(ferramenta):
    """Produção, 22/12/2026: "22/12/2026: 22/12/2026: o código…" — o modelo
    copia o formato das outras linhas, com data e tudo."""
    hoje = f"{date.today():%d/%m/%Y}"
    _lembrar(f"{hoje}: prefere quarta")
    assert mg.linhas(ferramenta["mem"])[-1] == f"{hoje}: prefere quarta"


def test_data_que_faz_parte_do_fato_fica(ferramenta):
    _lembrar("10/03/2027: vence o contrato")
    assert "10/03/2027: vence o contrato" in ferramenta["mem"]
