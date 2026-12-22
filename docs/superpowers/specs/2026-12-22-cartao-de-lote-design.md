# Cartão de lote — várias ações, uma confirmação (PK-51, #2832)

**Por quê.** Medido em produção (60 dias): 10 pedidos geraram de 3 a 24 cartões de uma vez, e em cada
pedido todos os cartões tiveram o mesmo desfecho. São até 24 toques para dizer "sim" uma vez.

**O que a pessoa vê.** Um cartão só, com a lista das ações e os campos de cada uma. Dá para desmarcar as
que não quer, confirmar o resto de uma vez e ler o resultado de cada uma. "Não precisa" escrito cancela
o lote inteiro (já é assim: a recusa vale para todos os cartões da última fala).

**Caminhos considerados**
1. *Ferramenta nova `preparar_lote`*: depende de o modelo escolher usá-la, e conversa aberta não enxerga
   ferramenta nova (`docs/claude/gateway-operacao.md`). Descartado.
2. *Agrupar só na tela*: não junta a execução nem reduz mensagens na conversa. Descartado.
3. **O servidor junta** (escolhido): `criar_pendente` acrescenta o cartão à mensagem do cartão anterior
   quando os dois são do mesmo pedido. Vale para toda ferramenta, em todo Guardi, sem migração.

**Regras**
- Junta quando a última mensagem de cartão da mesma pessoa e agente tem menos de 10 min, não veio
  mensagem da pessoa depois dela e todas as suas ações seguem pendentes. Teto de 30; a 31ª abre outro.
- Fora do lote: cartão em par (Recusar | Aprovar), `silencioso` e com hora marcada (`criado_em`).
- Chamadas paralelas do mesmo turno: trava por pessoa+agente (`pg_advisory_xact_lock`).
- Cada ação continua sendo UMA linha de `acoes_pendentes`: dono, validade, trava e permissão no sistema
  de destino conferidos por item. O lote só decide várias; uma falha não impede as seguintes.
- `media` guarda um item por ação (não um item "lote"): navegador com a versão antiga aberta segue
  mostrando todos os cartões separados, em vez de esconder 23 de 24.

**Fora do escopo.** Desfazer ação já feita; tentar de novo só as que falharam.
