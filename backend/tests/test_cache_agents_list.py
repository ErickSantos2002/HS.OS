"""Cache do `agents.list` (07/12/2026).

Na 2026.10.34 cada `agents.list` custa 1,0–1,8 s de CPU no gateway. O
`GET /agents` chamava a cada requisição — e o front consulta por aba a cada
60 s, mais os hooks de catálogo e avatar no carregamento. No pico de 07/12
foram 34 por minuto, o event loop do gateway a 97%, e o turno do erick-bot
ficou 3 minutos sem começar. Pior do nosso lado: o `chamar` segura o lock do
cliente durante o RPC inteiro, então cada lista lenta também enfileirava o
`chat.send` do mesmo worker.

O que se tranca: rajada vira uma chamada só; escrita que muda a lista apaga o
cache (senão o admin troca o modelo e a tela mostra o antigo por 20 s, como se
não tivesse gravado); leitura em voo durante a escrita não grava lista velha;
erro não fica em cache.
"""
import asyncio

import pytest

from app.gateway import client as gc


class Cliente:
    def __init__(self, atraso=0.0, falhar=False):
        self.chamadas = 0
        self.atraso = atraso
        self.falhar = falhar

    async def chamar(self, metodo, params=None):
        assert metodo == "agents.list"
        self.chamadas += 1
        n = self.chamadas
        await asyncio.sleep(self.atraso)
        if self.falhar:
            raise gc.ErroGateway("caiu")
        return {"defaultId": "nina", "agents": [{"id": "nina", "n": n}]}


@pytest.fixture(autouse=True)
def limpo():
    gc.invalidar_agents_list()
    yield
    gc.invalidar_agents_list()


def test_rajada_vira_uma_chamada():
    cli = Cliente(atraso=0.05)

    async def rajada():
        return await asyncio.gather(*(gc.agents_list_em_cache(cli) for _ in range(10)))

    respostas = asyncio.run(rajada())
    assert cli.chamadas == 1
    assert all(r["agents"][0]["n"] == 1 for r in respostas)


def test_dentro_do_prazo_nao_chama_de_novo_e_fora_chama(monkeypatch):
    agora = [1000.0]
    monkeypatch.setattr(gc.time, "monotonic", lambda: agora[0])
    cli = Cliente()
    asyncio.run(gc.agents_list_em_cache(cli))
    agora[0] += gc.TTL_AGENTS_LIST - 1
    asyncio.run(gc.agents_list_em_cache(cli))
    assert cli.chamadas == 1
    agora[0] += 2
    asyncio.run(gc.agents_list_em_cache(cli))
    assert cli.chamadas == 2


def test_quem_recebe_nao_estraga_o_cache():
    cli = Cliente()
    r = asyncio.run(gc.agents_list_em_cache(cli))
    r["agents"].clear()
    assert asyncio.run(gc.agents_list_em_cache(cli))["agents"]


def test_erro_nao_fica_em_cache():
    cli = Cliente(falhar=True)
    with pytest.raises(gc.ErroGateway):
        asyncio.run(gc.agents_list_em_cache(cli))
    cli.falhar = False
    assert asyncio.run(gc.agents_list_em_cache(cli))["agents"]
    assert cli.chamadas == 2


@pytest.mark.parametrize("metodo", sorted(gc.ESCRITAS_QUE_MUDAM_A_LISTA))
def test_escrita_pelo_cliente_apaga_o_cache(metodo):
    """A invalidação mora no `chamar`, não em cada rota: são escritas em pelo
    menos seis routers, e a que alguém esquecer mostraria dado velho."""
    lista = Cliente()
    asyncio.run(gc.agents_list_em_cache(lista))

    escritor = gc.ClienteGateway("ws://x", "t")

    async def garantir():
        pass

    async def executar(m, p):
        return {}

    escritor._garantir_conexao = garantir
    escritor._executar = executar
    asyncio.run(escritor.chamar(metodo, {}))
    asyncio.run(gc.agents_list_em_cache(lista))
    assert lista.chamadas == 2


def test_escrita_que_falha_tambem_apaga():
    """Erro logo depois de `config.patch` não quer dizer que não gravou (o
    reload derruba o WebSocket depois da escrita) — ver CLAUDE.md."""
    lista = Cliente()
    asyncio.run(gc.agents_list_em_cache(lista))
    escritor = gc.ClienteGateway("ws://x", "t")

    async def garantir():
        pass

    async def executar(m, p):
        raise gc.ErroGateway("conexão caiu no reload")

    escritor._garantir_conexao = garantir
    escritor._executar = executar
    with pytest.raises(gc.ErroGateway):
        asyncio.run(escritor.chamar("config.patch", {}))
    asyncio.run(gc.agents_list_em_cache(lista))
    assert lista.chamadas == 2


def test_leitura_em_voo_durante_escrita_nao_grava_lista_velha():
    cli = Cliente(atraso=0.05)

    async def cena():
        voo = asyncio.create_task(gc.agents_list_em_cache(cli))
        await asyncio.sleep(0.01)
        gc.invalidar_agents_list()          # a escrita acontece no meio
        await voo                            # quem pediu recebe o que veio
        return await gc.agents_list_em_cache(cli)

    r = asyncio.run(cena())
    assert cli.chamadas == 2 and r["agents"][0]["n"] == 2


# ── A tela não espera o gateway travado (17/12/2026, cartão #2973) ───────────
# Desde 16/12 de 25% a 35% das reconexões da API ao gateway estouram o
# handshake. O `GET /agents` ficava 17–30 s pendurado no lock do cliente e a
# tela mostrava a lista vazia: "os agentes sumiram". Com `espera`, a tela usa a
# última lista boa (até `RESERVA_MAX_S`) e a ida ao gateway segue em segundo
# plano, renovando o cache para a próxima.

def _sem_reserva():
    gc._lista_reserva, gc._lista_reserva_em = None, 0.0


def test_gateway_lento_devolve_a_ultima_lista_boa():
    _sem_reserva()

    async def cenario():
        boa = await gc.agents_list_em_cache(Cliente())
        gc.invalidar_agents_list()
        lenta = Cliente(atraso=1.0)
        r = await gc.agents_list_em_cache(lenta, espera=0.05)
        return boa, r
    boa, r = asyncio.run(cenario())
    assert r["agents"] == boa["agents"]


def test_gateway_com_erro_devolve_a_ultima_lista_boa():
    _sem_reserva()

    async def cenario():
        await gc.agents_list_em_cache(Cliente())
        gc.invalidar_agents_list()
        return await gc.agents_list_em_cache(Cliente(falhar=True), espera=1.0)
    assert asyncio.run(cenario())["agents"][0]["id"] == "nina"


def test_sem_lista_boa_o_atraso_vira_erro_rapido():
    _sem_reserva()
    with pytest.raises(gc.ErroGateway):
        asyncio.run(gc.agents_list_em_cache(Cliente(atraso=1.0), espera=0.05))


def test_lista_boa_velha_demais_nao_serve(monkeypatch):
    _sem_reserva()
    agora = [1000.0]
    monkeypatch.setattr(gc.time, "monotonic", lambda: agora[0])

    async def cenario():
        await gc.agents_list_em_cache(Cliente())
        gc.invalidar_agents_list()
        agora[0] += gc.RESERVA_MAX_S + 1
        return await gc.agents_list_em_cache(Cliente(falhar=True), espera=1.0)
    with pytest.raises(gc.ErroGateway):
        asyncio.run(cenario())


def test_sem_espera_o_erro_continua_subindo():
    """Quem decide a partir da lista (sincronizar, roster) não recebe reserva."""
    _sem_reserva()

    async def cenario():
        await gc.agents_list_em_cache(Cliente())
        gc.invalidar_agents_list()
        return await gc.agents_list_em_cache(Cliente(falhar=True))
    with pytest.raises(gc.ErroGateway):
        asyncio.run(cenario())
