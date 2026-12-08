"""A faixa "o que o agente está fazendo" (PK-21) lê o `chat.history`.

O que custaria se escapasse: mostrar `dispatch_action` em vez da ferramenta de
verdade (na 10.34 o nome real mora em `arguments.id` — levantado ao vivo em
08/12/2026), ou reaproveitar ações do turno anterior, abaixo do corte, como se
fossem deste.
"""
from app.andamento import acoes_do_turno, rotulo


def _msg(seq, role, **k):
    return {"role": role, "__openclaw": {"seq": seq}, **k}


HIST = [
    _msg(10, "assistant", timestamp=1, content=[{"type": "toolCall", "id": "velha", "name": "web_search", "arguments": {}}]),
    _msg(12, "user", content="quanto tem em caixa?"),
    _msg(13, "assistant", timestamp=100, content=[{"type": "toolCall", "id": "c1", "name": "dispatch_action",
        "arguments": {"id": "banco-datacorehs__query", "args": {"sql": "SELECT 1"}}}]),
    _msg(14, "toolResult", toolCallId="c1", toolName="dispatch_action", isError=False, timestamp=900),
    _msg(15, "assistant", timestamp=1000, content=[{"type": "toolCall", "id": "c2", "name": "read",
        "arguments": {"path": "/root/.openclaw/skills/caixa-projetado/SKILL.md"}}]),
]


def test_nome_real_vem_do_dispatch_action_e_o_turno_comeca_no_corte():
    acoes = acoes_do_turno(HIST, corte=12)
    assert [a["rotulo"] for a in acoes] == ["consultando o DataCore", "abrindo a skill caixa-projetado"]
    assert acoes[0]["fim_ms"] == 900 and acoes[0]["erro"] is False
    assert acoes[1]["fim_ms"] is None  # ainda rodando


def test_rotulos():
    assert rotulo("sessions_send", {"sessionKey": "agent:midas:main"}, {"midas": "Midas"}) == "perguntando a Midas"
    assert rotulo("web_search", {}) == "buscando na web"
    assert rotulo("hsos-taskhs__listar", {}) == "usando TaskHS"
    assert rotulo("coisa_nova", {}) == "usando coisa_nova"
