"""O bloco "Nina → Midas" na resposta (#2997, sobra do PK-21, 22/12/2026).

A faixa dizia "perguntando a Midas" durante o turno e sumia: quem recebia o
número não tinha como ver o que foi perguntado nem o que o Midas respondeu de
fato. O formato foi levantado ao vivo na sessão da `nina` em 22/12/2026.
"""
import json

from app.andamento import TETO_PERGUNTA, TETO_RESPOSTA, acoes_do_turno, conversas_entre_agentes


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


def _via_dispatch(seq, id_, **args):
    m = _pede(seq, id_)
    m["content"][0].update(name="dispatch_action", arguments={"id": "openclaw:core:sessions_send", "args": args})
    return m


def _embrulhada(texto):
    return json.dumps({"tool": {"id": "openclaw:core:sessions_send", "name": "sessions_send"},
                       "result": {"content": [{"type": "text", "text": texto}]}}, ensure_ascii=False)


def test_consulta_pelo_dispatch_action_traz_a_resposta_e_esconde_as_que_nao_sairam():
    """Produção, 22/12/2026: `sessions_send` direto deu "not found" duas vezes e
    a Nina conseguiu por `dispatch_action`. O bloco mostrava as duas que não
    chegaram ao Midas, sem resposta, e não mostrava a que ele respondeu."""
    hist = [_pede(13, "c1", agentId="midas", message="E o caixa?"),
            _volta(14, "c1", "Tool sessions_send not found", erro=True),
            _via_dispatch(15, "c2", agentId="midas", message="E o caixa?"),
            _volta(16, "c2", _embrulhada(json.dumps({"status": "ok", "reply": "Semana \"0\".\nFolga boa."})))]
    r = conversas_entre_agentes(hist, 12, {})
    assert [(x["agente"], x["pergunta"], x["resposta"]) for x in r] == [
        ("midas", "E o caixa?", 'Semana "0".\nFolga boa.')]


def test_resposta_embrulhada_e_cortada_ainda_aparece():
    inteiro = _embrulhada(json.dumps({"status": "ok", "reply": 'a "b"\n' + "x" * 9000}))
    hist = [_via_dispatch(13, "c1", agentId="midas", message="m"), _volta(14, "c1", inteiro[:8000])]
    resposta = conversas_entre_agentes(hist, 12, {})[0]["resposta"]
    assert resposta.startswith('a "b"\nxxx') and resposta.endswith("…")


def test_faixa_diz_a_quem_pergunta_tambem_pelo_dispatch_action():
    acoes = acoes_do_turno([_via_dispatch(13, "c1", agentId="midas", message="m")], 12, {})
    assert acoes[0]["rotulo"] == "perguntando a Midas"
