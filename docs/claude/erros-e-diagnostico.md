# "Não foi possível falar com o servidor" NÃO quer dizer problema de rede

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

⚠️ **Essa frase é a mentira mais cara do sistema.** Ela sai de `frontend/src/lib/api.ts` (o `throw new ErroApi(0, …)` do `fetch` que falhou) e `ErroApi.indisponivel` cobre `status === 0`
**ou** `status >= 502` (`ErroApi.indisponivel`) — ou seja, três causas muito diferentes com a mesma
cara. Em 18/09/2026 mandou uma manhã inteira investigar firewall, túnel SSH e saturação do gateway
enquanto o defeito era **uma coluna faltando no banco**.

O que a tornava pior era um 500 que chegava disfarçado. A resposta de erro do FastAPI saía **sem
`Access-Control-Allow-Origin`**, o navegador a bloqueava, o `fetch` rejeitava, e o front classificava
como `status === 0`. **O DevTools mostrava o 500; a aplicação, não.**

⚠️ **Corrigido em 18/09/2026, e o conserto óbvio não era o certo.** `@app.exception_handler(Exception)`
**não** resolve: no Starlette ele é atendido pelo `ServerErrorMiddleware`, que a pilha monta **acima**
do `CORSMiddleware` — a resposta continua saindo sem cabeçalho. Quem resolve é capturar **por dentro**
do CORS, e é isso que `instalar_tratamento_de_erros` em `backend/app/erros.py` garante ao registrar os
dois na ordem certa (`add_middleware` faz `insert(0, …)`: **o último registrado fica por fora**).
Inverter as duas linhas devolve o defeito e **só** quebra `test_o_500_sai_com_cabecalho_de_cors` —
conferido invertendo de propósito.

Todo 500 agora sai como JSON com `detail` e uma **referência de 8 caracteres** que aparece na tela e
no log junto do traceback. O detalhe interno não desce para o navegador: numa rota de conector ele
carregaria nome de tabela e às vezes o valor recebido.

**Ao diagnosticar essa frase, o primeiro passo é o código de status real** — F12 → Network, não o
texto da bolha. O texto não distingue backend fora, gateway fora e exceção na rota.

## `RuntimeError: banco indisponível` com o banco no ar

⚠️ O worker subiu antes do Postgres e ficou sem pool. Em 23/12/2026 um reinício da VPS deu 2h20 de 500 assim: o
`init_db` tentava uma vez só, e o `/health` dizia `ok`. Desde a 2.58.1 `manter_conexao` (`backend/app/database.py`)
insiste até abrir, em cada worker, e o `/health` traz `"banco": true|false` (do worker que respondeu; chame algumas
vezes). O status continua 200 de propósito: com 503 o Docker reiniciaria a API em laço numa queda longa.
