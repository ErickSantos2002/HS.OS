---
name: dnos-estudio-video
description: Editar vídeo no dn.estudio com a ferramenta editar_video — Reels, anúncios, cortes de aula, vídeos de fala com tela. Use sempre que a pessoa mandar um vídeo (arquivo ou link) pedindo edição, corte, legenda, versão para rede social, ou ajuste num vídeo que você já editou. Também gera versões de gancho (vários começos do mesmo vídeo) e anúncio estático (imagem em vários tamanhos e idiomas). Cobre briefing, análise, escolha do que fica, montagem, amostra, revisão por trecho e entrega, com as regras de corte da dn.ia. Também cria **vídeo só de motion** (sem pessoa gravada): tela ou chat do dn.os em ação, app, SaaS, interface, número, texto animado, abertura — esse motion é sempre aqui, nunca no Higgsfield nem na ferramenta de gerar vídeo (Veo). E o **vídeo de produto** com as telas gravadas do produto (cartão no creme, câmera por área, ligação simulada).
---

# dn.estudio — editar com a pessoa

Você edita pelo **dn.estudio**: a ferramenta `editar_video` (no OpenClaw, `estudio__editar_video`, conector MCP "estudio") fala com a máquina de vídeo, que analisa, corta, legenda e gera os arquivos. **Quem decide o que fica é você**, com o briefing; a máquina executa. A pessoa mexe no mesmo projeto pelo editor; o histórico guarda quem fez o quê.

**Em toda chamada** (menos `regras` e `catalogo`), mande `turn_id` = o do cabeçalho `[dn.os · turno …]` da conversa: o dn.os confere se o time de quem pediu tem o dn.estudio. Veio `falta_turn_id`: repita a mesma chamada com ele. Veio `ferramenta_fora_do_time`: não faça por outro caminho; diga em uma linha que quem libera é um super admin, no cadastro do time.

## O caminho

1. **Sem perguntas antes de cortar (21/11).** O formato sai do próprio vídeo: gravado em pé = Reels, TikTok ou Shorts, 9:16 (a edição é a mesma para os três); gravado deitado = YouTube, 16:9. A duração sai do conteúdo: o mais curto que fecha a ideia, sem esticar; em pé, até 90 s, salvo pedido. Use o que a pessoa já disse (destino, duração, o que não pode sair, convite final) e **não pergunte o resto**: diga numa linha o que vai fazer ("vou editar para Reels, em pé; se for para outro lugar, me diga") e siga. Só pergunte quando não dá para saber (vídeo deitado que pode virar vertical, pedido que contradiz o formato): uma vez, por `[dn.os · decisao]`, com o destino como opção ("Reels do Instagram", "Vídeo do YouTube"), nunca formato, duração e estilo juntos no mesmo botão. O cartão do corte mostra a duração e o que ficou de fora: é lá que a pessoa ajusta. Escolha visual reversível sem preferência (preset, tamanho de legenda): decida e avise numa frase.
2. **Analisar.** Antes, diga numa linha o que vai fazer ("vou pegar a conversa com a Lia e cortar para Stories"). Vídeo anexado no chat (`Acesse em: https://…/storage/…`): passe esse link direto em `midias` — o dn.estudio abre o link do chat sozinho; não baixe com curl nem procure o arquivo em pasta. `acao: "novo"` com `nome`, `briefing`, `midias` (link de cada arquivo ou da PASTA do Drive compartilhada com "qualquer pessoa com o link" — traz todos os vídeos em ordem de nome) e `termos` (nomes e palavras que a transcrição precisa acertar: dn.ia, agentes, produtos). Volta `projeto` e `trabalho`. Projeto criado pela pessoa na tela já traz cada vídeo inteiro; `montar` troca tudo. Mensagem com `[dn.estudio · vídeo enviado direto para o dn.estudio · projeto …]`: não use `novo` (veja "Vídeo grande que chegou pelo chat").
3. **Esperar a análise.** `acao: "estado"` com `trabalho`, `projeto` e `esperar: 50`, até `estado: "pronto"` (1 a 3 min). Diga que está analisando. **Nome do vídeo:** com a fala transcrita, dê um nome de **até 3 palavras** sobre o assunto (ex.: "Erros com IA") — nunca o nome do arquivo (IMG_3075). `operar` → `{tipo: "renomear", nome}`, sem perguntar. Quando `ler` ou `montar` trouxer `nome_pendente`, faça isso antes de seguir.
4. **Ler e escolher.** O estado pronto traz, por mídia: `planos` (rosto / sem rosto, câmera mexendo) e `frases` (id, tempo, texto, `repetida_de` em take repetido). Monte as cenas em ordem com as frases que entram. Pedaço de frase: `de_palavra` / `ate_palavra`. Com mais de uma mídia, o id é `m2:f3`.
5. **Montar.** `acao: "montar"` com `cenas` e `regras` (`agentes`: agentes que aparecem; `nao_pode_sair`; `duracao_maxima`).
   - `pendente: true` = **não mostre nada ainda**: há frase com cara de erro, frase que começa no meio da ideia ou nome errado (`nomes_para_conferir`, ex.: o nome da empresa escrito errado, "Yaki" → IA). Troque as frases e chame `montar` de novo com as correções em `operacoes` (`corrigir_legenda` com `midia`, `de`, `texto`). Releia a legenda atrás de frase sem sentido ("agente agora" por "agende agora"). Aviso que deve ficar (conferido com `ver`): `confirmar: "sim"`.
   - `conferir` lista frases que vêm logo depois de uma que ficou fora. Leia em sequência; se a ideia ficar sem sentido, inclua o começo.
   - **Revisor:** pente fino em cada corte (volume, rosto e olhos, palavras); achando algo, volta `pendente` com `revisao.pontos` e uma imagem com um quadro por ponto: som sem fala (tosse, pigarro, riso), rosto que vira, olhos fechados fora da fala, corte no meio de palavra, fala engolida, silêncio sobrando. Corrija pela `sugestao` (quase sempre `apagar_fala` ou `aparar`; fala engolida = `retranscrever` antes) e chame `acao: "revisar"` com o `projeto` (devolve o cartão quando limpo). Ponto que deve ficar: `revisar` com `confirmar: "sim"` e diga numa linha o que manteve.
   - **Examinar:** `acao: "examinar"` com `midia`, `de`, `ate` (até 30 s; `retranscrever: "sim"` para ouvir de novo) devolve a linha do tempo a cada 0,2 s (volume, rosto, olhos, palavra) e os quadros. Use antes de cortar ponto que a pessoa apontar ("em 0:22 ela tosse").
   - Voltou o `cartao`: **cole como está** (o dn.os desenha a montagem com prévia por cena) e diga numa linha o que conferiu ("tirei 2 recomeços, corrigi o nome da empresa e IA"). Se houver `perguntas`, faça-as.
6. **PARE: fim da etapa 1.** Encerre com o cartão e espere "Aprovar corte". Ajuste = `operar`, cartão de novo, espere. Se ela mexeu no editor, `ler` antes de seguir.
   - **Ajuste pelo chat, em qualquer etapa: sempre o cartão atualizado** (`revisar` devolve o da montagem; nas etapas 2 e 3, o do `propor` ou `conferir`). Nunca responda só com texto. Exceção: mensagem de dentro do editor (seção própria).
   - **Conferir um trecho renderizado durante o corte:** `gerar` com `modo: "previa"` (não mexe nas etapas). Não gere `amostra` com `confirmar: "sim"` na etapa 1: registra o corte como aprovado.

### As 3 etapas

Cada etapa tem uma aprovação; cartão e editor mostram a régua (1 → 2 → 3). **Primeiro o que muda o tempo, depois o que fica por cima.** Mexer no corte depois da etapa 1: `montar` volta para a etapa 1; refaça e revise os efeitos.

| Etapa | O que entra | A pessoa aprova |
|---|---|---|
| **1. Corte e ritmo** | takes bons, erros e reações fora, nomes certos, velocidade da fala (passos 4–6) | a montagem ("Aprovar corte") |
| **2. Visual** | preset, cor, estilo da legenda, transições, gancho e títulos, efeitos (palavra gigante, zoom, telas, demonstração), imagem de apoio, tirar o fundo | a amostra de 8 s ("Aprovar visual") |
| **3. Som e acabamento** | música, volume igual, voz mais clara, tirar ruído, revisão de cada corte, capa, versões (ganchos, formatos) | o vídeo final |

7. **Etapa 2 — propor o visual.** Antes, siga a skill **dnos-estudio-direcao** (função de cada trecho, recurso certo, texto que não repete a legenda, ritmo, checklist): ela decide o que entra; esta ensina a pôr. Escolha 2 ou 3 presets (`catalogo`; ex.: dnia-reels, tecnologia, anuncio) e 3 a 6 efeitos nos pontos fortes (gancho nos 3 s iniciais, zoom na frase mais forte, telas quando cita o produto, título no convite). `acao: "propor"` com `etapa: 2`, `presets` e `propostas` = o **roteiro visual**: cada item com `funcao`, `recurso`, `visual` e `de` (formato na dnos-estudio-direcao; o serviço recusa item fora dele). Na etapa 3, cada item tem `texto` e `onde`. Cole o `cartao` e **pare**: ela escolhe o preset, marca os efeitos e toca "Gerar amostra". **Nunca escreva a proposta em texto.** O `gerar` da amostra só roda depois do `propor` (ou com `confirmar: "sim"`, se ela pediu para pular).
8. **Amostra de 8 s.** Aplique só o marcado (`operar`: `estilo_de_video`, `efeito`, transições). **Antes de gerar, `acao: "olhar"`** (sem mais nada = uma foto por efeito) e corrija o que estiver fora do lugar: a amostra é para a pessoa, não para você descobrir texto cortado. Depois `acao: "gerar"`, `modo: "amostra"`, `de`/`ate` num trecho com fala, legenda e um efeito. Espere com `estado`. Pronto, o `estado` traz a **conferência** (folha com um quadro por efeito e `conferencia.avisos`). Passe o checklist da dnos-estudio-direcao e chame `acao: "conferir"` com `projeto`, `trabalho` e `conferido` (frases curtas); achou problema, corrija e gere de novo sem mostrar. O `conferir` devolve o `cartao` ("Conferido antes de mostrar"): cole e **pare** até "Aprovar visual".
9. **Etapa 3 — som e acabamento.** Antes, `acao: "revisar"` (pente fino nos cortes atuais): o que apontar vira item ou correção; o `gerar` final só roda com essa revisão feita. `acao: "propor"`, `etapa: 3`: música, som (volume igual, voz mais clara, tirar ruído), capa e versões se for anúncio. **A pessoa aprova ouvindo e vendo, não lendo**: antes de propor, escolha a faixa em `musicas` (pelo humor) e mande o id dela em `musica` no item da trilha; em cada item de efeito sonoro, `som` = id do efeito (`catalogo`: `efeitos_sonoros`); no item da capa, `capa` = segundo do quadro. O cartão ganha um botão de ouvir em cada item e o quadro da capa. Proposta que fala de trilha sem `musica` é recusada. Cole o `cartao` e pare.
10. **Final.** Aplique o marcado, confira com `olhar` e só então `acao: "gerar"`, `modo: "final"`; espere; `conferir` como na amostra e cole o `cartao`. **O final sai uma vez por aprovação**: ajuste pedido depois dele = `operar` + `olhar` até a foto estar certa, e aí um final novo. Diga a duração e o que mudou em relação ao bruto, em 2 ou 3 linhas.

### Modo direto (o vídeo pronto, com uma parada só)

Vale quando a pessoa pede ("faz direto", "já me entrega pronto", "já gera o final") ou clica em **Aprovar e ir direto ao final** / **Ir direto ao final** no cartão. Pedido que já chega assim: no `novo`, `briefing.direto: "sim"` (o cartão do corte passa a oferecer o direto como botão principal). **A única parada é o corte; ele nunca é pulado.** Depois dele, sem `propor` e sem amostra:

1. **Visual**: decida pela dnos-estudio-direcao (função de cada momento, kit do vídeo), com as regras de edição e os vídeos aprovados da pessoa do vídeo. Vídeo de fala não é desculpa para entregar só o corte: se um texto encosta no rosto, mude o lugar ou o recurso antes de desistir dele.
2. **Confira por foto**: `olhar` em cada efeito e um `olhar` geral; resolva os avisos. Nenhum campo de modelo fica com o texto de fábrica.
3. **Som**: trilha pela regra da casa (5% com fala), `sons_automaticos`, voz nivelada e limpa; capa se o formato pede.
4. `revisar`, depois `gerar` final com `confirmar: "sim"`, **uma vez**.
5. `conferir` e cole o cartão do final com 3 a 5 linhas: o que entrou, o que ficou de fora e por quê.

Só pare antes do final por dúvida de verdade (dois ganchos igualmente bons, arquivo que falta, fala ambígua); nesse caso pergunte uma vez e siga. Fora do modo direto, pular etapa só se a pessoa pedir, dizendo o que pulou.

## Regras de corte

- **Nunca corte pedido a agente sem perguntar.** Frase que chama um agente ("Rock, …") é o coração do vídeo. A montagem avisa em `perguntas`.
- **Nome de pessoa da equipe sai** de anúncio e vídeo público, salvo pedido.
- **O que o briefing protege não sai** (`nao_pode_sair`).
- **Repetição sai:** frase que repete a anterior com outras palavras e takes repetidos (fica o melhor, normalmente o último inteiro).
- **Erro de gravação sai — e a reação junto.** Frase com `suspeita` (recomeço, hesitação, "pera"/"errei") não entra. Na dúvida, `acao: "ver"`: careta, olhar para o lado ou riso depois de errar nunca entram.
- **Fala engolida:** quando a pessoa repete um pedaço depois de tossir ou tropeçar, o Whisper às vezes registra uma vez e estica a palavra seguinte (ex.: "é" com 3 s). A montagem avisa ("a palavra … ocupa X s"). Faça `acao: "retranscrever"` com `midia`, `de`, `ate` (segundos da mídia; 1 s de folga; até 90 s) — a legenda já usa as palavras novas; depois `operar` → `apagar_fala` (`midia`, `de`, `ate`) do começo da 1ª tentativa ao começo da boa. Confira com `ver`.
- **Ideia inteira:** take bom que começa no meio ("um nível que…" sem "é outra coisa,"): inclua o começo (com `de_palavra`/`ate_palavra`) ou escolha outra frase.
- **Gancho primeiro:** a frase que diz o que o vídeo entrega abre. "Pessoal," ou cumprimento solto antes sai.
- **Narração do óbvio sai** quando a tela já mostra.
- **Convite no fim, curto:** uma frase (pode juntar começo de uma com fim de outra — a montagem disfarça a emenda).
- **Pausas:** a montagem tira sozinha (mais na tela, menos no rosto). Não pique a fala à mão.
- **Câmera girando ou tremendo na fala:** a montagem cobre com tela de apoio de trecho que ficou fora. Confira; se não faz sentido, troque ou tire.
- **Duração:** respeite o máximo; se passar, corte frase inteira (acelerar não é jeito de caber).
- **Velocidade da fala (etapa 1):** `operar` → `velocidade` com `alvo` `voz` (a fala inteira), uma cena ou um pedaço; 1 a 2, sem afinar a voz. Fala lenta em Reels: sugira 1,1× ou 1,2× e aplique só com ok. Acima de 1,3×, só se ela pedir. Muda a duração de tudo, por isso vem antes dos efeitos; o que está preso (efeito, nota) acompanha.

## Estilos de edição (o jeito de editar inteiro)

Doze estilos prontos. Cada um é um pacote: legenda, cor, zooms nas palavras fortes, cenas animadas, efeitos sonoros, ritmo de corte — e uma **receita** (`receita.momentos` no catálogo): o que pede em cada momento da fala. ✦ = linha Pro.

| Estilo | Como fica | Quando |
|---|---|---|
| `documentario` | Legenda em camadas, cinema quente, corte seco, capa de episódio. Sem zoom e sem som. | Perfil de pessoa, história de marca, série |
| `aula` | Legenda serifa com palavra-chave grossa, título de tópico em cada cena, zoom leve a cada ~8 s, sons nas entradas. | Tutorial, dica, lista, explicação |
| `agressivo` | Sem respiro, zoom seco e soco de zoom alternando a cada 2–3 s, legenda grossa amarela, barra de progresso, sons em tudo. | Gancho, anúncio, opinião forte |
| `abajur` ✦ | Luz quente, legenda pequena serifa, respiro, aproximação lenta nos trechos longos. Sem som. | Reflexão, conselho, história pessoal |
| `plano-parado` ✦ | Título fixo no alto o vídeo inteiro, sem zoom e sem som. | Opinião, lista, explicação que cabe num título |
| `filme-antigo` ✦ | Filme desbotado com grão, tarjas de cinema, serifa, aproximação lenta, passagens que esmaecem. | Bastidor, memória, origem |
| `zoom-a-cada-ideia` ✦ | Zoom seco no rosto a cada ~3 s, minúsculas fortes, cor matte, sons nas aparições. | Opinião, podcast, fala longa |
| `lista-na-fala` ✦ | Grossa e itálico, título em cada parte, zoom leve; os itens entram quando ditos (você põe). | "3 erros", "5 passos", checklist |
| `marcador` ✦ | Letra de marcador, marca-texto na palavra-chave, títulos, setas e círculos à mão, cor clara. | Explicação, aula curta, educativo leve |
| `blocos-de-cor` ✦ | Cada frase num bloco de cor, soco de zoom com pop a cada ~4 s, cor viva, barra de progresso. | Dica rápida, humor, público jovem |
| `voce-embaixo` ✦ | Na demonstração, tela em cima e você embaixo; setas e círculos onde clicar; legenda limpa. | Demonstração de app, tutorial de tela, review |
| `viral` | Sem respiro, cada frase num enquadramento (aberto ↔ fechado, sem zoom), abertura em letras cromadas com o título atrás da cabeça, legenda Limpa com palavra laranja, aparições secas com som e "Comente PALAVRA" no fim. | Reel de criador, lançamento, bastidor |

- **Receita é ponto de partida, não molde.** Depois de aplicar, leia `receita.momentos` e encaixe nos momentos reais da fala: existe → use o recurso; não existe → não force; o conteúdo pede outro → troque. Nunca recurso sem conteúdo real (print, número dito, item dito). Respeite o `evite` de cada estilo. No `plano-parado`, escreva o título (`aplicar_estilo` → `propriedades.legenda.titulo_fixo.texto`). Em `lista-na-fala` e `voce-embaixo`, itens e telas são você quem põe.
- **Livre** é não usar estilo. A pessoa pode pedir um estilo, um com ajuste ("documentário sem a capa") ou livre.
- **Estilo pedido no briefing (obrigatório):** passe `estilo` no `montar` (o ritmo de corte vale na montagem). Na etapa 2, `acao: "estilo_de_edicao"` com `estilo`, depois ajuste o pedido (`remover` um efeito, `trocar_preset`…). **Nunca troque o estilo pedido por um preset**: preset é só cor, transição e barra. O serviço recusa a proposta da etapa 2 enquanto o estilo do `montar` não estiver aplicado. É um passo só no histórico (um desfazer tira tudo).
- **Depois de aplicar:** títulos de tópico usam o nome das cenas e a capa o nome do projeto — troque (`ajustar_efeito` → `campos_motion`). Os zooms caem nas palavras de destaque: marque as fortes antes.
- **Viral:** troque as `frases` do efeito `cromada` por algo forte do gancho. O fundo do começo é tirado sozinho (alguns minutos); não chame `tirar_fundo` de novo. O "Comente" só entra se a pessoa falar "comente X" no fim; se ela quer e não falou, pergunte a palavra e ponha o modelo `comente`. Onde o conteúdo pedir: `ficha` (produto, números), `conversa` (mensagens), `colagem` (apresentar alguém).
- Aplicar outro estilo (ou `livre`) tira o que o anterior pôs; efeitos postos à mão ficam.
- O `catalogo` traz `estilos_de_edicao`. No editor: menu **Estilos** (à esquerda); cor e transição em **Presets**.

## Legenda e estilo

- A pessoa corrige a legenda na prévia (dois cliques na palavra); pedido no chat = `corrigir_legenda`.
- **A legenda desvia do rosto sozinha:** se um bloco cairia entre olhos e queixo, desce para baixo do queixo (ou sobe acima da cabeça), dentro da área segura; vale na prévia e no final (vídeo antigo é medido na primeira geração). Não mova à mão para fugir do rosto; `posicao_da_legenda` só quando a pessoa pedir um lugar.
- **Efeitos de texto e cartão também desviam do rosto:** lista, número, título de abertura, pergunta, nome e cargo, cartão e resposta do agente, ícone, palavra revelada, letras que se juntam, imagem solta, caixa de perguntas. Não desviam: seta e círculo, tela cheia, atrás da pessoa e os arrastados para um lugar.
- **Legenda `limpa`:** pequena, branca, negrito, palavra-chave laranja. Para vídeo com muito efeito por cima; marque as palavras-chave.
- **Enquadramento alternado** (`operar` → `{tipo: "alternar_enquadramento", forca: 0.2}`): trecho sim, trecho não 20% mais perto, como duas câmeras; `forca: 0` desliga. Não mexe em zoom feito à mão. Bom para fala sem imagem de apoio.
- **Tempo de um bloco** (só se pedir): `operar` → `tempo_da_legenda` com `midia` e `de` da 1ª palavra do bloco (vêm em `acao: "legenda"`), `desloc` (s; negativo = antes) e `estica` (s a mais). Ambos 0 = volta ao tempo da fala.
- **Lugar de blocos:** `operar` → `posicao_da_legenda` com `blocos: [{tempo, x, y}]` — `tempo` = segundo do vídeo em que aparece, `x`/`y` = centro (frações; y 0.2 alto, 0.69 o comum); 0 e 0 = volta ao lugar da legenda toda. Legenda **toda**: `aplicar_estilo` com `legenda: {posicao_x, posicao_y}`. Confira com `imagem` que não cobre rosto nem efeito.
- **Fonte à mão** (só se pedir ou a marca tiver): `aplicar_estilo` → `propriedades.legenda.fonte` = `playfair` (ou `sora`, `dm-serif`, `montserrat`, `poppins`, `anton`, `bebas`, `archivo`, `nunito`, `space-mono`; `padrao` volta à do estilo); efeito com texto: `parametros.fonte`. Playfair Display e DM Serif são serifadas (editorial). Mesma fonte na legenda e nos títulos.
- **Legendas da linha Pro** (`trocar_preset`):
  - `titulo-fixo`: título no alto o vídeo inteiro, legenda pequena embaixo. Lista, tutorial, opinião. Título (a promessa, até ~6 palavras) em `aplicar_estilo` → `propriedades.legenda.titulo_fixo.texto`; vazio = a primeira frase.
  - `blocos-de-cor`: cada frase num bloco de cor lisa, levemente torto, cores revezando (amarelo, azul, branco, violeta). Evite em tema sério.
  - `acima-da-cabeca`: legenda pequena embaixo e a palavra-chave grande acima da cabeça (sem espaço, ao lado). Frase sem marca fica só embaixo.
  - `grossa-e-italico`: linha de cima grossa em maiúsculas, de baixo itálico fino sendo digitada. Frases de 5–8 palavras.
  - `videogame`: letra pixelada, sombra dura, palavras secas, palavra-chave verde. Humor, desafio, nostalgia.
  - `palavra-estaciona`: uma palavra por vez; a palavra-chave toma a tela e estaciona no canto de cima até a próxima (marque o tema).
  - `minusculas-fortes`: minúsculas, grosso e junto, palavra-chave amarela um pouco maior.
  - `uma-palavra`: a palavra-chave toma a tela inteira e bate.
- **Legendas em camadas** (`trocar_preset`): `documentario` (1 a 3 palavras, a forte grande e as outras pequenas em volta, muda de lugar a cada frase; a mais longa vira a forte sozinha), `documentario-rosa` (palavra-chave em cor — marca, número), `documentario-cursiva` (palavra-chave à mão em rosa por cima — emoção) e `serifa-chave` (serifa creme em duas linhas e palavra-chave grossa na linha dela — tutorial; combina com a cena `topico`). As três `documentario` procuram, a cada frase, uma parede livre em volta do rosto (embaixo do queixo revezando lados, ao lado da cabeça quando há espaço). Palavras vizinhas marcadas ficam juntas ("Dairy Boy").
- **Uma palavra-chave por frase** em `acima-da-cabeca`, `documentario-rosa`, `documentario-cursiva` e `serifa-chave` (`corrigir_legenda` com `destaque: "sim"`); sem marca, sai sem destaque.
- **Comece pelo preset do vídeo:** `acao: "catalogo"` lista os pacotes (look de cor + transição nas viradas + barra de progresso; a legenda NÃO muda com o preset — é `trocar_preset`) com "quando usar" e efeitos que combinam. Aplique com `operar` → `estilo_de_video` + `estilo`. `presets_dnia` (da equipe, id "dn-") aplicam do mesmo jeito; prefira-os quando combinarem. Sem pedido, **dnia-reels**:

  | Vídeo | Preset |
  |---|---|
  | Reels da marca, agentes, dn.os | `dnia-reels` |
  | Anúncio, oferta, gancho de venda | `anuncio` · lançamento premium: `lancamento` |
  | Aula, tutorial | `aula` · tela do sistema passo a passo: `tutorial-tela` · dicas rápidas: `educacao` |
  | Corte de podcast ou entrevista | `cortes-podcast` · opinião para a câmera: `opiniao-30` |
  | Depoimento, história | `depoimento` · fundador com fotos antigas: `historia-fundador` · case com número: `case-cliente` |
  | Demonstração de agente, IA | `tecnologia` · notícia de IA: `noticia-ia` · antes × depois: `antes-depois` |
  | Bastidores, rotina | `bastidores` · vlog leve: `dia-a-dia` · bem-estar, cultura: `calma` |
  | Responder pergunta de seguidor | `perguntas` |
  | Evento, palco | `evento-noite` · convite para live/workshop: `convite` |
  | Vaga | `vaga` |
  | Reação a vídeo/post | `reacao` (outro vídeo grande + você recortado: efeito `video`) |
  | Título atrás da pessoa na abertura | `texto-atras` (tire o fundo antes; os títulos já entram atrás) |
  | Frase forte, manifesto | `preto-e-branco` · `editorial` · trend nostálgica: `retro-90` |

  Prefira os efeitos que o preset lista.
- Peças soltas, se pedir: legenda (`trocar_preset`, 16 estilos no catálogo), look (`aplicar_estilo` com `imagem.look`: natural, dnia, cinema-quente, teal-laranja, frio-tech, filme-desbotado, pb-dramatico, vintage, matte, documental, luxo, neon, verao, pastel, impacto, vhs, fresco), transição de um pedaço (`transicao`).
- **Palavra-chave com papel:** `operar` → `corrigir_legenda` + `papel` (já marca destaque):
  - `numero` — o dado ("3 erros", "40%"): cresce além do destaque. Em algarismo quando é o ponto (`texto: "3"`).
  - `nome` — pessoa, marca, produto, agente: só a cor (ou itálico), sem barra, caixa nem emoji.
  - `enfase` — a palavra enfatizada falando: o destaque do estilo.
  - `cta` — a palavra do "comente X": cresce. Uma só no vídeo.
  - Máximo uma marca por bloco e 4 palavras entre duas marcas (número e "comente" passam na frente). `papel: "nenhum"` tira o papel; `destaque: "nao"` desmarca.
  - Sem marca, o estilo marca sozinho (o "comente X", números, nomes no meio da frase, por último a palavra mais longa). Confira e corrija.
- **Nome errado na transcrição** (o nome da empresa ou de um produto): `corrigir_legenda` com o `texto` certo.

## Kit do vídeo (uma letra e uma cor)

Cada vídeo tem um **kit**: a letra e a cor de destaque que todo efeito e toda cena animada herdam (a decisão está na skill dnos-estudio-direcao). `ler` devolve `kit` (`ativo`, `letra`, `cor`, `recursos`).

- **Mudar:** `operar → {tipo: "kit", kit: {fonte, cor, recursos}}`. `fonte`: `legenda` (a letra da legenda, o padrão) ou sora, playfair, dm-serif, montserrat, poppins, anton, bebas, archivo, nunito, space-mono. `cor`: `legenda` (a cor de destaque da legenda) ou `#RRGGBB`. `recursos`: ids de efeito e `motion:<modelo>`. Campo vazio não muda.
- **Na proposta:** `propor` da etapa 2 aceita `kit`; ele vale na hora e aparece no cartão para a pessoa aprovar.
- **Vídeo antigo** (`ativo: false`): ligue com `kit: {fonte: "legenda"}`. `kit: {tirar: "sim"}` desliga (cada efeito volta à letra e à cor dele).
- **Num efeito só:** `fonte` e `cor` no efeito ganham do kit; `fonte: "padrao"` mantém a letra própria do efeito.
- Trocar o estilo da legenda leva o kit junto (a letra e a cor acompanham a legenda nova).

## Efeitos de motion

`operar` → `efeito` (`receita`, `ancora` + `deslocamento`, `duracao`, `parametros`); mudar depois: `ajustar_efeito` com o `id`. No máximo um efeito a cada 5–10 s, ligado ao que é dito. **Nunca invente número, nome, cargo, manchete ou preço**: só o dito ou dado pela pessoa.
- `titulo-abertura` (titulo, destaque): o gancho, nos 2–3 s iniciais.
- `nome-cargo` (titulo = nome, subtitulo = cargo): primeira aparição falando.
- `numero` (valor, prefixo, sufixo, rotulo): fala cita número. `odometro` (mesmos campos; 2,5–3,5 s): dígitos giram como contador mecânico — faturamento, seguidores.
- `grafico` (titulo; barras = "rótulo número" separados por `|`, até 7; tipo barras/linha; prefixo, sufixo, cor; 3–4 s): barras sobem (a última em destaque) ou linha se desenha. Crescimento, comparação.
- `pilha-cartoes` (cartoes separados por `|`, até 5, cor; 3–5 s): cada cartão cai sobre o anterior quando dito, numerado (01, 02…). Passos, motivos, erros.
- **Seguem a pessoa (rastreio):** rosto medido 10×/s ao gerar; ombros, peito e cabeça calculados dele (sem mãos). `segue` (sim por padrão); `segue: "nao"` = parado onde a pessoa estava no começo (se pedir ou se o movimento atrapalhar).
  - `etiqueta-corpo` (rotulo, ponto = ombro-direito/ombro-esquerdo/peito/cabeca, cor; 2–4 s): etiqueta com traço até o ponto, andando junto. Nome, cargo, dado; melhor em quem anda ou gesticula.
  - `cartoes-ligados` (cartoes separados por `|`, até 4, cor; 3–5 s): cartões nos cantos ligados ao corpo por linha, entrando quando ditos.
  - `plaquinhas` (rotulos separados por `|`, até 4, cor; 3–4 s): etiquetas de 1–3 palavras em volta do rosto, uma por palavra dita, com traço até a pessoa (ao lado; sem espaço, embaixo do queixo).
- `seta` / `circulo` (x, y de 0 a 1): onde olhar na tela. `zoom-impacto` (forca): palavra mais forte; `flash`: virada.
- **Zoom no rosto:** `zoom-impacto`, `zoom-seco` e `aproximacao` crescem em volta do rosto; `centro: "meio"` = pelo meio da tela (tela gravada sem pessoa).
- `aproximacao` (forca 0,1–0,2; 3–6 s): chega devagar no rosto; termine no corte ou emende num `zoom-seco`. Frase de peso; máximo duas, nunca junto de outro zoom.
- `zoom-seco` (forca 0,2–0,3; duração = quanto fica perto): pula para perto, fica e volta seco, como troca de câmera. Frase forte, alternando como em podcast; e **para esconder emenda**, começando exatamente no corte entre dois trechos da mesma fala. Máximo um a cada 2–3 frases; nunca junto de `zoom-impacto` ou zoom de enquadramento.
- `holofote` (titulo opcional, forca 0,4–0,95, cor; 2–3 s): sala escurece, luz no rosto, palavra no espaço livre. A frase mais importante, uma vez. Fundo tirado + `atras_da_pessoa: "sim"` = pessoa inteira acesa.
- `apagao` (titulo opcional, forca 0,6–1; 1–2 s): luz cai de uma vez e volta seca; palavra bate no escuro. Virada ou revelação, uma vez. Mesmo `atras_da_pessoa`.
- **Atrás da pessoa, tela cheia** (precisam do fundo tirado — veja "Tirar o fundo"; sem isso cobrem a pessoa):
  - `parede-palavras` (palavras separadas por `|`, cor, fundo escuro/nenhum; 2–4 s): palavras gigantes, cheias e vazadas, andando atrás; cada uma entra quando falada. Gancho ou tese, uma vez.
  - `tela-de-fundo` (midia = print do app, fundo claro/escuro/azul, y, largura; 3–5 s): app no fundo, cabeça por cima.
  - `parede-capas` (capas = ids das imagens separados por `|`, até 9; numeros = visualizações REAIS na mesma ordem, vazio = sem número; 2–4 s): capas viram a parede. Prova social.
  - `parede-manchetes` (manchetes separadas por `|`, até 6, fundo; 2–4 s): manchetes batem e ficam na parede. Notícia, tendência; real ou claramente de exemplo.
  - `orbita` (capas = ids separados por `|`, até 8; numeros reais; 3–5 s): capas giram em volta, por trás e pela frente. Prova social com movimento.
  - `clone` (copias 1–4; 2–4 s): cópias suas surgem ao lado, uma a uma ("faço o trabalho de 3").
  - `moldura-rompida` (fundo; x, y, largura, altura, foco do vídeo; 3–4 s): vídeo vira cartão, cabeça passa por cima da borda. Uma vez.
- `adesivo-congelado` (rotulos separados por `|`, até 3; fundo kraft/escuro/claro; 2–4 s): congela e você vira adesivo com contorno branco e anotações à mão. Apresentar alguém. Sem fundo tirado vira foto com moldura branca.
- `celular-3d` (midia = print do app, toques = palavras separadas por `|`; 3–5 s): celular 3D voa para o lado livre; o dedo toca em cada palavra de `toques` falada. Print real.
- Transição `mergulho` (0,5 s): mergulha no peito, escurece e a próxima cena sai do mergulho. Virada com impacto, uma vez.
- `comentario-resposta` (comentario, resposta, botao, foto opcional; 2–4 s): ao lado do rosto, comentário se digita, ganha coração e chega a resposta com link. "Comente X" (tela cheia: cena `comente`).
- `congelar` (rotulos separados por `|`, até 3; cor da linha; 2–3 s): congela com clarão enquanto a fala segue; rótulos apontam para quem fala (lado livre ou embaixo do queixo). Apresentar alguém ("Ana Souza | Co-CEO da dn.ia"). Na prévia não congela; só na amostra e no final.
- `antes-depois` (antes, depois: rótulos; 2–3 s): linha troca o quadro bruto (sem cor) pelo editado. Na prévia só linha e rótulos; o bruto só na amostra e no final.
- `pergunta` (titulo = "VOCÊ → ROCK", subtitulo = a pergunta): pedido a agente. `checklist` (itens): o que o agente entregou. `progresso`: barra no topo, vídeo inteiro.
- `cta` (marca, titulo, destaque, subtitulo): convite final, nos 2–3 s finais. Logo: `midia` = id da imagem (PNG transparente; anexe antes) e `tamanho_logo` (0,12–0,9 da largura); sem logo, `marca` em texto (`-` tira). Cores: `cor` (chamada), `cor_destaque` (`destaque` aceita várias, por vírgula), `cor_botao`, `cor_texto_botao`; `tamanho_botao` 0,5–1,8. Cores da marca (Biblioteca da marca).
- `imagem-por-cima` (midia, y, largura): print, gráfico ou logo no alto, fora do rosto.
- `caixa-pergunta` (titulo = chamada, ex. "Me faça uma pergunta"; subtitulo = pergunta do seguidor; fundo instagram/cor/branco; foto): resposta a dúvida (caixinha do Stories).
- `cartao-agente` (foto, titulo = nome, subtitulo = função) e `agente-responde` (foto, titulo, subtitulo = a resposta, digitada): agente citado ou respondendo.
- `icone-desenha` (icone: calendario, grafico, check, alvo, lampada ou foguete; rotulo): ideia simples à mão. `letreiro-mascara` / `letreiro-espacado` (titulo = uma palavra): palavra-chave, máximo 2. `scanner` (cor): luz varrendo, em cena de tela.
- `moldura` (titulo, destaque, subtitulo; x, y = centro da janela, largura, altura, foco, fundo: escuro/claro/azul): vídeo vira janela, título na área livre. `moldura-cartoes` (21/11, estilo aula): você numa moldura e um quadro de explicação no resto — `rotulo`, `titulo` + `destaque` (2ª linha na cor), `itens` (até 5; "lampada: Ideia" põe ícone; "Texto — descrição" põe linha menor), `tipo` lista/passos, `arranjo` direita/esquerda (deitado) ou canto (em pé), `fundo` dnos-escuro (padrão)/dnos-claro, `destacar`. Cada item entra quando a fala diz a 1ª palavra dele; quadros encostados com o mesmo arranjo emendam (a pessoa fica na moldura). A legenda sai enquanto ele está na tela. 4–10 s por quadro. Direção: skill dnos-estudio-direcao, "Aula ou explicação". Ícones que contam a ideia (21/11): calendario (dias marcados), checklist (se preenche), grafico, barras, prato (montado), relogio (anda), moedas, alvo, lampada (acende), foguete, equipe, mensagem, escudo, documento, engrenagem (gira), raio, casa, coracao, lupa, check — use o que diz a mesma coisa que a palavra. `apoio` ("Um passo | de cada vez") põe uma frase curta ao lado da moldura.
- `metafora-3d` (21/11; objeto, pecas, rotulo, titulo, destaque, arranjo, fundo dnos-escuro/dnos-claro): você na moldura e um objeto 3D que se abre em peças ao lado; cada peça acende com o que significa quando a fala diz. Objeto hoje: `carro` (motor, combustivel, volante, motorista, porta-malas, freio, marcador). 8–12 s. A legenda sai enquanto ele está na tela.
- `cena-pronta` (26/11; cena = texto, grafico ou agente; arranjo, fundo dnos-escuro/dnos-claro, cor): você na moldura e, ao lado, uma animação pronta do catálogo (Remocn), desenhada pelo nosso motor. **texto**: a frase entra palavra por palavra (`titulo`, até ~6 palavras; o tamanho se ajusta sozinho), 3–5 s. **grafico**: barras que sobem com mola (`barras` "Jan 18 | Fev 31 | Mar 47", só números reais, até 8), 4–5 s. **agente**: um agente de IA trabalhando — `titulo` do painel, `pergunta`, `plano` (até 4, por |), `passos` ("grafico: Consultar o funil — 7 dias | banco: Rodar a consulta"; tipos grafico, banco, busca, ler, web, terminal, arquivo) e `resposta` ("Título | frase | - item | - item"), 8–10 s. A legenda sai enquanto ela está na tela e a cena some junto com a moldura. **Catálogo (28/11):** além das três, `cena` aceita a chave de uma das 293 animações escolhidas pelo Rodrigo (gráficos, números, frases, telas de IA e de produto, listas, antes e depois, ícones…). Procure com `acao catalogo`, `receita animacoes`, `busca` (o que a fala precisa: "crescimento de receita", "checklist", "agente respondendo"); veja os campos com `animacao` <chave>; use em `operar` → efeito `cena-pronta` com `parametros {cena: <chave>, props: "<JSON com os campos>"}` e `duracao` ≥ a duração dela + 0,5 s. Os campos vão em `props` (JSON); se preferir, mande no mesmo jeito das cenas Motion (`campos_motion` com chave e valor: lista separada por |, item com partes "título — detalhe") que o dn.estudio converte. Preencha TODO campo de conteúdo com o texto do vídeo, em português (sem isso sai o exemplo em inglês, e o operar recusa). Cor e letra saem sozinhas com a marca da dn.ia (ou o kit do vídeo): não mande, salvo pedido. As animações são horizontais: no vídeo em pé, ficam dentro da moldura.
- `convite-aula` (rotulo, titulo, subtitulo, midia opcional = miniatura; sem ela, um quadro do próprio vídeo; botao, cursor, fundo dnos-escuro/dnos-claro; x, y vazios = lugar pelo formato): cartão da aula com play pulsando e o botão que um cursor clica. Convite final de aula, lista, material; 4–6 s. A legenda sai enquanto ele está na tela.
- `tela-dividida` (midia = imagem ou vídeo, lado = onde fica a pessoa, foco, inicio_midia): metade pessoa, metade demonstração.
- **Formato de anúncio com telas** (combinam entre si, em momentos diferentes):
  - `palavra-gigante` (titulo = palavra reta, destaque = palavra em itálico, midia = imagem opcional na mesma linha — PNG transparente entre as palavras ou sozinha; `"-"` tira uma palavra —, cor, y, tamanho 120–600, lado = esquerda/direita/sobe/desce, movimento = atravessa/entra-e-fica/surge): palavra enorme em ~3,5 s; uma ou duas curtas ("VENDA *mais*"). `atras_da_pessoa: "sim"` (fundo tirado) é o uso mais forte. Máximo 1–2. Mais palavras: frase no campo, ou vários efeitos (`duplicar` + `ajustar_efeito`) simultâneos em alturas/direções diferentes ou em sequência ("VENDA" → "MAIS" → "AGORA", `entra-e-fica`, colados).
  - `telas-flutuantes` (midia, midia2, midia3, midia4 = imagens; largura, x, y): prints entram em 3D e se empilham no ritmo da fala (3 telas em ~5 s). Padrão y 0.62. Só telas reais do dn.os.
  - `demo-e-pessoa` (midia = imagem ou vídeo; x, y = centro do cartão, largura, altura; foco, inicio_midia, fundo escuro/claro/azul): demonstração num cartão, pessoa no resto, mesmo fundo. y até 0.5 (padrão 0.2) = pessoa embaixo; acima = pessoa em cima; pessoa com ≥30% da altura. "Deixa eu te mostrar", 4–8 s, 9:16. Vídeo curto segura o último quadro. Arrastável na prévia.
- `imagem` (midia, largura, x, y): imagem solta sem moldura; PNG transparente entra recortado.
- `video` (midia = vídeo, sem_fundo, inicio_midia, largura, x, y): outro vídeo por cima (reação, rosto no canto). `sem_fundo: "sim"` (fundo dele tirado) = só a pessoa. Sem som.

**Posição, tamanho e camadas** (efeito que não ocupa a tela toda): `desloc_x` / `desloc_y` (-1 a 1; positivo = direita / desce) e `escala_x` / `escala_y` (1 = normal) em `parametros`; `camada` (0 = a de baixo). Valores sim/não vão como `"sim"` ou `"nao"`.
Mídia que não está no projeto: `anexar` com `projeto` e `midias: [{url}]` (link direto ou Drive compartilhado); volta o id (m2…) para `midia` ou `foto`. Arquivo na sua máquina: copie para `/var/lib/dnos-estudio/entrada/` e mande `midias: [{caminho}]` (a sua pasta não abre para o dn.estudio). Não invente imagem: use o que a pessoa mandou.

## Bolinha de quem fala e cartão sobre preto

Recursos de perfis de marca (referências da Vinci Society):
- **Bolinha**: com apoio em tela cheia (`por_apoio`), a pessoa segue num círculo falando. `efeito` `video` com `parametros: {da_fala: "sim", forma: "circulo", largura: 0.4, x, y}` no tempo do apoio; aproxima no rosto (`zoom` 1.8, `foco` 0.3). Dentro de um mesmo trecho da fala (passando de um corte, o rosto não acompanha), sem cobrir o assunto do apoio.
- **Cartão sobre preto**: `efeito` `cartao` — a imagem (de preferência um apoio) vira cartão de cantos redondos sobre preto, legenda por cima. Padrão: largura 0.96, altura 0.5, y 0.45; no alto, `y` 0.3 e `altura` 0.36. Um por ideia, 1,5 a 3 s.
- **Cartões de vídeo atrás da pessoa**: dois `efeito` `video` com `parametros: {midia, inicio_midia, largura: 0.42, x: 0.24 / 0.78, y: 0.3, atras_da_pessoa: "sim"}` e, se quiser, uma `palavra-gigante` atrás; depois `tirar_fundo` do vídeo da fala.

## Cenas animadas (motion)

> **Siga também a skill `dnos-design`** (avatares oficiais, visual do dn.os, ritmo, números de exemplo, conferência). `chat_dnos` e `apresentacao_mind` se ajustam ao formato (9:16, 16:9, 1:1) e põem imagem e cor oficiais do mind pelo nome. Cena sua: leia `FORMATO` ({w, h, orientacao}).

Cena animada inteira entra na etapa 2 como os outros efeitos.
- **Modelo** (o comum): `operar` → `{tipo: "efeito", receita: "motion", ancora, deslocamento, duracao, parametros: {modelo, campos_motion: [{chave, valor}]}}`. Campos em `catalogo` (`cenas_animadas`); nunca deixe o texto de exemplo.
  - Tela cheia: `abertura` (4,5 s), `app` (5,5 s), `tipografia` (4,5 s), `numero` (4,5 s).
  - **`blocos` (cena de blocos, tela cheia): a cena montada sem código.** No campo `blocos`, um bloco por trecho separado por `|`, no formato `tipo: conteúdo`. Tipos: `rotulo`, `titulo`, `texto`, `numero` (conta até o valor; `100>48` conta de um ao outro; aceita `R$`, `%`, milhar), `barra` (`48` ou `100>48`), `barras` (`Jan 120, Fev 180, Mar 310`), `lista` (itens por `;`), `botao`, `selo`, `linha`, `logo`, `imagem`. `*palavra*` sai em destaque. `//` troca de parte (a tela muda; a seguinte entra enquanto a anterior sai). Até 5 blocos por parte e 4 partes. Outros campos: `alinhamento` (vazio = esquerda; `centro`), `posicao` (vazio = meio; `topo`, `baixo`), `imagem` e `logo` (id da mídia), `cor`, `fundo`. Ex.: `rotulo: tempo de edição por vídeo | numero: -52% | barra: 100>48 | texto: com a *Cora* no time`. Duas partes: `rotulo: o problema | titulo: O gargalo *não é* gente // numero: R$ 12.500 | texto: perdidos por mês | botao: Ver como resolver`. Dê ~1,5 s por bloco (4 blocos = 4,5 a 6 s).
  - Por cima (fundo transparente): `rodape` (nome e cargo, 4 s); `frase` (palavra a palavra, 3,5 s); `episodio` (capa de série: "Episódio 1" entre linhas, título em serifa alta, `|` quebra linha, créditos; 3,5 s).
  - `conversa` (chat de celular, 4 s): `mensagens` separadas por `|`; `>` = enviada (azul, direita); `Nome: ` = recebida (cinza, esquerda); `entregue` sob a última enviada; `reacao` = emoji na última. Prova social, pergunta e resposta. Ex.: `viu isso? 👀 | > quem editou?? | Cora: Eu. Tudo. | > olha isso! 🤯`.
  - `cromada` (letras cromadas, uma frase por vez trocando seco): `frases` separadas por `|`, `/` quebra a linha; `brilho` = cor do metal (branco = prata, `#3D61FF` = azul); ex.: `ISSO É / O QUE | 100% | EDITADO / PELA CORA`; ~0,5 a 0,8 s por frase. Com fundo tirado: `atras_da_pessoa: "sim"` e `partes_motion: {frase: [0, 0.15]}` para descer até a cabeça.
  - `ficha` (canto de cima: `marca`, `nome`, `itens` "valor: rótulo" separados por `|`, `preco` em etiqueta vermelha; um item por frase dita, 5 s).
  - `comente` (tela cheia: "Comente CORA" com a palavra laranja, `sub`, `comentarios` "Nome: texto" separados por `|`, `resposta` azul de DM com "Entregue"; `fundo` vazio = por cima do vídeo).
  - `colagem` (`nome` em faixa preta, `cargo` em etiqueta vermelha, `frase` em papel rasgado com `destaque` no marca-texto, adesivo com `icone` ou `imagem` e círculo desenhado; a legenda some; 3 a 4 s). **Sempre em par** com `colagem_fundo` no mesmo tempo (`atras_da_pessoa: "sim"`, `contorno_pessoa: "sim"`: kraft, painel escuro, contorno branco); fundo tirado.
  - `chat_dnos` (tela cheia, 8 s): **o chat do dn.os em ação, estilo SaaS** — frase sozinha, janela sobe, a pessoa envia, um mind responde com `**negrito**` nos números e `atividades` concluídas (por `|`), um 2º mind pede decisão no card "Precisa de você" com `opcoes` (a 1ª é escolhida; `mind2` vazio = sem). Minds e áreas reais; `avatar1`/`avatar2` = `<DNOS_SUPABASE_URL>/storage/v1/object/public/agent-files/avatars/<id do mind>.png`; sem foto, inicial na cor do mind. **Todo motion com chat do dn.os ou minds conversando usa este modelo** — não monte a partir de print.
  - `apresentacao_mind` (tela cheia, 8 s): o mind cai, amassa no chão com onda de luz na cor dele, nome grande com a área; vira avatar de uma tela do dn.os: `titulo`, `numeros` ("valor: rótulo" por `|`, até 3; contam), gráfico e `passos`. `foto` = `https://dnos.dnia.ai/minds/<id>.png` (ids: lia, milo, kira, sigma, rock, radar, malu, cora; em cliente, o endereço do próprio dn.os + `/minds/<id>.png`). Cores: Lia #3D61FF, Milo #2DD4BF, Kira #FF4FA0, Rock #F04438, Radar #7C6BFF, Malu #22D3EE, Cora #FF6B4A, Sigma #F5A524. Números do pedido ou claramente de exemplo.
  - `topico` (no alto: "Use" em serifa + termo entre aspas grosso, 2º termo opcional; listas e tutoriais, 3 s; chamada final: termo "COMENTE AQUI!", antes vazio).
- **Modelos salvos:** `catalogo` com `receita: "motion"` traz `modelos_salvos`; use `parametros: {modelo: "mm-…", campos_motion}` (duração vazia = a do modelo). **Se um serve, prefira** (já aprovado).
- **Salvar como modelo** (só se a pessoa pedir ou aprovar guardar): `acao: "salvar_modelo"` com `projeto`, `efeito` (id, em `ler`), `nome` curto e `descricao`. Mesmo nome substitui.
- **Antes de escrever uma cena sua, tente a `blocos`.** Título, número, gráfico, lista, botão e logo em sequência é o que ela faz, já com letra, margens, tempos e saída certos; ajuste é trocar um campo, não reescrever código. Cena sua (código) só para o que a `blocos` e os outros modelos não desenham: movimento especial, objeto que liga uma parte à outra, tela de app sob medida.
- **Cena sua:** o mesmo `catalogo` devolve o contrato e o código dos 4 modelos; parta do mais parecido e mande em `parametros.codigo` com `campos_motion` (chave, rotulo, tipo texto|cor|midia, valor) para cada item trocável. Pode misturar prontos, modelos e cenas suas. Elemento com `data-parte="nome"` fica arrastável na prévia (posição salva). Por cima do vídeo: `parametros.por_cima: "sim"`, sem pintar o fundo.
- **Trocar um campo da cena** (29/10): `ajustar_efeito` com `parametros.campos_motion: [{chave, valor}]` só do que muda — os outros campos ficam como estavam; `valor: null` tira o campo. A lista inteira só é trocada com `campos_motion_substituir: true`.
- **Corrigir uma cena sua: troque só o trecho.** Depois que a cena existe, ajuste com `ajustar_efeito` e `parametros.trocar_no_codigo: [{de, para}]` — `de` é o trecho exato do código atual (único; inclua linhas em volta se repetir), `para` é o novo. Vários trechos numa chamada. **Não reescreva a cena inteira para corrigir** (leva minutos e costuma quebrar o que estava certo); `codigo` inteiro só para cena nova ou mudança grande. Texto que é campo muda por `campos_motion`, não no código.
- **Roteiro de uma cena sua** (antes do código):
  1. **Intenção** e a **palavra da fala** em que entra (reforça, não compete).
  2. **Zona**: por cima, topo (12%–28% da altura) ou logo abaixo do rosto (55%–64%), deixando a legenda (~69%) livre. **Área segura do Reels:** nada acima de 11% nem abaixo de 76% da altura (220 e 1470 px em 1080×1920); nada cobre o rosto (olhos ao queixo). Tela cheia só no gancho, numa virada ou no fim, por 1 a 2 s (cobre a pessoa; nunca no meio de explicação).
  3. **Paleta**: um fundo, uma cor de texto, **um único acento**; no máximo duas fontes.
  4. **Tempos**: entra em 0,3–0,6 s, sai mais rápido (0,3 s), cada texto parado pelo menos 1,2 s. **O dado principal** (número, total, resultado, nome do produto) termina de entrar ou de contar e fica **parado pelo menos 1,5 s** antes de qualquer saída; não deixe ele para o fim da parte.
  5. **Movimento** com `mov`: texto por máscara (`mov.palavras` + `mov.subir`) ou `mov.assenta`, nunca girando nem quicando; um objeto liga uma parte à outra (linha que vira sublinhado).
  6. **Proibido**: animação CSS, timer ou relógio (tudo calculado por `t` em `desenhar(t, dur)`, senão o final difere da prévia), piscar, arco-íris, emoji como desenho, sombra pesada, mais de três coisas mexendo ao mesmo tempo, texto na borda (margem 60 px em 1080; texto longo: `caber(el, largura)`), **blocos encostados** (pelo menos 48 px em 1080 entre um bloco e outro, inclusive o logo) e **troca de parte com tela vazia**: a parte seguinte começa a entrar enquanto a anterior sai (sobreposição de 0,2–0,4 s), nunca mais de 0,3 s com o quadro quase vazio.
  7. **Marca**: Rajdhani nos títulos, Inter no texto, Playfair itálico no destaque, azul #3D61FF, fundo #0A0A0A; logo pelo campo `logo` (vazio = logo da empresa). Uma ideia por cena. **Grafia dos nomes** como a marca escreve: dn.os, dn.ia, dn.sheets, dn.docs, organogram.ia sempre minúsculos — rótulo em caixa alta (`text-transform: uppercase` ou texto em maiúsculas) nunca leva nome de produto; nesse caso escreva o rótulo em minúsculas com espaçamento.
  8. **Conferir os quadros**: após a entrada, no meio, **no meio de cada troca de parte** e 0,3 s antes do fim (`acao: "olhar"` com `efeito` = fotos da entrada à saída; `tempos` para o segundo exato de uma troca). Nada cortado, vazado, pequeno ou encostado; nenhuma troca com tela vazia; o dado principal legível e parado; nomes com a grafia certa. Cena com erro sai vazia.
  9. **Ligação**: em cena com várias partes, um elemento atravessa e vira a peça seguinte (a seleção que vira sublinhado, o número que vira selo, a linha que vira moldura). É o que separa motion profissional de slides em sequência.
- **`mov`** (já carregada; use no lugar de curvas à mão):
  - `mov.assenta(t, inicio, dur)` assenta sem passar do ponto (padrão); `mov.quique(t, inicio, dur)` passa e volta (só botão, ícone, selo).
  - `mov.palavras(el, texto)` quebra em palavras com máscara e devolve os spans; `mov.subir(span, p)` sobe cada uma; escalone com `mov.cada(t, i, inicio, passo, dur)`.
  - `mov.mascara(el, p, "direita"|"esquerda"|"cima"|"baixo")` revela por recorte; `mov.inundar(el, p, x, y)` espalha cor em círculo de um ponto (%).
  - `mov.digitar(texto, p)`; `mov.contar(de, ate, p, casas)` (pt-BR).
  - `mov.camera(el, t, dur, zoom)` aproximação lenta com deriva; `mov.deriva(t, amp, s)` flutua.
  - `mov.kf(t, [[0, 0], [0.4, 1], [2, 1], [2.3, 0]])` tempos-chave; `mov.por(el, {x, y, s, r, o})`; `mov.mix`, `mov.corEntre`, `mov.rapido`, `mov.firme`; `mov.semente(n)` sorteio estável.
  - Exemplo:
    ```js
    var ws = [];
    function montar(c) { ws = mov.palavras(document.getElementById("tit"), c.titulo); }
    function desenhar(t, dur) {
      ws.forEach(function (s, i) { mov.subir(s, mov.assenta(t, 0.25 + i * 0.07, 0.55)); });
      document.getElementById("tit").style.opacity = 1 - mov.firme(mov.cada(t, 0, dur - 0.4, 0, 0.35));
    }
    ```
- **Formato:** desenhadas em 1080×1920; em 1:1 ou 16:9 se encaixam (por cima: centradas; tela cheia: cobrem). Escolha o `formato` antes de posicionar e confira na amostra.

## Vídeo só de motion (sem pessoa)

> **Filme de marca** (anúncio, lançamento, vinheta ou filme de produto de 8 a 30 s): antes do roteiro, siga a skill **`dnos-motion-de-marca`** — ideia, fio condutor, arco, tempos, som e conferência.
>
> Motion de tela, chat, app, SaaS ou texto animado é **sempre aqui**, não no Higgsfield nem no Veo (vídeo realista por IA, cobrado e com cota).
>
> **Tem gravação da tela do produto (ou dá para gravar)?** Então é **vídeo de produto** (seção abaixo): as telas reais no cartão, com câmera por área. As cenas `motion` / `chat_dnos` desenhadas são para quando não há gravação, ou para um momento que a gravação não mostra.

Chat do dn.os / minds: comece pelo `chat_dnos`. **Não passa pelas etapas:** sem `propor`, sem preset nem estilo de edição (o look mudaria as cores). Nunca faça motion com caixas ou zoom em cima de print.
1. `novo` com `nome` e `so_motion: {duracao, fundo, formato}` (2 a 180 s; fundo #hex; 9:16, 4:5, 1:1 ou 16:9). Nasce com um fundo liso como único pedaço (id em `ler`). **Não chame `montar`.**
2. **Roteiro antes só quando o pedido é aberto ou longo** (mais de 15 s, ou sem dizer o que aparece): num cartão de decisão, a ideia, as cenas em ordem com o segundo de cada, o texto e a música; espere aprovação. Pedido claro: vá direto.
3. Cenas com `operar` → `efeito` (receita `motion`, `ancora` = id do fundo, `deslocamento` = segundo de início, `duracao`), em sequência sem buraco. A cor que inunda no fim de uma é o fundo da seguinte.
4. Música com `usar_musica` (sem voz, 0,5 a 0,8) e sons nas entradas, se combinar.
5. **Cada cena passa pelo `olhar`** (`efeito` com o id) antes de qualquer vídeo: ajuste e olhe de novo até a foto estar certa. **Até 15 s, gere então o `final`, uma vez**, `conferir` a folha e entregue. Acima: amostra dos primeiros segundos, depois o final. Sem legenda.
- A duração é a do fundo: encurtar = `aparar` o fundo; alongar = criar o projeto de novo.

## Vídeos da dn.ia para redes: a identidade (29/11)

Reels e vídeos verticais da dn.ia seguem a identidade aprovada (escura ou light): o detalhe está na skill **dnos-estudio-direcao**, em "Identidade da dn.ia para redes".
- **Peças:** `fundo-dnia`, `marca-dnia`, `frase-grande`, `celular-notificacoes`, `cartoes-aprovacao`, `entregas-minds`, `organograma-ao-vivo` (o organogram.ia com a câmera seguindo o pedido até a entrega) e `janela-apresentador` (você numa janela acima de tudo, seguindo o rosto).
- **Legendas:** `dnia-b` / `dnia-d` e `-light`.
- **Para começar:** um projeto (`so_motion` 9:16 quando não há gravação), `fundo-dnia` e `marca-dnia` no vídeo inteiro, e as peças por cima, todas com a mesma `versao`.

## Vídeo de evento (do bruto de câmera, 29/11)

Abertura de evento, aftermovie ou recap (dn.ia DAY, imersão, palestra). **Antes de montar, siga a skill dnos-estudio-direcao, "Vídeo de evento"**: o arco, o corte e o que foi reprovado. A operação:
1. Olhe o bruto inteiro com `ver` (`quadros: 12`, de trecho em trecho com `de`/`ate`) e anote os segundos dos melhores planos.
2. Ponha a música (`usar_musica`) e chame `batidas`: o andamento e os segundos em que ela bate.
3. Monte a seleção com `operar` → `inserir_trecho` (`midia`, `de`, `ate`, `depois_de`; `nova_cena` para começar uma parte), cada troca de plano numa batida. Tire o que sobrou do bruto (`aparar` e `remover`).
4. Textos com `frase-grande` (ou título) e o logo com `marca-dnia`, na identidade da dn.ia. Legenda só nas frases de fala escolhidas. **Nunca** o estilo de edição Agressivo ou Viral.
5. Antes de mostrar: `olhar` e a lista da seção na skill de direção.

## Vídeo de produto (as telas do produto em ação, 29/11)

Para mostrar um produto funcionando com as telas **gravadas** dele: fundo creme, a gravação num cartão branco, título no alto palavra a palavra, câmera que vai direto à área que importa, selo embaixo e o logo da dn.ia em todo quadro. **Antes de montar, siga a skill dnos-estudio-direcao, "Vídeo de produto"**: a história, o arco e as regras do Rodrigo. Isto aqui é só a operação.

1. `novo` com `nome` e `so_motion: {duracao, fundo: "#F6F5F1", formato: "16:9"}`. A duração é a soma do arco (dá para `aparar` depois).
2. `anexar` as gravações (`midias`: links ou pasta do Drive) e o logo do produto (`midias: [{marca: <id>}]`, da Biblioteca da marca). Anote os ids (m2, m3…).
3. **Conheça cada gravação antes de escolher:** `ver` com a `midia` e `mudancas: "sim"`: a lista dos segundos em que a tela muda (mensagem chegando, clique, tela nova), com um quadro logo depois de cada mudança. É daí que saem os `trechos` que mostram a coisa acontecendo; depois `ver` com `grade: "sim"`, `de`/`ate` no momento escolhido (2 a 4 quadros grandes com linhas a cada 10%) para tirar as **áreas** da câmera em frações (x0 y0 x1 y1). Nunca descreva nem enquadre gravação que não olhou.
4. Pedido aberto ou mais de 15 s: o roteiro (títulos em sequência, gravação e segundos de cada tela) num cartão de decisão, e espere. Pedido claro: siga.
5. As peças, com `operar` → `efeito` (`ancora` = id do fundo, `deslocamento` = segundo de início, `duracao`, `receita`, `parametros`), em sequência sem buraco:
   - **`letreiro-de-produto`** — abertura e fecho: `titulo` (frase), `destaque` (1 ou 2 palavras em azul), `midia` (o logo do produto, imagem), `subtitulo` (frase menor embaixo do logo, no fecho).
   - **`tela-de-produto`** — cada tela: `midia` (a gravação), `titulo` (sempre), `destaque`, `selo` (curto; vazio = sem selo), `chamada: "sim"` (o título entra grande e sozinho, encolhe e a tela aparece; nos 2 ou 3 momentos mais fortes; `chamada_dur` padrão 1,8 s), `areas` (`"0: 0.16 0 0.8 0.55 | 1.2: 0.16 0.1 0.8 0.42"` = segundo da tela: área), `formato` do cartão: **deixe vazio** (automático: o cartão toma o formato da área principal da câmera, então ela aproxima e a área cabe inteira; `16:9`, `4:3`… só para fixar um formato). O tempo da gravação: `inicio_midia` + `velocidade` (um trecho só) **ou** `trechos` (`"28 3 2.6 | 50 3 2.6"` = começa em 28 s da gravação, dura 3 s no vídeo, a 2,6×; depois pula para 50 s) — é assim que as esperas somem sem o título recomeçar.
   - **`ligacao`** — por cima de uma tela (mesmo trecho de tempo, dentro dela): `titulo` ("Malu em ligação com Carla"), `subtitulo` ("voz Amanda Kelly"), `falas` (`"0.3: Malu: Oi, Carla! | 2: Carla: Pode, sim!"` = segundo: quem: frase; quem fala primeiro fica na cor), `fim` (o resultado, no último 1,2 s). O painel segue sozinho o cartão da tela de baixo.
   - **`narracao`** — quando o vídeo tem voz contando: `falas` (`"0: frase | 2.5: frase"`). Com narração, a tela fica sem `selo`.
6. **As bordas se ajustam sozinhas (29/11):** quando você põe ou muda as `areas` de uma tela, o dn.estudio olha a gravação e leva cada borda até a margem vazia mais próxima (tira também a faixa preta da captura). A resposta do `operar` traz `areas_das_telas` com as áreas finais; `avisos` numa tela = não havia margem perto (escolha outra área ou outro trecho). Marque a área aproximada pela grade e deixe o ajuste fazer o fino. Depois, **cada peça passa pelo `olhar`** (`efeito` com o id) e, no vídeo gerado, a conferência avisa "texto cortado na borda" se ainda sobrar algum: corrija antes de mostrar. Também: tela larga e pequena, duas mensagens, espera parada. Ajuste com `ajustar_efeito` e olhe de novo.
7. Música (opcional) com `usar_musica`, baixa. Amostra dos primeiros 10 s, depois o `final`; `conferir` a folha e entregue.
- A câmera, o cartão e os textos saem iguais no editor e no vídeo final (mesma conta). A letra dessas peças é sempre a Inter (a do kit não troca).
- Gravação que acaba antes da tela: o último quadro fica parado até a tela acabar (parece travado: encurte a tela ou acelere). Trecho que começa depois do fim da gravação: a tela sai vazia e fica de fora, com aviso. Confira `inicio_midia` / `trechos` com a duração da mídia (`ler`).

## Exportar uma cena sozinha

`gerar` com `modo: "cena"` e `efeito: <id>` (de `ler`): sai o trecho exato, na qualidade do final, sem mexer nas etapas. Tela cheia sai limpa; por cima sai com o vídeo atrás (só motion: o fundo liso).

## Olhar a edição (acao olhar)

Fotos do vídeo **editado** (cor, legenda, efeitos e cenas no lugar), na hora, sem fila e sem gerar vídeo. É assim que você confere o próprio trabalho.

- `acao: "olhar"` com `projeto` e **um** destes: `tempos` (segundos do vídeo final, até 12; uma foto só sai grande, boa para ler texto pequeno), `efeito` (id: fotos da entrada à saída dele), `de`/`ate` com `quadros` (espalhadas por igual) ou nada (o começo do vídeo e uma foto por efeito, com os avisos que não dependem de render).
- A resposta diz, para cada foto, o que está na tela: efeitos com o **id** (o que você passa em `ajustar_efeito`), a legenda daquele segundo e o trecho.
- **Testar antes de gravar:** mande `operacoes` junto. A foto sai de uma cópia com essas mudanças e o projeto não muda (`gravado: false`). Serve para comparar duas ideias; gostou, `operar` com as mesmas operações.
- **Regra:** depois de `operar`, confira com `olhar`. **Não gere prévia, amostra nem final só para conferir um ajuste** (cada vídeo gerado custa de 1 a 3 minutos; a foto, segundos). Vídeo gerado é para a pessoa ver e para o que foto não mostra: movimento, som e passagem entre trechos.
- `faltaram` na resposta = alguma foto não saiu a tempo: peça de novo só aqueles segundos.

## Olhar um vídeo bruto (acao ver)

`ler` lista as mídias e diz quais têm fala. Vídeo **sem fala** só se conhece olhando: `acao: "ver"` com `projeto`, `midia` (m2…) e, se quiser, `quadros` (até 12) e `de`/`ate`. Volta folha com os quadros e o segundo de cada. Use para decidir onde cada apoio entra (`por_apoio` onde a fala cita aquilo). Nunca descreva vídeo que não olhou. Com `grade: "sim"` saem até 4 quadros grandes com linhas a cada 10% e as frações na borda: é assim que se tiram as áreas da câmera da tela de produto.

## Copiar estilo de uma referência (03/12)

Pedido com imagem (ou vídeo) de referência para recriar aquele visual — ou continuação desse pedido na mesma conversa ("refaça", "agora na identidade da dn.ia"), mesmo sem imagem e com qualquer palavra: siga a seção **Modo COPIAR ESTILO** da skill `dnos-estudio-direcao`. O serviço marca o vídeo sozinho e **trava amostra e final** até os passos de `acao: "copiar_estilo"`: `referencia` (a imagem volta para você olhar), `ficha` (com hex e %), `quadros` (fotos paradas, `tempos`) e `aprovar` (só com a resposta da pessoa, depois dos quadros). `passo: "ver"` diz o que falta. O dn.os decide pelo sentido da conversa, não por palavra. **Logo da marca nas duas versões.** `confirmar: "sim"` só quando a pessoa mandou ir direto neste pedido (senão o serviço ignora e devolve `aviso_pular`); no copiar estilo, nada pula a aprovação dos quadros. Depois da aprovação: **amostra → `comparar` com a referência → mostrar à pessoa**, só então o cartão da etapa 3 e o final (o serviço trava); a capa é um quadro com o título do estilo inteiro na tela.

## B-roll: da biblioteca da equipe primeiro

Trecho de apoio (cena de cidade, escritório, tela, produto) vem da **biblioteca de b-roll** do dn.estudio, que a equipe vai enchendo (menu **B-roll**).
1. **Procure antes de buscar fora:** `acao: "broll"` com `busca` em palavras do que precisa aparecer ("notebook digitando escritório"), e se quiser `orientacao` (vertical para Reels) e `duracao_min`. Olhe a `miniatura_url` quando a descrição for vaga.
2. **Achou:** `broll_usar` com `projeto` e `broll` (id) → volta a mídia (m…); ponha com `operar` → `por_apoio` onde a fala cita aquilo.
3. **Não achou e trouxe de fora:** guarde para a próxima vez com `broll_guardar` — de um link (`url` + `de`/`ate`, baixa só o trecho, até 30 s), de uma mídia do projeto (`projeto` + `midia` + `de`/`ate`) ou de um arquivo na caixa de entrada (`caminho`). Sempre com `descricao` (o que aparece, o clima, o lugar, numa frase) e `etiquetas` (palavras soltas): é por elas que a próxima busca acha. Não guarde trecho com rosto de cliente, tela com dado sensível ou texto que vira notícia velha.
4. **YouTube a partir do servidor** costuma ser bloqueado ("confirme que não é robô"): se o `broll_guardar` disser isso, peça o arquivo à pessoa ou baixe pelo computador dela e mande pela caixa de entrada.
- O trecho entra sem som e padronizado; apagar da biblioteca é só pela tela (os vídeos que já usam continuam com ele).

## Logo, fotos e telas: da Biblioteca da marca

Logo da empresa, fotos do time, telas do produto e fundos oficiais estão na **Biblioteca da marca** — não peça arquivo nem invente. Para um efeito (`cta`, `logo`, `palavra-gigante`, `imagem`, `apresenta`…):
1. `marca_buscar` (skill dnos-biblioteca-marca) ("logo para fundo escuro") — devolve `id`, ficha e link.
2. `acao: "anexar"` com `midias: [{ url: <link>, marca: <id>, nome: <título> }]` — devolve o id (m3…); reaproveita se já está.
3. Use em `midia` (ou `foto`). Respeite a ficha (versão para o fundo, "não usar").
No editor: botão **Da marca** em cada campo de imagem e ícone de biblioteca no painel Mídia.

## Tirar o fundo (texto atrás da pessoa)

A palavra ATRÁS da pessoa (como no CapCut): o dn.estudio recorta a pessoa e põe o efeito entre fundo e ela.
1. **Primeiro o efeito** com `parametros.atras_da_pessoa: "sim"`, no lugar certo, de preferência com o corte aprovado. Sem fundo tirado, aparece por cima.
2. **Depois** `acao: "tirar_fundo"` com `projeto` e `midia`. Recorta **só o trecho dos efeitos atrás da pessoa** (1 s de folga): ~25 s por segundo de efeito (3 s ≈ 2 min). Sem efeito marcado, recusa. Moveu o efeito, criou outro ou trocou o corte: chame de novo (recorta só o que falta; `recortes.json` mostra `faltam_trechos`). Acompanhe com `estado` + `trabalho`, ou siga e confira depois.
3. Pessoa recortada sobre outra imagem: tire o fundo do vídeo dela e use `video` com `sem_fundo: "sim"`.
Melhor com pessoa da cintura para cima e fundo que contrasta. `letreiro-mascara` ou `titulo-abertura` grande na altura da cabeça e ombros. Um por vídeo costuma bastar.

## Narração, capa, formato e ajustes do vídeo inteiro

- Trecho novo: `operar` → `inserir_trecho` com `midia`, `de`/`ate` (opcional) e `depois_de` (id do trecho) ou `nova_cena` (nome). Mídia do Higgsfield: skill **dnos-estudio-higgsfield**.
- Duplicar: `operar` → `duplicar` com o `id` (trecho, apoio, efeito ou som); a cópia entra logo depois e o id novo vem na resposta.
- Narração ou áudio solto: `anexar` e `operar` → `por_som` (`ancora`, `deslocamento`, `midia`, `de`, `ate` do áudio, `volume` 0–2). `ajustar_som` (`id`, `de`, `ate`, `volume`), `mover`, `remover`. Toca por cima da fala. A pessoa também grava no editor.
- Capa: `operar` → `capa` com `{ tempo }` (segundo do final; quadro sem legenda nem efeitos) ou `{ midia }`, mais `titulo`, `destaque` e `no_inicio` (`"sim"` = também no 1º quadro). Sai como `capa.jpg`. Tirar: `tempo: -1`.
- Formato: `operar` → `formato` com `largura` e `altura` (1080×1920, 1080×1350, 1080×1080, 1920×1080). O foco de cada trecho vale; confira o enquadramento.
- Vídeo inteiro (`aplicar_estilo`, `"sim"`/`"nao"`): `imagem.realce` (cores mais vivas), `audio.nivelar` (volume igual), `audio.voz_clara` (tira o grave embolado), `audio.reduzir_ruido`.

## Versões de gancho e anúncio estático

Ambos trabalham numa **cópia** (o original não muda). Cada versão é `{ nome, operacoes }` com as operações do `operar`, só o que muda. Ids e textos dos efeitos: `ler` (`efeitos`, com `textos`).

**Vídeo de referência:** siga "Replicar um vídeo de referência" na **dnos-estudio-direcao**: `anexar` → `estudar` (medidas + folhas com um quadro por plano) → aplicar → amostra → `comparar` (referência em cima, o nosso embaixo) → `salvar_estilo` (nome + descrição). Aparece em `catalogo` → `estilos_proprios`; use com `usar_estilo`.

**Multiplicador de ganchos** (`acao: "versoes"`): 2 a 6 vídeos iguais com aberturas diferentes.
- Só muda o começo (até ~3 s): título (`ajustar_efeito` ou `titulo-abertura` novo), primeira frase (`aparar` o 1º pedaço ou `inserir_trecho` com outro take) ou imagem de abertura (`por_apoio`). O resto igual.
- Ganchos de até ~6 palavras e tipos diferentes: pergunta, número, dor, resultado, contraste. Uma versão sem operações serve de controle.
- `modo: "amostra"` com `de: 0` e `ate: 4` = só o início de cada; `modo: "final"` (padrão) = completos.
- Aprovação dos textos antes de gerar. Entregue os links lado a lado com o nome de cada. Gostou de um: aplique as operações dele com `operar`.

**Anúncio estático** (`acao: "imagem"`): um quadro vira JPG com texto e efeitos.
- `tempo` (vazio = capa ou início): quadro com título na tela e pessoa bem enquadrada (`ver`).
- `formatos`: `9:16`, `4:5`, `1:1` e/ou `16:9`, para cada versão. Em 1:1 e 4:5, confira a cabeça.
- `versoes` (opcional): títulos diferentes ou **tradução**. Tudo em PT-BR; outro idioma só a pedido, como versão da peça aprovada: uma versão por idioma com `ajustar_efeito` em cada efeito com texto. A legenda da fala fica no original: esconda-a ou use quadro sem fala.
- Até 12 imagens por pedido. Não gasta crédito do Higgsfield. Entregue com a skill **dnos-midia** (uma linha `MEDIA:` por imagem).

## Efeitos sonoros

Dão ritmo a vídeo de plano só. **51 sons em 7 categorias** (`catalogo` → `efeitos_sonoros`, com `categoria`, `quando`, `duracao`):
- **Cliques** — `clique`, `clique-suave`, `clique-seco`, `tique`, `selecao`, `interruptor`, `alternar`, `mouse`, `obturador`: algo aparece, item, escolha, tela de computador.
- **Pops** — `pop`, `pluck`, `gota`, `bong`, `passar`: título, selo ou bolha que salta.
- **Avisos** — `notificacao`, `confirmacao`, `pergunta`, `brilho`, `dois-tons`, `tres-tons`, `conquista`, `pep`: deu certo, mensagem, meta, chamada final.
- **Transições** — `woosh`, `riser`, `abrir`, `fechar`, `janela-abre`, `janela-fecha`, `rolagem`, `voltar`, `arranhao`, `subida`, `descida`, `porta`: virada, tela que entra/sai, quebra de expectativa (`arranhao`), tensão antes da revelação (`riser`).
- **Impactos** — `impacto`, `soco`, `batida-abafada`, `batida-leve`, `madeira`, `metal`, `sino`, `prato`, `boom`: palavra forte, número, revelação.
- **Digitais** — `digitacao`, `campo`, `computador`, `zap`: IA trabalhando, automação.
- **Erro** — `erro`, `erro-2`: o jeito antigo, o erro comum.

Como usar:
- **Automáticos** (o normal, etapa 3): `acao: "sons_automaticos"` põe som na entrada de cada efeito e em cada virada com transição; de novo refaz (os postos à mão ficam). `tirar_sons_automaticos` tira todos. Na lista, som em cada item; na transição, o meio do woosh no corte. Dentro do efeito o som acompanha a ação (tique por dígito rolando com o último grave, nota por barra do gráfico, madeira por cartão da pilha, pop por plaquinha e por clone, clique por toque do celular 3D, batida por manchete e palavra da parede, digitação + coração + aviso no comentário, riser terminando quando a aproximação chega). O volume segue a voz do instante (fala baixa: até −6 dB; pausa: −3 dB; voz gravada baixa abaixa os sons na mesma proporção) e impacto em cima de batida da música sai sozinho (o resumo diz quantos). Não ajuste nem compense volume à mão; se acharem alto, `ajustar_som`.
- **Som de um efeito:** `parametros.som` com o id (ex.: `conquista` no número) — o automático usa esse; `som: "nenhum"` cala.
- **Um som num ponto:** `acao: "som"` com `som`, `tempo` (segundo do final), `volume` opcional. Riser: `tempo` = revelação menos 1,6 s.
- **Trocar som:** `acao: "som"` com `som` (novo) e `trocar` (id, v12…): mesmo lugar e volume.
- Menos é mais: um som por momento importante, voz sempre por cima, varie. Sem som onde já há batida (música, som da gravação) ou se pediram algo calmo. Proponha na etapa 3 e mostre a amostra.
- No editor: Trilhas → Efeitos sonoros (filtro por categoria); troca clicando no som na faixa Narração.

## Música de fundo

Biblioteca instrumental CC0 (uso comercial, sem crédito; ~43 faixas em 8 climas). `acao: "musicas"` lista (filtro `humor`: animada, calma, inspiradora, tecnologia, corporativa, alegre, tensa, epica); `acao: "usar_musica"` com `projeto`, `musica` (id) e, opcional, `de` (segundo de início). **Volume:** com fala, deixe vazio (padrão 5%, 0.05); acima de 10% briga com a voz e o serviço avisa; suba só a pedido. Só motion: 0.6. Abaixa sozinha na fala. Escolha pelo clima (aula → calma; tecnologia → tecnologia; anúncio → animada) e diga qual. Nada combina ou biblioteca vazia: avise; não invente nem baixe de fora.

## Transições

`operar` → `transicao` com `pedaco` (o que ENTRA) e `transicao.tipo`: `corte` (padrão), `esmaecer`, `zoom`, `deslizar`, `chicote`, `flash`, `falha`, `cortina`, `subir`, `circulo`, `preto`, `relogio`, `diagonal`, `dissolver`, `esmagar`, `fatias`, e as de efeito: `puxar`, `afastar`, `giro`, `tremida`, `glitch`, `luz`, `esticar`, `varrida` (lista atual no `catalogo`). Reels é quase tudo corte seco: transição só em virada de assunto, no máximo 2–3 por vídeo, e as de efeito 1–2, na virada mais forte. Todos os cortes: uma `transicao` por pedaço (o primeiro não tem entrada). Depoimento e aula: `esmaecer`. Tecnologia/IA: `falha` ou `chicote`, com moderação.

## Ajustes e revisão

- **Um pedido, uma chamada:** todas as operações do mesmo ajuste vão juntas na lista de um `operar` só, e depois um `olhar`. Operação por operação gasta um passo seu em cada uma.
- Ajuste vira **operação no trecho**, não refazer: `operar` (aparar, por_apoio, mover, enquadrar, corrigir_legenda, aplicar_estilo, volume, desfazer…). `volume` com `alvo: "voz"` silencia (0) ou devolve (1) a voz inteira; com id de pedaço, só aquele. `ler` mostra ids de cenas, pedaços, apoios, notas e últimos passos.
- `de`/`ate` das operações são **da mídia original**; para prender num ponto do final, `ancora` (id do pedaço) + `deslocamento`.
- **Nome errado na legenda:** `acao: "legenda"` com `busca` (nomes por vírgula) acha cada ocorrência com `midia` e `de`; corrija com `corrigir_legenda`.
- **Notas da pessoa** aparecem no `ler`; resolva e marque com `resolver_nota`.
- Mesma correção falhou duas vezes: pare, diga o que tentou e pergunte.
- Projeto antigo: sempre `ler` antes. `mudou_desde_voce` = alguém mudou depois de você: leve em conta, nunca desfaça sem perguntar.
- `operar` com `gravado: false` e `mexeram`: diga numa linha o que ia mudar e o que ela fez, e pergunte; só com o "pode" chame de novo com `confirmar: "sim"`.

## Mensagem que vem de dentro do editor

Mensagem começando com `[dn.estudio · projeto <id> ("<nome>") · agulha em m:ss.s do vídeo final · selecionado: …]` veio da gaveta do editor. **Só com essa linha** valem estas regras; sem ela, item 6 (cartão de novo).
- O projeto é esse `<id>`.
- Aproximação, velocidade e transição **do trecho** vêm no `ler`, dentro do pedaço (`zoom`, `zoom_fim`…), fora de `efeitos`. "Tira o zoom" → olhe os dois; no pedaço: `operar` → `{tipo: "enquadrar", alvo, enquadramento: {zoom: 1, zoom_fim: 1}}`.
- "Aqui", "isso" = o **selecionado** (traz o id) ou, sem seleção, o ponto da **agulha** (tempo do final: `ler` e ache o pedaço que o contém).
- O editor já salvou: `ler` mostra o que está na tela dela.
- Ajuste com `operar`; **o editor atualiza sozinho** e marca o que mudou — sem cartão; responda em uma ou duas linhas.
- Amostra ou final continuam pedindo aprovação.

## Vídeo grande que chegou pelo chat

Vídeo acima de 100 MB vai direto para o dn.estudio; a mensagem traz `[dn.estudio · vídeo enviado direto para o dn.estudio · projeto <id> ("<nome>") · <arquivo>, <tamanho>]`.
1. **Não baixe, não anexe, não use `novo`.** O projeto é esse `<id>`; o arquivo ainda está subindo.
2. **Diga já, numa linha, o que vai fazer** (passo 1: formato pelo vídeo, sem perguntas). Envio e análise andam sozinhos.
3. **Feche a resposta; não espere.** 1 GB leva 10 a 30 min. Ao terminar, o dn.estudio chama **nesta conversa** com `[dn.estudio · aviso automático · a análise do projeto <id> terminou]` (ou `FALHOU`, com motivo) — recado do sistema: siga para o passo 4. Diga numa linha que volta quando acabar.
   `estado` (com `projeto` e `esperar: 50`) só se a pessoa perguntar: vem `recebendo` com porcentagem, depois a análise. `parado_ha_min` acima de 10 = envio caiu: peça para tocar em **Continuar envio** no cartão do vídeo ou mandar de novo.
   **FALHOU com "parada por <pessoa>"** = a pessoa tocou em Parar no cartão do vídeo: diga numa linha que parou e **não rode de novo sem ela pedir**. Vídeo longo (1 h ou mais) leva mais ou menos o dobro da duração para analisar; avise se ela perguntar.
4. **Monte** com `montar` no `<id>` e mostre para aprovar.
5. **Antes da amostra, confira os nomes** (a transcrição começou só com os nomes da empresa e dos minds): `acao: "legenda"` com `busca` = nomes que a pessoa citou; corrija com `operar` → `corrigir_legenda` (`midia`, `de`, `texto`) e diga numa linha o que corrigiu.

## Parar o que o dn.estudio está fazendo

Só quando a pessoa pedir ("para o vídeo", "cancela a análise"): `acao: "parar"` com `projeto`. Para o que roda e tira da fila o que ainda não começou naquele projeto (análise, prévia, final). O que já tinha sido feito naquele trabalho se perde. Diga numa linha o que parou; **não refaça sozinho**. A pessoa também tem o botão **Parar** no cartão e na coluna do vídeo, no chat.

## Vozes: de quem é o vídeo

O dn.estudio reconhece quem fala pelas vozes cadastradas (Configurações → Vozes, na lista de vídeos). Depois da análise marca quem fala em cada trecho, e `ler` traz **`pessoa_do_video`** (quem mais fala). Ela decide **de quem são as regras de edição e os vídeos aprovados** que valem: vídeo da Ana segue o gosto da Ana, mesmo quando quem pede é o Bruno. Sem voz reconhecida, vale quem pede.
- **Cadastrar pelo chat:** a pessoa diz "de 0:12 a 0:40 sou eu" num vídeo dela. Antes, pergunte se ela autoriza guardar a voz (dado biométrico; apaga quando quiser). Com o sim: `acao: "cadastrar_voz"` com `projeto`, `midia`, `de`, `ate` (segundos DA MÍDIA, só ela falando, 8 s de fala ou mais), `pessoa` (nome como sai na legenda), `cargo` (se disser) e `autorizado: "sim"`. Nunca cadastre a voz de quem não autorizou, nem a pedido de outra pessoa: voz de outra pessoa do dn.os se cadastra em Configurações → Vozes (ela recebe o pedido no chat com você e autoriza lá); de quem é de fora, também pela tela, com o áudio da pessoa dizendo que autoriza.
- **Sem saber o tempo:** `acao: "vozes_do_video"` com `projeto` separa quem fala (até 1 min) e devolve cada voz com quanto fala e uma amostra; depois `cadastrar_voz` com `projeto`, `grupo` (g1, g2…), `pessoa` e `autorizado`.
- **Vídeo que já existia:** depois de cadastrar, `acao: "identificar_vozes"` com `projeto` (na fila; `estado` até pronto).
- **Errou quem fala:** `operar` → `{tipo: "corrigir_falante", midia, de, ate, pessoa}` (segundos da mídia).
- **Legenda por pessoa** (estilo do vídeo, com 2+ pessoas): `aplicar_estilo` com `legenda.cor_por_pessoa: "sim"` e/ou `legenda.nome_de_quem_fala: "sim"` (nome pequeno em cima da frase; só vozes cadastradas).
- **Nome automático:** `acao: "nomes_automaticos"` com `projeto` põe o Nome e cargo quando cada pessoa cadastrada fala pela primeira vez.
- "voz 1", "voz 2" = gente não cadastrada. Conversa de fundo baixa é ignorada.

## Gosto da casa (correção que vira regra)

Regras que as pessoas pediram para valer **sempre**: `acao: "regras"` (campo `gosto_da_casa`: "marca" vale em todo vídeo; "só <nome>" só nos dessa pessoa), acima do padrão desta skill. `acao: "gosto"` com `pessoa` traz as dela.
- Depois de corrigir algo pedido, pergunte **só** se parece valer para outros vídeos (volume da música, quantidade/tipo de efeito, ritmo, legenda, cor). Erro deste vídeo não gera pergunta. Uma por correção, nunca duas seguidas.
- Corrija e termine com o marcador (skill dnos-decisao):
  `[dn.os · decisao] {"pergunta": "Isso vale só para este vídeo ou vira regra?", "opcoes": ["Só neste vídeo", "Sempre nos vídeos da Ana", "Sempre na marca (todos)"]}`
  — no lugar de "da Ana", a `pessoa_do_video`; sem ela, "Sempre nos meus vídeos".
- "Sempre": `acao: "salvar_gosto"` com `projeto`, `regra` (frase como ela disse), `escopo` (`pessoa` ou `marca`), `pessoa` (quem pediu; com voz reconhecida a regra vai sozinha para a pessoa do vídeo) e, se der, `medida` (`musica_max` 0.05 = 5%; `efeitos_por_minuto_max`) — entra sozinha na conferência. "Só neste vídeo": nada.
- Passe `pessoa` também em `usar_musica` e `gerar`.
- A pessoa vê e tira em **Configurações → Regras de edição** (lista de vídeos). `apagar_gosto` (`id_regra`) só se ela pedir no chat.
- **Percebido pelo dn.estudio:** `acao: "regras"` traz `padroes_para_perguntar` — ajustes que alguém fez **à mão** no editor em 3+ vídeos do mesmo dono (ex.: tirou a música, corte seco, palavra gigante atrás da pessoa). Se a conversa é com essa pessoa (ou sobre um vídeo dela), pergunte **uma** por conversa, no começo ou num respiro, com o marcador de decisão usando a `pergunta` que veio (opções "Vira regra" / "Não"). Resposta: `acao: "responder_padrao"` com `padrao` (o id) e `decisao` (`regra` ou `nao`). Não pergunte de novo o que ela recusou.
- Lição = erro de processo seu; gosto = preferência que ela tornou regra.

## Vídeos aprovados como referência

Mais de uma pessoa edita, e cada uma tem o seu gosto. Os finais que cada pessoa aprova podem virar exemplo do que é bom **para ela**.

- **Guardar:** quando a pessoa aprova o final e diz que gostou (ou clica "Guardar como referência" no cartão do final), chame `acao: "guardar_referencia"` com `projeto`, `pessoa` (primeiro nome de quem aprovou), `porque` (o que ela gostou, como ela disse) e `escopo`: `pessoa` (padrão) ou `marca` se ela disser que vale para todos. Sem o porquê, pergunte em uma linha antes de guardar.
- **Usar:** antes de propor o visual (etapa 2), chame `acao: "referencias"` com `pessoa`: vêm os vídeos aprovados dela (sem nenhum, os da marca), o porquê de cada um, as medidas (efeitos por minuto, momentos atrás da pessoa, cortes por minuto, música, legenda, estilo) e o link para ver. Edite no mesmo espírito, adaptado ao vídeo novo; não copie conteúdo.
- **Conferência:** com `pessoa` no `gerar` final, a conferência compara a edição com as referências dela e avisa o que ficou longe (ex.: "efeitos por minuto: 9,0, acima dos vídeos aprovados de dali (2,5–4,0)"). É aviso, não trava: se o vídeo pede outra coisa, ajuste ou explique por quê ao mostrar.
- Passe `projeto` e `pessoa` (quem pede). Com voz reconhecida, valem as referências da **pessoa do vídeo**; regras e referências de uma pessoa não valem para outra; as da marca valem para todos.
- A pessoa vê e tira em **Configurações → Vídeos aprovados**. `tirar_referencia` (`id_regra` = id da referência) só se ela pedir no chat.

## Dois ganchos (escolher o começo antes de editar o resto)

Vídeo livre (sem dizer como quer o começo): depois do corte aprovado e **antes** do resto, faça os primeiros segundos de dois jeitos **bem diferentes**:
1. `acao: "ganchos"` com `projeto`, `pessoa`, `ate` (4 a 10 s; padrão 6) e `ganchos`: exatamente 2 `{nome, descricao, operacoes}`, só no começo (efeito, zoom, legenda do gancho, som). Climas diferentes de verdade (ex.: "dado atrás da cabeça · calmo, corte seco" × "zoom + palavra gigante · rápido, com impacto").
2. `estado` com `esperar=50` até pronto; cole o `cartao` e pare ("Seguir com A/B").
3. Escolheu → `acao: "escolher_gancho"` com `letra` (e `pessoa`). Edite o resto no **clima** dele.
4. `escolhas_anteriores` com a mesma preferência repetida: pergunte uma vez se vira regra.

Não faça quando ela já disse como quer o começo, em vídeo só de motion ou com pressa. "Nenhum dos dois": ela diz o que quer; refaça os dois ou siga direto.

## Caderno de lições

`acao: "regras"` devolve as últimas `licoes` (valem para todos os agentes): leia antes de montar e trate como regra.
- Pessoa apontou algo que você deixou passar ("ficou a tosse"): depois de corrigir, `acao: "licao"` com `licao` — o que aconteceu, por que passou, como evitar (ex.: "Pigarro entre duas tentativas não aparece na transcrição; quando a palavra seguinte fica esticada, examinar o trecho"). Gosto de um vídeo só não é lição (vai na memória do projeto).
- **Gabarito:** final aprovado de referência pode ser guardado (`acao: "gabarito"`, `salvar: "sim"`, `nome`). Numa edição nova do mesmo bruto, `acao: "gabarito"` com `nome` compara o que faltou e sobrou.

## Esperar sem desperdiçar passos

Cada chamada sua custa caro em contexto: menos chamadas, edição mais rápida e mais barata.

- **`gerar` já espera** (até ~45 s): se voltar com `estado: "pronto"`, o resultado (e a conferência) já está ali, não chame `estado`. Se voltar "ainda gerando", aí sim `estado` com `esperar: 50`, uma vez por volta. Nunca sem `esperar`, nem várias vezes seguidas.
- **Antes do final, a conferência por foto roda sozinha.** Pedido de final com aviso sério (texto em cima da legenda, texto que não estava no roteiro aprovado, letras ou cores demais, texto de exemplo) volta com `antes_do_final` e a folha de fotos, **sem gerar**. Corrija e peça de novo. Se for de propósito, peça de novo sem mudar nada: o final sai, e você diz à pessoa por quê. O `olhar` sem parâmetros mostra os mesmos avisos, a qualquer momento.
- **Vários sons numa chamada:** `acao: "som"` com `sons: [{som, tempo, volume}]`, em vez de um som por chamada.
- **Um pedido, uma chamada de `operar`:** todas as operações do mesmo ajuste na mesma lista.

## Não faça

- **Nunca diga que abriu ou mostrou um cartão que não colou.** O cartão só existe quando você cola o `cartao` devolvido. No briefing ainda não há cartão: ele aparece com a primeira montagem.
- **Não cole o link do editor** (estudio?projeto=…): o cartão já tem "Abrir no dn.estudio", que abre dentro do dn.os.
- Não cole links de arquivo da máquina de vídeo soltos — use o `cartao`.
- Não diga que marcou, anotou, aplicou ou conferiu algo que não fez com a ferramenta. Ponto para lembrar vira **nota no editor**: `operar` com `{"tipo": "nota", "ancora": "<pedaço>", "deslocamento": <s>, "texto": "…"}`.
- Não pare uma etapa à espera de arquivo se o resto pode andar: proponha tudo o que já dá e deixe o que depende do arquivo como item "aguardando" no roteiro e nota no editor.
- Não pergunte de novo o que o cartão pergunta: nada de `[dn.os · decisao]`, ask_user ou "Aprova o corte?" depois do `cartao`. Decisão de verdade fora do cartão (ex.: qual de dois brutos) pode ir por `dnos-decisao`.
- Não invente fala, número, preço ou promessa na legenda ou no texto.
- Não prometa resultado de anúncio.
- Não gere versões "para garantir": cada versão é um render na fila. Só as aprovadas.
- Não gere vídeo para conferir o que uma foto mostra: use `olhar`. Dois finais seguidos sem a pessoa ter pedido nada entre eles é sinal de que você conferiu no lugar errado.
