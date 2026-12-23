/* Estilos de edição (06/10, pedido do Rodrigo): o jeito de editar inteiro num pacote, tirado de vídeos de
   referência. Diferente do preset de vídeo (só cor, transição e barra), o estilo de edição também troca a
   legenda, põe os zooms nas palavras fortes, as cenas animadas (capa, títulos de tópico), os efeitos sonoros
   e guarda o ritmo de corte que a montagem usa. "Livre" é não escolher nenhum: a Cora decide tudo.

   Aplicar é UMA operação (estilo_de_edicao): um passo no histórico, um ⌘Z desfaz tudo. Aplicar de novo
   (ou outro estilo) primeiro tira o que o estilo anterior pôs (efeitos marcados com do_estilo e os sons
   automáticos); o que a pessoa ou a Cora puseram à mão fica. */
import type { LinhaDoTempo } from "./linha-do-tempo";
import type { PapelDaPalavra } from "./projeto";
import type { EstiloDeVideo } from "./estilos-de-video";
import { RECEITAS } from "./efeitos";
import { PRESETS } from "./presets";
import { LOOKS } from "./cor";
import { TRANSICOES } from "./transicoes";
import { MODELOS_DE_MOTION } from "./motion";
import { montarBlocos } from "./legenda";

export interface EstiloDeEdicao {
  id: string; nome: string; descricao: string; quando: string;
  /** de onde veio (os vídeos de referência) */
  referencia: string;
  look: string; transicao: string; progresso: boolean;
  /** preset de legenda */
  legenda: string;
  /** ritmo de corte: usado quando a montagem é feita (ou refeita) com o estilo escolhido */
  cortes: { pausa_max_rosto: number; pausa_max_tela: number; respiro: number };
  /** zooms nas palavras fortes, no máximo um a cada `a_cada` segundos (as receitas se alternam) */
  zoom: { a_cada: number; receitas: string[]; forca: number; sons?: string[] } | null; // sons: um por receita ("nenhum" = calado)
  /** cenas animadas: capa no começo e/ou título de tópico em cada virada de cena (com o nome da cena) */
  cenas: { capa?: "episodio"; topicos?: boolean; som_dos_titulos?: string;
    /** abertura em letras cromadas com o título (passa atrás da cabeça quando o fundo estiver tirado) */
    abertura?: "cromada";
    /** "Comente PALAVRA" no fim, só quando a pessoa fala "comente X" na última cena (a palavra vem da fala) */
    chamada?: "comente" };
  /** efeitos sonoros automáticos onde a edição pede */
  sons: boolean;
  /** trecho sim, trecho não mais fechado (0,2 = 20% mais perto): parece mais de uma câmera */
  enquadramento_alternado?: number;
  efeitos: string[]; // os que combinam (o catálogo de efeitos mostra primeiro)
  /** linha Pro (16/10): chegou nesta data; o catálogo mostra o selo "✦ Pro" */
  proDesde?: string;
  /** aproximação lenta nos trechos longos (um sim, um não), terminando no corte (passo 5, 16/10) */
  aproximacao?: { min_trecho: number; forca: number };
  /** tarjas de cinema em cima e embaixo, o vídeo inteiro (altura de cada uma, fração da tela) */
  tarjas?: number;
  /** a receita para o mind (passo 5): o que o estilo pede em cada momento da fala. É ponto de partida — o mind
      adapta ao vídeo (troca, tira, acrescenta), não segue como molde. */
  receita: { momentos: { momento: string; use: string }[]; evite: string };
}

/** O ritmo que o estilo pede (14/11), para a conferência: o maior tempo com a mesma imagem na tela. Sai do que o
    estilo já define — zoom a cada N segundos (folga de 2,5×, mínimo 6 s) ou enquadramento alternado (12 s). Estilo
    sem zoom nem enquadramento alternado (Documentário, Plano parado) não tem ritmo a conferir: o parado é o desenho. */
export function ritmoDoEstilo(id: string | undefined | null): { nome: string; parado_max: number } | null {
  const e = id ? ESTILOS_DE_EDICAO[id] : undefined;
  if (!e) return null;
  if (e.zoom) return { nome: e.nome, parado_max: Math.max(6, Math.round(e.zoom.a_cada * 2.5)) };
  if (e.enquadramento_alternado) return { nome: e.nome, parado_max: 12 };
  return null;
}

export const ESTILOS_DE_EDICAO: Record<string, EstiloDeEdicao> = {
  documentario: {
    id: "documentario", nome: "Documentário", referencia: "Vinci Society (3 Reels)",
    descricao: "Legenda em camadas como protagonista, cor quente de cinema, corte seco e capa de episódio. Sem zoom e sem efeito sonoro: o ritmo é a fala.",
    quando: "Perfil de pessoa, história de marca, série com episódios.",
    look: "cinema-quente", transicao: "corte", progresso: false, legenda: "documentario",
    cortes: { pausa_max_rosto: 0.7, pausa_max_tela: 0.45, respiro: 0.1 },
    zoom: null, cenas: { capa: "episodio" }, sons: false,
    efeitos: ["cartao", "video", "tela-dividida", "imagem-por-cima", "letreiro-espacado"],
    receita: { momentos: [{ momento: "nome de pessoa ou marca", use: "letreiro-espacado ou a palavra-chave em cor" }, { momento: "imagem de arquivo, foto, produto", use: "cartao sobre preto ou imagem-por-cima" },
      { momento: "lado a lado de duas coisas", use: "tela-dividida" }], evite: "zoom, efeito sonoro, efeito chamativo: o ritmo é a fala" },
  },
  aula: {
    id: "aula", nome: "Aula", referencia: "efeitos sonoros a cada entrada",
    descricao: "Legenda em serifa com a palavra-chave grossa, título de tópico a cada parte, zoom leve de vez em quando e efeitos sonoros em cada entrada.",
    quando: "Tutorial, dica, lista, explicação falando para a câmera.",
    look: "natural", transicao: "corte", progresso: false, legenda: "serifa-chave",
    cortes: { pausa_max_rosto: 0.5, pausa_max_tela: 0.35, respiro: 0.06 },
    zoom: { a_cada: 8, receitas: ["zoom-seco"], forca: 0.14, sons: ["nenhum"] }, cenas: { topicos: true, som_dos_titulos: "clique" }, sons: true,
    efeitos: ["video", "telas-flutuantes", "checklist", "palavra-gigante", "cta"],
    receita: { momentos: [{ momento: "passos ou itens", use: "checklist ou pilha-cartoes, um item por vez na fala" }, { momento: "mostra a ferramenta", use: "telas-flutuantes ou video (gravação de tela)" },
      { momento: "a dica central", use: "palavra-gigante" }, { momento: "fim", use: "cta" }], evite: "mais de um recurso grande por parte" },
  },
  agressivo: {
    id: "agressivo", nome: "Agressivo", referencia: "padrão de corte rápido (sem referência ainda)",
    descricao: "Sem respiro entre as frases, zoom seco e soco de zoom alternando a cada 2–3 s, legenda grossa com a palavra-chave amarela, barra de progresso e impacto nos socos.",
    quando: "Gancho, anúncio, opinião forte, vídeo curto que precisa prender.",
    look: "impacto", transicao: "corte", progresso: true, legenda: "alto-impacto",
    cortes: { pausa_max_rosto: 0.25, pausa_max_tela: 0.25, respiro: 0.04 },
    zoom: { a_cada: 2.5, receitas: ["zoom-seco", "zoom-impacto"], forca: 0.2, sons: ["nenhum", "impacto"] }, cenas: {}, sons: true,
    efeitos: ["palavra-gigante", "numero", "flash", "letreiro-mascara", "cta"],
    receita: { momentos: [{ momento: "gancho", use: "palavra-gigante ou letreiro-mascara nos 2 primeiros segundos" }, { momento: "número", use: "numero ou odometro" },
      { momento: "virada", use: "flash" }, { momento: "fim", use: "cta" }], evite: "respiro entre frases, texto longo" },
  },
  // 07/10: referência "Claude editou 100%". O ritmo vem das trocas secas, não do zoom: cada frase num
  // enquadramento (aberto ↔ fechado), abertura cromada atrás da cabeça, legenda pequena com a palavra
  // laranja e a chamada "Comente". Ficha, conversa e colagem precisam do conteúdo do vídeo: a Cora põe.
  viral: {
    id: "viral", nome: "Viral", referencia: "Reel \"Claude editou 100% deste vídeo\"",
    descricao: "Cortes sem respiro, cada frase num enquadramento (parece mais de uma câmera), abertura em letras cromadas passando atrás da cabeça, legenda limpa com a palavra laranja, aparições secas com som e \"Comente\" no fim.",
    quando: "Reel de criador, lançamento, bastidor, vídeo que precisa prender do começo ao fim.",
    look: "natural", transicao: "corte", progresso: false, legenda: "limpa",
    cortes: { pausa_max_rosto: 0.25, pausa_max_tela: 0.25, respiro: 0.04 },
    zoom: null, cenas: { abertura: "cromada", chamada: "comente" }, sons: true, enquadramento_alternado: 0.2,
    efeitos: ["motion", "imagem-por-cima", "video", "palavra-gigante", "circulo"],
    receita: { momentos: [{ momento: "exemplo, conversa", use: "motion conversa ou ficha com o conteúdo do vídeo" }, { momento: "print ou resultado", use: "imagem-por-cima com aparição seca e som" },
      { momento: "o detalhe da tela", use: "circulo" }], evite: "zoom (o ritmo vem do enquadramento alternado)" },
  },

  // ---------- passo 5 (16/10): 8 estilos da linha Pro (ideias do Creator Studio, escritas do nosso jeito)
  abajur: {
    id: "abajur", proDesde: "2026-10-16", nome: "Abajur", referencia: "estilos calmos de criador (luz quente, câmera parada que chega perto)",
    descricao: "Luz quente de abajur, legenda pequena em serifa, frases com respiro e a câmera chegando devagar no rosto nos trechos longos. Sem efeito sonoro.",
    quando: "Reflexão, conselho, história pessoal, bem-estar.",
    look: "cinema-quente", transicao: "esmaecer", progresso: false, legenda: "cinema",
    cortes: { pausa_max_rosto: 0.9, pausa_max_tela: 0.6, respiro: 0.2 },
    zoom: null, cenas: {}, sons: false, aproximacao: { min_trecho: 4, forca: 0.1 },
    efeitos: ["holofote", "letreiro-espacado", "imagem-por-cima", "plaquinhas"],
    receita: { momentos: [{ momento: "a frase mais importante", use: "holofote (uma vez no vídeo)" }, { momento: "uma ideia-chave em poucas palavras", use: "letreiro-espacado" },
      { momento: "quem fala, logo no começo", use: "plaquinhas com 2 ou 3 fatos" }], evite: "zoom seco, som de efeito, mais de um recurso a cada 10 s" },
  },
  "plano-parado": {
    id: "plano-parado", proDesde: "2026-10-16", nome: "Plano parado", referencia: "vídeos de opinião com título fixo",
    descricao: "Um título fica no alto o vídeo inteiro e você fala sem distração: sem zoom, sem som, corte limpo. O texto conta o assunto.",
    quando: "Opinião, lista, explicação em que o assunto cabe num título.",
    look: "natural", transicao: "corte", progresso: false, legenda: "titulo-fixo",
    cortes: { pausa_max_rosto: 0.6, pausa_max_tela: 0.45, respiro: 0.12 },
    zoom: null, cenas: {}, sons: false,
    efeitos: ["pilha-cartoes", "checklist", "grafico", "odometro"],
    receita: { momentos: [{ momento: "antes de tudo", use: "escreva o título (a promessa do vídeo, até 6 palavras) em propriedades.legenda.titulo_fixo.texto" },
      { momento: "itens", use: "pilha-cartoes" }, { momento: "dado", use: "grafico ou odometro, com o número dito" }], evite: "zoom, palavra gigante, qualquer coisa que dispute com o título" },
  },
  "filme-antigo": {
    id: "filme-antigo", proDesde: "2026-10-16", nome: "Filme antigo", referencia: "estilos de filme (cor lavada, tarjas, câmera lenta)",
    descricao: "Cor de filme desbotado com grão, tarjas de cinema em cima e embaixo, legenda em serifa e a câmera chegando devagar. Passagens que esmaecem.",
    quando: "Bastidor, memória, história de origem, \"como tudo começou\".",
    look: "filme-desbotado", transicao: "esmaecer", progresso: false, legenda: "cinema",
    cortes: { pausa_max_rosto: 0.8, pausa_max_tela: 0.6, respiro: 0.15 },
    zoom: null, cenas: {}, sons: false, aproximacao: { min_trecho: 4, forca: 0.12 }, tarjas: 0.075,
    efeitos: ["congelar", "adesivo-congelado", "letreiro-espacado", "antes-depois"],
    receita: { momentos: [{ momento: "apresentar alguém ou um lugar", use: "congelar com rótulos (ano, lugar, nome)" }, { momento: "antes e agora", use: "antes-depois" },
      { momento: "título do capítulo", use: "letreiro-espacado" }], evite: "cor viva, som de interface, transição rápida" },
  },
  "zoom-a-cada-ideia": {
    id: "zoom-a-cada-ideia", proDesde: "2026-10-16", nome: "Zoom a cada ideia", referencia: "cortes de podcast e criador de opinião",
    descricao: "A cada ideia nova a câmera pula para mais perto do rosto e volta, como troca de câmera; legenda em minúsculas fortes, cor matte e sons nas aparições.",
    quando: "Opinião, podcast, fala longa para a câmera que precisa de ritmo.",
    look: "matte", transicao: "corte", progresso: false, legenda: "minusculas-fortes",
    cortes: { pausa_max_rosto: 0.3, pausa_max_tela: 0.3, respiro: 0.05 },
    zoom: { a_cada: 3.2, receitas: ["zoom-seco"], forca: 0.22, sons: ["nenhum"] }, cenas: {}, sons: true,
    efeitos: ["plaquinhas", "odometro", "palavra-gigante", "grafico"],
    receita: { momentos: [{ momento: "número", use: "odometro" }, { momento: "a palavra que vira o argumento", use: "palavra-gigante" },
      { momento: "apresentação", use: "plaquinhas" }], evite: "zoom-impacto junto (o seco já dá o ritmo)" },
  },
  "lista-na-fala": {
    id: "lista-na-fala", proDesde: "2026-10-16", nome: "Lista na fala", referencia: "tutoriais de lista (itens que entram quando são ditos)",
    descricao: "Cada item aparece na hora em que você fala dele — lista que se marca, pilha de cartões, plaquinhas —, título em cada parte e a legenda grossa com itálico digitado.",
    quando: "\"3 erros\", \"5 passos\", checklist, comparação item a item.",
    look: "natural", transicao: "corte", progresso: false, legenda: "grossa-e-italico",
    cortes: { pausa_max_rosto: 0.4, pausa_max_tela: 0.35, respiro: 0.06 },
    zoom: { a_cada: 7, receitas: ["zoom-seco"], forca: 0.14, sons: ["nenhum"] }, cenas: { topicos: true, som_dos_titulos: "clique" }, sons: true,
    efeitos: ["checklist", "pilha-cartoes", "plaquinhas", "titulo-abertura"],
    receita: { momentos: [{ momento: "a fala anuncia a lista", use: "titulo-abertura com o número da lista" }, { momento: "cada item", use: "pilha-cartoes (itens que se somam) ou checklist (itens que se cumprem), com os itens como foram ditos" },
      { momento: "resumo no fim", use: "checklist com todos os itens" }], evite: "lista com mais de 5 itens na tela, item que a pessoa não disse" },
  },
  marcador: {
    id: "marcador", proDesde: "2026-10-16", nome: "Marcador", referencia: "vídeos de quadro com letra de marcador",
    descricao: "Legenda em letra de marcador com a palavra-chave em marca-texto, título em cada parte, setas e círculos à mão. Cor clara de estúdio.",
    quando: "Explicação, aula curta, \"deixa eu te mostrar\", conteúdo educativo leve.",
    look: "fresco", transicao: "corte", progresso: false, legenda: "marcador",
    cortes: { pausa_max_rosto: 0.4, pausa_max_tela: 0.35, respiro: 0.06 },
    zoom: { a_cada: 6, receitas: ["zoom-impacto"], forca: 0.12, sons: ["nenhum"] }, cenas: { topicos: true, som_dos_titulos: "clique" }, sons: true,
    efeitos: ["circulo", "seta", "icone-desenha", "tela-de-fundo"],
    receita: { momentos: [{ momento: "mostra algo na tela", use: "seta ou circulo no lugar exato" }, { momento: "um conceito", use: "icone-desenha" },
      { momento: "a ferramenta", use: "tela-de-fundo com o print (com o fundo tirado você fica na frente)" }], evite: "letra de impacto, cor escura, transição chamativa" },
  },
  "blocos-de-cor": {
    id: "blocos-de-cor", proDesde: "2026-10-16", nome: "Blocos de cor", referencia: "criadores com legenda em blocos coloridos",
    descricao: "Cada frase num bloco de cor lisa, soco de zoom com pop a cada ~4 s, cor viva e barra de progresso. Alegre e com energia.",
    quando: "Dica rápida, humor, lifestyle, público jovem.",
    look: "verao", transicao: "corte", progresso: true, legenda: "blocos-de-cor",
    cortes: { pausa_max_rosto: 0.3, pausa_max_tela: 0.3, respiro: 0.05 },
    zoom: { a_cada: 4, receitas: ["zoom-impacto"], forca: 0.14, sons: ["pop"] }, cenas: {}, sons: true,
    efeitos: ["odometro", "plaquinhas", "palavra-gigante", "comentario-resposta"],
    receita: { momentos: [{ momento: "número", use: "odometro" }, { momento: "\"comente X\"", use: "comentario-resposta" },
      { momento: "a palavra mais forte", use: "palavra-gigante" }], evite: "tema sério ou triste (o estilo é alegre)" },
  },
  "voce-embaixo": {
    id: "voce-embaixo", proDesde: "2026-10-16", nome: "Você embaixo, tela em cima", referencia: "demonstração de produto com a pessoa num cartão",
    descricao: "Nos trechos de demonstração, a tela do produto fica em cima e você embaixo; setas e círculos mostram onde clicar e, no momento forte, sua cabeça sai do cartão. Legenda limpa.",
    quando: "Demonstração de app ou ferramenta, tutorial de tela, review.",
    look: "dnia", transicao: "corte", progresso: false, legenda: "limpa",
    cortes: { pausa_max_rosto: 0.35, pausa_max_tela: 0.3, respiro: 0.06 },
    zoom: null, cenas: {}, sons: true,
    efeitos: ["demo-e-pessoa", "moldura-rompida", "seta", "circulo", "celular-3d"],
    receita: { momentos: [{ momento: "fala do produto", use: "demo-e-pessoa com o print ou a gravação em cima (cartão no alto)" }, { momento: "onde clicar", use: "seta ou circulo dentro da tela" },
      { momento: "o resultado", use: "moldura-rompida (uma vez)" }, { momento: "app de celular", use: "celular-3d com os toques nas palavras" }], evite: "demonstrar sem print real" },
  },
};
export const ORDEM_DOS_ESTILOS_DE_EDICAO = ["abajur", "plano-parado", "filme-antigo", "zoom-a-cada-ideia", "lista-na-fala", "marcador", "blocos-de-cor", "voce-embaixo",
  "documentario", "aula", "agressivo", "viral"];

/** O pedaço de cor, transição e barra, no formato do preset de vídeo (aplicado pela mesma operação). */
export function pacoteDeVideo(e: EstiloDeEdicao): EstiloDeVideo {
  return { id: `edicao:${e.id}`, nome: e.nome, descricao: e.descricao, quando: e.quando, look: e.look, transicao: e.transicao, progresso: e.progresso, efeitos: e.efeitos };
}

export interface EfeitoDoEstilo { t: number; duracao: number; receita: string; parametros: Record<string, unknown> }

/** Onde entram os efeitos do estilo neste vídeo: zooms nas palavras fortes (ou nas emendas), capa e tópicos. */
export function efeitosDoEstilo(e: EstiloDeEdicao, linha: LinhaDoTempo, titulo: string): EfeitoDoEstilo[] {
  const out: EfeitoDoEstilo[] = [];
  const marca = { do_estilo: e.id };
  const ocupado: [number, number][] = []; // capa e tópicos: zoom não briga com texto entrando
  if (e.cenas.capa && linha.duracao > 6) {
    // a capa vem depois do gancho (na referência, aos 4 s): no começo da 2ª cena se ela começa cedo, senão aos 3 s
    const t = linha.cenas[1] && linha.cenas[1].inicio <= 8 ? linha.cenas[1].inicio : Math.min(3, linha.duracao / 4);
    const dur = MODELOS_DE_MOTION[e.cenas.capa].duracao;
    out.push({ t, duracao: dur, receita: "motion", parametros: { ...marca, modelo: e.cenas.capa,
      campos_motion: [{ chave: "titulo", valor: quebrarTitulo(titulo) }, { chave: "episodio", valor: "Episódio 1" }, { chave: "creditos", valor: "dn.ia" }] } });
    ocupado.push([t, t + dur]);
  }
  if (e.cenas.abertura === "cromada" && linha.duracao > 6) {
    // logo no começo (0,1 s: o som de entrada cai junto), por cima do gancho
    const dur = Math.min(MODELOS_DE_MOTION.cromada.duracao, linha.duracao / 3);
    out.push({ t: 0.1, duracao: r3(dur), receita: "motion", parametros: { ...marca, modelo: "cromada", atras_da_pessoa: "sim", som: "nenhum", // entra calada (Rodrigo, 07/10: o impacto ficou ruim)
      campos_motion: [{ chave: "frases", valor: frasesCromadas(titulo) }] } });
    ocupado.push([0.1, 0.1 + dur]);
  }
  if (e.cenas.chamada === "comente") {
    const ch = chamadaDeComente(linha);
    if (ch) {
      const dur = MODELOS_DE_MOTION.comente.duracao;
      const t = r3(Math.max(ch.t, 0.5, linha.duracao - dur));
      const d = r3(linha.duracao - t);
      if (d >= 2) {
        out.push({ t, duracao: d, receita: "motion", parametros: { ...marca, modelo: "comente",
          campos_motion: [{ chave: "antes", valor: "Comente" }, { chave: "palavra", valor: ch.palavra }, { chave: "sub", valor: "" },
            { chave: "comentarios", valor: `Ana: ${ch.palavra} 🙏 | Leo: ${ch.palavra}` }, { chave: "resposta", valor: "DM enviada ✓" }] } });
        ocupado.push([t, t + d]);
      }
    }
  }
  if (e.cenas.topicos) {
    const dur = MODELOS_DE_MOTION.topico.duracao;
    for (const c of linha.cenas.slice(1)) { // a 1ª é o gancho: o título marca as viradas
      if (c.fim - c.inicio < 4 || !c.nome.trim() || FIM.test(c.nome.trim())) continue; // curta demais, ou a chamada final
      const t = c.inicio + 0.15;
      out.push({ t, duracao: Math.min(dur, c.fim - t), receita: "motion", parametros: { ...marca, modelo: "topico", ...(e.cenas.som_dos_titulos ? { som: e.cenas.som_dos_titulos } : {}),
        campos_motion: [{ chave: "antes", valor: "" }, { chave: "termo", valor: termoDaCena(c.nome) }, { chave: "ligacao", valor: "" }, { chave: "termo2", valor: "" }] } });
      ocupado.push([t, t + dur]);
    }
  }
  // passo 5 (16/10): tarjas de cinema o vídeo inteiro
  if (e.tarjas) out.push({ t: 0, duracao: r3(linha.duracao), receita: "tarjas-de-cinema", parametros: { ...marca, altura: e.tarjas } });
  // aproximação lenta nos trechos longos, um sim e um não, até 6 s antes do corte (termina no corte); entra calada
  if (e.aproximacao) {
    let n = 0;
    for (const p of linha.pedacos) {
      if (p.fim - p.inicio < e.aproximacao.min_trecho) continue;
      if (n++ % 2) continue;
      const ini = Math.max(p.inicio + 0.2, p.fim - 6), fim = p.fim - 0.02;
      if (fim - ini < 2 || ocupado.some(([a, b]) => ini < b && fim > a)) continue;
      out.push({ t: r3(ini), duracao: r3(fim - ini), receita: "aproximacao", parametros: { ...marca, forca: e.aproximacao.forca, som: "nenhum" } });
      ocupado.push([ini, fim]);
    }
  }
  if (e.zoom) {
    const z = e.zoom;
    // candidatos: palavra forte (destaque da legenda) e, se faltar, a emenda entre dois trechos (o zoom esconde o pulo)
    const fortes = linha.legenda.filter((w) => w.destaque).map((w) => w.inicio);
    const emendas = linha.pedacos.slice(1).map((p) => p.inicio);
    const candidatos = [...fortes.map((t) => ({ t, peso: 0 })), ...emendas.map((t) => ({ t, peso: 1 }))].sort((a, b) => a.t - b.t || a.peso - b.peso);
    let ultimo = -Infinity, n = 0;
    for (const { t } of candidatos) {
      if (t < 0.8 || t > linha.duracao - 1 || t - ultimo < z.a_cada) continue;
      if (ocupado.some(([a, b]) => t >= a - 0.3 && t < b)) continue;
      const receita = z.receitas[n % z.receitas.length], som = z.sons?.[n % z.receitas.length];
      const p = linha.pedacos.find((x) => t >= x.inicio && t < x.fim);
      if (!p) continue;
      // zoom seco fica até a próxima emenda (no máximo a duração dele); o soco é curto
      const dur = receita === "zoom-seco" ? Math.min(RECEITAS["zoom-seco"].duracao, p.fim - t) : RECEITAS[receita].duracao;
      if (dur < 0.5) continue;
      out.push({ t: r3(t), duracao: r3(dur), receita, parametros: { ...marca, forca: z.forca, ...(som ? { som } : {}) } });
      ultimo = t; n++;
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

const COMUNS = new Set(["porque", "quando", "então", "entao", "assim", "sobre", "muito", "muita", "mesmo", "mesma", "sempre", "ainda", "também", "tambem",
  "agora", "depois", "antes", "nosso", "nossa", "vocês", "voces", "essas", "esses", "essa", "esse", "isso", "aquilo", "estão", "estao", "estava", "tinha", "fazer", "coisa", "coisas", "gente"]);
const NUMEROS_ESCRITOS = new Set(["dois", "duas", "três", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze",
  "quinze", "vinte", "trinta", "quarenta", "cinquenta", "cem", "cento", "mil", "milhão", "milhao", "milhões", "milhoes", "bilhão", "bilhao", "dobro", "triplo", "metade"]);
const PEDE_COMENTARIO = /^(comenta|comente|comentem|digita|digite|digitem|escreve|escreva|escrevam)$/;
/** Vídeo sem palavra-chave marcada: no máximo uma por bloco da legenda, cada uma com o papel dela (15/10). Na ordem:
    a palavra do "comente X" (uma no vídeo todo), o número que é o dado da frase, um nome no meio da frase (pessoa,
    marca, produto) e, por último, a palavra mais longa que diz alguma coisa (ênfase). Entre duas marcas, pelo menos
    4 palavras, para o destaque continuar sendo destaque (número e "comente" passam na frente dessa regra).
    Devolve as palavras (mídia + segundo na mídia) a marcar. */
export function palavrasChave(linha: LinhaDoTempo, porBloco: number): { midia: string; de: number; papel: PapelDaPalavra }[] {
  const out: { midia: string; de: number; papel: PapelDaPalavra }[] = [];
  const limpa = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const todas = linha.legenda;
  const indice = new Map(todas.map((w, i) => [w, i] as const));
  // "comente X": a 1ª palavra que vale depois do pedido, só a última vez que aparece (a chamada costuma ser no fim)
  let cta: (typeof todas)[number] | undefined;
  todas.forEach((w, i) => {
    if (!PEDE_COMENTARIO.test(limpa(w.texto))) return;
    const alvo = todas.slice(i + 1, i + 5).find((x) => limpa(x.texto).length >= 2 && !LIXO_DO_COMENTE.has(limpa(x.texto)));
    if (alvo) cta = alvo;
  });
  let ultima = -99;
  for (const b of montarBlocos(todas, Math.max(1, porBloco))) {
    const ws = b.palavras;
    const numero = ws.find((w) => /\d/.test(w.texto) || NUMEROS_ESCRITOS.has(limpa(w.texto)));
    // nome: maiúscula no meio da frase (a palavra antes não fecha frase; a 1ª da fala não conta)
    const nome = ws.find((w) => {
      const i = indice.get(w) ?? 0, antes = todas[i - 1];
      return i > 0 && !!antes && /^\p{Lu}/u.test(w.texto.trim()) && !/[.!?:]$/.test(antes.texto.trim()) && limpa(w.texto).length >= 3;
    });
    const boas = ws.filter((w) => limpa(w.texto).length >= 5 && !COMUNS.has(limpa(w.texto)));
    const enfase = boas.sort((a, c) => limpa(c.texto).length - limpa(a.texto).length)[0];
    const [w, papel]: [(typeof ws)[number] | undefined, PapelDaPalavra] =
      cta && ws.includes(cta) ? [cta, "cta"] : numero ? [numero, "numero"] : nome ? [nome, "nome"] : [enfase, "enfase"];
    if (!w) continue;
    const i = indice.get(w) ?? 0;
    if (i - ultima < 4 && papel !== "cta" && papel !== "numero") continue;
    out.push({ midia: w.midia, de: w.de_midia, papel });
    ultima = i;
  }
  return out;
}
/** Título da capa: o nome do projeto, se parece um título (não "copy_CA4D…" nem "IMG_1234"); senão o tema da 1ª cena. */
export function tituloDaCapa(nomeDoProjeto: string, cenas: { nome: string }[]): string {
  const n = nomeDoProjeto.trim();
  const pareceArquivo = !n || /^(copy|img|mvi|dsc|vid|clip)[_-]/i.test(n) || /[0-9a-f]{8}-[0-9a-f]{4}/i.test(n) || /\.(mov|mp4)$/i.test(n);
  return pareceArquivo ? termoDaCena(cenas[0]?.nome ?? "") : n;
}
/** "Gancho: obsessão no problema errado" → "OBSESSÃO NO PROBLEMA ERRADO" (o que vem depois dos dois-pontos, até 4 palavras). */
export function termoDaCena(nome: string): string {
  const depois = nome.includes(":") ? nome.slice(nome.indexOf(":") + 1) : nome;
  const ws = depois.trim().split(/\s+/).slice(0, 4);
  while (ws.length > 1 && LIGACOES.has(ws[ws.length - 1].toLowerCase())) ws.pop(); // não termina em "ao", "de"…
  return ws.join(" ").toUpperCase();
}
const LIGACOES = new Set(["a", "o", "as", "os", "ao", "aos", "à", "às", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas", "para", "pra", "com", "por", "um", "uma"]);
/** Cena de chamada final não ganha título de tópico (a CTA cuida dela). */
const FIM = /^(convite|cta|chamada|encerramento|fechamento|final)\b/i;
/** Título → até 3 frases da abertura cromada ("OS 3 ERROS DA IA" → "OS 3 | ERROS DA | IA"), cada uma numa linha só:
    quebrada em duas, a 2ª linha caía na altura da cabeça e sumia atrás dela (visto na amostra de 07/10). */
export function frasesCromadas(titulo: string): string {
  const ws = titulo.trim().toUpperCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!ws.length) return "ASSISTA | ATÉ O | FIM";
  const n = Math.min(3, ws.length), por = Math.ceil(ws.length / n), out: string[] = [];
  for (let i = 0; i < ws.length; i += por) out.push(ws.slice(i, i + por).join(" "));
  return out.join(" | ");
}
const LIXO_DO_COMENTE = new Set(["a", "o", "aí", "ai", "aqui", "palavra", "nos", "no", "os", "comentários", "comentarios", "embaixo", "abaixo"]);
/** A pessoa pede "comente X" no fim? Devolve a palavra (como ela falou, em maiúsculas) e quando o pedido começa. */
export function chamadaDeComente(linha: LinhaDoTempo): { palavra: string; t: number } | null {
  const ws = linha.legenda.filter((w) => w.inicio >= linha.duracao - 15);
  const limpa = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  for (let i = ws.length - 1; i >= 0; i--) {
    if (!/^coment(e|a|em|ar|ário|ario)?$/.test(limpa(ws[i].texto))) continue;
    for (const w of ws.slice(i + 1, i + 5)) {
      const x = limpa(w.texto);
      if (!x || LIXO_DO_COMENTE.has(x)) continue;
      if (x.length < 2 || x.length > 14) break;
      return { palavra: w.texto.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase(), t: ws[i].inicio };
    }
  }
  return null;
}
/** Título da capa em duas linhas (o modelo quebra no |), em maiúsculas. */
function quebrarTitulo(t: string): string {
  const ws = t.trim().toUpperCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (ws.length < 3) return ws.join(" ") || "EPISÓDIO";
  const meio = Math.ceil(ws.length / 2);
  return `${ws.slice(0, meio).join(" ")}|${ws.slice(meio).join(" ")}`;
}

// sanidade: tudo que um estilo cita existe (quebra no teste, não no vídeo)
export function problemasDosEstilosDeEdicao(): string[] {
  const p: string[] = [];
  for (const e of Object.values(ESTILOS_DE_EDICAO)) {
    if (!LOOKS[e.look]) p.push(`${e.id}: look ${e.look}`);
    if (!TRANSICOES[e.transicao]) p.push(`${e.id}: transição ${e.transicao}`);
    if (!PRESETS[e.legenda]) p.push(`${e.id}: legenda ${e.legenda}`);
    for (const m of e.receita.momentos) for (const id of m.use.match(/[a-z]+(?:-[a-z0-9]+)+|\b(?:holofote|checklist|odometro|grafico|plaquinhas|circulo|seta|cartao|numero|flash|cta|clone|orbita|congelar|video)\b/g) ?? [])
      if (!RECEITAS[id] && !PRESETS[id] && !MODELOS_DE_MOTION[id] && !["titulo-fixo", "palavra-chave"].includes(id)) p.push(`${e.id}: receita cita ${id}`);
    for (const r of [...e.efeitos, ...(e.zoom?.receitas ?? [])]) if (!RECEITAS[r]) p.push(`${e.id}: efeito ${r}`);
    for (const m of [e.cenas.capa, e.cenas.abertura, e.cenas.chamada]) if (m && !MODELOS_DE_MOTION[m]) p.push(`${e.id}: cena ${m}`);
  }
  return p;
}

/** Para os agentes (catálogo da ferramenta). */
export function estilosDeEdicaoParaAgentes() {
  return ORDEM_DOS_ESTILOS_DE_EDICAO.map((id) => {
    const e = ESTILOS_DE_EDICAO[id];
    return { id, nome: e.nome, quando: e.quando, descricao: e.descricao, referencia: e.referencia, legenda: e.legenda, look: e.look,
      zoom: e.zoom ? `um a cada ${e.zoom.a_cada} s (${e.zoom.receitas.join(" / ")})` : "nenhum", cenas: e.cenas, enquadramento_alternado: e.enquadramento_alternado ?? 0, efeitos_sonoros: e.sons,
      ...(e.aproximacao ? { aproximacao_lenta: "nos trechos longos, um sim e um não" } : {}), ...(e.tarjas ? { tarjas_de_cinema: true } : {}), ...(e.proDesde ? { pro: true } : {}),
      ritmo_de_corte: e.cortes, efeitos_que_combinam: e.efeitos,
      // a receita é ponto de partida: o mind adapta ao vídeo (o estilo aplicado já pôs legenda, cor, ritmo, zooms e sons)
      receita: { ...e.receita, adapte: "use os momentos como ponto de partida: troque, tire ou acrescente conforme o vídeo; nada de recurso sem o conteúdo real (print, número, item dito)" } };
  });
}
