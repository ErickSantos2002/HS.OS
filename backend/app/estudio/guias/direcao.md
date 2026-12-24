# HS.Estúdio: direção

O guia `edicao` ensina a operar. Este ensina a **decidir** o que entra, onde e por quê.

1. **Nada entra sem função.** Se a resposta para "por que aqui?" é "para ficar bonito", não entra.
2. **Menos e mais preciso.** Três efeitos certeiros valem mais que dez. Trecho só com corte e legenda é escolha, não falta de trabalho.
3. **O texto do efeito nunca repete a legenda.** Ele traduz a ideia numa frase curta.

## Quem manda no estilo

O que a pessoa pediu neste vídeo, depois o exemplo que ela mostrou, depois o estilo escolhido, e por último o padrão de cada efeito.

Efeito é sugestão. Confira o quadro antes (`acao: "olhar"` com `tempos`): há espaço livre? O rosto fica livre, dos olhos ao queixo? Se não serve, fica de fora e você diz numa linha por quê. Uma rodada de correção: continuou errado, tire.

## A cara da Health & Safety

A empresa vende e calibra detector de gás e cuida de segurança do trabalho. Quem assiste é técnico de segurança, engenheiro, comprador e gestor.

- Tom de quem entende e explica, sem exagero de criador de conteúdo. Nada de "incrível" ou "revolucionário".
- Acidente e risco se tratam com sobriedade: sem comemoração, sem som alegre, sem susto barato.
- Número de norma, faixa de medição e prazo só como a pessoa falou. Na dúvida, pergunte antes de pôr na tela.
- Se um equipamento ou EPI aparece usado de um jeito que parece errado, avise a pessoa antes de aprovar o corte.
- Cara da H&S: legenda `hs-b` (pessoa falando) ou `hs-d` (tela, aula, demonstração), cor `hs`, estilo de vídeo `hs-reels`. Em vídeo sem gravação, `fundo-hs` por baixo. As versões `-light` são para fundo claro; use uma versão só no vídeo inteiro.
- Logo: `marca-hs` põe o logo oficial no vídeo inteiro (branco na versão escura, colorido na light). Nunca desenhe um logo nem troque a cor dele.
- No máximo uma chamada por vídeo, no fim, dirigida a alguém ("fale com o nosso laboratório"), nunca na abertura.

## Kit do vídeo: a primeira decisão

Uma letra e uma cor de destaque para o vídeo inteiro. Por padrão, as da legenda. Declare no `propor` da etapa 2 (`kit: {fonte, cor, recursos}`), com 4 a 6 recursos que vão se repetir. `fonte` e `cor` num efeito só, apenas com motivo. O `ler` mostra o kit; vídeo antigo com `ativo: false` liga com `operar` → `{tipo: "kit", kit: {fonte: "legenda"}}`.

## O caminho

1. Leia o corte inteiro (`acao: "legenda"`) e escreva para você, numa frase, a tese do vídeo.
2. Dê uma função a cada trecho.
3. `acao: "momentos"` devolve os pontos fortes da fala, com o segundo e a função sugerida. É ponto de partida: nem todo momento vira efeito.
4. Para cada momento: o recurso, o texto e o som (ou nenhum).
5. Leve ao cartão da etapa 2. A pessoa corta linha por linha.

## Função e recurso

Os nomes são ids do catálogo. Os marcados com * são cena animada (`receita: "motion"`, `modelo`).

| Função | O que é na fala | Recursos que servem | Evite |
|---|---|---|---|
| gancho (0 a 3 s) | a promessa, o dado, a provocação | `titulo-abertura`, `palavra-gigante`, `frase`*, `cromada`* | chamada, lista, logo |
| tese | a frase central | `tipografia`*, `frase`*, `holofote`, `aproximacao` | repetir a frase inteira |
| dado | número, prazo, percentual | `numero`, `odometro`, `grafico`, `numero`* | número sem dizer o que mede |
| virada | "mas", "só que", "o problema é" | `zoom-seco`, `apagao`, `palavra-gigante` | dois recursos grandes seguidos |
| erro | o que se faz errado, o risco | `circulo`, `palavra-gigante`, `colagem`* | tom de comemoração |
| exemplo | "imagina que…", um caso | `conversa`*, `pergunta`, `imagem-por-cima` com foto real | inventar dado ou nome |
| lista | "três coisas", "primeiro, segundo" | `topico`*, `checklist`, `pilha-cartoes`, `moldura-cartoes` | mais de 4 itens na tela |
| prova | mostra o resultado ou o equipamento | `imagem-por-cima`, `demo-e-pessoa`, `tela-dividida`, `ficha`*, `antes-depois` | imagem genérica |
| apresentacao | quem fala | `nome-cargo`, `rodape`*, `congelar`, `etiqueta-corpo` | apresentar duas vezes |
| pergunta | convida a pensar | `caixa-pergunta` | a que a legenda já mostra |
| sintese | o resumo antes do fim | `frase`*, `topico`* | texto longo |
| chamada | o que fazer agora | `cta`; `comente`* só com a palavra que a pessoa falou | promessa que ninguém fez |
| ritmo | troca de enquadramento | `zoom-seco`, `alternar_enquadramento` | mais de um zoom junto |

Trecho que se sustenta sozinho é respiro: nada além de corte e legenda.

## Texto do efeito

- Até 5 palavras. Concreto: número, substantivo, verbo. Do jeito que a pessoa fala.
- Troque todo texto de exemplo do modelo; confira com `ler`.
- Dado, nome, preço e citação só se a pessoa falou ou mandou.

| A pessoa fala | Recurso | Na tela |
|---|---|---|
| "a calibração vence em doze meses" | `numero` | 12 meses · validade |
| "todo mundo liga o detector e já entra" | `palavra-gigante` | TESTE ANTES |
| "são três erros: …" | `topico`* × 3 | um título curto por erro |
| "não é sobre ter o equipamento, é sobre confiar nele" | `tipografia`* | ter → CONFIAR |

## Ritmo

| Duração | Momentos | Distribuição |
|---|---|---|
| até 30 s | 3 a 4 | gancho, 1 ou 2 no meio, chamada |
| 30 a 60 s | 4 a 6 | gancho, 2 ou 3 viradas, síntese, chamada |
| 60 a 90 s | 6 a 8 | uma virada a cada 10 a 15 s |
| acima de 90 s | 1 a cada 12 a 15 s | com 1 ou 2 capítulos (`topico`*) |

- Abertura forte nos 3 primeiros segundos. Depois de cena de tela cheia, 5 s só de fala.
- Nunca o mesmo recurso duas vezes seguidas. No máximo 2 telas cheias por minuto.
- Escolha 2 ou 3 momentos grandes e deixe o resto respirar.
- Efeito com texto na altura da legenda: `esconde_legenda: "sim"` ou mude de lugar.

## Aula ou explicação

Use `moldura-cartoes`: a pessoa numa moldura e um quadro que se monta com a fala. Vídeo deitado, `arranjo: "direita"`; em pé, `"canto"`. Título em duas linhas, 2 a 4 itens de até 3 palavras, **cada um com uma palavra que a pessoa realmente diz**, porque é ela que faz o item entrar. Quadros seguidos começam onde o anterior termina. No fim, devolva a tela cheia à pessoa.

## Equipamento ou sistema em ação

Para mostrar um produto pelas gravações dele: uma história só, de uma pessoa usando, cada tela continuando a anterior. `tela-de-produto` para cada gravação, `letreiro-de-produto` na abertura e no fecho.

- Olhe antes: `acao: "ver"` com `mudancas: "sim"` acha onde a tela muda; com `grade: "sim"`, dá as frações para as `areas` da câmera.
- 7 a 12 s por tela, câmera parada pelo menos 2 s em cada área. A ação aparece acontecendo, a 1×; só a espera acelera.
- Um título por tela, até 8 palavras. A borda da área cai em espaço vazio, nunca em cima de texto. Letra que não se lê no celular é erro.
- Nada de dado real de cliente, e-mail ou telefone na tela.

## Como propor a etapa 2

Cada item de `propostas` tem `funcao` (as da tabela), `recurso` (id), `visual` (o texto na tela; vazio só em recurso sem texto) e `de` (segundo do vídeo final). Exemplo: `{"funcao": "dado", "recurso": "numero", "visual": "12 meses", "de": 4.2}`.

O serviço recusa item sem função, recurso inexistente, texto longo, de exemplo ou que repete a legenda: corrija o apontado e proponha de novo. Antes do cartão, diga numa frase a intenção da edição. Depois do cartão, pare, e aplique **só o que a pessoa aprovou, com aqueles textos**.

## Lista de conferência (olhando as fotos, não de memória)

1. Cada efeito tem função? Algum texto repete a legenda ou é de exemplo?
2. O rosto está livre em todos? Alguma coisa em cima da legenda?
3. Vídeo em pé: nada importante acima de 11% nem abaixo de 76% da altura.
4. Uma letra e uma cor do começo ao fim?
5. Todo número, nome, norma e preço foi dito pela pessoa?
6. Abre forte e fecha com síntese ou chamada? Há respiro depois das cenas grandes?
7. A legenda está certa nos nomes e termos técnicos?

`conferencia.avisos` traz o que o serviço mediu (texto sobre a legenda, letras ou cores demais, trecho parado). Corrija antes de mostrar; se decidir manter, diga por quê.
