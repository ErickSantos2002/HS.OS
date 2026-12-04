"""`TOOLS.md` e `HEARTBEAT.md` saíram na 2026.10.34, e o `USER.md` ganhou teto de 4.000.

⚠️ Levantado no ensaio do upgrade (04/12/2026), com o estado de produção
copiado: o `doctor --fix` fundiu o `TOOLS.md` de cada agente no fim do
`AGENTS.md`, e depois disso `agents.files.set TOOLS.md` volta
`unsupported file "TOOLS.md"`. Sem tratar, criar um Guardi novo morreria no
primeiro arquivo — e o Midas perderia o HEARTBEAT que diz que o turno do setor
é do sistema, com a trava nominal recusando o próprio turno.

O `USER.md` de 4.000 é o mesmo número que o DN.OS alegava em 23/11 e que
descartamos por ser falso na 2026.7.1. Na 10.34 é verdade, e os nossos têm
~8.000 nos especialistas e ~4.400 nos Guardis: metade seria cortada calada.
"""
from app.gateway.client import TETO_USER_MD, fundir_aposentados, teto_do_arquivo


def test_tools_vai_para_o_fim_do_agents_como_secao():
    r = fundir_aposentados({"AGENTS.md": "# AGENTS\n\ncorpo\n", "TOOLS.md": "# TOOLS.md\n\n- ferramenta x\n",
                            "SOUL.md": "alma"})
    assert set(r) == {"AGENTS.md", "SOUL.md"}
    assert r["AGENTS.md"] == "# AGENTS\n\ncorpo\n\n## Ferramentas\n\n- ferramenta x\n"
    assert r["SOUL.md"] == "alma"


def test_heartbeat_tambem_e_arquivo_vazio_nao_vira_secao():
    r = fundir_aposentados({"AGENTS.md": "a", "TOOLS.md": "# TOOLS.md\n", "HEARTBEAT.md": "# HEARTBEAT.md\n\nturno do sistema"})
    assert r == {"AGENTS.md": "a\n\n## Turnos do sistema\n\nturno do sistema\n"}


def test_sem_aposentados_nao_mexe():
    assert fundir_aposentados({"SOUL.md": "x"}) == {"SOUL.md": "x"}


def test_teto_do_user_so_cai_na_versao_nova():
    assert teto_do_arquivo("USER.md", 20_000, aposentado=False) == 20_000
    assert teto_do_arquivo("USER.md", 20_000, aposentado=True) == TETO_USER_MD == 4_000
    assert teto_do_arquivo("USER.md", 3_000, aposentado=True) == 3_000
    assert teto_do_arquivo("AGENTS.md", 30_000, aposentado=True) == 30_000
