"""O bloco "Nina → Midas" na resposta (#2997, sobra do PK-21, 22/12/2026).

A faixa dizia "perguntando a Midas" durante o turno e sumia: quem recebia o
número não tinha como ver o que foi perguntado nem o que o Midas respondeu de
fato. O formato foi levantado ao vivo na sessão da `nina` em 22/12/2026.
"""
import json

from app.andamento import TETO_PERGUNTA, TETO_RESPOSTA, conversas_entre_agentes


def _pede(seq, id_, **args):
    return {"role": "assistant", "__openclaw": {"seq": seq},
            "content": [{"type": "toolCall", "id": id_, "name": "sessions_send", "arguments": args}]}


def _volta(seq, id_, texto, erro=False):
    return {"role": "toolResult", "toolCallId": id_, "isError": erro, "__openclaw": {"seq": seq},
            "content": [{"type": "text", "text": texto}]}


def test_pergunta_e_resposta_do_turno():
    hist = [
        _pede(3, "velha", agentId="flow", message="de ontem"),
        _pede(13, "c1", agentId="midas", message="Quanto entrou ontem?", timeoutSeconds=120),
        _volta(14, "c1", json.dumps({"status": "ok", "runId": "r", "reply": "R$ 12.300 em 4 recebimentos."})),
    ]
    assert conversas_entre_agentes(hist, 12, {"midas": "Midas"}) == [{
        "type": "conversa_agentes", "agente": "midas", "name": "Consulta a Midas", "para": "Midas",
        "pergunta": "Quanto entrou ontem?", "resposta": "R$ 12.300 em 4 recebimentos."}]


def test_sem_resposta_na_hora_fica_marcado():
    """Com tempo esgotado, a Nina respondeu sem o Midas. O bloco tem de dizer
    isso: é justamente quando vale conferir."""
    hist = [_pede(13, "c1", sessionKey="agent:midas:main", message="E aí?"),
            _volta(14, "c1", json.dumps({"status": "timeout", "error": "gateway timeout interno"})),
            _pede(15, "c2", agentId="atlas", message="Sem volta nenhuma")]
    r = conversas_entre_agentes(hist, 12, {})
    assert [(x["para"], x["resposta"]) for x in r] == [("Midas", None), ("Atlas", None)]
    assert "gateway" not in json.dumps(r)


def test_resposta_cortada_pelo_gateway_ainda_aparece():
    """O `chat.history` corta em 8.000: o JSON chega sem o fim e não abre."""
    inteiro = json.dumps({"status": "ok", "reply": "linha 1\nlinha \"2\" " + "x" * 9000}, ensure_ascii=False)
    hist = [_pede(13, "c1", agentId="midas", message="m"), _volta(14, "c1", inteiro[:8000])]
    resposta = conversas_entre_agentes(hist, 12, {})[0]["resposta"]
    assert resposta.startswith('linha 1\nlinha "2" xxx') and resposta.endswith("…")


def test_tamanho_e_limitado():
    hist = [_pede(13, "c1", agentId="midas", message="p" * 9999),
            _volta(14, "c1", json.dumps({"status": "ok", "reply": "r" * 20000}))]
    x = conversas_entre_agentes(hist, 12, {})[0]
    assert len(x["pergunta"]) <= TETO_PERGUNTA + 1 and len(x["resposta"]) <= TETO_RESPOSTA + 1


def test_turno_sem_consulta_nao_traz_nada():
    assert conversas_entre_agentes([_volta(14, "x", "{}")], 12, {}) == []
