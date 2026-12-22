"""Guardi responde curto e simples (#2922, 22/12/2026).

**O que custou:** na pesquisa de dezembro, "as respostas poderiam ser mais
simplificadas". Medido de 04 a 22/12: pergunta de até 60 letras recebia 728 de
resposta na mediana, e um Guardi chegava a 1.574 — com "seja direto, sem
enrolação" escrito no `SOUL.md` dele o tempo todo. Adjetivo não encurta; medida
e exemplo do que cortar, sim.

O outro lado também custa: regra de brevidade solta engole a ressalva, o erro e
o conteúdo que a pessoa pediu inteiro.
"""
import importlib.util
from pathlib import Path

from app.bots_pessoais import (
    FORMA_FIM, FORMA_INICIO, arquivos_do_bot, com_forma_da_resposta, sem_forma_da_resposta)
from app.gateway.client import TETO_ARQUIVO_AGENTE

DONO = {"full_name": "Ana Souza", "email": "ana@healthsafetytech.com", "departamento": "RH"}
ANTIGO = "# SOUL.md\n\n## Forma de ser\n\nSeja direto.\n\n## Limites que não se negociam\n\nEstes valem.\n"


def _plano(texto):
    return " ".join(texto.split())


def test_guardi_novo_nasce_com_a_regra_antes_dos_limites():
    soul = arquivos_do_bot(DONO)["SOUL.md"]
    assert soul.count(FORMA_INICIO) == soul.count(FORMA_FIM) == 1
    assert soul.index(FORMA_FIM) < soul.index("## Limites que não se negociam")
    assert len(soul) <= TETO_ARQUIVO_AGENTE


def test_a_regra_tem_medida_e_as_excecoes_que_a_brevidade_engoliria():
    regra = _plano(com_forma_da_resposta(""))
    assert "1 a 3 frases" in regra
    assert "Conteúdo que a pessoa pediu vem inteiro" in regra
    assert "Curto não é incompleto" in regra
    assert "não consegui ler" in regra
    assert "[Varredura" in regra  # a rotina tem formato próprio, inclusive o NO_REPLY


def test_a_regra_manda_consultar_de_novo_o_que_muda():
    """22/12/2026, primeiro teste no Guardi do Erick: "minhas tarefas de hoje?" voltou
    curta e errada — duas já concluídas e uma com o prazo antigo. Ele não chamou o
    `taskhs_minhas`: repetiu o que tinha lido na varredura das 8h."""
    regra = _plano(com_forma_da_resposta(""))
    assert "consulto a ferramenta a cada pergunta" in regra
    assert "varredura da manhã" in regra


def test_entra_no_guardi_vivo_sem_tocar_no_resto_e_e_idempotente():
    novo = com_forma_da_resposta(ANTIGO)
    assert novo.index("Seja direto.") < novo.index(FORMA_INICIO) < novo.index("## Limites")
    assert com_forma_da_resposta(novo) == novo
    assert sem_forma_da_resposta(novo) == ANTIGO


def test_versao_antiga_do_bloco_e_substituida():
    velho = ANTIGO.replace("## Limites", f"{FORMA_INICIO}\nregra velha\n{FORMA_FIM}\n\n## Limites")
    novo = com_forma_da_resposta(velho)
    assert "regra velha" not in novo and novo == com_forma_da_resposta(ANTIGO)


def test_soul_sem_a_secao_de_limites_recebe_no_fim():
    assert com_forma_da_resposta("# SOUL.md\n\nOi.\n").rstrip().endswith(FORMA_FIM)


def test_script_so_alcanca_guardi():
    """Especialista tem regra oposta e deliberada: tabela, lista e número
    completos no texto final (o CEO ficou esperando por um "já te mando")."""
    spec = importlib.util.spec_from_file_location(
        "forma", Path(__file__).parents[2] / "scripts" / "forma-da-resposta.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    conf = {"agents": {"entries": {
        "nina": {"tools": {"profile": "coding"}}, "radar": {"tools": {"profile": "minimal"}},
        "ana-bot": {"tools": {"profile": "minimal"}}, "rui-bot": {"tools": {"profile": "minimal"}}}}}
    assert m.alvos(conf, ["--todos"]) == ["ana-bot", "rui-bot"]
    assert m.alvos(conf, ["ana-bot", "--aplicar"]) == ["ana-bot"]
    for errado in ("nina", "radar", "fulano-bot"):
        try:
            m.alvos(conf, [errado])
        except ValueError as e:
            assert errado in str(e)
        else:
            raise AssertionError(errado)
