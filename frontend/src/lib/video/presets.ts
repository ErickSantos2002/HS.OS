/* Presets do dn.estudio (02/10): pacote com nome de legenda, cor da
   imagem e áudio. Os três primeiros saíram do teste do Rock (o Rodrigo escolheu
   o Moderno). As mudanças do projeto (estilo com alcance) vão por cima destes
   valores — ver estiloDoPedaco em linha-do-tempo.ts.

   Fontes: só fontes livres para uso comercial (Google Fonts, OFL). O motor
   carrega os arquivos de uma pasta de fontes; o editor, pelo Google Fonts. */

import { AZUL, FONTE_DA_MARCA, nomesAntigos } from "./marca-hs";

export interface Fonte { familia: string; peso: number; italico?: boolean; arquivo: string; variavel?: boolean /* arquivo com todos os pesos */ }

export interface PresetDeLegenda {
  fonte: Fonte;
  fonte_destaque?: Fonte;          // se a palavra-chave usa outra face (ex.: itálico)
  tamanho: number;                 // px num quadro de 1080 de largura
  cor: string;
  maiusculas?: boolean;
  largura: number;                 // largura máxima do bloco, px
  posicao_y: number;               // centro do bloco, fração da altura (0 = topo)
  posicao_x?: number;              // centro do bloco, fração da largura (padrão 0.5 = no meio)
  sombra: string;                  // text-shadow
  faixa?: string;                  // fundo atrás do bloco (gradiente), opcional
  palavras_por_bloco: number;
  // como o texto entra: palavra por palavra, o bloco inteiro, karaokê (todas visíveis, a da vez marcada),
  // uma palavra por vez, pop (salta), deslizar (sobe de baixo), desfoque (do borrado ao nítido) ou digitação
  entrada: "palavra" | "bloco" | "karaoke" | "unica" | "pop" | "deslizar" | "desfoque" | "digitacao";
  duracao_entrada: number;         // segundos
  subida: number;                  // px que o texto sobe ao entrar
  pulo?: number;                   // "pop" de escala no início do bloco (0.14 = 14%)
  minusculas?: boolean;
  contorno?: { cor: string; largura: number };                       // traço em volta das letras (px num quadro de 1080)
  fundo?: { cor: string; raio: number; modo: "palavra" | "bloco" };  // caixa atrás de cada palavra ou do bloco
  cor_alterna?: string;            // blocos alternam entre cor e esta (duas cores)
  // quem fala (17/10, vozes cadastradas): cada pessoa numa cor (a 1ª que fala fica com a cor do estilo) e/ou o nome
  // dela pequeno em cima da frase. Precisa dos falantes da mídia (o dn.estudio identifica pelas vozes).
  cor_por_pessoa?: boolean;
  nome_de_quem_fala?: boolean;
  // legenda em camadas (06/10, referências da Vinci e da Kaw): a palavra forte grande na linha dela, as outras
  // pequenas em cima e embaixo. "escada" desloca as linhas (antes à esquerda, depois à direita) e muda a altura
  // a cada bloco; "centro" empilha centralizado. Palavra forte = a palavra-chave do bloco, ou a mais longa.
  camadas?: { escala_forte: number; escala_fraca: number; alinhamento: "escada" | "centro"; variar_posicao?: boolean };
  espacamento?: number;            // entre letras, em (-0.03 = mais junto)
  // ---- identidade de redes (29/11): legenda D (cartão alinhado à esquerda com filete) e a palavra que ainda vai
  //      ser dita em cinza (karaokê com cor, em vez de só mais apagada)
  /** "esquerda": o bloco cresce a partir de posicao_x (a borda esquerda), texto alinhado à esquerda */
  alinhamento?: "esquerda";
  /** barrinha de cor na lateral esquerda do cartão (com fundo modo "bloco") */
  filete?: { cor: string; largura: number };
  /** cor da palavra que ainda vai ser dita (com entrada "karaoke") */
  cor_prox?: string;
  // ---- passo 3 (16/10): legendas novas
  /** título fixo no alto o vídeo inteiro (texto vazio = a primeira frase falada); a legenda fica embaixo dele */
  titulo_fixo?: { texto?: string; fundo: string; cor: string; tamanho: number; fonte?: Fonte };
  /** cada frase num bloco de cor lisa, as cores se revezando (com fundo modo "bloco") */
  cores_dos_blocos?: { fundo: string; texto: string }[];
  /** a palavra-chave sai da legenda e vai grande para cima da cabeça (escala sobre o tamanho) */
  chave_acima_da_cabeca?: { escala: number };
  /** duas linhas: a de cima grossa, a de baixo em itálico sendo digitada */
  duas_linhas?: { fonte: Fonte; escala: number; cor?: string };
  /** a palavra-chave toma a tela: cresce até a largura toda e bate (com entrada "unica") */
  chave_toma_tela?: boolean;
  /** depois de dita, a palavra-chave estaciona no canto de cima e fica até a próxima */
  estaciona?: { fundo: string; cor: string };
  destaque: {
    tipo: "sublinhado" | "caixa" | "italico" | "cor" | "marca" | "preenche" | "neon" | "emoji" | "escala" | "cursiva";
    cor: string;
    texto?: string;                // cor do texto sobre o marca-texto
    escala?: number;               // a palavra-chave cresce (1.15 = 15%)
    emoji?: string;                // emoji que salta ao lado da palavra-chave
    /** marca-texto reto, de cantos redondos (sem a inclinação de caneta) */
    reto?: boolean;
  };
}

export interface Preset {
  id: string;
  /** linha Pro (16/10): chegou ou foi melhorado nesta data; o catálogo mostra o selo "✦ Pro" */
  proDesde?: string;
  nome: string;
  descricao: string;
  legenda: PresetDeLegenda;
  // look de cor (lib/video/cor.ts): look escolhido + ajustes; vinheta aceita o formato antigo (true/false)
  imagem: { look?: string; contraste?: number; saturacao?: number; vinheta?: boolean | number; exposicao?: number; temperatura?: number;
    sombras?: { cor: string; forca: number }; realces?: { cor: string; forca: number }; desbotar?: number; granulacao?: number };
  // LUFS; nivelar = volume igual entre os trechos; voz_clara = tira o grave embolado e realça a fala (04/10)
  audio: { reduzir_ruido: boolean; volume_alvo: number; nivelar?: boolean; voz_clara?: boolean };
}

const AMARELO = "#FFE14D";
const AUDIO = { reduzir_ruido: true, volume_alvo: -14 };
const SOMBRA = "0 4px 14px rgba(0,0,0,.75), 0 1px 3px rgba(0,0,0,.6)";
// fontes livres (Google Fonts, OFL); o arquivo é o nome na pasta de fontes do motor (instalar.sh baixa)
const F = {
  marca: (peso: number): Fonte => ({ familia: FONTE_DA_MARCA, peso, arquivo: "PlusJakartaSans.ttf", variavel: true }),
  anton: { familia: "Anton", peso: 400, arquivo: "Anton-Regular.ttf" } as Fonte,
  poppins: { familia: "Poppins", peso: 800, arquivo: "Poppins-ExtraBold.ttf" } as Fonte,
  archivo: { familia: "Archivo Black", peso: 400, arquivo: "ArchivoBlack-Regular.ttf" } as Fonte,
  montserrat: { familia: "Montserrat", peso: 900, arquivo: "Montserrat.ttf", variavel: true } as Fonte,
  nunito: { familia: "Nunito", peso: 900, arquivo: "Nunito.ttf", variavel: true } as Fonte,
  dmSerif: { familia: "DM Serif Display", peso: 400, arquivo: "DMSerifDisplay-Regular.ttf" } as Fonte,
  dmSerifItalico: { familia: "DM Serif Display", peso: 400, italico: true, arquivo: "DMSerifDisplay-Italic.ttf" } as Fonte,
  mono: { familia: "Space Mono", peso: 700, arquivo: "SpaceMono-Bold.ttf" } as Fonte,
  // referências de 06/10 (Vinci Society e Kaw Bicalho)
  jakarta: { familia: "Plus Jakarta Sans", peso: 800, arquivo: "PlusJakartaSans.ttf", variavel: true } as Fonte,
  instrument: { familia: "Instrument Serif", peso: 400, arquivo: "InstrumentSerif-Regular.ttf" } as Fonte,
  instrumentItalico: { familia: "Instrument Serif", peso: 400, italico: true, arquivo: "InstrumentSerif-Italic.ttf" } as Fonte,
  cursiva: { familia: "Mrs Saint Delafield", peso: 400, arquivo: "MrsSaintDelafield-Regular.ttf" } as Fonte,
  // passo 3 (16/10): letra de videogame (pixelada)
  pixel: { familia: "Press Start 2P", peso: 400, arquivo: "PressStart2P-Regular.ttf" } as Fonte,
  // passo 5 (16/10): letra de marcador (estilo Marcador)
  marcador: { familia: "Caveat Brush", peso: 400, arquivo: "CaveatBrush-Regular.ttf" } as Fonte,
};

/** Fontes que a pessoa escolhe à mão (05/10): na legenda e nos efeitos com texto. Todas estão em instalar.sh. */
export interface FonteLivre { id: string; nome: string; fonte: Fonte; italico?: Fonte }
export const FONTES_LIVRES: FonteLivre[] = [
  { id: "jakarta", nome: "Plus Jakarta Sans (a da H&S)", fonte: F.marca(700) },
  { id: "sora", nome: "Sora", fonte: { familia: "Sora", peso: 700, arquivo: "Sora-SemiBold.ttf", variavel: true } },
  { id: "playfair", nome: "Playfair Display", fonte: { familia: "Playfair Display", peso: 700, arquivo: "PlayfairDisplay-Regular.ttf", variavel: true },
    italico: { familia: "Playfair Display", peso: 700, italico: true, arquivo: "PlayfairDisplay-Italic.ttf", variavel: true } },
  { id: "dm-serif", nome: "DM Serif Display", fonte: F.dmSerif, italico: F.dmSerifItalico },
  { id: "montserrat", nome: "Montserrat", fonte: F.montserrat },
  { id: "poppins", nome: "Poppins", fonte: F.poppins },
  { id: "anton", nome: "Anton", fonte: F.anton },
  { id: "bebas", nome: "Bebas Neue", fonte: { familia: "Bebas Neue", peso: 400, arquivo: "BebasNeue-Regular.ttf" } },
  { id: "archivo", nome: "Archivo Black", fonte: F.archivo },
  { id: "nunito", nome: "Nunito", fonte: F.nunito },
  { id: "space-mono", nome: "Space Mono", fonte: F.mono },
];

export const PRESETS: Record<string, Preset> = {
  moderno: {
    id: "moderno", nome: "Moderno", descricao: "A letra da H&S, palavra por palavra, sublinhado azul que cresce na palavra-chave.",
    legenda: {
      fonte: F.marca(600),
      tamanho: 78, cor: "#FFFFFF", largura: 900, posicao_y: 0.69,
      sombra: "0 4px 14px rgba(0,0,0,.75), 0 1px 3px rgba(0,0,0,.6)",
      palavras_por_bloco: 5, entrada: "palavra", duracao_entrada: 0.16, subida: 18,
      destaque: { tipo: "sublinhado", cor: AZUL },
    },
    imagem: {},
    audio: { reduzir_ruido: true, volume_alvo: -14 },
  },
  editorial: {
    id: "editorial", nome: "Editorial", descricao: "Serifa de revista, sem caixa, palavra-chave em itálico creme, imagem com cara de filme.",
    legenda: {
      fonte: { familia: "Playfair Display", peso: 400, arquivo: "PlayfairDisplay-Regular.ttf" },
      fonte_destaque: { familia: "Playfair Display", peso: 400, italico: true, arquivo: "PlayfairDisplay-Italic.ttf" },
      tamanho: 84, cor: "#FFFFFF", largura: 920, posicao_y: 0.69,
      sombra: "0 3px 16px rgba(0,0,0,.6)",
      faixa: "linear-gradient(180deg, rgba(8,8,12,0) 0%, rgba(8,8,12,.55) 50%, rgba(8,8,12,0) 100%)",
      palavras_por_bloco: 6, entrada: "bloco", duracao_entrada: 0.3, subida: 14,
      destaque: { tipo: "italico", cor: "#ECDEC4" },
    },
    imagem: { contraste: 1.05, saturacao: 0.86, vinheta: true },
    audio: { reduzir_ruido: true, volume_alvo: -14 },
  },
  impacto: {
    id: "impacto", nome: "Impacto", descricao: "Bebas grande em maiúsculas, karaokê com a palavra da vez em caixa azul.",
    legenda: {
      fonte: { familia: "Bebas Neue", peso: 400, arquivo: "BebasNeue-Regular.ttf" },
      tamanho: 150, cor: "#FFFFFF", maiusculas: true, largura: 980, posicao_y: 0.68,
      sombra: "0 5px 12px rgba(0,0,0,.7)",
      palavras_por_bloco: 3, entrada: "karaoke", duracao_entrada: 0.14, subida: 0, pulo: 0.14,
      destaque: { tipo: "caixa", cor: AZUL },
    },
    imagem: {},
    audio: { reduzir_ruido: true, volume_alvo: -14 },
  },

  // ---- catálogo de 03/10 (escolhido pelo Rodrigo no catálogo animado)
  "uma-palavra": {
    id: "uma-palavra", proDesde: "2026-10-16", nome: "Uma palavra por vez", descricao: "Só a palavra falada, grande no centro; a palavra-chave toma a tela inteira e bate. Ritmo rápido, ótimo para gancho.",
    legenda: { fonte: F.anton, tamanho: 184, cor: "#FFFFFF", maiusculas: true, largura: 980, posicao_y: 0.5, sombra: "0 14px 0 #000, 0 0 60px rgba(0,0,0,.6)",
      palavras_por_bloco: 3, entrada: "unica", duracao_entrada: 0.3, subida: 0, chave_toma_tela: true, destaque: { tipo: "cor", cor: "#4DE38A" } },
    imagem: {}, audio: AUDIO,
  },
  "alto-impacto": {
    id: "alto-impacto", nome: "Alto impacto", descricao: "Maiúsculas grossas com contorno preto, palavra-chave amarela que salta. O estilo de anúncio.",
    legenda: { fonte: F.montserrat, tamanho: 118, cor: "#FFFFFF", maiusculas: true, largura: 960, posicao_y: 0.62, sombra: "none", contorno: { cor: "#000", largura: 7 },
      palavras_por_bloco: 3, entrada: "pop", duracao_entrada: 0.32, subida: 0, destaque: { tipo: "escala", cor: AMARELO, escala: 1.18 } },
    imagem: { contraste: 1.04, saturacao: 1.06 }, audio: AUDIO,
  },
  // ---- identidade da H&S para redes (29/11): B = marca-texto azul (você falando, tela dividida, celular);
  //      D = cartão com filete azul (tela de produto, aula, demonstração). Só a letra da marca; 3 a 5 palavras; um pouco abaixo
  //      do meio (os 20% de baixo ficam livres); a já dita na cor, a próxima em cinza; nunca maiúsculas nem emoji.
  "hs-b": {
    id: "hs-b", proDesde: "2026-11-29", nome: "H&S · marca-texto (escura)", descricao: "Identidade da H&S: letra branca com sombra, palavra-chave num marca-texto azul. Para você falando, tela dividida e celular.",
    legenda: { fonte: F.marca(700), tamanho: 56, cor: "#FFFFFF", largura: 900, posicao_y: 0.64, sombra: "0 2px 14px rgba(0,0,0,.6)", palavras_por_bloco: 4,
      entrada: "karaoke", duracao_entrada: 0.12, subida: 0, cor_prox: "rgba(255,255,255,.5)", destaque: { tipo: "marca", cor: AZUL, texto: "#FFFFFF", reto: true } },
    imagem: {}, audio: AUDIO,
  },
  "hs-d": {
    id: "hs-d", proDesde: "2026-11-29", nome: "H&S · cartão (escura)", descricao: "Identidade da H&S: cartão escuro alinhado à esquerda com filete azul. Para tela de produto, aula e demonstração.",
    legenda: { fonte: F.marca(600), tamanho: 46, cor: "#FFFFFF", largura: 860, posicao_y: 0.7, posicao_x: 0.05, alinhamento: "esquerda", sombra: "none",
      fundo: { cor: "rgba(14,14,18,.86)", raio: 34, modo: "bloco" }, filete: { cor: AZUL, largura: 14 }, palavras_por_bloco: 5,
      entrada: "karaoke", duracao_entrada: 0.12, subida: 0, cor_prox: "rgba(255,255,255,.45)", destaque: { tipo: "cor", cor: "#7BC0EA" } },
    imagem: {}, audio: AUDIO,
  },
  "hs-b-light": {
    id: "hs-b-light", proDesde: "2026-11-29", nome: "H&S · marca-texto (light)", descricao: "Identidade da H&S, versão light: letra escura, palavra-chave num marca-texto azul com letra branca.",
    legenda: { fonte: F.marca(700), tamanho: 56, cor: "#0B0B0C", largura: 900, posicao_y: 0.64, sombra: "none", palavras_por_bloco: 4,
      entrada: "karaoke", duracao_entrada: 0.12, subida: 0, cor_prox: "rgba(11,11,12,.35)", destaque: { tipo: "marca", cor: AZUL, texto: "#FFFFFF", reto: true } },
    imagem: {}, audio: AUDIO,
  },
  "hs-d-light": {
    id: "hs-d-light", proDesde: "2026-11-29", nome: "H&S · cartão (light)", descricao: "Identidade da H&S, versão light: cartão branco alinhado à esquerda com filete azul, letra escura.",
    legenda: { fonte: F.marca(600), tamanho: 46, cor: "#0B0B0C", largura: 860, posicao_y: 0.7, posicao_x: 0.05, alinhamento: "esquerda", sombra: "none",
      fundo: { cor: "rgba(255,255,255,.95)", raio: 34, modo: "bloco" }, filete: { cor: AZUL, largura: 14 }, palavras_por_bloco: 5,
      entrada: "karaoke", duracao_entrada: 0.12, subida: 0, cor_prox: "rgba(11,11,12,.35)", destaque: { tipo: "cor", cor: AZUL } },
    imagem: {}, audio: AUDIO,
  },
  "marca-texto": {
    id: "marca-texto", nome: "Marca-texto", descricao: "Uma faixa amarela passa atrás da palavra-chave, como caneta de marca-texto.",
    legenda: { fonte: F.poppins, tamanho: 102, cor: "#FFFFFF", largura: 940, posicao_y: 0.68, sombra: "0 8px 30px rgba(0,0,0,.7)",
      palavras_por_bloco: 4, entrada: "palavra", duracao_entrada: 0.16, subida: 14, destaque: { tipo: "marca", cor: "#FFD43B", texto: "#111111" } },
    imagem: {}, audio: AUDIO,
  },
  "palavra-em-caixa": {
    id: "palavra-em-caixa", nome: "Palavra em caixa", descricao: "Cada palavra entra dentro da própria caixa escura; a palavra-chave em caixa colorida.",
    legenda: { fonte: F.archivo, tamanho: 86, cor: "#FFFFFF", maiusculas: true, largura: 940, posicao_y: 0.7, sombra: "none", fundo: { cor: "rgba(0,0,0,.78)", raio: 22, modo: "palavra" },
      palavras_por_bloco: 4, entrada: "deslizar", duracao_entrada: 0.18, subida: 60, destaque: { tipo: "caixa", cor: "#7C3AED" } },
    imagem: {}, audio: AUDIO,
  },
  neon: {
    id: "neon", nome: "Neon", descricao: "Brilho colorido em volta das letras; a palavra-chave pulsa em outra cor.",
    legenda: { fonte: F.marca(800), tamanho: 108, cor: "#E9FBFF", largura: 940, posicao_y: 0.66, sombra: "0 0 22px #22D3EE, 0 0 60px #22D3EE, 0 0 110px rgba(34,211,238,.6)",
      palavras_por_bloco: 4, entrada: "palavra", duracao_entrada: 0.16, subida: 14, destaque: { tipo: "neon", cor: "#F472B6" } },
    imagem: { contraste: 1.08, saturacao: 1.1, vinheta: true }, audio: AUDIO,
  },
  contorno: {
    id: "contorno", nome: "Só contorno", descricao: "Letras vazadas com contorno branco; a palavra-chave preenche.",
    legenda: { fonte: F.anton, tamanho: 162, cor: "transparent", maiusculas: true, largura: 980, posicao_y: 0.64, sombra: "none", contorno: { cor: "#FFFFFF", largura: 6 },
      palavras_por_bloco: 3, entrada: "palavra", duracao_entrada: 0.16, subida: 14, destaque: { tipo: "preenche", cor: "#FFFFFF" } },
    imagem: {}, audio: AUDIO,
  },
  desfoque: {
    id: "desfoque", nome: "Do desfocado ao nítido", descricao: "Cada palavra entra desfocada e fica nítida. Elegante, sem pulo.",
    legenda: { fonte: F.marca(600), tamanho: 102, cor: "#FFFFFF", largura: 940, posicao_y: 0.68, sombra: "0 6px 40px rgba(0,0,0,.6)",
      palavras_por_bloco: 4, entrada: "desfoque", duracao_entrada: 0.22, subida: 0, destaque: { tipo: "cor", cor: "#FBBF24" } },
    imagem: {}, audio: AUDIO,
  },
  sobe: {
    id: "sobe", nome: "Sobe de baixo", descricao: "Palavras sobem de baixo com leve atraso entre elas. Natural para fala calma.",
    legenda: { fonte: F.poppins, tamanho: 102, cor: "#FFFFFF", largura: 940, posicao_y: 0.68, sombra: "0 8px 30px rgba(0,0,0,.7)",
      palavras_por_bloco: 4, entrada: "deslizar", duracao_entrada: 0.2, subida: 70, destaque: { tipo: "cor", cor: "#60A5FA" } },
    imagem: {}, audio: AUDIO,
  },
  cinema: {
    id: "cinema", nome: "Cinema", descricao: "Legenda pequena embaixo (acima da área do Instagram), como filme. Para depoimento e conteúdo longo.",
    legenda: { fonte: F.dmSerif, fonte_destaque: F.dmSerifItalico, tamanho: 70, cor: "#FFFFFF", largura: 960, posicao_y: 0.72, sombra: "0 3px 8px #000",
      palavras_por_bloco: 7, entrada: "bloco", duracao_entrada: 0.25, subida: 0, destaque: { tipo: "italico", cor: "#FFFFFF" } },
    imagem: { contraste: 1.05, saturacao: 0.88, vinheta: true }, audio: AUDIO,
  },
  "duas-cores": {
    id: "duas-cores", nome: "Duas cores", descricao: "Os blocos alternam entre branco e amarelo; a palavra-chave cresce. Muito usado em educação.",
    legenda: { fonte: F.montserrat, tamanho: 97, cor: "#FFFFFF", cor_alterna: AMARELO, maiusculas: true, largura: 940, posicao_y: 0.66, sombra: "none", contorno: { cor: "#000", largura: 6 },
      palavras_por_bloco: 3, entrada: "palavra", duracao_entrada: 0.16, subida: 14, destaque: { tipo: "escala", cor: AMARELO, escala: 1.12 } },
    imagem: {}, audio: AUDIO,
  },
  emoji: {
    id: "emoji", nome: "Com emoji", descricao: "A palavra-chave ganha um emoji que salta ao lado. Leve e jovem.",
    legenda: { fonte: F.nunito, tamanho: 113, cor: "#FFFFFF", largura: 940, posicao_y: 0.66, sombra: "none", contorno: { cor: "#000", largura: 6 },
      palavras_por_bloco: 3, entrada: "pop", duracao_entrada: 0.32, subida: 0, destaque: { tipo: "emoji", cor: AMARELO, emoji: "⏰" } },
    imagem: {}, audio: AUDIO,
  },
  minimal: {
    id: "minimal", nome: "Minimal", descricao: "Minúsculas, sem efeito. Para quem quer só ler, sem distrair (aulas).",
    legenda: { fonte: F.marca(600), tamanho: 76, cor: "#FFFFFF", minusculas: true, largura: 940, posicao_y: 0.72, sombra: "0 3px 18px rgba(0,0,0,.8)",
      palavras_por_bloco: 6, entrada: "bloco", duracao_entrada: 0.2, subida: 0, destaque: { tipo: "cor", cor: "#FFFFFF" } },
    imagem: {}, audio: AUDIO,
  },
  digitacao: {
    id: "digitacao", nome: "Digitação", descricao: "As letras aparecem como se alguém digitasse, com cursor. Para mostrar prompt e IA.",
    legenda: { fonte: F.mono, tamanho: 80, cor: "#E8FFE9", largura: 900, posicao_y: 0.7, sombra: "none", fundo: { cor: "rgba(0,0,0,.72)", raio: 26, modo: "bloco" },
      palavras_por_bloco: 4, entrada: "digitacao", duracao_entrada: 0.3, subida: 0, destaque: { tipo: "cor", cor: "#4DE38A" } },
    imagem: {}, audio: AUDIO,
  },
};

/** Ordem do catálogo no editor. */
// ---------- referências de 06/10: documentário de marca (Vinci Society) e tutorial falando para a câmera (Kaw Bicalho)
const SOMBRA_SUAVE = "0 6px 24px rgba(0,0,0,.55), 0 1px 3px rgba(0,0,0,.45)";
const DOCUMENTARIO: PresetDeLegenda = {
  fonte: F.jakarta, tamanho: 76, cor: "#FFFFFF", largura: 900, posicao_y: 0.6, sombra: SOMBRA_SUAVE, espacamento: -0.035,
  palavras_por_bloco: 3, entrada: "palavra", duracao_entrada: 0.14, subida: 10,
  camadas: { escala_forte: 1.75, escala_fraca: 0.78, alinhamento: "escada", variar_posicao: true },
  destaque: { tipo: "escala", cor: "#FFFFFF" },
};
Object.assign(PRESETS, {
  documentario: {
    id: "documentario", proDesde: "2026-10-16", nome: "Documentário", descricao: "Uma a três palavras, a mais forte grande e as outras pequenas em volta; a cada frase procura uma parede livre em volta de você. O estilo dos perfis de marca.",
    legenda: DOCUMENTARIO, imagem: {}, audio: AUDIO,
  },
  "documentario-rosa": {
    id: "documentario-rosa", proDesde: "2026-10-16", nome: "Documentário · cor", descricao: "Como o Documentário, com a palavra-chave (marca, número) em cor. Para análise de marca.",
    legenda: { ...DOCUMENTARIO, destaque: { tipo: "cor", cor: "#FF4FB8" } }, imagem: {}, audio: AUDIO,
  },
  "documentario-cursiva": {
    id: "documentario-cursiva", proDesde: "2026-10-16", nome: "Documentário · cursiva", descricao: "Como o Documentário, com a palavra-chave escrita à mão em rosa por cima da frase.",
    legenda: { ...DOCUMENTARIO, fonte_destaque: F.cursiva, destaque: { tipo: "cursiva", cor: "#E8459A" } }, imagem: {}, audio: AUDIO,
  },
  // 07/10, referência "Claude editou 100%": pequena, branca, negrito, a palavra-chave em laranja, bloco que entra seco
  limpa: {
    id: "limpa", nome: "Limpa", descricao: "Pequena, branca e em negrito, no meio de baixo; a palavra-chave em laranja. Não disputa com os efeitos.",
    legenda: { fonte: F.jakarta, tamanho: 60, cor: "#FFFFFF", largura: 860, posicao_y: 0.7, sombra: "0 3px 12px rgba(0,0,0,.7), 0 1px 2px rgba(0,0,0,.6)",
      palavras_por_bloco: 4, entrada: "bloco", duracao_entrada: 0.06, subida: 0, destaque: { tipo: "cor", cor: "#FF8A3D" } },
    imagem: {}, audio: AUDIO,
  },
  "serifa-chave": {
    id: "serifa-chave", nome: "Serifa e palavra-chave", descricao: "Serifa creme em duas linhas na altura do peito; a palavra-chave vira letra grossa e maior na linha dela. Para tutorial falando para a câmera.",
    legenda: { fonte: F.instrument, fonte_destaque: F.archivo, tamanho: 80, cor: "#F2E4B6", largura: 720, posicao_y: 0.66, sombra: "0 3px 18px rgba(0,0,0,.45)",
      palavras_por_bloco: 6, entrada: "bloco", duracao_entrada: 0.2, subida: 12,
      camadas: { escala_forte: 1.5, escala_fraca: 1, alinhamento: "centro" }, destaque: { tipo: "cor", cor: "#F2E4B6" } },
    imagem: {}, audio: AUDIO,
  },
} satisfies Record<string, Preset>);

// ---------- passo 3 (16/10): legendas novas da linha Pro (ideias do Creator Studio, escritas do nosso jeito)
Object.assign(PRESETS, {
  "titulo-fixo": {
    id: "titulo-fixo", proDesde: "2026-10-16", nome: "Título fixo", descricao: "Um título fica no alto o vídeo inteiro (a promessa do vídeo) e a legenda pequena corre embaixo. Para lista, tutorial e opinião.",
    legenda: { fonte: F.jakarta, tamanho: 64, cor: "#FFFFFF", largura: 880, posicao_y: 0.7, sombra: "0 3px 12px rgba(0,0,0,.7), 0 1px 2px rgba(0,0,0,.6)",
      palavras_por_bloco: 4, entrada: "palavra", duracao_entrada: 0.12, subida: 8, destaque: { tipo: "cor", cor: AMARELO },
      titulo_fixo: { texto: "", fundo: "#FFFFFF", cor: "#0A0A0A", tamanho: 74, fonte: F.jakarta } },
    imagem: {}, audio: AUDIO,
  },
  "blocos-de-cor": {
    id: "blocos-de-cor", proDesde: "2026-10-16", nome: "Blocos de cor", descricao: "Cada frase entra num bloco de cor lisa, levemente torto; as cores se revezam a cada frase. Forte e alegre.",
    legenda: { fonte: F.archivo, tamanho: 84, cor: "#0A0A0A", maiusculas: true, largura: 900, posicao_y: 0.68, sombra: "none", fundo: { cor: AMARELO, raio: 14, modo: "bloco" },
      cores_dos_blocos: [{ fundo: AMARELO, texto: "#0A0A0A" }, { fundo: AZUL, texto: "#FFFFFF" }, { fundo: "#FFFFFF", texto: "#0A0A0A" }, { fundo: "#8B5CF6", texto: "#FFFFFF" }],
      palavras_por_bloco: 4, entrada: "bloco", duracao_entrada: 0.12, subida: 0, pulo: 0.16, destaque: { tipo: "escala", cor: "inherit", escala: 1.1 } },
    imagem: {}, audio: AUDIO,
  },
  "acima-da-cabeca": {
    id: "acima-da-cabeca", proDesde: "2026-10-16", nome: "Palavra acima da cabeça", descricao: "A legenda corre pequena embaixo e a palavra-chave aparece grande acima da sua cabeça (o Estúdio sabe onde ela está).",
    legenda: { fonte: F.jakarta, fonte_destaque: F.anton, tamanho: 64, cor: "#FFFFFF", largura: 880, posicao_y: 0.7, sombra: SOMBRA,
      palavras_por_bloco: 4, entrada: "palavra", duracao_entrada: 0.14, subida: 10, chave_acima_da_cabeca: { escala: 2.6 }, destaque: { tipo: "cor", cor: AMARELO } },
    imagem: {}, audio: AUDIO,
  },
  "grossa-e-italico": {
    id: "grossa-e-italico", proDesde: "2026-10-16", nome: "Grossa e itálico", descricao: "Duas linhas: a de cima grossa, em maiúsculas; a de baixo em itálico fino, sendo digitada. Elegante com peso.",
    legenda: { fonte: F.archivo, tamanho: 80, cor: "#FFFFFF", maiusculas: true, largura: 920, posicao_y: 0.68, sombra: SOMBRA,
      palavras_por_bloco: 6, entrada: "palavra", duracao_entrada: 0.14, subida: 10, duas_linhas: { fonte: F.instrumentItalico, escala: 1.15, cor: "#F2E4B6" },
      destaque: { tipo: "cor", cor: AMARELO } },
    imagem: {}, audio: AUDIO,
  },
  videogame: {
    id: "videogame", proDesde: "2026-10-16", nome: "Videogame", descricao: "Letra pixelada de videogame, com sombra dura; as palavras entram secas, e a palavra-chave em verde. Para humor, desafio e nostalgia.",
    legenda: { fonte: F.pixel, tamanho: 66, cor: "#FFFFFF", maiusculas: true, largura: 920, posicao_y: 0.68, sombra: "6px 6px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000",
      palavras_por_bloco: 3, entrada: "palavra", duracao_entrada: 0.02, subida: 0, destaque: { tipo: "cor", cor: "#4DE38A" } },
    imagem: {}, audio: AUDIO,
  },
  "palavra-estaciona": {
    id: "palavra-estaciona", proDesde: "2026-10-16", nome: "Palavra que estaciona", descricao: "Uma palavra por vez; a palavra-chave toma a tela e depois estaciona no canto de cima, ficando até a próxima. Para o tema do vídeo não sair da cabeça.",
    legenda: { fonte: F.anton, tamanho: 184, cor: "#FFFFFF", maiusculas: true, largura: 980, posicao_y: 0.5, sombra: "0 14px 0 #000, 0 0 60px rgba(0,0,0,.6)",
      palavras_por_bloco: 3, entrada: "unica", duracao_entrada: 0.3, subida: 0, chave_toma_tela: true, estaciona: { fundo: AMARELO, cor: "#0A0A0A" },
      destaque: { tipo: "cor", cor: AMARELO } },
    imagem: {}, audio: AUDIO,
  },
  "minusculas-fortes": {
    id: "minusculas-fortes", proDesde: "2026-10-16", nome: "Minúsculas fortes", descricao: "Tudo em minúsculas, grosso e bem junto; a palavra-chave em amarelo, um pouco maior. Moderno, sem gritar.",
    legenda: { fonte: F.jakarta, tamanho: 100, cor: "#FFFFFF", minusculas: true, largura: 940, posicao_y: 0.66, sombra: SOMBRA_SUAVE, espacamento: -0.045,
      palavras_por_bloco: 3, entrada: "pop", duracao_entrada: 0.24, subida: 0, destaque: { tipo: "escala", cor: AMARELO, escala: 1.12 } },
    imagem: {}, audio: AUDIO,
  },
} satisfies Record<string, Preset>);

// passo 5 (16/10): a legenda do estilo Marcador
Object.assign(PRESETS, {
  marcador: {
    id: "marcador", proDesde: "2026-10-16", nome: "Marcador", descricao: "Letra de marcador escrita à mão; a palavra-chave ganha uma passada de marca-texto amarelo. Educativo e leve.",
    legenda: { fonte: F.marcador, tamanho: 104, cor: "#FFFFFF", largura: 920, posicao_y: 0.68, sombra: "0 4px 16px rgba(0,0,0,.6), 0 1px 3px rgba(0,0,0,.5)",
      palavras_por_bloco: 4, entrada: "palavra", duracao_entrada: 0.14, subida: 10, destaque: { tipo: "marca", cor: "#FFE14D", texto: "#111111" } },
    imagem: {}, audio: AUDIO,
  },
} satisfies Record<string, Preset>);

nomesAntigos(PRESETS, { "dnia-b": "hs-b", "dnia-d": "hs-d", "dnia-b-light": "hs-b-light", "dnia-d-light": "hs-d-light" });
export const ORDEM_DOS_PRESETS = ["hs-b", "hs-d", "hs-b-light", "hs-d-light", "marcador", "titulo-fixo", "blocos-de-cor", "acima-da-cabeca", "grossa-e-italico", "videogame", "palavra-estaciona", "minusculas-fortes", "moderno", "limpa", "documentario", "documentario-rosa", "documentario-cursiva", "serifa-chave", "uma-palavra", "alto-impacto", "impacto", "marca-texto", "palavra-em-caixa", "neon", "contorno",
  "desfoque", "sobe", "duas-cores", "emoji", "editorial", "cinema", "minimal", "digitacao"];

/** Pesos que o Google Fonts publica de cada fonte variável que o motor usa. */
const FAIXA_DE_PESOS: Record<string, string> = { "Sora": "100..800", "Montserrat": "100..900", "Nunito": "200..1000", "Plus Jakarta Sans": "200..800", "Playfair Display": "400..900" };

/** Endereço do Google Fonts com todas as fontes dos presets (o editor; o motor usa os arquivos). */
export function fontesDoGoogle(): string {
  const porFamilia = new Map<string, Set<string>>();
  for (const p of Object.values(PRESETS)) for (const f of [p.legenda.fonte, p.legenda.fonte_destaque, p.legenda.titulo_fixo?.fonte, p.legenda.duas_linhas?.fonte]) {
    if (!f) continue;
    const s = porFamilia.get(f.familia) ?? new Set<string>();
    s.add(`${f.italico ? 1 : 0},${f.peso}`);
    porFamilia.set(f.familia, s);
  }
  // as fontes que se escolhem à mão (legenda e efeitos), com o itálico quando existe
  for (const l of FONTES_LIVRES) for (const f of [l.fonte, l.italico]) {
    if (!f) continue;
    const s = porFamilia.get(f.familia) ?? new Set<string>();
    s.add(`${f.italico ? 1 : 0},${f.peso}`);
    porFamilia.set(f.familia, s);
  }
  // pesos que os efeitos usam além dos presets (caixa de perguntas: Montserrat média, como a fonte do Stories)
  const mont = porFamilia.get("Montserrat") ?? new Set<string>(); mont.add("0,500"); porFamilia.set("Montserrat", mont);
  const serifa = porFamilia.get("DM Serif Display") ?? new Set<string>(); serifa.add("1,400"); porFamilia.set("DM Serif Display", serifa); // palavra gigante
  const familias = [...porFamilia].map(([nome, pesos]) => {
    // fonte variável: o motor tem todos os pesos no arquivo; pedindo só alguns, o editor engrossava a letra do efeito
    const faixa = FAIXA_DE_PESOS[nome];
    const lista = faixa ? [...new Set([...pesos].map((x) => `${x[0]},${faixa}`))].sort() : [...pesos].sort();
    const temItalico = lista.some((x) => x.startsWith("1"));
    return `family=${nome.replace(/ /g, "+")}:${temItalico ? `ital,wght@${lista.join(";")}` : `wght@${lista.map((x) => x.split(",")[1]).sort().join(";")}`}`;
  });
  return `https://fonts.googleapis.com/css2?${familias.join("&")}&display=swap`;
}

/** Preset com as mudanças do projeto por cima (grupo "legenda", "imagem", "audio"). */
export function presetEfetivo(id: string, propriedades: Record<string, Record<string, unknown>> = {}): Preset {
  const base = PRESETS[id] ?? PRESETS.moderno;
  return {
    ...base,
    legenda: { ...base.legenda, ...(propriedades.legenda as Partial<PresetDeLegenda>),
      // título fixo (16/10): mudar só o texto (ou a cor) mantém o resto do título do estilo
      ...(base.legenda.titulo_fixo && (propriedades.legenda as Partial<PresetDeLegenda> | undefined)?.titulo_fixo
        ? { titulo_fixo: { ...base.legenda.titulo_fixo, ...(propriedades.legenda as Partial<PresetDeLegenda>).titulo_fixo } } : {}) },
    imagem: { ...base.imagem, ...(propriedades.imagem as Preset["imagem"]) },
    audio: { ...base.audio, ...(propriedades.audio as Partial<Preset["audio"]>) },
  };
}
