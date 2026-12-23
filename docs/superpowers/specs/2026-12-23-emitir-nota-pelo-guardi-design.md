# Emitir nota de produto pelo Guardi (Tiny) — desenho

TaskHS #2793. **Estado: rascunho, à espera da aprovação do Erick.** Nada de código antes disso.

## Por quê
Quem está no Financeiro monta a nota à mão no Tiny. O pedido é que a pessoa descreva a nota ao
próprio Guardi, confira num cartão e a nota saia.

**Decidido pelo Erick em 23/12/2026:** quem emite é o Guardi, com cartão de confirmação (e não a
pessoa, dentro do Tiny).

## Escopo da primeira versão
- **Entra:** nota de **produto** (NF-e de saída), pelo Guardi de quem tem papel Financeiro.
- **Não entra:** nota de serviço (sai pelo Emissor Nacional), cancelamento, carta de correção,
  devolução, nota de entrada, emissão em lote, emissão sem clique.
- **Consulta** segue pelo DataCore, que já copia notas, contas e estoque. Midas não ganha escrita:
  ele não é o bot pessoal de ninguém, e o cartão é do dono do bot.

## Como fica para a pessoa: dois cartões
1. "Faz a nota do cliente X: 2 bafômetros modelo Y, venda, frete por conta deles."
2. O Guardi acha cliente e produtos no cadastro do Tiny e pergunta o que faltar.
3. **Cartão 1, "Criar nota no Tiny"**: cliente, itens, valores, tipo da nota, frete. Confirmar cria
   a nota **pendente**.
4. O servidor lê a nota de volta do Tiny.
5. **Cartão 2, "Emitir nota"**: a nota como o Tiny a montou (CFOP, natureza, total e o que mais ele
   devolver). Avisa que emitir envia à SEFAZ. Confirmar emite.
6. O Guardi devolve número, chave e PDF.

Por que dois e não um: o que vai à SEFAZ é o que o Tiny montou, não o que a pessoa ditou. Num cartão
só, ela confirmaria sem ver natureza e CFOP finais.

## Abordagens
| | Como | Problema |
|---|---|---|
| **A. DataCore fala com o Tiny (escolhida)** | rotas novas no DataCore; o HS.OS as chama como a pessoa | mexe em dois sistemas |
| B. HS.OS fala direto com o Tiny | token do Tiny no HS.OS | mais uma cópia de um token sem modo só leitura conhecido, e a régua de papéis duplicada |
| C. API v3 (OAuth) | pedido → gerar nota → emitir | refresh token de 1 dia: parou um dia, alguém autoriza de novo. Fica para quando a v2 acabar |

A escolhe-se sozinha: o DataCore já tem o token, o controle do limite, o papel `FINANCEIRO` e o
tratamento de "resultado desconhecido" da baixa.

## DataCore
- `services/tiny_api.py`: `incluir_nota` (`nota.fiscal.incluir.php`) e `emitir_nota`
  (`nota.fiscal.emitir.php`), **sem repetir** em falha de rede, como a baixa.
- Rotas: buscar cliente e produto, criar nota, ler nota, emitir nota, PDF. Papel `FINANCEIRO`.
- ⚠️ Hoje o token de agente só passa em **GET**. A escrita exige abrir exceção nominal para estas
  rotas, com teste; o resto continua fechado.
- Tabela `operacao.notas_pelo_guardi`: quem pediu, conteúdo, id no Tiny, estado
  (`criando`, `pendente`, `emitindo`, `emitida`, `rejeitada`, `desconhecido`) e erro.
- ⚠️ `enviar_email` tem padrão **S** na emissão. Vai sempre **N**, e o cartão diz isso.

## HS.OS
- Ferramentas do Guardi: buscar cliente/produto, preparar nota, preparar emissão, ver situação.
- Executores `datacore/criar_nota` e `datacore/emitir_nota` em `acoes.py`. A emissão leva só o id
  da nota e uma impressão do que foi mostrado: se a nota mudou no Tiny entre o cartão e o clique,
  recusa e mostra de novo.
- **Emitir nunca entra no cartão de lote.** Uma nota, um clique.
- Changelog e trecho em `docs/claude/guardi.md`.

## Quando dá errado
| Situação | O que acontece |
|---|---|
| Rede cai ao criar ou emitir | estado `desconhecido`; não tenta de novo; o Guardi manda conferir no Tiny |
| Dois cliques | a linha é travada e o estado muda **antes** da chamada; o segundo não chama o Tiny |
| SEFAZ rejeita | mostra o motivo; a correção é feita no Tiny; um novo cartão 2 relê a nota |
| Tiny bloqueia por excesso | nada foi feito; o Guardi diz para tentar em alguns minutos |
| A pessoa desiste depois do cartão 1 | a nota fica pendente; não achei exclusão na v2, então ela apaga no Tiny |

## Travas
- Nasce desligado, com lista de pessoas liberadas.
- Só os tipos de nota que o Financeiro aprovar, numa lista no servidor. Fora dela, recusa.
- Cliente e produto só do cadastro; preço diferente do cadastro aparece marcado.
- Testes nunca chamam o Tiny.

## O que a documentação não responde
Lida em 23/12/2026 (api-docs.erp.olist.com). A conferir com uma nota real acompanhada:
1. A nota incluída fica mesmo pendente? As páginas mostram chamadas separadas, mas não afirmam.
2. O Tiny calcula os impostos da nota incluída pela API como faz na tela?
3. O que `emitir` devolve quando a SEFAZ rejeita?
4. Não achei ambiente de teste. Alternativa a perguntar: a conta pode emitir em homologação?

## Perguntas para o Financeiro (na volta das férias)
1. Quais notas de produto vocês mais fazem? (venda, remessa para conserto, locação, demonstração...)
2. Em cada uma, qual natureza de operação vocês escolhem no Tiny?
3. O que vocês sempre conferem antes de emitir?
4. O que costuma dar rejeição na SEFAZ?
5. A nota nasce de um pedido ou proposta, ou é digitada do zero?
6. Quem pode emitir? Existe valor a partir do qual outra pessoa precisa conferir?
7. Depois de emitida, para onde vão o PDF e o XML?

## Ordem
1. Aprovação deste desenho.
2. Respostas do Financeiro (fecham a lista de tipos e as travas).
3. DataCore, depois HS.OS, tudo desligado.
4. **Primeira nota real com alguém do Financeiro ao lado:** cria, confere no Tiny, só então emite.
5. Ligar para as demais pessoas.
