# Ficha do agente: histórico e proposta (#2886)

**Por quê.** A ficha (056) estava no ar havia duas semanas e nenhum dos seis agentes tinha
uma. Escrever do nada é o que trava; e ninguém via quem mudou o quê num agente.

**Histórico.** `agente_historico` (060): uma linha por campo mudado, na transação do
`PATCH /agents/{id}`, com quem, quando, antes e depois. Cobre o que muda o que o agente é,
faz ou quem o usa; voz, cor e foto ficam fora. Nunca impede salvar (savepoint); sem a 060,
só não grava. Leitura só para administrador.

**Proposta.** Botão "Pedir proposta ao agente": um turno numa sessão própria
(`agent:<id>:ficha-<uuid>`, apagada ao colher), o agente devolve JSON e a tela preenche o
formulário. Quem salva é a pessoa; o histórico marca "proposta do agente".

**Alternativas descartadas.**
- Ferramenta para o agente propor sozinho (DN.OS): exige mexer no `toolFilter` do gateway
  e criaria fila de aprovação para uma ficha que muda poucas vezes por ano.
- Levar a ficha ao bloco `hsos:roster` da orquestradora: ela já tem a tabela escrita à mão,
  com "Não é dele" e os casos que deram errado. Gerar esse conteúdo já foi tentado e piorou
  (docstring de `_atualizar_roster_do_lider`). Medido em 22/12: `AGENTS.md` dela com 34.345
  de 40.000 caracteres; caberia, mas seria a mesma informação duas vezes, em todo turno.
- Permissão para "quem criou": agente não tem criador registrado e o painel já é só do
  administrador.
