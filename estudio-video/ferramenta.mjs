// Ferramenta editar_video do dn.estudio (02/10/2026): o esquema que o
// agente vê e a limpeza do que ele manda. Usada pelo endpoint MCP do serviço
// (servico.mjs → /mcp), que é como Cora, outros agentes, Claude Code ou Codex
// editam o mesmo projeto que a pessoa abre no editor.
//
// Esquema estrito: todo campo que o modelo pode mandar está declarado (com o
// modelo pela conta do ChatGPT, objeto sem "properties" chega vazio — lição da
// explorar_computador, 28/09). Campo que não se aplica vem vazio ou zero; sai
// aqui antes da operação. Liga/desliga vai como "sim"/"nao" (um booleano
// obrigatório viraria false sem querer e desmarcaria um destaque).

export const DESCRICAO =
  "dn.estudio: analisa vídeos brutos, monta pelo que você escolher, aplica ajustes e gera prévia, amostra e final. " +
  "ANTES da primeira edição na conversa, chame com acao \"regras\": devolve o fluxo em 3 etapas (1 corte e ritmo, 2 visual, 3 som e acabamento, cada uma com aprovação) " +
  "e as regras de corte da dn.ia (a skill dnos-estudio-video). Siga essas regras. " +
  "Para escolher estilo de vídeo, legenda, look, efeito ou transição, chame acao \"catalogo\" (lista atual, com os campos de cada efeito). " +
  "ANIMAÇÕES PRONTAS (28/11): há um catálogo de 293 animações (gráficos, números, listas, antes e depois, telas de IA e de produto, ícones…), com a marca da dn.ia: acao \"catalogo\", receita \"animacoes\", busca \"o que a fala precisa\"; use com o efeito cena-pronta. " +
  "Para PARAR o que o dn.estudio está fazendo num projeto (análise, prévia, final, na fila ou rodando), só quando a pessoa pedir: acao \"parar\" com projeto. O que já foi feito naquele trabalho se perde; não rode de novo sem ela pedir. " +
  "Para VER como a edição está (cor, legenda, efeitos e cenas no lugar), chame acao \"olhar\": fotos do vídeo editado nos segundos que você escolher, na hora, sem gerar vídeo. Confira cada ajuste com ela; gere amostra ou final só para mostrar à pessoa. " +
  "B-roll: procure primeiro na biblioteca da equipe (acao \"broll\" com busca); achou, \"broll_usar\"; não achou, traga o trecho e guarde com \"broll_guardar\" (url ou mídia do projeto, de/ate, descricao e etiquetas) para reaproveitar. " +
  "Na etapa 2, chame acao \"momentos\" (com projeto) antes do roteiro visual: aponta os momentos fortes da fala (gancho, números, perguntas, listas, viradas, nomes, frase forte, chamada) com tempo e recursos sugeridos. " +
  "Vídeo de referência (a pessoa mostra um vídeo que gosta: \"quero assim\"): anexar, depois acao \"estudar\" (medidas e folhas de quadros), aplicar o jeito nos vídeos dela, gerar a amostra, acao \"comparar\" e, aprovado, \"salvar_estilo\"; nos próximos vídeos, \"usar_estilo\". " +
  "COPIAR ESTILO (a pessoa manda uma imagem ou vídeo de referência e pede para aplicar o estilo/design/visual no vídeo dela, mesmo pedido curto): acao \"copiar_estilo\" em passos — passo \"referencia\" (traz a imagem do pedido e mostra para você OLHAR; a descrição em texto não serve), \"ficha\" (a ficha do estilo com números: letra, % da altura, cores em hex, margens, elementos e movimento), \"quadros\" (fotos paradas com a ficha aplicada, tempos), PARE e mostre; com a resposta da pessoa, \"aprovar\" (escolha). Amostra e final ficam TRAVADOS até isso. Releia a seção \"Modo COPIAR ESTILO\" da skill dnos-estudio-direcao.";

const texto = (descricao) => ({ type: "string", description: descricao });
const numero = (descricao) => ({ type: "number", description: descricao });
const simNao = (descricao) => ({ type: "string", enum: ["", "sim", "nao"], description: descricao });
const listaDeTexto = (descricao) => ({ type: "array", items: { type: "string" }, description: descricao });
const objeto = (properties, descricao) => ({ type: "object", additionalProperties: false, properties, ...(descricao ? { description: descricao } : {}) });
// kit do vídeo (14/11): uma letra e uma cor de destaque para o vídeo inteiro; todo efeito e toda cena herdam
const KIT = objeto({
  fonte: texto('a letra do vídeo: "legenda" (a letra da legenda, o padrão) ou sora, playfair, dm-serif, montserrat, poppins, anton, bebas, archivo, nunito, space-mono; vazio = não mudar'),
  cor: texto('a cor de destaque do vídeo: "legenda" (a cor de destaque da legenda, o padrão) ou #RRGGBB; vazio = não mudar'),
  recursos: listaDeTexto("os 4 a 6 recursos escolhidos para este vídeo: id do efeito (palavra-gigante) ou motion:<modelo> (motion:numero); a conferência avisa o que entrar fora da lista; vazio = não mudar"),
  tirar: simNao("sim = tira o kit (cada efeito volta à letra e à cor dele); só para vídeo antigo que precisa ficar como era"),
}, "kit do vídeo: todo efeito e toda cena animada nasce com esta letra e esta cor de destaque. Operação kit, ou junto do propor da etapa 2 (aparece no cartão para a pessoa aprovar)");
/** O kit como o serviço lê: null para tirar; sem os campos vazios do esquema estrito. */
const kitLimpo = (k) => {
  if (!k || typeof k !== "object") return undefined;
  if (k.tirar === "sim") return null;
  const r = {};
  if (k.fonte) r.fonte = String(k.fonte);
  if (k.cor) r.cor = String(k.cor);
  if (Array.isArray(k.recursos) && k.recursos.filter(Boolean).length) r.recursos = k.recursos.filter(Boolean).map(String);
  return Object.keys(r).length ? r : undefined;
};

const OPERACOES = ["reordenar_cena", "estado_da_cena", "trocar_take", "aparar", "dividir", "apagar_fala", "remover", "por_apoio",
  "enquadrar", "mover", "transicao", "efeito", "aplicar_estilo", "trocar_preset", "corrigir_legenda", "nota", "resolver_nota", "volume", "velocidade", "tempo_da_legenda", "ajustar_efeito", "estilo_de_video", "desfazer",
  // 04/10: trecho novo, duplicar, narração, capa e formato
  "inserir_trecho", "duplicar", "por_som", "ajustar_som", "capa", "formato",
  // 17/10: quem fala num trecho (a voz foi reconhecida errado ou não foi)
  "corrigir_falante",
  // 07/10: trecho sim, trecho não mais fechado (parece outra câmera)
  "alternar_enquadramento",
  // 10/10: nome curto do vídeo
  "renomear",
  // 14/11: kit do vídeo (a letra e a cor de destaque que os efeitos e as cenas herdam)
  "kit",
  // 11/10: um ou vários blocos da legenda em outro lugar
  "posicao_da_legenda"];

const enquadramento = objeto({
  zoom: numero("1 = sem zoom; tela costuma 1.28"), zoom_fim: numero("zoom lento: valor no fim do trecho"),
  foco_x: numero("0..1, ponto que fica no centro"), foco_y: numero("0..1 (tela costuma 0.3)"),
});

const operacao = objeto({
  tipo: { type: "string", enum: OPERACOES },
  nome: texto("renomear: nome curto do vídeo, até 3 palavras, que diga do que ele trata (ex.: Erros com IA)"),
  blocos: { type: "array", description: "posicao_da_legenda: os blocos da legenda que mudam de lugar, cada um pelo segundo do vídeo em que aparece. x e y = centro do bloco em frações do quadro (x 0.5 = meio; y 0.2 = alto, 0.69 = lugar comum da legenda); x e y 0 = o bloco volta ao lugar da legenda toda. Para mover a legenda toda, use aplicar_estilo (legenda posicao_x/posicao_y)",
    items: objeto({ tempo: numero("segundo do vídeo final em que o bloco aparece"), x: numero("0.1 a 0.9"), y: numero("0.08 a 0.92") }) },
  cena: texto("id da cena (reordenar_cena, estado_da_cena)"),
  posicao: numero("reordenar_cena: nova posição, começando em 0"),
  estado: { type: "string", enum: ["", "a_revisar", "aprovada"] },
  estilo: texto("estilo_de_video: id do preset (dnia-reels, anuncio, lancamento, cortes-podcast, texto-atras… a lista toda vem em acao catalogo)"),
  pedaco: texto("id do pedaço (trocar_take, aparar, dividir, transicao)"),
  midia: texto("id da mídia (m1, m2…): trocar_take, por_apoio, inserir_trecho, por_som, corrigir_falante"),
  pessoa: texto("corrigir_falante: quem fala no trecho (de e ate em segundos DA MÍDIA), ex.: Carlos"),
  depois_de: texto("inserir_trecho: id do pedaço depois do qual o trecho novo entra (vazio = no fim)"),
  nova_cena: texto("inserir_trecho: nome de uma cena nova só para este trecho, logo depois da cena do depois_de"),
  de: numero("segundos DA MÍDIA original"), ate: numero("segundos DA MÍDIA original"),
  em: numero("dividir: segundo da mídia onde cortar"),
  id: texto("remover / mover / ajustar_efeito / duplicar / ajustar_som: id do apoio, efeito, nota, som ou pedaço"),
  ancora: texto("id do pedaço onde prender (por_apoio, mover, efeito, nota)"),
  deslocamento: numero("segundos a partir do início do pedaço-âncora"),
  alvo: texto("enquadrar: id do pedaço ou do apoio; volume: voz (a faixa inteira), musica ou id do pedaço; velocidade: voz (a fala inteira), id da cena ou id do pedaço"),
  desloc: numero("tempo_da_legenda: quanto o bloco que começa na palavra (midia, de) entra mais cedo (negativo) ou mais tarde, em segundos; 0 nos dois = volta ao tempo da fala"),
  estica: numero("tempo_da_legenda: segundos a mais (ou a menos) que o bloco fica na tela"),
  velocidade: numero("velocidade: 1 normal, 1.1 a 1.3 deixa a fala mais ágil, até 2 (a voz não fica fina)"),
  forca: numero("alternar_enquadramento: quanto o trecho alternado fica mais perto (0.15 a 0.3; 0 desliga)"),
  volume: numero("volume / por_som / ajustar_som: 0 silencia, 1 normal, até 2"),
  largura: numero("formato: largura do vídeo final (1080 com altura 1920 = Reels, 1350 = feed 4:5, 1080 = 1:1; 1920×1080 = 16:9)"),
  altura: numero("formato: altura do vídeo final"),
  kit: KIT,
  capa: objeto({ tempo: numero("segundo do vídeo final cujo quadro vira a capa (sem legenda nem efeitos); -1 = tirar a capa"), midia: texto("ou: id de uma IMAGEM da Mídia"),
    titulo: texto("título por cima"), destaque: texto("linha em destaque"), no_inicio: simNao("sim = vai também no 1º quadro do vídeo") }, "capa: capa do vídeo (sai junto com a final, como capa.jpg)"),
  enquadramento,
  transicao: objeto({ tipo: texto("corte (sem transição), esmaecer, zoom, deslizar, chicote, flash, falha, cortina, subir, circulo, preto, relogio, diagonal, dissolver, esmagar, fatias; de efeito: puxar, afastar, giro, tremida, glitch, luz, esticar, varrida"), duracao: numero("segundos (0 = padrão do tipo)") }, "transicao: como o pedaço ENTRA"),
  receita: texto("efeito: titulo-abertura, nome-cargo, numero, seta, circulo, zoom-impacto, zoom-seco, flash, progresso, pergunta, checklist, cta, convite-aula, imagem, video, imagem-por-cima, caixa-pergunta, cartao-agente, agente-responde, icone-desenha, letreiro-mascara, letreiro-espacado, scanner, moldura, cartao, moldura-cartoes, metafora-3d, cena-pronta, tela-dividida, palavra-gigante, telas-flutuantes, demo-e-pessoa; linha Pro: holofote, apagao, congelar, antes-depois, parede-palavras, tela-de-fundo, parede-capas, comentario-resposta, clone, moldura-rompida, adesivo-congelado, orbita, parede-manchetes, celular-3d, aproximacao, odometro, grafico, pilha-cartoes, plaquinhas, etiqueta-corpo, cartoes-ligados, tarjas-de-cinema (campos de cada um em acao catalogo); motion = cena animada livre (modelo ou código seu: acao catalogo com receita motion)"),
  duracao: numero("efeito / ajustar_efeito: segundos"),
  camada: numero("efeito: camada na faixa Efeitos (0 = a de baixo; número maior aparece por cima; ajustar_efeito: 0 = não mudar). Efeitos ao mesmo tempo podem se sobrepor"),
  parametros: objeto({
    titulo: texto("título, nome, chamada ou quem pergunta"), subtitulo: texto("cargo, pergunta, botão/link"),
    destaque: texto("linha ou palavra em destaque; palavra-gigante: a palavra em itálico"), rotulo: texto("numero: rótulo embaixo; moldura-cartoes: rótulo pequeno acima do título (fundos dnos-*)"), marca: texto("cta: marca"),
    valor: numero("numero: valor final"), prefixo: texto("numero: antes (R$)"), sufixo: texto("numero: depois (%, mil)"),
    x: numero("seta/circulo/telas-flutuantes/demo-e-pessoa (centro do cartão): 0..1 da largura"), y: numero("seta/circulo/telas-flutuantes/palavra-gigante/letreiros: 0..1 da altura; demo-e-pessoa: centro do cartão — até 0.5 = cartão em cima e você embaixo, acima de 0.5 = cartão embaixo e você em cima"), tamanho: numero("circulo: largura 0..1; palavra-gigante: tamanho da letra em px, 120..600 (padrão 330)"),
    forca: numero("zoom-impacto: 0.04 a 0.4"), cor: texto("#RRGGBB"), itens: listaDeTexto("checklist / moldura-cartoes: até 5 itens; moldura-cartoes aceita \"icone: Texto\" (ícones que contam a ideia: calendario, checklist, grafico, barras, prato, relogio, moedas, alvo, lampada, foguete, equipe, mensagem, escudo, documento, engrenagem, raio, casa, coracao, lupa, check) e \"Texto — descrição curta\"; cada item entra quando a fala diz a 1ª palavra dele"),
    midia: texto("imagem / video / imagem-por-cima / tela-dividida / demo-e-pessoa / palavra-gigante (imagem na linha, opcional) / telas-flutuantes (tela 1): id da mídia do projeto (m2…); para trazer um arquivo novo, acao anexar"),
    forma: texto("video: retangulo (padrão) ou circulo (bolinha). janela-apresentador: retangulo (cantos suaves, padrão) ou capsula"),
    da_fala: simNao("video: sim = mostra quem está falando (o trecho da fala embaixo, no mesmo segundo; sem precisar de midia) — a bolinha por cima de um trecho de apoio"),
    zoom: numero("video: aproxima o rosto dentro da caixa, 1 a 3 (bolinha de quem fala: 1.8 padrão)"),
    modelo: texto("motion: id do modelo — tela cheia: blocos (cena montada por campo de texto, sem código: use antes de escrever uma cena sua), abertura, app, tipografia, numero, comente, chat_dnos, apresentacao_mind; por cima do vídeo: rodape, frase, topico, episodio, cromada, ficha, colagem, colagem_fundo, conversa; chat do dn.os em ação (minds respondendo, estilo SaaS): chat_dnos; apresentar um mind (queda + nome + tela do trabalho): apresentacao_mind; ou o id de um modelo salvo pela equipe (mm-…, em acao catalogo com receita motion: modelos_salvos) (lista e campos em acao catalogo)"),
    partes_motion: { type: "array", description: "motion: move partes da cena (data-parte: frase, nome, titulo, bolhas, ficha, adesivo…), em frações do vídeo; ex.: cromada atrás da cabeça = [{parte: frase, dx: 0, dy: 0.15}]",
      items: objeto({ parte: texto("nome da parte"), dx: numero("-1..1 da largura (positivo = direita)"), dy: numero("-1..1 da altura (positivo = desce)") }) },
    contorno_pessoa: simNao("colagem_fundo (com atras_da_pessoa sim): sim = a pessoa recortada ganha o contorno branco de adesivo enquanto o efeito está na tela"),
    esconde_legenda: simNao("efeito com texto na área da legenda: sim = a legenda some enquanto ele está na tela. Cena animada de tela cheia e colagem já fazem isso sozinhas; nao = mantém a legenda"),
    som: texto("qualquer efeito: o som desta entrada nos sons automáticos — id da biblioteca (clique, pop, woosh, impacto, conquista, soco…; lista em catalogo: efeitos_sonoros) ou nenhum = calado"),
    por_cima: simNao("motion com codigo seu: sim = fundo transparente, por cima do vídeo (a pessoa move e muda o tamanho da cena)"),
    codigo: texto("motion: a cena inteira (HTML + style + script com montar(c) e desenhar(t, dur)) — só para cena sua; com modelo, deixe vazio"),
    trocar_no_codigo: { type: "array", description: "motion, em ajustar_efeito: correção pequena sem reescrever a cena — troca só estes trechos do código que já está no efeito. de = trecho exato do código atual (único; inclua linhas em volta se repetir), para = o trecho novo. Use isto para ajustes; codigo inteiro só para cena nova ou mudança grande",
      items: objeto({ de: texto("trecho exato do código atual"), para: texto("o que entra no lugar") }) },
    campos_motion: { type: "array", description: "motion: campos da cena que a pessoa pode trocar no painel (com modelo, mande só chave + valor do que mudar)",
      items: objeto({ chave: texto("nome do campo, ex.: titulo"), rotulo: texto("como aparece no painel"), tipo: { type: "string", enum: ["", "texto", "cor", "midia"] }, valor: texto("texto, #RRGGBB ou id da mídia (m2…)") }) },
    sons: { type: "array", description: "motion (29/10): o som de cada movimento da cena — em = segundos desde o início da cena, som = id da lista de efeitos sonoros do catalogo, forca opcional (0,2 a 1,5). Entram em sons_automaticos (o golpe e o mergulho já têm som sozinhos)",
      items: { type: "object", additionalProperties: false, properties: { em: numero("segundos desde o início da cena"), som: texto("id do efeito sonoro (impacto, woosh, pop, tique, clique…)"), forca: numero("0,2 a 1,5 (vazio = normal)") }, required: ["em", "som"] } },
    campos_motion_substituir: simNao("ajustar_efeito em motion: sim = a lista campos_motion nova substitui a inteira (padrão: junta pela chave, os campos que não vieram ficam)"),
    midia2: texto("telas-flutuantes: tela 2 (imagem)"), midia3: texto("telas-flutuantes: tela 3 (opcional)"), midia4: texto("telas-flutuantes: tela 4 (opcional)"),
    atras_da_pessoa: simNao("qualquer efeito que mexe, e o video (cartão de vídeo): sim = fica ATRÁS da pessoa (precisa de tirar_fundo no vídeo daquele trecho)"),
    sem_fundo: simNao("video: sim = entra só a pessoa recortada (precisa de tirar_fundo daquele vídeo)"),
    foto: texto("cartao-agente / agente-responde: id da mídia com a foto (vazio = inicial do nome)"),
    icone: texto("icone-desenha: calendario, grafico, check, alvo, lampada ou foguete"),
    cor_destaque: texto("cta: cor da palavra em destaque (#RRGGBB)"),
    cor_botao: texto("cta: cor do fundo do botão (#RRGGBB)"),
    cor_texto_botao: texto("cta: cor do texto do botão (#RRGGBB)"),
    tamanho_botao: numero("cta: tamanho do botão, 0.5 a 1.8 (1 = normal)"),
    tamanho_logo: numero("cta: largura do logo na tela, 0.12 a 0.9 (com midia = id da imagem do logo, PNG transparente)"),
    logo_x: numero("cta: move o logo para o lado, -0.5 a 0.5 da largura (0 = no lugar dele)"),
    logo_y: numero("cta: move o logo para cima (negativo) ou baixo, -0.5 a 0.5 da altura"),
    fonte: texto("efeitos com texto: fonte do texto (sora, playfair, dm-serif, montserrat, poppins, anton, bebas, archivo, nunito, space-mono; padrao = a do efeito)"),
    lado: texto("tela-dividida: onde fica a pessoa — baixo, cima, esquerda ou direita; palavra-gigante: direção — esquerda, direita, sobe (de baixo para cima) ou desce"),
    movimento: texto("palavra-gigante: atravessa (padrão), entra-e-fica (entra, para no meio e sai) ou surge (aparece no lugar crescendo)"),
    fundo: texto("moldura / moldura-cartoes / demo-e-pessoa: escuro, claro ou azul; moldura e moldura-cartoes também dnos-escuro e dnos-claro (o visual do dn.os; padrão do moldura-cartoes = dnos-escuro). fundo-dnia: quente-luz (padrão), quente, escuro, creme, creme-luz ou areia"), arranjo: texto("moldura-cartoes (e outras molduras): direita ou esquerda = vídeo deitado, você num cartão alto; canto = vídeo em pé, você no canto de baixo; vazio = x, y, largura, altura"), destacar: simNao("moldura-cartoes: o item que está sendo dito acende e os anteriores apagam (padrão sim)"), apoio: texto("moldura-cartoes: frase de apoio ao lado da moldura, 2 partes por | (\"Um passo | de cada vez\"; a 2ª na cor)"), cursor: simNao("convite-aula: cursor que vai até o botão e clica (padrão sim)"), objeto: texto("metafora-3d: o objeto da biblioteca (carro)"), pecas: texto("metafora-3d: peças e o que significam, na ordem da fala: \"motor: a LLM | combustivel: os tokens | volante: o prompt | motorista: o agente\" (carro também tem porta-malas, freio, marcador); cada peça acende quando a fala diz o nome dela ou o que ela significa"), cena: texto("cena-pronta: texto (frase entrando palavra por palavra, em titulo; até ~6 palavras), grafico (barras: \"Jan 18 | Fev 31\"), agente (agente de IA trabalhando: titulo do painel, pergunta, plano, passos, resposta) ou a chave de uma animação do catálogo (acao catalogo, receita animacoes), com os campos dela em props"), props: texto("cena-pronta com animação do catálogo: os campos dela em JSON, ex. {\"text\": \"Opere com IA\"} (os nomes vêm em acao catalogo, receita animacoes, animacao <chave>); cor e letra saem com a marca"), pergunta: texto("cena-pronta agente: a pergunta que a pessoa faz ao agente"), plano: texto("cena-pronta agente: o plano em até 4 passos, por | (\"Comparar o funil | Separar por canal\")"), passos: texto("cena-pronta agente: as ferramentas, por |, cada uma \"tipo: nome — detalhe\" (tipo: grafico, banco, busca, ler, web, terminal, arquivo; ex.: \"grafico: Consultar o funil — últimos 7 dias\"). celular-notificacoes: \"segundo hora Mind: texto + Mind: texto | …\" (ex.: \"0 07:00 | 2 08:12 Lia: Resumo do dia pronto.\"); a mais nova fica em cima"),
    largura: numero("moldura: largura da janela do vídeo 0.25..1 (x, y = centro dela); telas-flutuantes: largura das telas 0.3..0.95; demo-e-pessoa: largura do cartão 0.3..1"), altura: numero("moldura: altura da janela 0.2..1; demo-e-pessoa: altura do cartão 0.12..0.62"),
    foco: numero("moldura / tela-dividida / demo-e-pessoa: 0..1, que faixa do vídeo aparece na janela (0.4 = rosto)"),
    inicio_midia: numero("tela-dividida / video / demo-e-pessoa / tela-de-produto: segundo do vídeo onde ele começa"),
    velocidade: numero("tela-de-produto: velocidade da gravação (1,2 a 2,6 corta a espera; vazio = 1). Com trechos, cada trecho tem a sua"),
    trechos: texto("tela-de-produto: pedaços da gravação em sequência, \"começa dura velocidade | …\" (\"28 3 2.6 | 50 3 2\" = de 28 s da gravação, 3 s no vídeo, a 2,6×; depois de 50 s). Corta as esperas sem o título recomeçar; vazio = um trecho só (inicio_midia + velocidade)"),
    areas: texto("tela-de-produto: câmera, \"segundo: x0 y0 x1 y1 | …\" em frações da gravação (tire da grade de acao ver com grade sim); a câmera mostra a área inteira, vai rápido e para"),
    formato: texto("tela-de-produto: formato do cartão — vazio ou auto = o formato da área principal da câmera (aproxima e a área cabe inteira; use este); 16:9, 4:3, 1:1… só se quiser fixar. ligacao: não precisa (segue a tela de baixo sozinha)"),
    selo: texto("tela-de-produto: selo curto embaixo do cartão (até 6 palavras; vazio = sem selo)"),
    selo_em: numero("tela-de-produto: segundo em que o selo entra (vazio = 0,6)"),
    versao: texto("identidade de redes (marca-dnia, frase-grande, celular-notificacoes, cartoes-aprovacao, entregas-minds): escura (padrão) ou light — a mesma no vídeo inteiro"),
    exemplo: simNao("marca-dnia: sim = rótulo \"exemplo\" no canto (tela simulada)"),
    aprovacoes: texto("cartoes-aprovacao: \"segundo: RÓTULO :: pergunta :: botão | …\" (ex.: \"0.3: E-MAIL · KIRA :: Enviar a resposta para o Fernando? :: Enviar\")"),
    aprovado_em: numero("cartoes-aprovacao: segundo em que todos ficam aprovados (✓ verde); vazio = nunca"),
    entregas: texto("entregas-minds: \"segundo: Mind: o que entrega | …\" (ex.: \"0.3: Kira: post | 1: Cora: vídeo\")"),
    time: texto("organograma-ao-vivo: \"Chefe > Fulano, Mind | Fulano > Mind, Mind\" (minds pelo nome: Lia, Milo, Kira, Sigma, Rock, Radar, Malu, Cora; o resto é humano)"),
    cargos: texto("organograma-ao-vivo: cargos dos humanos, \"Nome: cargo | …\" (os minds já vêm com a função)"),
    caminho: texto("organograma-ao-vivo: o fio do pedido, \"Rodrigo > Pedro > Kira\" (acende em azul e a câmera desce por ele)"),
    entrega_texto: texto("organograma-ao-vivo: selo da entrega (vazio = ✓ aprovado por você); a imagem da entrega vai em midia"),
    caminho_em: numero("organograma-ao-vivo: segundo em que a câmera começa a descer pelo caminho (vazio = 1,5)"),
    entrega_em: numero("organograma-ao-vivo: segundo em que a entrega abre (vazio = 4)"),
    fim_em: numero("organograma-ao-vivo: segundo em que volta ao time inteiro aceso (vazio = 7)"),
    canto: texto("janela-apresentador: direita (padrão), esquerda ou centro; com \"baixo\" vai para baixo (deixa os 14% de baixo livres)"),
    chamada: simNao("tela-de-produto: sim = antes da tela, o título entra sozinho, grande, no meio, e encolhe até o alto enquanto a tela aparece (destaca o momento: \"Ela também liga para o cliente\")"),
    chamada_dur: numero("tela-de-produto com chamada: segundos da chamada (0,8 a 4; vazio = 1,8)"),
    ajustar_areas: simNao("tela-de-produto: nao = não ajustar as bordas das áreas até a margem vazia (padrão: ajusta sozinho quando você põe ou muda as áreas)"),
    logo: simNao("tela-de-produto / letreiro-de-produto: logo da dn.ia no canto (padrão sim)"),
    falas: texto("ligacao: \"segundo: quem: frase | …\" (quem fala primeiro fica na cor). narracao: \"segundo: frase | …\""),
    fim: texto("ligacao: o resultado no fim da ligação (ex.: Ligação encerrada · reunião marcada)"),
    desloc_x: numero("qualquer efeito (menos tela inteira): desloca na largura, -1..1 (0.1 = 10% para a direita)"),
    desloc_y: numero("qualquer efeito: desloca na altura, -1..1 (positivo desce)"),
    escala_x: numero("qualquer efeito: escala da largura (1 = normal, 0.5 metade, 2 dobro)"),
    escala_y: numero("qualquer efeito: escala da altura (1 = normal)"),
    // linha Pro (15–16/10): campos dos efeitos novos (a lista completa e os padrões vêm em acao catalogo)
    rotulos: texto("congelar / adesivo-congelado / plaquinhas: textos separados por | (até 3 ou 4; fato dito ou dado da pessoa)"),
    antes: texto("antes-depois: rótulo do lado antes"), depois: texto("antes-depois: rótulo do lado depois"),
    palavras: texto("parede-palavras: palavras separadas por | (até 6; cada uma entra quando é dita)"),
    capas: texto("parede-capas / orbita: ids das imagens do projeto separados por | (até 9 / 8)"),
    numeros: texto("parede-capas / orbita: visualizações REAIS na mesma ordem das capas, separadas por | (vazio = sem número)"),
    comentario: texto("comentario-resposta: a palavra do comente"), resposta: texto("comentario-resposta: a sua resposta. cena-pronta agente: a resposta, por | (1ª parte = título; \"- \" no começo = item de lista): \"O pagamento travou | As vendas caíram 18%. | - Celular: 1,6%\""), botao: texto("comentario-resposta / convite-aula: texto do botão (- = sem)"),
    copias: numero("clone: quantas cópias, 1 a 4"),
    manchetes: texto("parede-manchetes: manchetes separadas por | (até 6; reais ou claramente de exemplo)"),
    toques: texto("celular-3d: palavras em que o dedo toca, separadas por | (vazio = sem toque)"),
    centro: texto("zoom-impacto / zoom-seco / aproximacao: rosto (padrão: o zoom cresce em volta do rosto) ou meio"),
    barras: texto("grafico: rótulo e número de cada barra, separados por | (ex.: Jan 120 | Fev 180 | Mar 310); só números reais"),
    tipo: texto("grafico: barras (padrão) ou linha; moldura-cartoes: lista (padrão) ou passos (ícones ligados por uma linha)"),
    cartoes: texto("pilha-cartoes (até 5) / cartoes-ligados (até 4): textos separados por |, cada um entra quando é dito"),
    ponto: texto("etiqueta-corpo: onde a etiqueta se prende — ombro-direito (padrão), ombro-esquerdo, peito ou cabeca"),
    segue: simNao("etiqueta-corpo / cartoes-ligados / plaquinhas: sim (padrão) = anda junto com a pessoa; nao = fica onde ela estava no começo"),
  }, "efeito / ajustar_efeito: campos da receita (vazio = padrão)"),
  alcance: objeto({ tipo: { type: "string", enum: ["", "projeto", "cena", "pedaco"] }, id: texto("id da cena ou do pedaço") }),
  propriedades: objeto({
    legenda: objeto({ fonte: texto("fonte da legenda: sora, playfair, dm-serif, montserrat, poppins, anton, bebas, archivo, nunito, space-mono (padrao = a do estilo; vazio = não mudar)"), tamanho: numero("px num quadro de 1080"), posicao_y: numero("0..1 (altura do centro)"), posicao_x: numero("0..1 (centro na largura; 0.5 = meio)"), palavras_por_bloco: numero(""),
      titulo_fixo: objeto({ texto: texto("legenda titulo-fixo: o título que fica no alto o vídeo inteiro (a promessa do vídeo, até ~6 palavras; vazio = a primeira frase falada)") }),
      cor_por_pessoa: simNao("sim = cada pessoa que fala numa cor (a 1ª fica com a cor do estilo); precisa das vozes reconhecidas"),
      nome_de_quem_fala: simNao("sim = o nome de quem fala pequeno em cima da frase (só vozes cadastradas)") }),
    imagem: objeto({
      look: texto("natural, dnia, cinema-quente, teal-laranja, frio-tech, filme-desbotado, pb-dramatico, vintage, matte, documental, luxo, neon, verao, pastel, impacto, vhs, fresco (vazio = não muda)"),
      realce: simNao("sim = melhorar as cores (um pouco mais de contraste e cor no vídeo inteiro)"),
      exposicao: numero("-0.3 a 0.3"), contraste: numero("0.6 a 1.5"), saturacao: numero("0 a 1.8"), temperatura: numero("-1 frio a 1 quente"),
      desbotar: numero("0 a 1"), granulacao: numero("0 a 1"), vinheta: simNao(""),
      sombras: objeto({ cor: texto("#RRGGBB"), forca: numero("0 a 1") }), realces: objeto({ cor: texto("#RRGGBB"), forca: numero("0 a 1") }),
    }, "look de cor do vídeo"),
    audio: objeto({ reduzir_ruido: simNao(""), volume_alvo: numero("LUFS, padrão -14"), nivelar: simNao("volume igual entre os trechos"), voz_clara: simNao("voz mais clara") }),
  }),
  preset: texto("trocar_preset: moderno, editorial ou impacto"),
  texto: texto("corrigir_legenda: texto novo (vazio = não mexe); nota: o texto da nota"),
  esconder: simNao("corrigir_legenda: sim esconde a palavra da legenda (o som continua)"),
  destaque: simNao("corrigir_legenda: sim marca palavra-chave, nao desmarca"),
  papel: { type: "string", enum: ["", "numero", "nome", "enfase", "cta", "nenhum"], description: "corrigir_legenda: por que a palavra é destaque (já marca como destaque): numero = o dado da frase (cresce), nome = pessoa/marca/produto (só cor), enfase = a palavra que se enfatiza falando, cta = a palavra do \"comente X\" (cresce); nenhum tira o papel" },
  nota: texto("resolver_nota: id da nota"),
  passo: texto("desfazer: id do passo (h1, h2…)"),
  motivo: texto("por que (aparece para a pessoa no editor)"),
});

export const parametros = objeto({
  acao: { type: "string", enum: ["regras", "catalogo", "novo", "estado", "parar", "montar", "operar", "gerar", "ler", "anexar", "musicas", "usar_musica", "broll", "broll_guardar", "broll_usar", "broll_editar", "ver", "olhar", "tirar_fundo", "versoes", "imagem", "legenda", "propor", "retranscrever", "revisar", "examinar", "licao", "gabarito", "som", "sons_automaticos", "batidas", "tirar_sons_automaticos", "estilo_de_edicao", "momentos", "conferir", "salvar_modelo", "estudar", "comparar", "copiar_estilo", "salvar_estilo", "usar_estilo", "gosto", "salvar_gosto", "apagar_gosto", "ganchos", "escolher_gancho", "guardar_referencia", "referencias", "tirar_referencia", "vozes", "cadastrar_voz", "apagar_voz", "identificar_vozes", "nomes_automaticos", "vozes_do_video", "padroes", "responder_padrao"] },
  autor: texto("seu id de agente (ex.: cora)"),
  turn_id: texto("turn_id do cabeçalho [dn.os · turno …] da conversa: mande sempre (só regras e catalogo vão sem). O dn.os confere se o time de quem pediu tem o dn.estudio"),
  estilo: texto("acao usar_estilo: id (ep-…) ou nome de um estilo salvo (estilos_proprios no catalogo). acao estilo_de_edicao: documentario, aula, agressivo, viral, abajur, plano-parado, filme-antigo, zoom-a-cada-ideia, lista-na-fala, marcador, blocos-de-cor, voce-embaixo ou livre (o pacote inteiro: legenda, cor, zooms nas palavras fortes, cenas, efeitos sonoros; um passo só; cada estilo traz uma receita no catalogo — ponto de partida, adapte ao vídeo). acao montar: o estilo de edição que a pessoa pediu (ex. viral) — passe sempre que ela pedir um: o ritmo de corte dele vale e a etapa 2 só sai com ele aplicado (vazio = o do projeto)"),
  trocar: texto("som: id de um som que já está no projeto (v12…) para trocar pelo som pedido, no mesmo lugar e volume"),
  som: texto("som: id do efeito sonoro (clique, digitacao, obturador, woosh, riser, impacto, pop, notificacao — lista em catalogo: efeitos_sonoros); com tempo = segundo do vídeo final e volume opcional"),
  sons: { type: "array", description: "som: VÁRIOS efeitos sonoros numa chamada só (prefira a mandar um por chamada): cada um com som (id), tempo (segundo do vídeo final) e volume opcional",
    items: objeto({ som: texto("id do efeito sonoro"), tempo: numero("segundo do vídeo final"), volume: numero("0.02 a 2 (vazio = o padrão do efeito)") }) },
  receita: texto("catalogo: motion = só as cenas animadas, com o contrato e o código dos modelos (para escrever uma cena sua); animacoes = o catálogo de 293 animações prontas (gráficos, números, frases, telas de IA, listas, ícones…): mande busca (o que a fala precisa, ex. \"crescimento de vendas\") ou animacao (a chave, para ver os campos)"),
  busca: texto("catalogo com receita animacoes: o que procurar (ex.: gráfico de barras, antes e depois, agente de IA, contador)"),
  animacao: texto("catalogo com receita animacoes: a chave de uma animação, para ver os campos dela"),
  categoria: texto("catalogo com receita animacoes: filtrar por categoria (typography, numbers, ai, product-scenes, social, icons, ui…)"),
  projeto: texto("id do projeto"),
  trabalho: texto("estado: id do trabalho (vazio + projeto = em que pé está o projeto: vídeo ainda subindo pelo chat, ou a última análise)"),
  esperar: numero("estado: segundos para esperar o fim (até 55)"),
  nome: texto("novo: nome do vídeo; gabarito: nome do gabarito (para salvar ou comparar); salvar_modelo: nome do modelo (mesmo nome = substitui); salvar_estilo: nome do estilo (mesmo nome = substitui)"),
  briefing: objeto({
    objetivo: texto(""), formato: texto("ex.: 9:16 Reels"), duracao_maxima: numero("segundos"), publico: texto(""),
    nao_pode_sair: listaDeTexto("trechos de fala que o briefing protege"), convite: texto("chamada final real, se houver"),
    direto: simNao("sim = a pessoa pediu para ir direto ao final (\"faz direto\", \"já me entrega pronto\"): a única parada é o corte; depois dele você decide o visual e o som, confere por foto e mostra só o vídeo final"),
  }),
  midias: { type: "array", description: "novo / anexar (imagem ou vídeo para efeitos): link de PASTA do Drive compartilhada (traz todos os vídeos dela, em ordem de nome) ou arquivos (link direto ou de arquivo do Drive compartilhado, ou caminho na máquina de vídeo)",
    items: objeto({ url: texto("link (Higgsfield, Drive, direto)"), caminho: texto("arquivo que você já tem na máquina: copie antes para /var/lib/dnos-estudio/entrada/ (a caixa de entrada do dn.estudio) e mande esse caminho"), nome: texto(""), marca: texto("item da Biblioteca da marca: o id que marca_buscar devolveu (com o link dele em url); se já está no projeto, reaproveita") }) },
  so_motion: objeto({ duracao: numero("segundos do vídeo (2 a 180); maior que zero liga o modo"), fundo: texto("cor do fundo liso em #hex (vazio = #0A0A0A)"), formato: texto("9:16 (padrão), 4:5, 1:1 ou 16:9") },
    "novo: vídeo só de motion, sem pessoa e sem mídia — o projeto nasce com um fundo liso na linha do tempo (o único pedaço; id em ler) e as cenas animadas entram por cima com operar → efeito. Não chame montar."),
  termos: texto("novo: nomes e termos que a transcrição deve acertar (ex.: dn.ia, Rock, CRM)"),
  cenas: { type: "array", description: "montar: cenas em ordem, cada uma com as frases (ids da análise) que entram",
    items: objeto({ nome: texto(""), motivo: texto(""),
      itens: { type: "array", items: objeto({ frase: texto("id da frase (f3) ou m2:f3 se houver mais de uma mídia"),
        de_palavra: texto("começar nesta palavra da frase (vazio = do início)"), ate_palavra: texto("terminar nesta palavra (vazio = até o fim)") }) } }) },
  regras: objeto({ duracao_maxima: numero(""), agentes: listaDeTexto("nomes dos agentes citados no vídeo"), nao_pode_sair: listaDeTexto("") }),
  operacoes: { type: "array", items: operacao, description: "operar: mudanças no projeto, aplicadas em ordem (mande todas as do mesmo ajuste numa chamada só). montar: correções da legenda (corrigir_legenda) aplicadas junto com a montagem. olhar: opcional — a foto sai de uma CÓPIA com estas mudanças, sem gravar (para testar um ajuste ou comparar duas ideias antes de operar)" },
  tempos: { type: "array", items: { type: "number" }, description: "copiar_estilo passo quadros: os segundos dos 2 ou 3 momentos com a ficha aplicada. olhar: os segundos do vídeo final a fotografar (até 12). 1 foto sai grande (dá para ler texto pequeno); várias saem numa folha. Vazio = usa efeito, ou de/ate, ou (sem nada) uma foto por efeito do vídeo" },
  passo: texto("copiar_estilo: ver (como está), referencia (traz e mostra a imagem de referência; com midia = a referência já anexada, ou vazio = a imagem do pedido), ficha, quadros (com tempos), aprovar (com escolha, só com a resposta da pessoa) ou sair (com motivo, só se a pessoa pedir)"),
  ficha: texto("copiar_estilo passo ficha: a ficha do estilo, um item por linha, com números — letra (família livre mais parecida, peso, caixa, tamanho do título em % da altura da tela, entrelinha, tracking), cores em hex e onde cada uma entra, grade e margens em %, posição de logo/título/apoio/CTA, elementos recorrentes e como se movem (entrada, duração, easing), o que é foto/3D e o que é gráfico, ritmo"),
  escolha: texto("copiar_estilo passo aprovar: o quadro e a versão que a pessoa aprovou, com as palavras dela"),
  etapa: numero("propor: 2 = visual (preset, efeitos, transições) ou 3 = som e acabamento (música, voz, capa, versões)"),
  kit: { ...KIT, description: "propor etapa 2: o kit do vídeo (letra, cor de destaque e recursos) — aparece no cartão para a pessoa aprovar junto com o roteiro. Vazio = o kit automático (letra e cor da legenda)" },
  presets: listaDeTexto("propor etapa 2: 2 ou 3 ids de preset de vídeo que combinam com o vídeo (ids do catalogo, ex.: dnia-reels, tecnologia, anuncio)"),
  propostas: { type: "array", description: "propor. ETAPA 2 = ROTEIRO VISUAL (skill dnos-estudio-direcao): um momento por item com funcao, recurso, visual e de — o serviço recusa item sem função, com texto que repete a legenda ou com o texto de exemplo do modelo. ETAPA 3: texto e onde (o que fazer no som e acabamento). A pessoa marca no cartão quais quer",
    items: objeto({
      funcao: texto("etapa 2: por que este momento entra — gancho, tese, dado, virada, erro, exemplo, lista, prova, apresentacao, pergunta, sintese, chamada ou ritmo"),
      recurso: texto("etapa 2: id do efeito ou da cena animada do catalogo (ex.: cromada, palavra-gigante, conversa, colagem, numero, topico, zoom-seco)"),
      visual: texto("etapa 2: o texto que aparece no efeito, até 5–8 palavras, sem repetir a legenda (vazio só para recurso sem texto: zoom, flash, imagem, vídeo)"),
      de: numero("etapa 2: segundo do vídeo final onde o momento começa"),
      texto: texto("etapa 3: o que fazer, em uma frase (ex.: trilha calma baixa sob a voz)"),
      onde: texto("etapa 3: onde (ex.: vídeo inteiro, cena 2)"),
      musica: texto("etapa 3, item da trilha: id da música escolhida (mu-…, de acao musicas) — a pessoa OUVE a faixa no cartão antes de aprovar. Proposta que fala de trilha sem este id é recusada"),
      som: texto("etapa 3, item de efeito sonoro: id do efeito (clique, pop, woosh, impacto, notificacao…; lista em catalogo: efeitos_sonoros) — a pessoa ouve no cartão"),
      capa: numero("etapa 3, item da capa: segundo do vídeo final cujo quadro vira a capa — a pessoa VÊ o quadro no cartão"),
    }) },
  conferido: listaDeTexto("conferir: o que você checou olhando a folha de quadros da amostra/final, frases curtas (ex.: textos trocados, nada cobre o rosto, legenda livre, 5 momentos em 48 s)"),
  problemas: texto("conferir: o que está errado (vazio = tudo certo). Com problema, o cartão não sai: corrija e gere de novo"),
  confirmar: simNao("montar: sim = mostrar o cartão mesmo com avisos (você conferiu com ver e decidiu manter). revisar: sim = os pontos que sobraram ficam (você conferiu). gerar: sim = a pessoa pediu para pular a proposta da etapa. operar: sim = a pessoa autorizou mudar itens que ela mexeu depois de você"),
  licao: texto("licao: a lição em uma frase — o que aconteceu, por que passou e como evitar (ex.: tosse entre duas tentativas não aparece na transcrição; examinar o trecho quando a palavra seguinte fica esticada)"),
  salvar: simNao("gabarito: sim = guarda a montagem deste projeto como gabarito (o corte que a pessoa aprovou)"),
  retranscrever: simNao("examinar: sim = transcreve o trecho de novo (só olha; para trocar a legenda use acao retranscrever)"),
  // gosto da casa e dois ganchos (16/10)
  pessoa: texto("cadastrar_voz: nome de quem fala (como sai na legenda). gosto / salvar_gosto / guardar_referencia / referencias / ganchos / escolher_gancho / usar_musica / gerar: primeiro nome de quem pede. Quando a voz de quem aparece no vídeo é reconhecida (pessoa_do_video em ler), as regras e os vídeos aprovados DELA valem no lugar (vídeo do Kaw segue o gosto do Kaw), junto com os da marca"),
  escopo: { type: "string", enum: ["", "pessoa", "marca"], description: "salvar_gosto / guardar_referencia: pessoa (sempre nos vídeos dela) ou marca (todos). Só neste vídeo não vira regra" },
  regra: texto("salvar_gosto: a regra em uma frase, como a pessoa disse (ex.: música de fundo bem baixa, 5%)"),
  medida: objeto({ musica_max: numero("volume máximo da música com fala (0.05 = 5%)"), efeitos_por_minuto_max: numero("efeitos por minuto, no máximo") }, "salvar_gosto: a parte da regra que dá para conferir com número (vazio = só texto)"),
  id_regra: texto("apagar_gosto / tirar_referencia: id da regra ou da referência (só quando a pessoa pedir para tirar)"),
  ganchos: { type: "array", description: "ganchos: exatamente 2 jeitos BEM diferentes de começar o vídeo (ex.: calmo × impacto). Cada um é o projeto com estas operações a mais, numa cópia; o projeto só muda quando a pessoa escolhe (escolher_gancho)",
    items: objeto({ nome: texto("nome curto (ex.: dado atrás da cabeça)"), descricao: texto("o clima em poucas palavras (ex.: calmo, corte seco)"), operacoes: { type: "array", items: operacao, description: "o que este gancho põe nos primeiros segundos" } }) },
  letra: texto("escolher_gancho: A ou B, a que a pessoa escolheu no cartão"),
  padrao: texto("responder_padrao: id da sugestão (vem em padroes_para_perguntar de acao regras, ex.: kaw|sem_musica)"),
  decisao: { type: "string", enum: ["", "regra", "nao"], description: "responder_padrao: regra (a pessoa disse que vira regra) ou nao (não pergunta mais)" },
  // vozes (17/10)
  cargo: texto("cadastrar_voz: cargo da pessoa (sai no nome automático), ex.: Co-CEO · dn.ia"),
  autorizado: simNao("cadastrar_voz: sim só depois que a própria pessoa autorizou guardar a voz dela (dado biométrico)"),
  grupo: texto("cadastrar_voz: id da voz achada por vozes_do_video (g1, g2…), no lugar de midia/de/ate"),
  porque: texto("guardar_referencia: em uma frase, o que a pessoa gostou neste vídeo, como ela disse (ex.: música baixinha, poucos efeitos, órbita no fim)"),
  versoes: { type: "array", description: "versoes (multiplicador de ganchos: 2 a 6 vídeos) / imagem (títulos ou idiomas diferentes): cada versão é o projeto com estas operações a mais, numa cópia — o projeto original não muda",
    items: objeto({ nome: texto("nome curto da versão (ex.: gancho pergunta, gancho número, EN)"), operacoes: { type: "array", items: operacao, description: "o que muda nesta versão (vazio = o projeto como está)" } }) },
  formatos: { type: "array", items: { type: "string", enum: ["9:16", "4:5", "1:1", "16:9"] }, description: "imagem: tamanhos da imagem (padrão 9:16); cada formato sai de cada versão" },
  busca: texto("legenda: nomes e termos a procurar na legenda, separados por vírgula (ex.: Bucar ID, Rock). Volta cada ocorrência parecida com midia e de exatos para corrigir_legenda. broll: o que procurar na biblioteca de b-roll, em palavras (ex.: escritório notebook digitando)"),
  tempo: numero("imagem: segundo do vídeo (linha do tempo) cujo quadro vira a imagem, com texto e efeitos daquele momento (vazio = o quadro da capa ou o início). som: segundo do vídeo final onde o efeito sonoro entra"),
  modo: { type: "string", enum: ["", "previa", "amostra", "final", "cena"], description: "gerar: previa, amostra, final ou cena (uma cena/efeito sozinha como MP4, pelo id em efeito); versoes: final (padrão) ou amostra (só os primeiros segundos, de/ate)" },
  efeito: texto("olhar: id do efeito ou da cena — fotos ao longo dele, da entrada à saída (3 a 6; quadros muda a quantidade). gerar modo cena: id do efeito (cena animada ou outro) a exportar sozinho, no trecho exato dele (os ids vêm em ler). salvar_modelo: id do efeito de cena animada (receita motion) que vira modelo"),
  descricao: texto("broll_guardar / broll_editar: o que aparece no trecho, numa frase (é por ela que a busca acha). salvar_modelo: para que serve o modelo, em uma frase (aparece no catálogo e no editor). salvar_estilo: o estilo escrito, uma linha por item (letra, cores, legenda, palavra forte, ritmo, enquadramento, elementos, cor da imagem, som)"),
  saida: texto("comparar: o vídeo gerado a comparar (saidas/…mp4, vem no gerar); vazio = o final, senão a amostra, senão a prévia mais recente"),
  humor: texto("musicas: filtro (animada, calma, inspiradora, tecnologia, corporativa, alegre, tensa, epica; vírgula para vários)"),
  musica: texto("usar_musica: id da música da biblioteca (mu-…)"),
  broll: texto("broll_usar / broll_editar: id do trecho da biblioteca de b-roll (br-…)"),
  etiquetas: texto("broll_guardar / broll_editar: palavras do que aparece, separadas por vírgula (ex.: escritório, notebook, pessoa digitando, luz do dia)"),
  origem: { type: "string", enum: ["", "youtube", "instagram", "tiktok", "vimeo", "ia", "proprio", "dnos", "outro"], description: "broll: filtro por origem. broll_guardar: de onde veio (vazio = pelo link)" },
  orientacao: { type: "string", enum: ["", "vertical", "horizontal", "quadrado"], description: "broll: filtro (vertical = em pé, combina com Reels)" },
  duracao_min: numero("broll: só trechos com pelo menos estes segundos"),
  limite: numero("broll: quantos trechos devolver (padrão 12)"),
  url: texto("broll_guardar: link do vídeo de onde sai o trecho (YouTube, Instagram, TikTok, Vimeo, Higgsfield, Drive ou .mp4 direto); com de/ate, baixa só esse pedaço (até 30 s)"),
  fonte: texto("broll_guardar com projeto + midia: o link original do vídeo, se houver (fica guardado no trecho)"),
  licenca: texto("broll_guardar: licença, se souber (ex.: CC BY, nossa, gerado por IA)"),
  caminho: texto("broll_guardar: arquivo na caixa de entrada do dn.estudio (/var/lib/dnos-estudio/entrada/…)"),
  midia: texto("broll_guardar: id da mídia do projeto de onde sai o trecho (com de/ate em segundos da mídia). estudar / comparar / salvar_estilo: id da mídia do vídeo de REFERÊNCIA (anexe antes com acao anexar). ver / tirar_fundo: id da mídia (m1, m2…; a lista vem em ler). ver devolve uma folha com quadros do vídeo; tirar_fundo faz o molde da pessoa (uma vez por vídeo, alguns minutos) para pôr efeito atrás dela ou usar o vídeo sem fundo; retranscrever: a mídia do trecho (com de e ate em segundos DA MÍDIA); examinar: a mídia do trecho (de e ate em segundos DA MÍDIA, até 30 s)"),
  quadros: numero("comparar: quantos pontos (3 a 8, padrão 6). ver: quantos quadros (1 a 12, padrão 6); de/ate = trecho em segundos DA MÍDIA (vazio = o vídeo inteiro). olhar: quantas fotos (1 a 12) com efeito ou de/ate"),
  mudancas: simNao("ver: sim = lista os segundos em que a tela da gravação muda (mensagem chegando, digitação, clique, tela nova) e tira os quadros logo depois de cada mudança; use para montar a tela de produto com a coisa acontecendo"),
  grade: simNao("ver: sim = quadros grandes (até 4, padrão 2) com linhas a cada 10% e as frações na borda, para escolher as áreas da câmera da tela de produto (x0 y0 x1 y1)"),
  volume: numero("usar_musica: 0.02 a 1 (vazio = 0.05 com fala, 0.6 sem fala; acima de 0.1 com fala a música briga com a voz). som: 0.02 a 2 (vazio = o volume padrão do efeito)"),
  abaixa_na_voz: simNao("usar_musica: a música abaixa quando alguém fala (padrão sim)"),
  de: numero("olhar: início do trecho no vídeo final (s), com ate e quadros = fotos espalhadas por igual. gerar amostra / versoes amostra: início no vídeo final (s); usar_musica: segundo da música onde ela começa; broll_guardar: início do trecho no vídeo de origem (s)"), ate: numero("broll_guardar: fim do trecho no vídeo de origem (s; até 30 s depois do início). gerar amostra: fim no vídeo final (s); ganchos: até que segundo vai cada gancho (4 a 10, padrão 6)"),
}, "dn.estudio");
parametros.required = ["acao"];

/** "sim"/"nao" viram booleano; corrigir_legenda com esconder=sim vira texto vazio. */
function converter(op) {
  const o = JSON.parse(JSON.stringify(op ?? {}));
  const bool = (v) => (v === "sim" ? true : v === "nao" ? false : undefined);
  if (o.tipo === "corrigir_legenda") {
    if (o.esconder === "sim") o.texto = "__esconder__"; // o serviço transforma em texto vazio
    const d = bool(o.destaque); if (d === undefined) delete o.destaque; else o.destaque = d;
    if (!o.papel) delete o.papel;
  } else { delete o.destaque; delete o.papel; }
  delete o.esconder;
  const img = o.propriedades?.imagem; if (img) { const v = bool(img.vinheta); if (v === undefined) delete img.vinheta; else img.vinheta = v; }
  if (img) for (const k of ["sombras", "realces"]) { const t = img[k]; if (t && (!t.cor || !t.forca)) delete img[k]; }
  const lg = o.propriedades?.legenda;
  if (lg) for (const k of ["cor_por_pessoa", "nome_de_quem_fala"]) { const v = bool(lg[k]); if (v === undefined) delete lg[k]; else lg[k] = v; }
  const au = o.propriedades?.audio;
  if (au) for (const k of ["reduzir_ruido", "nivelar", "voz_clara"]) { const v = bool(au[k]); if (v === undefined) delete au[k]; else au[k] = v; }
  if (img) { const v = bool(img.realce); if (v === undefined) delete img.realce; else img.realce = v; }
  if (o.parametros) for (const k of ["atras_da_pessoa", "sem_fundo", "por_cima", "da_fala", "contorno_pessoa", "esconde_legenda", "campos_motion_substituir", "logo", "chamada", "exemplo"]) { const v = bool(o.parametros[k]); if (v === undefined) delete o.parametros[k]; else o.parametros[k] = v; }
  // partes da cena: a lista do esquema vira o mapa que a cena lê ({frase: [dx, dy]})
  if (Array.isArray(o.parametros?.partes_motion)) {
    const m = {}; for (const x of o.parametros.partes_motion) if (x?.parte && (x.dx || x.dy)) m[x.parte] = [Number(x.dx) || 0, Number(x.dy) || 0];
    if (Object.keys(m).length) o.parametros.partes_motion = m; else delete o.parametros.partes_motion;
  }
  if (o.tipo !== "alternar_enquadramento") delete o.forca;
  // 04/10: o esquema estrito manda tudo; zero/vazio aqui é "não informado"
  if (o.tipo === "capa") {
    const k = o.capa ?? {};
    const capa = { ...(k.midia ? { midia: k.midia } : { tempo: Number(k.tempo) || 0 }), ...(k.titulo ? { titulo: k.titulo } : {}), ...(k.destaque ? { destaque: k.destaque } : {}), no_inicio: k.no_inicio === "sim" };
    // tempo negativo (sem imagem) = tirar a capa
    o.capa = !k.midia && Number(k.tempo) < 0 ? null : capa;
  } else delete o.capa;
  if (o.tipo === "kit") { const k = kitLimpo(o.kit); o.kit = k === undefined ? {} : k; } else delete o.kit;
  if (o.tipo !== "formato") { delete o.largura; delete o.altura; }
  if (o.tipo !== "velocidade" || !o.velocidade) delete o.velocidade;
  if (o.tipo !== "tempo_da_legenda") { delete o.desloc; delete o.estica; }
  else if (o.desloc || o.estica) { if (!o.desloc) delete o.desloc; if (!o.estica) delete o.estica; } // 0 nos dois = voltar ao tempo da fala
  if (o.tipo === "inserir_trecho" || o.tipo === "ajustar_som") { for (const c of ["de", "ate", "volume"]) if (!o[c]) delete o[c]; }
  // ajustar_efeito: duração e camada zeradas pelo esquema estrito = "não mudar" (senão daria erro ou desceria a camada)
  if (o.tipo === "ajustar_efeito") { if (!o.duracao) delete o.duracao; if (!o.camada) delete o.camada; }
  if (o.tipo !== "renomear") delete o.nome;
  if (o.tipo !== "posicao_da_legenda") delete o.blocos;
  else o.blocos = (o.blocos || []).map((b) => (b?.x || b?.y ? { tempo: Number(b.tempo) || 0, x: Number(b.x), y: Number(b.y) } : { tempo: Number(b?.tempo) || 0 }));
  if (!o.depois_de) delete o.depois_de;
  if (!o.nova_cena) delete o.nova_cena;
  // Zero que o esquema estrito obriga a mandar não é valor: saturação 0, volume 0 ou
  // zoom 0 estragariam o vídeo. Foco 0 também sai (para a borda, use 0.01).
  if (o.propriedades) {
    for (const [g, v] of Object.entries(o.propriedades)) {
      for (const [k, x] of Object.entries(v || {})) if (x === 0 || x === "" || x === undefined) delete v[k];
      if (!Object.keys(v || {}).length) delete o.propriedades[g];
    }
    if (!Object.keys(o.propriedades).length) delete o.propriedades;
  }
  if (o.enquadramento) {
    for (const k of ["zoom", "zoom_fim", "foco_x", "foco_y"]) if (!o.enquadramento[k]) delete o.enquadramento[k];
    if (!Object.keys(o.enquadramento).length) delete o.enquadramento;
  }
  if (o.transicao && !o.transicao.tipo) delete o.transicao;
  if (o.parametros) {
    for (const [k, v] of Object.entries(o.parametros)) if (v === 0 || v === "" || v === undefined || (Array.isArray(v) && !v.length)) delete o.parametros[k];
    if (!Object.keys(o.parametros).length) delete o.parametros;
  }
  if (o.tipo !== "efeito" && o.tipo !== "ajustar_efeito") delete o.parametros;
  if (o.tipo !== "aplicar_estilo") delete o.alcance;
  else if (!o.alcance?.tipo) o.alcance = { tipo: "projeto" };
  if (o.tipo !== "nota" && o.tipo !== "corrigir_legenda") delete o.texto;
  if (o.tipo !== "estilo_de_video") delete o.estilo;
  return o;
}

export function montarPedido(params) {
  const corpo = { ...params };
  if (Array.isArray(corpo.operacoes)) corpo.operacoes = corpo.operacoes.map(converter);
  if (Array.isArray(corpo.versoes)) corpo.versoes = corpo.versoes.map((v) => ({ ...v, operacoes: (v?.operacoes || []).map(converter) }));
  if (Array.isArray(corpo.ganchos)) corpo.ganchos = corpo.ganchos.map((v) => ({ ...v, operacoes: (v?.operacoes || []).map(converter) }));
  if (corpo.medida) corpo.medida = Object.fromEntries(Object.entries(corpo.medida).filter(([, v]) => Number(v) > 0));
  if (Array.isArray(corpo.formatos)) corpo.formatos = corpo.formatos.filter(Boolean);
  if ("kit" in corpo) { const k = kitLimpo(corpo.kit); if (k === undefined) delete corpo.kit; else corpo.kit = k; }
  if (!corpo.tempo) delete corpo.tempo;
  if (Array.isArray(corpo.sons)) { corpo.sons = corpo.sons.filter((x) => x && x.som).map((x) => ({ som: String(x.som), tempo: Number(x.tempo) || 0, ...(Number(x.volume) > 0 ? { volume: Number(x.volume) } : {}) })); if (!corpo.sons.length) delete corpo.sons; }
  if (Array.isArray(corpo.tempos)) { corpo.tempos = corpo.tempos.map(Number).filter((t) => Number.isFinite(t) && t >= 0); if (!corpo.tempos.length) delete corpo.tempos; }
  if (!corpo.etapa) delete corpo.etapa; // 0 do esquema estrito = não informado (usa a capa)
  return corpo;
}

