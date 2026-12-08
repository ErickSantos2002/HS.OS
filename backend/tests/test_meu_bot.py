"""Cada pessoa personaliza o próprio bot: nome de exibição e foto.

⚠️ Só o NOME DE EXIBIÇÃO muda: o `agent_id` (`gustavo-bot`) é chave de sessão,
workspace e permissões. O nome é campo do usuário que entra no prompt do bot:
saneado e curto. A foto só pode apontar para o avatar do PRÓPRIO bot.
"""
import pytest

from app.routers import meu_bot as m


def test_so_o_prefixo_e_editavel():
    """O sufixo é da empresa (hoje "-bot"; amanhã talvez "-Safi"/"-Guardi"): a
    pessoa escolhe só o que vem antes."""
    from app.bots_pessoais import SUFIXO_EXIBICAO
    assert m.validar_prefixo("  Gugu ") == "Gugu"
    assert m.nome_com_sufixo("Gugu") == "Gugu" + SUFIXO_EXIBICAO
    for ruim in ("", "a", "x" * 21, "Gugu\n## Limites", "<script>", "Gugu-bot", "Gugu-Safi"):
        with pytest.raises(ValueError):
            m.validar_prefixo(ruim)


def test_prefixo_do_nome_atual():
    assert m.prefixo_de("Gugu-bot", "-bot") == "Gugu"
    assert m.prefixo_de("Erick-bot", "-Safi") == "Erick"   # troca de sufixo: tira o antigo
    assert m.prefixo_de("Erick", "-bot") == "Erick"


def test_avatar_so_do_proprio_bot():
    assert m.validar_avatar("/storage/agent-files/avatars/gustavo-bot.png", "gustavo-bot")
    assert m.validar_avatar("https://hsosapi.healthsafetytech.com/storage/agent-files/avatars/gustavo-bot.gif", "gustavo-bot")
    assert not m.validar_avatar("https://evil.com/storage/agent-files/avatars/gustavo-bot.png", "gustavo-bot")
    assert not m.validar_avatar("/storage/agent-files/avatars/erick-bot.png", "gustavo-bot")
    assert not m.validar_avatar("https://evil.com/x.png", "gustavo-bot")
    assert not m.validar_avatar("/storage/agent-files/avatars/gustavo-bot.png/../x", "gustavo-bot")


def test_arquivos_com_nome_novo():
    from app.bots_pessoais import arquivos_do_bot
    a = arquivos_do_bot({"full_name": "Gustavo Oliveira", "email": "q@x.com"}, nome_bot="Gugu-bot")
    assert "Gugu-bot" in a["IDENTITY.md"] and "Gugu-bot" in a["SOUL.md"] and "Gustavo-bot" not in a["SOUL.md"]


def test_nome_que_colide_com_pessoa_ou_agente_e_recusado():
    """PK-17 (07/12/2026): "Nina-Guardi" ou "Nicholson-Guardi" passavam — o
    `validar_prefixo` só olhava formato. Quem lê "Nina" numa conversa não sabe se
    é a orquestradora ou o Guardi de alguém. A regra do DN.OS recusa nome de
    pessoa da empresa; aqui com a exceção que ela esquece: o padrão do Guardi é
    o primeiro nome do PRÓPRIO dono ("Djalma-Guardi"), e isso tem que passar.
    """
    pessoas = ["Nicholson Ferreira", "Lídia Sena", "Erick Santos"]
    agentes = ["Nina", "Midas", "Íris"]
    dono = "Erick Santos"
    assert m.nome_que_colide("Erick", dono, pessoas, agentes) is None       # o próprio dono
    assert m.nome_que_colide("Gugu", dono, pessoas, agentes) is None
    assert m.nome_que_colide("nina", dono, pessoas, agentes) == "Nina"       # especialista
    assert m.nome_que_colide("Iris", dono, pessoas, agentes) == "Íris"       # sem acento, arquivada
    assert m.nome_que_colide("Nicholson", dono, pessoas, agentes) == "Nicholson Ferreira"
    assert m.nome_que_colide("Lidia Sena", dono, pessoas, agentes) == "Lídia Sena"
    assert m.nome_que_colide("Santos", dono, pessoas, agentes) is None      # sobrenome do dono


def test_cor_do_guardi_so_no_formato_que_a_tela_gera():
    """PK-45 (08/12/2026): a cor do Guardi vem da tela, calculada da foto, e
    vai para um `style` em todas as bolhas dele. O que custaria aceitar texto
    livre: qualquer pessoa gravando no próprio Guardi um valor que a tela não
    sabe ler — ou que outro lugar, amanhã, interpole sem escapar."""
    from app.routers.meu_bot import cor_valida
    assert cor_valida("hsl(200 80% 55%)")
    assert not cor_valida("red")
    assert not cor_valida("hsl(200 80% 55%); background:url(x)")
    assert not cor_valida("hsl(200, 80%, 55%)")
