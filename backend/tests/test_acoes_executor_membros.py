"""Executor de `taskhs/membros`: roda o payload GRAVADO, um por pessoa, e diz
o que entrou e o que falhou — não para no primeiro erro sem contar."""
import asyncio

from app import acoes


def test_executa_adicionar_e_remover(monkeypatch):
    chamadas = []

    async def chamar(email, bot, metodo, caminho, json=None, params=None, dono=None):
        chamadas.append((metodo, caminho))
        if caminho.endswith("/members/5"):
            raise acoes.taskhs.ErroSistema(403, "Essa pessoa não é membro deste quadro")
        return {"ok": True}
    monkeypatch.setattr(acoes.taskhs, "chamar", chamar)
    p = {"list_id": 3, "card_id": 9, "adicionar": [2, 5], "remover": [1],
         "_exibir": {"adicionar": ["Ellen", "Zé"], "remover": ["Erick"]}}
    r = asyncio.run(acoes.EXECUTORES[("taskhs", "membros")]("e", "b", p))
    assert ("POST", "/lists/3/cards/9/members/2") in chamadas
    assert ("DELETE", "/lists/3/cards/9/members/1") in chamadas
    assert "Ellen" in r and "Erick" in r and "Zé" in r and "não" in r.lower()


def test_atualizar_acrescenta_itens_e_exclui_checklist(monkeypatch):
    chamadas = []

    async def chamar(email, bot, metodo, caminho, json=None, params=None, dono=None):
        chamadas.append((metodo, caminho, json))
        return {"id": 1}
    monkeypatch.setattr(acoes.taskhs, "chamar", chamar)
    p = {"list_id": 3, "card_id": 9, "campos": {},
         "adicionar_itens": {"checklist_id": 5, "items": ["a", "b"]}, "excluir_checklist": 6}
    r = asyncio.run(acoes.EXECUTORES[("taskhs", "atualizar")]("e", "b", p))
    assert ("POST", "/lists/3/cards/9/checklists/5/items", {"text": "a"}) in chamadas
    assert ("POST", "/lists/3/cards/9/checklists/5/items", {"text": "b"}) in chamadas
    assert ("DELETE", "/lists/3/cards/9/checklists/6", None) in chamadas
    assert "2 item" in r and "exclu" in r


def test_atualizar_remove_renomeia_e_acrescenta_descricao(monkeypatch):
    """A descrição é relida na hora de executar: o que alguém escreveu entre o
    cartão e o clique não pode sumir."""
    chamadas = []

    async def chamar(email, bot, metodo, caminho, json=None, params=None, dono=None):
        chamadas.append((metodo, caminho, json))
        return {"id": 9, "description": "Texto de agora"}
    monkeypatch.setattr(acoes.taskhs, "chamar", chamar)
    p = {"list_id": 3, "card_id": 9, "campos": {"priority": "high"},
         "acrescentar_descricao": "Mais isto",
         "remover_itens": [{"checklist_id": 6, "item_id": 60}],
         "renomear_itens": [{"checklist_id": 5, "item_id": 50, "text": "Novo"}]}
    r = asyncio.run(acoes.EXECUTORES[("taskhs", "atualizar")]("e", "b", p))
    assert ("PATCH", "/lists/3/cards/9",
            {"priority": "high", "description": "Texto de agora\n\nMais isto"}) in chamadas
    assert ("DELETE", "/lists/3/cards/9/checklists/6/items/60", None) in chamadas
    assert ("PATCH", "/lists/3/cards/9/checklists/5/items/50", {"text": "Novo"}) in chamadas
    assert "removido" in r and "renomeado" in r
