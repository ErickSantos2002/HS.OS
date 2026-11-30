"""Reforma de 30/11/2026: a sala do Djalma (Financeiro 01) saiu, a Reunião 01
ganhou uma segunda porta para o corredor abaixo do Financeiro 02 e a mesa
passou a ter 24 lugares. Cada teste tranca uma coisa que, errada, só se veria
no jogo: mobília largada no corredor, porta dando para a parede, dono de quem
saiu da empresa voltando no próximo envio."""
import json
import gerar, mesclar, modelo

P = modelo.carregar("planta.json")
R1 = next(c for c in P.comodos if c.nome == "Reunião 01")

def test_reuniao_01_tem_24_lugares():
    objs = [(p, r) for _, p, _, _, r in gerar.objetos_do_mapa(P) if r.startswith("Reunião 01 ·")]
    cadeiras = [p for p, _ in objs if p in ("cadeira", "cadeira_cima")]
    assert len(cadeiras) == 24

def test_reuniao_02_continua_com_8():
    objs = [p for _, p, _, _, r in gerar.objetos_do_mapa(P) if r.startswith("Reunião 02 ·")]
    assert sum(p in ("cadeira", "cadeira_cima") for p in objs) == 8

def test_mesa_de_8_nao_mudou_de_lugar():
    """Com 8 lugares a lista tem que sair igual à de antes — senão os ids e as
    posições das salas de reunião que já estão no ar mudariam."""
    a = (1, 3, 20, 11)
    xs = [onde(a) for _, onde in gerar._objetos_reuniao(8)]
    assert xs[3] == (gerar._mx(a), gerar._my(a)) and xs[4] == (gerar._mx(a) + 2, gerar._my(a))

def test_mesa_cabe_na_sala():
    x1, y1, x2, y2 = R1.interior()
    for _, p, x, y, r in gerar.objetos_do_mapa(P):
        if r.startswith("Reunião 01 ·") and p in ("mesa", "cadeira", "cadeira_cima"):
            assert x1 * 32 <= x and x + 64 <= (x2 + 1) * 32 + 32, (p, x)

def test_segunda_porta_da_reuniao_01_e_no_leste_abaixo_do_financeiro_02():
    lados = [l for l, _ in R1.portas()]
    assert lados == ["N", "E"]
    fin02 = next(c for c in P.comodos if c.nome == "Financeiro 02")
    g = gerar.grade(P)
    for (x, y) in dict(R1.portas())["E"]:
        assert (x, y) not in g["parede"]
        assert y > fin02.y + fin02.h - 1 + 2, "a porta tem que ficar abaixo da face da parede do Fin 02"
        assert (x + 1, y) not in g["bloqueado"], "o lado de fora da porta tem que ser corredor livre"

def test_financeiro_01_saiu_e_sua_mobilia_e_apagada_do_ar():
    assert "Financeiro 01" not in {c.nome for c in P.comodos}
    aj = gerar.ajustes(P)
    assert len(aj["remover"]) == len(gerar.OBJETOS_POR_TIPO["sala"])
    no_ar = {"entities": {i: {"x": 0, "y": 0} for i in aj["remover"]} | {"outro": {"x": 1, "y": 1}}}
    r, pub = mesclar.mesclar({"entities": {}, "areas": []}, no_ar, set(aj["remover"]), {}, aj)
    assert set(r["entities"]) == {"outro"}
    assert set(aj["remover"]) <= pub, "continuam no registro: não podem voltar"

def test_sala_vaga_apaga_o_dono_do_ar(tmp_path):
    donos = tmp_path / "donos.json"
    donos.write_text(json.dumps({"Comercial 05": {"dono": None}}))
    P2 = modelo.carregar("planta.json", json.loads(donos.read_text()))
    aj = gerar.ajustes(P2)
    area, prop = aj["vagas"][0]
    novo = {"entities": {}, "areas": [{"id": area, "properties": [
        {"id": prop, "type": "personalAreaPropertyData", "ownerId": None, "allowedTags": []}]}]}
    no_ar = {"entities": {}, "areas": [{"id": area, "properties": [
        {"id": prop, "type": "personalAreaPropertyData", "ownerId": "sdr30@x.com", "allowedTags": []}]}]}
    r, _ = mesclar.mesclar(novo, no_ar, set(), {}, aj)
    assert r["areas"][0]["properties"][0]["ownerId"] is None
    # sem a vaga, o dono do ar continua valendo (comportamento de sempre)
    r, _ = mesclar.mesclar(novo, no_ar, set(), {}, {})
    assert r["areas"][0]["properties"][0]["ownerId"] == "sdr30@x.com"
