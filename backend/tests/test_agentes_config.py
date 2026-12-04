"""A config do gateway com `agents.list` (2026.7.1) e com `agents.entries` (2026.10.34).

⚠️ **O upgrade de 04/12/2026 trocou o array por um mapa, e o formato antigo é
RECUSADO na escrita** — `config.patch` com `{"agents": {"list": …}}` volta
`agents.list moved to keyed agents.entries`. Conferido no ensaio, com o estado de
produção copiado. Na leitura o erro é pior, porque é calado: `get("list") or []`
devolve lista vazia, o agente "não existe", e cada rota decide sozinha o que isso
quer dizer — o PK-12 lia o teto da nina daqui e voltaria a cortar o `AGENTS.md`
dela em 20.000 sem aviso.

O DN.OS pagou isso em 14/09: subiu para a 2026.9 e toda normalização que
procurava em `agents.list` "deixou de achar alguém".

O ponto delicado é o patch. No formato `list`, regravar a lista inteira
substituía cada agente — chave que o código tirava sumia junto. No `entries` o
merge patch MESCLA objetos: chave tirada continuaria lá. Por isso a remoção vira
`null` explícito, que o gateway aceita e apaga (também conferido no ensaio).
"""
from app.gateway.agentes_config import agente, agentes, formato, patch_da_lista

LISTA = {"agents": {"defaults": {"x": 1}, "list": [
    {"id": "nina", "model": "a", "tools": {"deny": ["exec"], "elevated": {"enabled": False}}},
    {"id": "midas", "model": "b"},
]}}
ENTRIES = {"agents": {"defaults": {"x": 1}, "entries": {
    "nina": {"model": "a", "tools": {"deny": ["exec"], "elevated": {"enabled": False}}},
    "midas": {"model": "b"},
}}}


def test_le_as_duas_formas_igual():
    assert agentes(LISTA) == agentes(ENTRIES)
    assert [a["id"] for a in agentes(ENTRIES)] == ["nina", "midas"]
    assert agente(ENTRIES, "midas") == {"id": "midas", "model": "b"}
    assert agente(LISTA, "nina")["tools"]["deny"] == ["exec"]


def test_config_vazia_ou_sem_agentes():
    assert agentes({}) == []
    assert agentes({"agents": {}}) == []
    assert agente({}, "nina") is None
    assert formato({}) == "list"


def test_agentes_devolve_copia_que_pode_ser_mexida():
    """Os chamadores fazem `dict(a)` e editam — não pode respingar na config lida."""
    a = agentes(ENTRIES)[0]
    a["model"] = "outro"
    assert ENTRIES["agents"]["entries"]["nina"]["model"] == "a"


def test_patch_no_formato_list_e_o_de_sempre():
    nova = agentes(LISTA)
    nova[1]["model"] = "c"
    assert patch_da_lista(LISTA, nova) == {"agents": {"list": nova}}


def test_patch_no_formato_entries_so_leva_o_que_mudou():
    nova = agentes(ENTRIES)
    nova[1]["model"] = "c"
    assert patch_da_lista(ENTRIES, nova) == {"agents": {"entries": {"midas": {"model": "c"}}}}


def test_chave_tirada_vira_null():
    """Sem o `null`, o merge patch manteria a chave — o `elevated` continuaria lá."""
    nova = agentes(ENTRIES)
    del nova[0]["tools"]["elevated"]
    assert patch_da_lista(ENTRIES, nova) == {
        "agents": {"entries": {"nina": {"tools": {"elevated": None}}}}}


def test_lista_vai_inteira_porque_array_nao_mescla():
    nova = agentes(ENTRIES)
    nova[0]["tools"]["deny"] = ["exec", "terminal"]
    assert patch_da_lista(ENTRIES, nova) == {
        "agents": {"entries": {"nina": {"tools": {"deny": ["exec", "terminal"]}}}}}


def test_agente_novo_e_agente_que_saiu():
    nova = agentes(ENTRIES)[:1] + [{"id": "radar", "model": "d"}]
    assert patch_da_lista(ENTRIES, nova) == {
        "agents": {"entries": {"midas": None, "radar": {"model": "d"}}}}


def test_nada_mudou_nao_gera_patch_de_agente():
    assert patch_da_lista(ENTRIES, agentes(ENTRIES)) == {"agents": {"entries": {}}}


def test_agentes_do_patch_mostra_o_resultado_nas_duas_formas():
    """Os scripts imprimem o ensaio a partir do patch; nos dois formatos tem que dar o mesmo."""
    from app.gateway.agentes_config import agentes_do_patch
    for cfg in (LISTA, ENTRIES):
        nova = agentes(cfg)
        nova[0]["tools"]["deny"] = ["exec", "terminal"]
        del nova[0]["tools"]["elevated"]
        r = agentes_do_patch(cfg, patch_da_lista(cfg, nova))
        assert r == nova
