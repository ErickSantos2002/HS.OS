# Emitir nota de produto pelo Guardi (Tiny) — desenho

TaskHS #2793. **Estado: aprovado pelo Erick em 23/12/2026**, com o
pedido de aprender o padrão das notas que o time já emitiu (seção "Como o time faz hoje").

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

## Como o time faz hoje
Medido em 23/12/2026 na cópia do DataCore: notas de saída autorizadas dos 12 meses anteriores (perto
de 1.500). Só leitura. Valores, clientes e conta bancária ficam fora daqui: o repositório é público.

| Tipo | Parte das notas | Natureza (fora de PE / em PE) |
|---|---|---|
| Retorno de conserto | 51% | 6916 / 5916 |
| Venda | 41% | 6102 ou 6108 / 5102 |
| Outra saída (na maioria, módulo do Phoebus) | 4% | 6949 |
| Demonstração | 2% | 6912 / 5912 |
| Remessa para conserto | 1% | 6915 |
| Locação | menos de 1% | 6908 |

**A primeira versão faz retorno de conserto e venda: 92% das notas.** Demonstração é a próxima, por
ser simples. "Outra saída" espera: o motivo varia demais para virar regra.

### Vale para as duas
- Série 1, finalidade normal, regime 3. O CFOP do item acompanha a natureza da nota.
- Quase sempre um item só (91% no retorno, 84% na venda). NCM 9027.89.99 para aparelho e 9027.90.99
  para acessório, sempre vindo do cadastro do produto.

### Retorno de conserto
- Sem frete (`S`) em praticamente todas; sem forma de pagamento; vendedor quase sempre vazio.
- Sem destaque de ICMS.
- Observação, nesta ordem: nota de remessa do cliente (número, série, folha), data de emissão, chave
  de acesso, `SN` dos aparelhos e o texto fixo: "Retorno de material encaminhado para conserto sem
  movimentação de estoque. / 50-Suspensão ICMS. / Não tributado IPI."
- Todas citam a nota de remessa e 94% trazem a chave de 44 dígitos.
- Em 90% há um número de série por aparelho. O valor varia para o mesmo aparelho: **não sai do
  catálogo, a pessoa informa** (ou vem da nota de remessa).

### Venda
- **Natureza:** PE → 5102. Fora de PE, cliente com inscrição estadual → 6102 (97%); sem inscrição ou
  pessoa física → 6108 (75%). É sugestão: a exceção existe, então o cartão mostra e a pessoa troca.
- **Frete:** varia (destinatário, sem frete ou emitente). Perguntar sempre.
- **Pagamento:** boleto na grande maioria, com 21 ou 30 dias na frente. Perguntar.
- **Vendedor:** sempre preenchido.
- Observação, nesta ordem: solicitante, pedido do cliente (quando há), `P.C.`, `SN`, prazo para
  pagamento, bloco comercial opcional (incluso, valor da próxima calibração, garantia), dados
  bancários, impostos incidentes e aviso de multa.
- O prazo do texto e a condição de pagamento batem em 95% das notas que trazem prazo: o servidor
  escreve um a partir do outro.
- O banco do texto mudou de agosto para cá e, em dezembro, dois convivem. Sai de configuração, nunca
  da skill nem do código.

### O que o estudo mostrou de errado
- ⚠️ **Venda em PE:** o texto diz "ICMS 12%", mas a nota calcula 20,5% (26 de 29 notas). O imposto
  está na nota; errado é o texto copiado das vendas para fora. Aqui o texto sai da UF: 20,5% em PE e
  12% fora. Confirmar com o Financeiro.
- **Chave da remessa digitada errada:** cerca de 110 das 757 notas de retorno (15%) trazem uma chave que
  não fecha: falta ou sobra número, ou o dígito não confere. Por isso a chave é validada na hora.
- **"IGMP" no lugar de "IGPM"** na cláusula de reajuste de mais de 260 vendas.
- Uma nota de demonstração saiu com o texto de retorno de conserto. Com o texto montado pelo servidor
  conforme o tipo, isso não acontece.

**Conferência:** com as regras já escritas, o servidor sugeriu a mesma natureza que o time usou em 1.340
de 1.371 notas (98%); em todos os retornos e, nas vendas, em 95%.

### Regras que viram código
1. **Quem escreve a observação é o servidor**, por tipo. O Guardi só passa os campos.
2. A **chave da nota de remessa** é validada (44 dígitos e dígito verificador). Dela o servidor tira
   CNPJ, série, número e mês, e confere com o cliente e com o que a pessoa disse.
3. Quantidade diferente do total de números de série vira **aviso no cartão**, não trava.
4. A pessoa pode mandar o XML ou o PDF da remessa: o Guardi já lê anexo e preenche sozinho.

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
5. A observação (`obs`) está documentada com 100 caracteres, e as da casa são maiores. Se o Tiny cortar, o
   segundo cartão avisa.
6. O frete documenta só R e D; a casa usa S (sem frete).

Já tratado no código: natureza desconhecida é trocada pela padrão **sem aviso** (vai o id configurado, e a nota
relida é conferida), e `atualizar_cliente` tem padrão S (vai sempre N).

## Perguntas para o Financeiro (na volta das férias)
O estudo já respondeu quais notas são mais feitas e a natureza de cada uma. Falta:
1. Cliente de fora sem inscrição estadual: quando é 6102 e quando é 6108?
2. O que é o número "P.C." da observação e onde ele nasce? (não é a proposta do HSGrowth)
3. Qual banco vai na observação hoje, e quando usar cada um? E o texto de ICMS em PE: pode sair 20,5%?
4. O que costuma dar rejeição na SEFAZ?
5. No retorno, o valor do aparelho é sempre o da nota de remessa do cliente?
6. Quem pode emitir? Existe valor a partir do qual outra pessoa precisa conferir?
7. Depois de emitida, para onde vão o PDF e o XML?

## Ordem
1. Aprovação deste desenho.
2. Respostas do Financeiro (fecham a lista de tipos e as travas).
3. DataCore, depois HS.OS, tudo desligado.
4. **Primeira nota real com alguém do Financeiro ao lado:** cria, confere no Tiny, só então emite.
5. Ligar para as demais pessoas.
