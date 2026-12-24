/* Efeitos de motion do dn.estudio (03/10, M2 — os 11 escolhidos no catálogo).
   Como a legenda: o MESMO código desenha o efeito na prévia do editor e na
   camada que o motor grava quadro a quadro. Tudo é função do tempo (sem
   animação CSS), só DOM, e o texto da pessoa entra por textContent.

   Cada receita tem campos com nomes comuns (titulo, subtitulo, valor, x, y,
   cor…), para o editor montar o painel sozinho e os agentes mandarem os
   mesmos nomes pela ferramenta. Tamanhos em px num quadro de 1080 de largura.

   Zoom de impacto mexe na imagem, não na camada: o editor aplica no desenho
   do vídeo (zoomDosEfeitos) e o motor numa expressão do ffmpeg (expressaoDeZoom). */
import { FONTES_LIVRES, type Fonte } from "./presets";
import { MODELOS_DE_MOTION, montarMotion } from "./motion";
import { centroForaDoRosto } from "./rosto";
import { AREA_SEGURA } from "./legenda";
import { iconeVivo, montarIconeVivo } from "./icones-vivos";
import { OBJETOS_DA_METAFORA, carregarTres, montarMetafora, pecasDaMetafora, tresPronto } from "./metaforas-3d";
import { CENAS_PRONTAS, ENTRA_EM, montarCenaPronta } from "./cenas-prontas";
import { cartaoDaTela, montarLetreiroDeProduto, montarLigacao, montarNarracao, type ParametrosDaNarracao, montarTelaDeProduto, type ParametrosDaLigacao, type ParametrosDaTela, type ParametrosDoLetreiro } from "./tela-de-produto";
import { janelaDoApresentador, montarSombraDaJanela, montarAprovacoes, montarCelular, montarEntregas, montarOrganograma, montarFraseGrande, montarFundoHs, montarMarcaHs, FUNDOS as FUNDOS_HS } from "./identidade-hs";
import { AZUL, AZUL_CLARO, FONTE_DA_MARCA, nomesAntigos } from "./marca-hs";
import { aspectoDoCartaoDaTela, lerAreas, lerTrechos, type AreaDaCamera } from "./camera-de-produto";

export interface ParametrosDeEfeito {
  titulo?: string; subtitulo?: string; destaque?: string; rotulo?: string; marca?: string;
  /** tela de produto (28/11): selo embaixo, câmera por áreas, formato do cartão, logo da dn.ia */
  selo?: string; selo_em?: number; areas?: string; formato?: string; logo?: boolean; trechos?: string; falas?: string; fim?: string; chamada?: boolean | string; chamada_dur?: number; ajustar_areas?: boolean | string; versao?: string; exemplo?: boolean | string; aprovacoes?: string; aprovado_em?: number; entregas?: string; time?: string; cargos?: string; caminho?: string; entrega_texto?: string; caminho_em?: number; entrega_em?: number; fim_em?: number; canto?: string;
  valor?: number; prefixo?: string; sufixo?: string;
  x?: number; y?: number; tamanho?: number; forca?: number;
  cor?: string; itens?: string[];
  // 2ª leva (03/10): mídia do projeto (id), escolhas e a janela do vídeo (moldura / tela dividida)
  midia?: string; foto?: string; icone?: string; lado?: string; fundo?: string;
  largura?: number; altura?: number; foco?: number; inicio_midia?: number;
  // livres (03/10): qualquer efeito pode ir para qualquer lugar e mudar de tamanho na prévia
  desloc_x?: number; desloc_y?: number; escala_x?: number; escala_y?: number;
  // tirar o fundo (04/10): o efeito vai atrás da pessoa; o vídeo por cima pode entrar sem fundo
  atras_da_pessoa?: boolean | string; sem_fundo?: boolean | string;
  // onde está o rosto (15/10): a linha do tempo preenche para os efeitos que usam (usaRosto), no quadro final
  rosto?: { x: number; y: number; w: number; h: number };
  // quadro parado (15/10): o motor tira o quadro do vídeo no começo do efeito e passa o endereço (congelar, antes e depois)
  quadro_url?: string; rotulos?: string; antes?: string; depois?: string;
  // 15/10 (2): parede de palavras, parede de capas, comentário com resposta
  palavras?: string; capas?: string; numeros?: string; comentario?: string; resposta?: string; botao?: string;
  // passo 1 (15/10): parede de manchetes, celular 3D
  manchetes?: string; toques?: string; copias?: number; quadro_recortado?: boolean | string;
  // passo 2 (16/10): zoom em volta do rosto, gráfico, pilha de cartões, plaquinhas
  centro?: string; barras?: string; tipo?: string; cartoes?: string;
  // passo 6 (16/10): rastreio — o rosto a cada 0,1 s do efeito ([dt, x, y, w, h], a linha do tempo preenche) e o ponto do corpo
  trilha?: number[][]; ponto?: string; segue?: boolean | string;
  /** qual metade desenhar quando o efeito vai nas duas camadas (dividirPorCamada) */
  _camada?: "atras" | "frente";
  // 3ª leva (04/10): telas flutuantes (até 4 imagens)
  midia2?: string; midia3?: string; midia4?: string; movimento?: string; velocidade?: string;
  // fonte escolhida à mão (05/10): id de FONTES_LIVRES; "padrao" ou vazio = a fonte do efeito
  fonte?: string;
  // chamada final (06/10): logo em imagem e cores/tamanho por parte
  cor_destaque?: string; cor_botao?: string; cor_texto_botao?: string; tamanho_botao?: number; tamanho_logo?: number; logo_x?: number; logo_y?: number;
  // cena animada (06/10): modelo de motion (lib/video/motion.ts); código próprio e campos ficam soltos nos parâmetros
  modelo?: string; por_cima?: boolean | string;
  // bolinha (06/10): forma do vídeo por cima e "quem está falando"
  forma?: string; da_fala?: boolean | string; zoom?: number;
  // moldura + quadro, estilo aula (21/11): arranjo pronto da janela e destaque do item que está sendo dito
  arranjo?: string; destacar?: boolean | string; apoio?: string; cursor?: boolean | string; objeto?: string; pecas?: string;
  // cena pronta (26/11): qual animação do catálogo (texto, grafico, agente) e o roteiro do agente
  cena?: string; pergunta?: string; plano?: string; passos?: string; // + resposta (já existe, do comentário)
  /** cena-pronta com animação do catálogo (28/11): os campos dela, em JSON */
  props?: string;
}
export interface Campo {
  chave: keyof ParametrosDeEfeito; rotulo: string;
  // "midias" (16/10): várias imagens do projeto, guardadas como ids separados por "|" (o painel mostra miniaturas)
  tipo: "texto" | "numero" | "cor" | "fracao" | "lista" | "midia" | "midias" | "escolha" | "sim_nao";
  min?: number; max?: number; passo?: number;
  aceita?: ("imagem" | "video")[];              // midia: que tipo de arquivo serve
  opcoes?: { valor: string; rotulo: string }[];  // escolha
}
export interface EfeitoParaDesenhar { id: string; receita: string; inicio: number; fim: number; parametros: Record<string, unknown>; camada?: number }
/** Mídias do projeto que os efeitos podem mostrar (imagem por cima, foto do agente, tela dividida): id → endereço. */
export type MidiasDosEfeitos = Record<string, { url: string; tipo: string; aspecto?: number }>; // aspecto = largura/altura do vídeo
interface Contexto { duracaoVideo: number; inicioJanela: number; midias?: MidiasDosEfeitos; /** altura/largura do vídeo (vazio = 9:16) */ proporcao?: number }
/** Onde o vídeo fica no quadro, em frações (x, y = canto de cima à esquerda). Tela cheia = 0, 0, 1, 1. */
export interface Janela { x: number; y: number; w: number; h: number }
type Desenho = (tl: number, dur: number, tg: number) => string; // tl = segundos desde o início do efeito; tg = tempo no vídeo final

export interface Receita {
  id: string; nome: string; descricao: string;
  duracao: number;                       // padrão, em segundos
  camada: "sobre" | "imagem";
  inteira?: boolean;                     // dura o vídeo inteiro (barra de progresso)
  fundo?: boolean;                       // desenha POR BAIXO da legenda (fundo da moldura)
  fixo?: boolean;                        // ocupa a tela inteira de propósito: não se move nem muda de tamanho
  /** 16/10: a própria receita aplica posição e tamanho livres (desloc_*, escala_*) — efeito em duas camadas (atrás e na
      frente da pessoa) não pode ser transformado por fora, cada metade mediria um centro diferente e elas desalinhariam */
  escalaPropria?: boolean;
  /** 28/11: a letra é parte do desenho (vídeo de produto, sempre a da marca): a letra do kit do vídeo não troca; só a escolhida no efeito */
  letraPropria?: boolean;
  janela?: (p: ParametrosDeEfeito) => Janela;  // o vídeo sai da tela cheia e vai para esta janela (moldura, tela dividida)
  alca?: (p: ParametrosDeEfeito) => Janela;    // a caixa que se arrasta e estica na prévia (muda x, y = centro; largura, altura)
  outra?: (p: ParametrosDeEfeito) => { janela: Janela; vem: [number, number] } | null; // tela dividida: a outra metade e de onde ela entra
  padrao: ParametrosDeEfeito;
  campos: Campo[];
  montar?: (raiz: HTMLElement, p: ParametrosDeEfeito, escala: number, ctx: Contexto) => Desenho;
  /** a linha do tempo põe em parametros.rosto onde o rosto está quando o efeito começa (15/10) */
  usaRosto?: boolean;
  /** o motor tira um quadro parado do vídeo no começo do efeito (15/10): "editado" (com a cor e o enquadramento do
      trecho) ou "bruto" (sem a cor); vai em parametros.quadro_url */
  quadroParado?: "editado" | "bruto";
  /** tela cheia que vai atrás da pessoa recortada (15/10: parede de palavras, tela de fundo, parede de capas) */
  atrasDaPessoa?: boolean;
  /** desenhado nas duas camadas (15/10, órbita): o que está "atrás" da pessoa vai na de trás, o resto na da frente */
  duasCamadas?: boolean;
  /** precisa da pessoa recortada sem ir atrás dela (15/10, adesivo): o tirar_fundo recorta o trecho dele também */
  recortaPessoa?: boolean;
  /** recurso da linha Pro: chegou nesta data (AAAA-MM-DD); o editor mostra o selo "✦ Pro" */
  proDesde?: string;
  /** segue a pessoa (16/10): a linha do tempo põe em parametros.trilha o rosto a cada 0,1 s do efeito */
  rastreia?: boolean;
  /** linhas de texto cujo padrão é só exemplo (16/10): preenchida uma, as outras não herdam o exemplo (o título
      "IA FRAGMENTADA" saía com "24 HORAS" embaixo) */
  exemplos?: (keyof ParametrosDeEfeito)[];
}

// ---------- ajudas
const lim = (x: number) => Math.max(0, Math.min(1, x));
/** Efeitos de texto e cartão que saem de cima do rosto sozinhos (15/10), como a legenda: se o desenho cairia entre
    os olhos e o queixo, ele desce para baixo do queixo ou sobe para cima da cabeça, dentro da área segura. Ficam de
    fora o que aponta para algo de propósito (seta, círculo), tela cheia, janela do vídeo, o que passa atrás da
    pessoa e o que a pessoa (ou o agente) arrastou para um lugar. */
const DESVIA_DO_ROSTO = new Set(["comentario-resposta", "titulo-abertura", "nome-cargo", "numero", "pergunta", "checklist", "cartao-agente", "agente-responde",
  "icone-desenha", "letreiro-mascara", "letreiro-espacado", "imagem-por-cima", "caixa-pergunta", "odometro", "grafico", "pilha-cartoes", "convite-aula"]);
/** A linha do tempo precisa pôr parametros.rosto neste efeito? */
export const precisaDoRosto = (receita: string) => !!RECEITAS[receita]?.usaRosto || DESVIA_DO_ROSTO.has(receita);
/** Lista que se marca (15/10): segundo em que cada item marca, contado do início do efeito — o da fala, quando a
    linha do tempo achou (parametros.tempos); o item que a fala não diz marca 0,5 s depois do anterior (sem tempos,
    o ritmo de sempre: 0,6 s, 1,1 s, 1,6 s…). */
export function temposDaLista(p: ParametrosDeEfeito, n: number): number[] {
  const t = Array.isArray((p as Record<string, unknown>).tempos) ? (p as Record<string, unknown>).tempos as unknown[] : [];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const dito = typeof t[i] === "number" && Number.isFinite(t[i]) ? t[i] as number : null;
    out.push(dito ?? Math.max(0.6 + i * 0.5, (out[i - 1] ?? 0) + 0.5));
  }
  return out;
}
const sai = (x: number) => 1 - (1 - lim(x)) ** 3;
const mola = (x: number) => { const p = lim(x); return p === 0 ? 0 : p === 1 ? 1 : 2 ** (-9 * p) * Math.sin((p * 10 - 0.75) * (2 * Math.PI) / 3) + 1; };
const f3 = (x: number) => x.toFixed(3);
/** Entrada e saída comuns: aparece em `ent` s, some nos últimos `sa` s. */
const ciclo = (tl: number, dur: number, ent = 0.4, sa = 0.4) => Math.min(sai(tl / ent), 1 - lim((tl - (dur - sa)) / sa));
function el<K extends keyof HTMLElementTagNameMap>(pai: HTMLElement, tag: K, css: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = pai.ownerDocument.createElement(tag);
  // Enter no texto (edição no próprio vídeo, 10/10) quebra a linha. Efeito de uma linha só (nowrap) só empilha as
  // linhas, sem quebrar palavra; nos outros, o texto continua quebrando sozinho onde não cabe
  e.style.cssText = css;
  if (texto?.includes("\n")) {
    let umaLinha = e.style.whiteSpace === "nowrap";
    for (let n: HTMLElement | null = pai; n && !umaLinha && !e.style.whiteSpace; n = n.parentElement) { if (n.style.whiteSpace) { umaLinha = n.style.whiteSpace === "nowrap"; break; } }
    e.style.whiteSpace = umaLinha ? "pre" : "pre-line";
  }
  if (texto !== undefined) e.textContent = texto;
  pai.appendChild(e);
  return e;
}
const SVG = "http://www.w3.org/2000/svg";
function svg(pai: HTMLElement, w: number, h: number): SVGSVGElement {
  const s = pai.ownerDocument.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", `0 0 ${w} ${h}`);
  s.setAttribute("style", "position:absolute;inset:0;width:100%;height:100%;overflow:visible");
  pai.appendChild(s);
  return s;
}
function caminho(s: SVGSVGElement, d: string, cor: string, largura: number): SVGPathElement {
  const p = s.ownerDocument.createElementNS(SVG, "path");
  p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", cor);
  p.setAttribute("stroke-width", String(largura)); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
  s.appendChild(p);
  return p;
}
const AMARELO = "#FFE14D";
const SERIFA = `"DM Serif Display",Georgia,serif`;
const SORA = `"${FONTE_DA_MARCA}",system-ui,sans-serif`, MONO = `"Space Mono",ui-monospace,monospace`, PESADA = `"Montserrat","${FONTE_DA_MARCA}",system-ui,sans-serif`, ANTON = `"Anton","Sora",system-ui,sans-serif`, POPPINS = `"Poppins","Sora",system-ui,sans-serif`;

/** Fontes que os efeitos usam (o motor carrega dos arquivos; o editor já tem pelo Google Fonts dos presets). */
export const FONTES_DOS_EFEITOS: Fonte[] = [
  { familia: FONTE_DA_MARCA, peso: 700, arquivo: "PlusJakartaSans.ttf", variavel: true },
  { familia: "Sora", peso: 700, arquivo: "Sora-SemiBold.ttf", variavel: true },
  { familia: "Montserrat", peso: 900, arquivo: "Montserrat.ttf", variavel: true },
  { familia: "Anton", peso: 400, arquivo: "Anton-Regular.ttf" },
  { familia: "Poppins", peso: 800, arquivo: "Poppins-ExtraBold.ttf" },
  { familia: "Space Mono", peso: 700, arquivo: "SpaceMono-Bold.ttf" },
  { familia: "DM Serif Display", peso: 400, italico: true, arquivo: "DMSerifDisplay-Italic.ttf" },
  // cena pronta (26/11): as animações do Remocn podem pedir a Inter; arquivo variável, 100–900
  { familia: "Inter", peso: 700, arquivo: "Inter.ttf", variavel: true },
  // as que se escolhem à mão (05/10)
  ...FONTES_LIVRES.flatMap((l) => [l.fonte, ...(l.italico ? [l.italico] : [])]),
].filter((f, i, todas) => todas.findIndex((g) => g.familia === f.familia && !!g.italico === !!f.italico) === i);

/** Troca a fonte de tudo o que o efeito desenhou pela escolhida (o itálico continua itálico, na face itálica dela).
    Kit do vídeo (14/11): sem fonte escolhida no efeito, vale a letra do kit (`doKit`, o nome da família); "padrao"
    escolhido de propósito mantém a letra própria do efeito. */
function trocarFonte(raiz: HTMLElement, id: string | undefined, doKit?: string) {
  const l = id && id !== "padrao" ? FONTES_LIVRES.find((x) => x.id === id) : undefined;
  const nome = l ? l.fonte.familia : !id && doKit ? doKit : "";
  if (!nome) return;
  const familia = `"${nome}",${/serif|display/i.test(nome) && !/sans/i.test(nome) ? "Georgia,serif" : "system-ui,sans-serif"}`;
  raiz.style.fontFamily = familia;
  raiz.querySelectorAll<HTMLElement>("*").forEach((el) => { if (el.style.fontFamily) el.style.fontFamily = familia; });
}

// ---------- ajudas da 2ª leva
/** Bolinha do agente: a foto (mídia do projeto) ou a inicial do nome. */
function avatar(pai: HTMLElement, p: ParametrosDeEfeito, tam: number, ctx: Contexto) {
  const url = p.foto ? ctx.midias?.[p.foto]?.url : undefined;
  const a = el(pai, "div", `flex:none;width:${tam}px;height:${tam}px;border-radius:50%;overflow:hidden;background:linear-gradient(135deg,${p.cor ?? AZUL},#1b1b22 140%);display:grid;place-items:center;font:800 ${tam * 0.44}px ${SORA};color:#fff`);
  if (url) { const i = el(a, "img", "width:100%;height:100%;object-fit:cover;display:block"); i.src = url; }
  else a.textContent = (p.titulo ?? "?").trim().charAt(0).toUpperCase();
}

/** Ícones desenhados à mão (caixa de 100×100): traço branco e destaque na cor escolhida. */
const ICONES: Record<string, { nome: string; traco: string[]; destaque: string[] }> = {
  calendario: { nome: "Calendário", traco: ["M18 20 h64 a6 6 0 0 1 6 6 v56 a6 6 0 0 1 -6 6 h-64 a6 6 0 0 1 -6 -6 v-56 a6 6 0 0 1 6 -6 z M12 40 h76", "M32 10 v18 M68 10 v18"],
    destaque: ["M22 62 l6 6 l10 -12", "M44 62 l6 6 l10 -12", "M66 62 l6 6 l10 -12"] },
  grafico: { nome: "Gráfico subindo", traco: ["M12 10 v78 h78"], destaque: ["M22 72 L40 52 L54 62 L84 28", "M70 28 h14 v14"] },
  check: { nome: "Visto", traco: ["M50 10 a40 40 0 1 1 -0.1 0 z"], destaque: ["M30 52 l14 14 l26 -30"] },
  alvo: { nome: "Alvo", traco: ["M50 12 a38 38 0 1 1 -0.1 0 z", "M50 32 a18 18 0 1 1 -0.1 0 z"], destaque: ["M50 50 L84 16", "M74 16 h10 v10"] },
  lampada: { nome: "Ideia", traco: ["M50 10 a26 26 0 0 1 16 46 c-4 4 -6 8 -6 14 h-20 c0 -6 -2 -10 -6 -14 a26 26 0 0 1 16 -46 z", "M40 80 h20 M43 89 h14"], destaque: ["M42 50 l8 -10 l8 10"] },
  foguete: { nome: "Foguete", traco: ["M50 8 c14 10 20 28 16 52 h-32 c-4 -24 2 -42 16 -52 z", "M34 52 l-12 14 v10 l14 -8 M66 52 l12 14 v10 l-14 -8"], destaque: ["M44 66 l6 24 l6 -24", "M50 30 a6 6 0 1 1 -0.1 0 z"] },
};

/** Entrada e saída da janela: o vídeo vai da tela cheia para a janela e volta (em até 0,6 s cada).
    Emenda (21/11, estilo aula): quando o quadro seguinte começa onde este acaba, com a mesma janela, a pessoa fica na
    moldura entre os dois (a linha do tempo marca `_emenda_inicio` / `_emenda_fim` nos parâmetros). */
export function progressoDaJanela(tl: number, dur: number, emenda?: { inicio?: boolean; fim?: boolean }) {
  const a = Math.min(0.6, dur / 3);
  return (emenda?.inicio ? 1 : sai(tl / a)) * (emenda?.fim ? 1 : (1 - lim((tl - (dur - a)) / a)) ** 3);
}
/** Receitas que seguram a pessoa na moldura entre dois efeitos seguidos (as desenhadas por montarMoldura). A tela
    dividida fica de fora: a outra metade entra deslizando a cada efeito (deslizeDaOutraMetade). */
export const EMENDA_A_MOLDURA = new Set(["moldura", "cartao", "moldura-cartoes", "moldura-rompida", "metafora-3d", "cena-pronta"]);
/** As emendas marcadas pela linha do tempo nos parâmetros do efeito. */
const emendaDe = (p: Record<string, unknown> | ParametrosDeEfeito | undefined) => {
  const q = (p ?? {}) as Record<string, unknown>;
  return { inicio: q._emenda_inicio === true, fim: q._emenda_fim === true };
};
const ARRANJOS: Record<string, Janela> = {
  direita: { x: 0.575, y: 0.09, w: 0.37, h: 0.82 },
  esquerda: { x: 0.055, y: 0.09, w: 0.37, h: 0.82 },
  canto: { x: 0.47, y: 0.555, w: 0.47, h: 0.33 },
  // só na cena pronta (entrega 4): ninguém na moldura, a cena toma o quadro
  cheia: { x: 0, y: 0, w: 1, h: 1 },
};
const OPCOES_DE_ARRANJO = [{ valor: "", rotulo: "Livre (arraste na prévia)" }, { valor: "direita", rotulo: "Deitado: você à direita" },
  { valor: "esquerda", rotulo: "Deitado: você à esquerda" }, { valor: "canto", rotulo: "Vertical: você no canto de baixo" }];
const misturar = (j: Janela, q: number): Janela => ({ x: j.x * q, y: j.y * q, w: 1 + (j.w - 1) * q, h: 1 + (j.h - 1) * q });
const entre = (x: number, a: number, b: number) => Math.max(a, Math.min(b, Number.isFinite(x) ? x : a));
/** Janela da moldura a partir do centro (x, y) e do tamanho (largura, altura), sem sair do quadro. */
function janelaDosParametros(p: ParametrosDeEfeito): Janela {
  // arranjo pronto (21/11, estilo aula): a pessoa num cartão alto à direita/esquerda (vídeo deitado) ou no canto de
  // baixo (vertical); o quadro da explicação fica no resto. Sem arranjo, valem x, y, largura e altura.
  const pronto = ARRANJOS[String(p.arranjo ?? "")];
  if (pronto) return pronto;
  const w = entre(p.largura ?? 0.5, 0.2, 1), h = entre(p.altura ?? 0.5, 0.2, 1);
  return { x: entre((p.x ?? 0.5) - w / 2, 0, 1 - w), y: entre((p.y ?? 0.5) - h / 2, 0, 1 - h), w, h };
}
const CAMPOS_DA_JANELA: Campo[] = [
  { chave: "x", rotulo: "Vídeo: horizontal (ou arraste na prévia)", tipo: "fracao" }, { chave: "y", rotulo: "Vídeo: vertical", tipo: "fracao" },
  { chave: "largura", rotulo: "Vídeo: largura", tipo: "fracao", min: 0.25, max: 1 }, { chave: "altura", rotulo: "Vídeo: altura", tipo: "fracao", min: 0.2, max: 1 },
  { chave: "foco", rotulo: "Enquadrar o rosto (sobe / desce)", tipo: "fracao" },
];
const OPCOES_DE_FUNDO = [{ valor: "dnos-escuro", rotulo: "Escuro" }, { valor: "dnos-claro", rotulo: "Claro" }, { valor: "escuro", rotulo: "Azul-marinho" }, { valor: "claro", rotulo: "Claro" }, { valor: "azul", rotulo: "Azul" }, { valor: "preto", rotulo: "Preto" }];
/** Tema do fundo das molduras. Os do dn.os (21/11) seguem o Luxury Intelligence do app (src/index.css): fundo e texto
    do modo, uma luz azul ambiente, órbita fina no escuro, moldura de 1,5 px na borda azul do DS com halo, e cartões
    na superfície do modo (o quadro de explicação usa `suave`, `cartao` e `bordaCartao`). */
interface TemaDaMoldura {
  texto: string; borda: string; paradas: [string, string]; radial: boolean;
  dnos?: boolean; suave?: string; cartao?: string; bordaCartao?: string; sombraCartao?: string;
  luz?: { cor: string; cx: number; cy: number; r: number }; orbita?: string; anel?: number; halo?: string; sombra?: string;
}
const TEMAS: Record<string, TemaDaMoldura> = {
  "dnos-escuro": { dnos: true, texto: "#FAFAFA", suave: "#A5AEC0", paradas: ["#132238", "#0D1B2A"], radial: true,
    cartao: "rgba(16,26,46,.72)", bordaCartao: "rgba(143,163,199,.16)", sombraCartao: "inset 0 1px 0 rgba(255,255,255,.05)",
    luz: { cor: "rgba(31,137,202,.24)", cx: 0.92, cy: 0.02, r: 0.62 }, orbita: "rgba(31,137,202,.42)",
    borda: "rgba(31,137,202,.55)", anel: 1.5, halo: "0 0 70px rgba(31,137,202,.22)", sombra: "0 40px 90px rgba(0,0,0,.55)" },
  // claro em branco puro (21/11, pedido do Rodrigo: o dn.os não usa mais off-white); os cartões se separam pela borda
  "dnos-claro": { dnos: true, texto: "#161B27", suave: "#606876", paradas: ["#FFFFFF", "#FFFFFF"], radial: false,
    cartao: "#FFFFFF", bordaCartao: "#D6D9E1", sombraCartao: "0 18px 44px rgba(22,27,39,.06)",
    luz: { cor: "rgba(31,137,202,.10)", cx: 0.05, cy: 0.0, r: 0.7 },
    borda: "rgba(31,137,202,.35)", anel: 1.5, halo: "0 0 50px rgba(31,137,202,.12)", sombra: "0 30px 70px rgba(22,27,39,.16)" },
  escuro: { texto: "#FFFFFF", borda: "rgba(255,255,255,.75)", paradas: ["#1A2F4A", "#0D1B2A"], radial: true },
  claro: { texto: "#111111", borda: "rgba(255,255,255,1)", paradas: ["#F8FAFC", "#E2E8F0"], radial: false },
  azul: { texto: "#FFFFFF", borda: "rgba(255,255,255,.8)", paradas: ["#1F89CA", "#104565"], radial: false },
  // cartão sobre preto (06/10, referências da Vinci): sem borda, só o recorte arredondado
  preto: { texto: "#FFFFFF", borda: "rgba(0,0,0,0)", paradas: ["#000000", "#000000"], radial: false },
};
/** Demonstração + você: o cartão onde a pessoa pôs (centro x, y; largura, altura) e você no resto da tela.
 *  Cartão na metade de cima = você embaixo; na de baixo = você em cima. Você fica com pelo menos 30% da altura. */
function arranjoDaDemo(p: ParametrosDeEfeito): { cartao: Janela; voce: Janela; emCima: boolean } {
  const w = entre(Number(p.largura ?? 0.88), 0.3, 1), h = entre(Number(p.altura ?? 0.31), 0.12, 0.62), folga = 0.04;
  const cx = entre(Number(p.x ?? 0.5), w / 2, 1 - w / 2), cy = Number(p.y ?? 0.2), emCima = !(cy > 0.5);
  let y = entre(cy - h / 2, 0.02, 0.98 - h);
  y = emCima ? Math.min(y, 1 - 0.3 - folga - h) : Math.max(y, 0.3 + folga);
  const cartao = { x: cx - w / 2, y, w, h };
  const voce = emCima ? { x: 0, y: y + h + folga, w: 1, h: 1 - (y + h + folga) } : { x: 0, y: 0, w: 1, h: y - folga };
  return { cartao, voce, emCima };
}
/** Tela dividida: onde fica você, a outra metade, de onde ela entra e onde está a linha do meio no progresso q. */
function metades(lado = "baixo"): { voce: Janela; outra: Janela; vem: [number, number]; corte: (q: number) => number } {
  switch (lado) {
    case "cima": return { voce: { x: 0, y: 0, w: 1, h: 0.5 }, outra: { x: 0, y: 0.5, w: 1, h: 0.5 }, vem: [0, 1], corte: (q) => 1 - 0.5 * q };
    case "esquerda": return { voce: { x: 0, y: 0, w: 0.5, h: 1 }, outra: { x: 0.5, y: 0, w: 0.5, h: 1 }, vem: [1, 0], corte: (q) => 1 - 0.5 * q };
    case "direita": return { voce: { x: 0.5, y: 0, w: 0.5, h: 1 }, outra: { x: 0, y: 0, w: 0.5, h: 1 }, vem: [-1, 0], corte: (q) => 0.5 * q };
    default: return { voce: { x: 0, y: 0.5, w: 1, h: 0.5 }, outra: { x: 0, y: 0, w: 1, h: 0.5 }, vem: [0, -1], corte: (q) => 0.5 * q };
  }
}
let gradientes = 0;
type Conteudo = (area: HTMLElement, fs: (px: number) => number, tema: (typeof TEMAS)[string], dur: number) => (q: number, tl: number) => string;
/**
 * Fundo da moldura: cobre o quadro inteiro MENOS a janela do vídeo (furo com cantos redondos),
 * com borda e sombra em volta do furo. O conteúdo (título, quadro de passos) vai na maior área
 * livre fora da janela final, então nunca cobre o vídeo, onde quer que ele seja posto.
 */
function montarMoldura(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, conteudo: Conteudo, _ctx?: Contexto): Desenho {
  const W = raiz.clientWidth || 1080, H = raiz.clientHeight || 1920;
  const alvo = janelaDosParametros(p), tema = TEMAS[p.fundo ?? ""] ?? TEMAS.escuro;
  const s = svg(raiz, W, H);
  const id = `dnos-fundo-${++gradientes}`;
  const doc = raiz.ownerDocument;
  const g = doc.createElementNS(SVG, tema.radial ? "radialGradient" : "linearGradient");
  g.setAttribute("id", id);
  if (tema.radial) { g.setAttribute("cx", "0.7"); g.setAttribute("cy", "0.2"); g.setAttribute("r", "0.95"); }
  else { g.setAttribute("x1", "0"); g.setAttribute("y1", "0"); g.setAttribute("x2", "0.4"); g.setAttribute("y2", "1"); }
  tema.paradas.forEach((cor, i) => { const st = doc.createElementNS(SVG, "stop"); st.setAttribute("offset", String(i)); st.setAttribute("stop-color", cor); g.appendChild(st); });
  const defs = doc.createElementNS(SVG, "defs"); defs.appendChild(g); s.appendChild(defs);
  const fundo = doc.createElementNS(SVG, "path");
  fundo.setAttribute("fill", `url(#${id})`); fundo.setAttribute("fill-rule", "evenodd"); s.appendChild(fundo);
  // tema do dn.os: luz ambiente e órbita só no fundo (recortadas pelo mesmo furo da janela, nunca por cima de você)
  let recorte: SVGPathElement | null = null;
  if (tema.luz) {
    const cl = doc.createElementNS(SVG, "clipPath"); cl.setAttribute("id", `${id}-furo`);
    recorte = doc.createElementNS(SVG, "path") as SVGPathElement; recorte.setAttribute("clip-rule", "evenodd"); cl.appendChild(recorte); defs.appendChild(cl);
    const rg = doc.createElementNS(SVG, "radialGradient"); rg.setAttribute("id", `${id}-luz`);
    rg.setAttribute("gradientUnits", "userSpaceOnUse"); rg.setAttribute("cx", f3(tema.luz.cx * W)); rg.setAttribute("cy", f3(tema.luz.cy * H)); rg.setAttribute("r", f3(tema.luz.r * Math.max(W, H)));
    [[0, tema.luz.cor], [1, "rgba(31,137,202,0)"]].forEach(([o, c]) => { const st = doc.createElementNS(SVG, "stop"); st.setAttribute("offset", String(o)); st.setAttribute("stop-color", String(c)); rg.appendChild(st); });
    defs.appendChild(rg);
    const gr = doc.createElementNS(SVG, "g"); gr.setAttribute("clip-path", `url(#${id}-furo)`); s.appendChild(gr);
    const luz = doc.createElementNS(SVG, "rect"); luz.setAttribute("width", String(W)); luz.setAttribute("height", String(H)); luz.setAttribute("fill", `url(#${id}-luz)`); gr.appendChild(luz);
    if (tema.orbita) for (const [rr, op] of [[0.34, 1], [0.47, 0.5]] as const) {
      const c = doc.createElementNS(SVG, "circle"); c.setAttribute("cx", f3(W * 0.97)); c.setAttribute("cy", f3(H * 0.02)); c.setAttribute("r", f3(Math.max(W, H) * rr));
      c.setAttribute("fill", "none"); c.setAttribute("stroke", tema.orbita); c.setAttribute("stroke-opacity", String(op)); c.setAttribute("stroke-width", f3(1.5 * e)); gr.appendChild(c);
    }
  }
  const borda = el(raiz, "div", "position:absolute;box-sizing:border-box");
  // maior área livre fora da janela final (prefere as largas: texto precisa de largura)
  const livres: Janela[] = [
    { x: 0, y: 0, w: 1, h: alvo.y }, { x: 0, y: alvo.y + alvo.h, w: 1, h: 1 - alvo.y - alvo.h },
    { x: 0, y: 0, w: alvo.x, h: 1 }, { x: alvo.x + alvo.w, y: 0, w: 1 - alvo.x - alvo.w, h: 1 },
  ];
  // a área onde o texto cabe maior (a escala do texto é limitada pela largura e pela altura livres)
  const m = 0.06 * W;
  const escalaEm = (j: Janela) => Math.min(1, Math.max(1, j.w * W - 2 * m) / (0.84 * W), Math.max(1, j.h * H - 2 * m) / (0.32 * H));
  const livre = livres.reduce((a, b) => (escalaEm(b) > escalaEm(a) + 0.001 ? b : a));
  const aw = Math.max(1, livre.w * W - 2 * m), ah = Math.max(1, livre.h * H - 2 * m);
  const area = el(raiz, "div", `position:absolute;left:${livre.x * W + m}px;top:${livre.y * H + m}px;width:${aw}px;height:${ah}px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;overflow:hidden`);
  const k = Math.min(1, aw / (0.84 * W), ah / (0.32 * H));
  const fs = (px: number) => px * e * Math.max(0.45, k);
  // frase de apoio (21/11, moldura + quadro): no espaço ao lado da janela, se ele não for o do quadro ("Um passo |
  // de cada vez"; a 2ª parte na cor). Sem esse espaço (vídeo deitado), o quadro põe a frase no fim dele.
  const apoioTxt = String(p.apoio ?? "").trim();
  let apoio: HTMLElement | null = null;
  if (apoioTxt) {
    const lado: Janela = { x: 0, y: alvo.y, w: alvo.x, h: alvo.h };
    const cruza = Math.max(0, Math.min(lado.x + lado.w, livre.x + livre.w) - Math.max(lado.x, livre.x)) * Math.max(0, Math.min(lado.y + lado.h, livre.y + livre.h) - Math.max(lado.y, livre.y));
    if (lado.w >= 0.3 && cruza < 0.1 * lado.w * lado.h) {
      apoio = el(raiz, "div", `position:absolute;left:${f3(m)}px;top:${f3(lado.y * H)}px;width:${f3(lado.w * W - 2 * m)}px;height:${f3(lado.h * H)}px;display:flex;flex-direction:column;justify-content:flex-end;opacity:0`);
      montarFraseDeApoio(apoio, apoioTxt, fs, tema, p.cor ?? AZUL, e);
      area.dataset.apoioFora = "1";
    }
  }
  let desenho: ReturnType<Conteudo> | null = null;
  return (tl, dur) => {
    desenho ??= conteudo(area, fs, tema, dur);
    const q = progressoDaJanela(tl, dur, emendaDe(p)), j = misturar(alvo, q);
    const x = j.x * W, y = j.y * H, w = j.w * W, h = j.h * H, r = Math.min(q * 48 * e, w / 2, h / 2);
    const furo = `M0 0H${W}V${H}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
    fundo.setAttribute("d", furo);
    recorte?.setAttribute("d", furo);
    const sombra = tema.anel ? `0 0 0 ${f3(tema.anel * e)}px ${tema.borda},${tema.halo},${tema.sombra}` : `0 0 0 ${5 * e}px ${tema.borda},0 ${30 * e}px ${80 * e}px rgba(0,0,0,.45)`;
    borda.style.cssText = `position:absolute;box-sizing:border-box;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${r}px;opacity:${f3(lim(q * 2))};box-shadow:${sombra}`;
    let ap = "";
    if (apoio) {
      const em = emendaDe(p), ka = sai((tl - (inicioDoQuadro(p) + 0.8)) / 0.5), fim = 1 - lim((tl - (dur - (em.fim ? 0.3 : 0.65))) / 0.3);
      apoio.style.opacity = f3(Math.min(ka, fim)); apoio.style.filter = ka < 1 ? `blur(${f3((1 - ka) * 12 * e)}px)` : "none";
      apoio.style.transform = `translateY(${f3((1 - ka) * 24 * e)}px)`; ap = f3(Math.min(ka, fim));
    }
    return `${f3(q)}${ap}${desenho(q, tl)}`;
  };
}

/** A cena pronta sozinha no quadro, sem moldura (entrega 4): em vídeo sem gravação não há quem pôr nela, e ela ficava
    vazia. No vídeo em pé a borda da cena se desfaz no fundo, em vez de virar uma faixa. */
function montarTelaCheia(raiz: HTMLElement, p: ParametrosDeEfeito, conteudo: (area: HTMLElement, dur: number) => (q: number, tl: number) => string): Desenho {
  const W = raiz.clientWidth || 1080, H = raiz.clientHeight || 1920, tema = TEMAS[p.fundo ?? ""] ?? TEMAS.escuro;
  const alto = Math.min(H, W * 9 / 16), emPe = alto < H * 0.9; // em pé, o fundo é o escuro das próprias cenas
  const degrade = `${tema.radial ? "radial-gradient(circle at 70% 20%" : "linear-gradient(160deg"},${tema.paradas.join(",")})`;
  const fundo = el(raiz, "div", `position:absolute;inset:0;opacity:0;background:${emPe && (p.fundo ?? "dnos-escuro") === "dnos-escuro" ? "#0C0C0D" : degrade}`);
  const borda = emPe ? "-webkit-mask-image:linear-gradient(transparent,#000 12%,#000 88%,transparent);mask-image:linear-gradient(transparent,#000 12%,#000 88%,transparent);" : "";
  const area = el(raiz, "div", `position:absolute;left:0;top:${(H - alto) / 2}px;width:${W}px;height:${alto}px;${borda}`);
  let desenho: ((q: number, tl: number) => string) | null = null;
  return (tl, dur) => {
    // ninguém vai para a moldura aqui: a cena não espera por isso (ENTRA_EM)
    desenho ??= conteudo(area, dur + ENTRA_EM);
    const q = progressoDaJanela(tl, dur, emendaDe(p));
    fundo.style.opacity = f3(lim(q * 2));
    return `${f3(q)}${desenho(q, tl + ENTRA_EM)}`;
  };
}

/** Frase de apoio do quadro: duas linhas curtas ("Um passo | de cada vez"), a 2ª na cor, com um fio embaixo. */
function montarFraseDeApoio(pai: HTMLElement, texto: string, fs: (px: number) => number, tema: TemaDaMoldura, cor: string, e: number) {
  const [a, b] = texto.split("|").map((x) => x.trim());
  const tam = fs(tema.dnos ? 74 : 80);
  const caixa = el(pai, "div", `font:700 ${f3(tam)}px/1.05 ${SORA};letter-spacing:-.02em;color:${tema.texto};white-space:nowrap`);
  el(caixa, "div", "", a);
  if (b) el(caixa, "div", `color:${cor}`, b);
  // cada linha inteira: no espaço estreito a letra diminui em vez de quebrar
  const larg = pai.clientWidth || 0;
  if (larg && caixa.scrollWidth > larg) caixa.style.fontSize = `${f3(tam * (larg / caixa.scrollWidth) * 0.98)}px`;
  el(pai, "div", `margin-top:${fs(26)}px;width:${fs(150)}px;height:${f3(Math.max(2, 3 * e))}px;border-radius:9px;background:linear-gradient(90deg,${cor},${cor}00)`);
}

/** O conteúdo da "Metáfora em 3D": título opcional em cima e o objeto no resto do espaço livre. */
function montarMetafora3D(area: HTMLElement, p: ParametrosDeEfeito, e: number, fs: (px: number) => number, tema: TemaDaMoldura, dur: number): (q: number, tl: number) => string {
  if (!tresPronto()) void carregarTres(); // editor: o three.js só carrega quando aparece uma metáfora
  const em = emendaDe(p), cor = p.cor ?? AZUL, t0 = inicioDoQuadro(p);
  const objeto = String(p.objeto ?? "carro"), pecas = pecasDaMetafora(objeto, String(p.pecas ?? ""));
  const marcas = marcasDoQuadro(p, pecas.length, dur).map((m) => Math.max(m, t0 + 1.0)); // o objeto precisa montar antes
  const W = area.clientWidth || 800, H = area.clientHeight || 800;
  area.style.justifyContent = "flex-start";
  const topo = (p.rotulo || p.titulo || p.destaque) ? el(area, "div", `flex:none;width:100%`) : null;
  if (topo && p.rotulo) el(topo, "div", `font:700 ${fs(34)}px/1 ${MONO};letter-spacing:.16em;text-transform:uppercase;color:${cor};margin-bottom:${fs(14)}px`, p.rotulo);
  if (topo && (p.titulo || p.destaque)) { const t = el(topo, "div", `font:700 ${fs(110)}px/1.04 ${SORA};letter-spacing:-.025em;white-space:nowrap`);
    if (p.titulo) el(t, "div", `color:${tema.texto}`, p.titulo); if (p.destaque) el(t, "div", `color:${cor}`, p.destaque);
    if (t.scrollWidth > W) t.style.fontSize = `${f3(fs(110) * W / t.scrollWidth * 0.98)}px`; }
  const resto = Math.max(H * 0.45, H - (topo ? topo.offsetHeight + fs(20) : 0));
  const palco = el(area, "div", `flex:none;width:${f3(W)}px;height:${f3(resto)}px;display:flex`);
  const desenho = montarMetafora(palco, { objeto, pecas, marcas, cor, claro: tema.texto !== "#FAFAFA" && tema.texto !== "#FFFFFF", fs, texto: tema.texto, suave: tema.suave ?? tema.texto, mono: MONO, sora: SORA });
  return (q, tl) => {
    const fim = em.fim ? 1 - lim((tl - (dur - 0.3)) / 0.3) : 1 - lim((tl - (dur - 0.65)) / 0.3);
    const vis = Math.min(fim, em.inicio ? 1 : lim((q - 0.35) / 0.45));
    if (topo) { const k = sai((tl - t0) / 0.5); topo.style.opacity = f3(Math.min(k, vis)); topo.style.filter = k < 1 ? `blur(${f3((1 - k) * 14 * e)}px)` : "none"; }
    return `${f3(vis)}${desenho(tl, dur, vis)}`;
  };
}

/** Item do quadro de explicação: "lampada: Ideia" = ícone + texto; sem ícone conhecido, o texto inteiro. */
export function itemDoQuadro(x: string): { icone?: string; texto: string; descricao?: string } {
  const r = itemComIcone(x);
  // "Planejamento — Organizar a semana": a descrição curta vai embaixo, menor (21/11)
  const [texto, ...resto] = r.texto.split(/\s+[—–]\s+/);
  const descricao = resto.join(" — ").trim();
  return { ...r, texto: texto.trim(), ...(descricao ? { descricao } : {}) };
}
function itemComIcone(x: string): { icone?: string; texto: string } {
  const m = /^\s*([a-zà-ú]+)\s*:\s*(.+)$/i.exec(x);
  const chave = m?.[1].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // ícones vivos (21/11) primeiro: eles contam a ideia; os 6 antigos valem pelo mesmo nome
  const vivo = m && chave ? iconeVivo(chave) : null;
  return m && vivo ? { icone: vivo, texto: m[2].trim() } : { texto: x.trim() };
}

/** Começo do conteúdo do quadro: logo depois da pessoa encolher (ou já, se ela já estava na moldura). */
const inicioDoQuadro = (p: ParametrosDeEfeito) => (emendaDe(p).inicio ? 0.05 : 0.45);
/** Quando cada item do quadro entra (s desde o início do efeito): o da fala, se a linha do tempo achou; senão,
    espalhados pelo tempo do efeito. Os sons de cada item usam a mesma conta (sons.ts). */
export function marcasDoQuadro(p: ParametrosDeEfeito, n: number, dur: number): number[] {
  const t0 = inicioDoQuadro(p);
  // item dito tarde demais (ou não dito) ainda entra antes do fim do quadro: o último até 0,9 s antes do fim, os
  // anteriores 0,25 s antes do seguinte
  if (Array.isArray((p as Record<string, unknown>).tempos)) {
    const m = temposDaLista(p, n).map((x) => Math.max(t0 + 0.3, x));
    for (let i = n - 1; i >= 0; i--) m[i] = Math.max(t0 + 0.3, Math.min(m[i], i === n - 1 ? dur - 0.9 : m[i + 1] - 0.25));
    return m;
  }
  const passo = Math.max(0.35, Math.min(1.2, (dur - 1.6) / Math.max(1, n)));
  return Array.from({ length: n }, (_, i) => t0 + 0.45 + i * passo);
}

/**
 * Quadro de explicação da moldura (21/11, estilo aula). Título em duas linhas (a 2ª na cor) e os itens, que entram
 * com desfoque quando a fala diz cada um (parametros.tempos, da linha do tempo). Com "destacar", o item da vez fica
 * aceso e os anteriores apagam; o último dito fica cheio na cor, com ✓. "passos" liga os itens por uma linha que se
 * desenha até o próximo. Com emenda, o conteúdo troca com a pessoa parada na moldura.
 */
function montarQuadroDeExplicacao(area: HTMLElement, p: ParametrosDeEfeito, e: number, fs: (px: number) => number, tema: (typeof TEMAS)[string], dur: number): (q: number, tl: number) => string {
  const em = emendaDe(p), cor = p.cor ?? AZUL, destacar = p.destacar === undefined || sim(p.destacar);
  const itens = (p.itens ?? []).slice(0, 5).map((x) => itemDoQuadro(String(x)));
  const n = itens.length;
  const t0 = inicioDoQuadro(p), marcas = marcasDoQuadro(p, n, dur);
  const W = area.clientWidth || 800, H = area.clientHeight || 600;
  // dn.os, lista: os itens soltos ficam mais perto (o cartão do item da vez já dá o respiro); folga embaixo para a
  // borda e a sombra do último cartão não serem cortadas pela área
  const juntos = !!tema.dnos && p.tipo !== "passos";
  const box = el(area, "div", `flex:none;display:flex;flex-direction:column;gap:${fs(juntos ? 26 : 54)}px;width:100%;padding-bottom:${fs(juntos ? 12 : 0)}px;box-sizing:border-box`);
  const temTitulo = !!(p.titulo || p.destaque);
  const dnos = !!tema.dnos;
  // dn.os: rótulo pequeno em mono acima do título, e o título como o app escreve (sem caixa alta, peso 700)
  const rotulo = dnos && p.rotulo ? el(box, "div", `font:700 ${fs(40)}px/1 ${MONO};letter-spacing:.16em;text-transform:uppercase;color:${cor};margin-bottom:${fs(-26)}px`, p.rotulo) : null;
  const tbox = temTitulo ? el(box, "div", dnos ? `font:700 ${fs(140)}px/1.04 ${SORA};letter-spacing:-.025em` : `font:800 ${fs(118)}px/1.0 ${SORA};text-transform:uppercase;letter-spacing:-.015em`) : null;
  // cada linha do título fica inteira (o quadro todo diminui para caber, abaixo)
  if (tbox && p.titulo) el(tbox, "div", `color:${tema.texto};white-space:nowrap`, p.titulo);
  if (tbox && p.destaque) el(tbox, "div", `color:${cor};white-space:nowrap`, p.destaque);
  const doc = area.ownerDocument;
  const marcador = (pai: HTMLElement, i: number, d: number) => {
    const m = el(pai, "div", `flex:none;position:relative;width:${d}px;height:${d}px;border-radius:${dnos ? "28%" : "50%"};box-sizing:border-box;display:grid;place-items:center;font:${dnos ? `700 ${f3(d * 0.4)}px ${MONO}` : `800 ${f3(d * 0.46)}px ${SORA}`}`);
    const it = itens[i];
    // o ícone conta a ideia (icones-vivos.ts): anima quando o item entra
    const vivo = it.icone ? montarIconeVivo(m, it.icone, d * 0.66, { cor, largura: 7 }) : null;
    const numero = it.icone ? null : el(m, "span", "", String(i + 1));
    const visto = el(m, "div", `position:absolute;right:${f3(-d * 0.06)}px;bottom:${f3(-d * 0.06)}px;width:${f3(d * 0.38)}px;height:${f3(d * 0.38)}px;border-radius:50%;background:#fff;color:${cor};display:grid;place-items:center;font:900 ${f3(d * 0.24)}px ${SORA};box-shadow:0 ${f3(d * 0.04)}px ${f3(d * 0.1)}px rgba(0,0,0,.18);opacity:0`, "✓");
    return { m, vivo, visto, numero };
  };
  // aceso = cheio na cor; apagado/comum = branco com a cor na borda (fundo claro) ou vazado (escuro)
  // invertido = branco com a cor dentro (o marcador do último item da lista, sobre a pílula cheia)
  // tinto (dn.os, lista, 21/11): o marcador do item da vez fica tingido na cor, sem preencher — mais sutil
  const pintar = (mk: ReturnType<typeof marcador>, estado: "cheio" | "comum" | "invertido" | "tinto") => {
    if (estado === "tinto" || (dnos && !passos && estado === "comum")) {
      const tinto = estado === "tinto";
      mk.m.style.background = tinto ? `color-mix(in srgb, ${cor} 18%, transparent)` : "transparent";
      mk.m.style.border = `${f3(Math.max(1, 1.2 * e))}px solid ${tinto ? `color-mix(in srgb, ${cor} 50%, transparent)` : tema.bordaCartao}`;
      mk.m.style.color = tinto ? cor : tema.suave ?? tema.texto;
      mk.m.style.boxShadow = "none";
      mk.vivo?.pintar(tinto ? cor : tema.suave ?? cor);
      return;
    }
    const cheio = estado === "cheio";
    mk.m.style.background = cheio ? cor : estado === "invertido" ? "#FFFFFF" : dnos ? tema.cartao! : tema.texto === "#111111" ? "#FFFFFF" : "rgba(255,255,255,.06)";
    mk.m.style.border = estado === "comum" ? (dnos ? `${f3(Math.max(1.5, 1.5 * e))}px solid ${tema.bordaCartao}` : `${f3(Math.max(2, 4 * e))}px solid ${cor}`) : "none";
    mk.m.style.color = cheio ? "#FFFFFF" : cor;
    mk.m.style.boxShadow = cheio ? `0 0 ${f3(36 * e)}px ${cor}66` : dnos && estado === "comum" ? tema.sombraCartao ?? "none" : "none";
    mk.vivo?.pintar(cheio ? "#FFFFFF" : cor);
  };
  const passos = p.tipo === "passos";
  const apoioDentro = String(p.apoio ?? "").trim() && area.dataset.apoioFora !== "1" ? String(p.apoio).trim() : "";
  // lado a lado (ícone → linha → ícone) sempre que cabe; um embaixo do outro só no quadro estreito
  const deitado = passos && W >= H * 0.8 && W / Math.max(1, n) >= fs(230);
  const linhas: HTMLElement[] = [];
  const partes = itens.map((it, i) => {
    if (!passos) {
      const l = el(box, "div", `display:flex;align-items:center;gap:${fs(dnos ? 30 : 34)}px;padding:${fs(dnos ? 22 : 18)}px ${fs(34)}px ${fs(dnos ? 22 : 18)}px ${fs(dnos ? 22 : 18)}px;border-radius:${dnos ? fs(26) : fs(999)}px;font:${dnos ? 600 : 700} ${fs(dnos ? 66 : 72)}px/1.15 ${SORA};color:${tema.texto};opacity:0;will-change:filter;box-sizing:border-box`
        + (dnos ? `;background:transparent;border:${f3(Math.max(1, 1.2 * e))}px solid transparent` : ""));
      const mk = marcador(l, i, fs(dnos ? (it.icone ? 124 : 92) : 112));
      const tx = el(l, "div", "");
      el(tx, "div", "", it.texto);
      // nº do item no canto do cartão quando o marcador é um ícone (o número não aparece nele)
      if (dnos && it.icone) { l.style.position = "relative"; el(l, "div", `position:absolute;top:${fs(16)}px;right:${fs(22)}px;font:700 ${fs(26)}px/1 ${MONO};letter-spacing:.08em;color:${tema.suave ?? tema.texto};opacity:.7`, String(i + 1).padStart(2, "0")); }
      if (it.descricao) el(tx, "div", `font:400 ${fs(dnos ? 42 : 46)}px/1.25 ${SORA};color:${tema.suave ?? tema.texto};margin-top:${fs(6)}px`, it.descricao);
      return { l, mk, tx };
    }
    return null;
  });
  // passos: posições calculadas (lado a lado no quadro largo, um embaixo do outro no estreito)
  const nos: { l: HTMLElement; mk: ReturnType<typeof marcador>; tx: HTMLElement }[] = [];
  if (passos && n) {
    const fluxo = el(box, "div", "position:relative;width:100%");
    if (deitado) {
      // dn.os: quadradinhos menores e mais ar entre os passos (21/11, pedido do Rodrigo: os nomes encostavam)
      const slot = W / n, d = dnos ? Math.min(fs(150), slot * 0.44) : Math.min(fs(190), slot * 0.62), alt = d + fs(34) + fs(60) * 1.2 * 2;
      fluxo.style.height = `${f3(alt)}px`;
      itens.forEach((it, i) => {
        const cx = slot * (i + 0.5);
        if (i) { const a = slot * (i - 0.5) + d / 2 + fs(14), b = cx - d / 2 - fs(14);
          const grossura = dnos ? Math.max(2, 3 * e) : fs(8);
          const trilho = el(fluxo, "div", `position:absolute;left:${f3(a)}px;top:${f3(d / 2 - grossura / 2)}px;width:${f3(Math.max(0, b - a))}px;height:${f3(grossura)}px;border-radius:${f3(grossura)}px;background:${dnos ? tema.bordaCartao : `${tema.texto}1f`};overflow:hidden;opacity:0`);
          linhas.push(el(trilho, "div", `position:absolute;inset:0;background:${dnos ? `linear-gradient(90deg,${cor}55,${cor})` : cor};transform-origin:0 50%;transform:scaleX(0)`)); }
        const l = el(fluxo, "div", `position:absolute;left:${f3(cx - slot * (dnos ? 0.42 : 0.47))}px;top:0;width:${f3(slot * (dnos ? 0.84 : 0.94))}px;display:flex;flex-direction:column;align-items:center;gap:${fs(34)}px;opacity:0`);
        const mk = marcador(l, i, d);
        const tx = el(l, "div", `width:100%;font:700 ${fs(60)}px/1.2 ${SORA};color:${tema.texto};text-align:center`, it.texto);
        nos.push({ l, mk, tx });
      });
    } else {
      const slot = Math.min(fs(210), (H - (tbox ? fs(300) : 0)) / n), d = Math.min(fs(130), slot * 0.66);
      fluxo.style.height = `${f3(slot * n)}px`;
      itens.forEach((it, i) => {
        const cy = slot * (i + 0.5);
        if (i) { const a = slot * (i - 0.5) + d / 2 + fs(8), b = cy - d / 2 - fs(8);
          const grossura = dnos ? Math.max(2, 3 * e) : fs(8);
          const trilho = el(fluxo, "div", `position:absolute;left:${f3(d / 2 - grossura / 2)}px;top:${f3(a)}px;height:${f3(Math.max(0, b - a))}px;width:${f3(grossura)}px;border-radius:${f3(grossura)}px;background:${dnos ? tema.bordaCartao : `${tema.texto}1f`};overflow:hidden;opacity:0`);
          linhas.push(el(trilho, "div", `position:absolute;inset:0;background:${dnos ? `linear-gradient(180deg,${cor}55,${cor})` : cor};transform-origin:50% 0;transform:scaleY(0)`)); }
        const l = el(fluxo, "div", `position:absolute;left:0;top:${f3(cy - d / 2)}px;right:0;height:${f3(d)}px;display:flex;align-items:center;gap:${fs(30)}px;opacity:0`);
        const mk = marcador(l, i, d);
        const tx = el(l, "div", `font:700 ${fs(66)}px/1.15 ${SORA};color:${tema.texto}`, it.texto);
        nos.push({ l, mk, tx });
      });
    }
  }
  const apoioEl = apoioDentro ? (() => { const c = el(box, "div", "opacity:0"); montarFraseDeApoio(c, apoioDentro, (px) => fs(px * 0.8), tema, cor, e); return c; })() : null;
  const tit = tbox;
  box.style.transformOrigin = "0 50%";
  let medido = false;
  return (q, tl) => {
    // na 1ª vez, com tudo no lugar: se o quadro passa do espaço livre (título comprido, muitos itens), diminui inteiro
    if (!medido) {
      medido = true;
      // 1º cada texto cabe na sua largura (título comprido, nome de passo comprido), sem mexer no resto; depois,
      // se ainda passa da altura, o quadro inteiro diminui
      const caberNaLargura = (t: HTMLElement, largura: number) => {
        const w = t.scrollWidth;
        if (w > largura) t.style.fontSize = `${f3(parseFloat(getComputedStyle(t).fontSize) * (largura / w) * 0.98)}px`;
      };
      if (tit) caberNaLargura(tit, W * 0.98);
      // nome de passo quebra entre palavras; só uma palavra maior que o espaço faz a letra diminuir
      if (deitado) nos.forEach(({ tx }) => caberNaLargura(tx, tx.clientWidth));
      const s = Math.min(1, (W * 0.98) / Math.max(1, box.scrollWidth), (H * 0.98) / Math.max(1, box.offsetHeight));
      if (s < 1) box.style.transform = `scale(${f3(s)})`;
    }
    // o conteúdo some no fim antes de a pessoa voltar à tela cheia (com emenda, só ele: a pessoa fica na moldura)
    const fim = em.fim ? 1 - lim((tl - (dur - 0.3)) / 0.3) : 1 - lim((tl - (dur - 0.65)) / 0.3);
    box.style.opacity = f3(Math.min(fim, em.inicio ? 1 : lim((q - 0.35) / 0.45)));
    let ass = `${f3(q)}${f3(fim)}`;
    if (rotulo) { const k = sai((tl - t0) / 0.5); rotulo.style.opacity = f3(k); rotulo.style.filter = `blur(${f3((1 - k) * 10 * e)}px)`; ass += f3(k); }
    if (apoioEl) { const k = sai((tl - (t0 + 0.8)) / 0.5); apoioEl.style.opacity = f3(k); apoioEl.style.filter = k < 1 ? `blur(${f3((1 - k) * 10 * e)}px)` : "none"; ass += f3(k); }
    if (tit) { const k = sai((tl - t0) / 0.5); tit.style.opacity = f3(k); tit.style.filter = `blur(${f3((1 - k) * 16 * e)}px)`; tit.style.transform = `translateY(${f3((1 - k) * 34 * e)}px)`; ass += f3(k); }
    // o item da vez: o último que já entrou
    let atual = -1;
    for (let i = 0; i < n; i++) if (tl >= marcas[i] - 0.15) atual = i;
    const ultimoDito = destacar && n >= 2 && atual === n - 1;
    const lista = passos ? nos : partes.filter(Boolean) as { l: HTMLElement; mk: ReturnType<typeof marcador>; tx: HTMLElement }[];
    lista.forEach(({ l, mk, tx }, i) => {
      const k = sai((tl - (marcas[i] - 0.15)) / 0.45);
      // apaga quando o próximo entra
      const apaga = destacar && i < n - 1 ? sai((tl - (marcas[i + 1] - 0.15)) / 0.3) : 0;
      l.style.opacity = f3(k * (1 - (passos ? 0.45 : dnos ? 0.55 : 0.66) * apaga));
      l.style.filter = k < 1 ? `blur(${f3((1 - k) * 14 * e)}px)` : "none";
      l.style.transform = passos ? `scale(${f3(0.82 + 0.18 * mola((tl - (marcas[i] - 0.15)) / 0.55))})` : `translateY(${f3((1 - k) * 30 * e)}px)`;
      const fecho = ultimoDito && i === n - 1;
      const cheio = ultimoDito ? fecho : !destacar || i === atual;
      // lista: o último dito vira uma pílula cheia na cor, com o marcador branco e ✓ no lugar do número
      // dn.os, lista: o destaque é o próprio cartão (borda azul, tom azul leve e brilho), com o marcador azul e ✓ no
      // último; fora do dn.os, o último vira a pílula cheia com o marcador branco
      pintar(mk, !passos && dnos ? (cheio ? "tinto" : "comum") : fecho && !passos ? "invertido" : cheio ? "cheio" : "comum");
      const desenho = mk.vivo ? mk.vivo.desenhar(tl - (marcas[i] - 0.1)) : "";
      const v = fecho ? sai((tl - (marcas[i] + 0.25)) / 0.25) : 0;
      mk.visto.style.opacity = f3(passos ? v : 0);
      if (mk.numero) mk.numero.textContent = fecho && !passos && v > 0.5 ? "✓" : String(i + 1);
      if (!passos && dnos) {
        // só o item da vez ganha cartão: superfície do modo e borda fina levemente tingida; os outros ficam soltos
        l.style.background = cheio ? tema.cartao! : "transparent";
        l.style.borderColor = cheio ? `color-mix(in srgb, ${cor} 32%, ${tema.bordaCartao})` : "transparent";
        l.style.boxShadow = cheio ? tema.sombraCartao! : "none";
      } else if (!passos) { l.style.background = fecho ? cor : "transparent"; tx.style.color = fecho ? "#FFFFFF" : tema.texto; }
      ass += `${f3(k)}${f3(apaga)}${cheio ? 1 : 0}${fecho ? 1 : 0}${f3(v)}${desenho}`;
    });
    linhas.forEach((ln, j) => {
      // o trilho aparece com o item de antes; a linha se desenha até o próximo, que entra em seguida
      const i = j + 1, k = sai((tl - (marcas[i] - 0.55)) / 0.4), antes = sai((tl - (marcas[j] - 0.15)) / 0.45);
      ln.style.transform = deitado ? `scaleX(${f3(k)})` : `scaleY(${f3(k)})`;
      (ln.parentElement as HTMLElement).style.opacity = f3(antes);
      ass += `${f3(k)}${f3(antes)}`;
    });
    return ass;
  };
}

/**
 * Convite com play (21/11, referência das aulas de motion): um cartão com a "aula" (miniatura com o botão de play
 * pulsando e a barra andando), o rótulo ("AULA GRATUITA"), o título, e embaixo o botão "Saiba mais"; um cursor entra,
 * vai até o botão e clica. Visual do dn.os (escuro ou claro). Para o convite final de aula, lista, material.
 */
function montarConviteAula(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, ctx: Contexto): Desenho {
  const W = raiz.clientWidth || 1080 * e, H = raiz.clientHeight || 1920 * e, deitado = W > H;
  const tema = TEMAS[p.fundo ?? ""]?.dnos ? TEMAS[p.fundo!] : TEMAS["dnos-escuro"], cor = p.cor ?? AZUL, claro = tema.texto !== "#FAFAFA";
  const larg = deitado ? 0.42 * W : Math.min(0.84 * W, 0.5 * H), u = larg / 900;   // u: medidas pensadas para um cartão de 900 px. Quadrado e 4:5: o botão saía por baixo (24/12, #2801)
  // sem lugar escolhido: deitado, no alto à direita (a pessoa costuma estar no meio); em pé, da metade para baixo,
  // longe do rosto (que fica no terço de cima). Com o rosto conhecido, DESVIA_DO_ROSTO ainda tira de cima dele.
  const px = p.x ?? (deitado ? 0.72 : 0.5), py = p.y ?? (deitado ? 0.08 : 0.5);
  const bloco = el(raiz, "div", `position:absolute;left:${f3(px * W - larg / 2)}px;top:${f3(py * H)}px;width:${f3(larg)}px;display:flex;flex-direction:column;align-items:center;gap:${f3(34 * u)}px`);
  const cartao = el(bloco, "div", `width:100%;box-sizing:border-box;padding:${f3(26 * u)}px;border-radius:${f3(34 * u)}px;background:${claro ? "#FFFFFF" : "rgba(16,26,46,.9)"};border:${f3(Math.max(1.5, 2 * u))}px solid ${claro ? tema.bordaCartao : "rgba(143,163,199,.18)"};box-shadow:${claro ? "0 24px 60px rgba(22,27,39,.14)" : "0 30px 80px rgba(0,0,0,.5)"};opacity:0`);
  const topo = el(cartao, "div", `display:flex;align-items:center;justify-content:space-between;margin-bottom:${f3(20 * u)}px`);
  const rot = String(p.rotulo ?? "").trim();
  if (rot && rot !== "-") el(topo, "div", `font:700 ${f3(24 * u)}px/1 ${MONO};letter-spacing:.14em;text-transform:uppercase;color:${cor};background:${cor}1f;border:${f3(1.5 * u)}px solid ${cor}55;padding:${f3(10 * u)}px ${f3(16 * u)}px;border-radius:${f3(10 * u)}px`, rot);
  const tela = el(cartao, "div", `position:relative;width:100%;aspect-ratio:16/9;border-radius:${f3(22 * u)}px;overflow:hidden;background:radial-gradient(80% 90% at 75% 10%, ${cor}66, transparent 70%), ${claro ? "#132238" : "#0D1B2A"}`);
  const mid = p.midia ? ctx.midias?.[p.midia] : undefined;
  // miniatura: a imagem escolhida ou, sem ela, um quadro do próprio vídeo (o motor tira em quadro_url), como capa de aula
  const capa = mid?.url && mid.tipo === "imagem" ? mid.url : p.quadro_url;
  if (capa) { const im = el(tela, "img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%"); im.src = capa; }
  el(tela, "div", "position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(0,0,0,.55))");
  const play = el(tela, "div", `position:absolute;left:50%;top:50%;width:${f3(120 * u)}px;height:${f3(120 * u)}px;margin:${f3(-60 * u)}px 0 0 ${f3(-60 * u)}px;border-radius:50%;background:#FFFFFF;display:grid;place-items:center;box-shadow:0 0 0 ${f3(14 * u)}px rgba(255,255,255,.18)`);
  el(play, "div", `width:0;height:0;margin-left:${f3(8 * u)}px;border-style:solid;border-width:${f3(22 * u)}px 0 ${f3(22 * u)}px ${f3(36 * u)}px;border-color:transparent transparent transparent ${cor}`);
  const trilho = el(tela, "div", `position:absolute;left:${f3(22 * u)}px;right:${f3(22 * u)}px;bottom:${f3(18 * u)}px;height:${f3(6 * u)}px;border-radius:9px;background:rgba(255,255,255,.25);overflow:hidden`);
  const barra = el(trilho, "div", `height:100%;width:0;background:${cor}`);
  const tit = String(p.titulo ?? "").trim(), sub = String(p.subtitulo ?? "").trim();
  if (tit) el(cartao, "div", `margin-top:${f3(22 * u)}px;font:700 ${f3(52 * u)}px/1.1 ${SORA};letter-spacing:-.02em;color:${tema.texto}`, tit);
  if (sub) el(cartao, "div", `margin-top:${f3(8 * u)}px;font:400 ${f3(32 * u)}px/1.3 ${SORA};color:${tema.suave ?? tema.texto}`, sub);
  const txtBotao = String(p.botao ?? "").trim();
  const botao = txtBotao && txtBotao !== "-" ? el(bloco, "div", `position:relative;display:flex;align-items:center;gap:${f3(14 * u)}px;padding:${f3(22 * u)}px ${f3(44 * u)}px;border-radius:999px;background:${cor};color:#FFFFFF;font:700 ${f3(38 * u)}px/1 ${SORA};box-shadow:0 0 ${f3(40 * u)}px ${cor}66;opacity:0`, `${txtBotao}  →`) : null;
  const onda = botao ? el(botao, "div", `position:absolute;left:50%;top:50%;width:${f3(60 * u)}px;height:${f3(60 * u)}px;margin:${f3(-30 * u)}px 0 0 ${f3(-30 * u)}px;border-radius:50%;border:${f3(3 * u)}px solid #FFFFFF;opacity:0`) : null;
  const usaCursor = !!botao && (p.cursor === undefined || sim(p.cursor));
  const cursor = usaCursor ? el(raiz, "div", "position:absolute;left:0;top:0;opacity:0") : null;
  if (cursor) cursor.innerHTML = `<svg width="${f3(54 * u)}" height="${f3(54 * u)}" viewBox="0 0 24 24"><path d="M4 2 L20 13 L12.5 14.2 L16.6 22 L13.6 23.4 L9.6 15.6 L4 20 Z" fill="#FFFFFF" stroke="#132238" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
  return (tl, dur) => {
    const sa = 1 - lim((tl - (dur - 0.35)) / 0.35);
    const kc = sai(tl / 0.55);
    cartao.style.opacity = f3(Math.min(kc, sa)); cartao.style.filter = kc < 1 ? `blur(${f3((1 - kc) * 14 * e)}px)` : "none";
    cartao.style.transform = `translateY(${f3((1 - kc) * -30 * e)}px)`;
    const pulso = 1 + 0.06 * Math.max(0, Math.sin(tl * Math.PI * 1.6));
    play.style.transform = `scale(${f3(pulso)})`;
    barra.style.width = `${f3(Math.min(100, Math.max(0, tl - 0.4) / Math.max(1, dur - 0.4) * 100))}%`;
    let ass = `${f3(kc)}${f3(sa)}${f3(pulso)}${barra.style.width}`;
    if (botao) {
      const tb = Math.min(0.9, dur * 0.25), kb = tl >= tb ? mola((tl - tb) / 0.5) : 0;
      const clique = dur * 0.7, apertado = tl > clique && tl < clique + 0.18 ? 0.93 : 1;
      botao.style.opacity = f3(Math.min(lim((tl - tb) / 0.2), sa)); botao.style.transform = `scale(${f3(kb * apertado)})`;
      const ko = lim((tl - clique) / 0.5);
      if (onda) { onda.style.opacity = f3(ko > 0 && ko < 1 ? 1 - ko : 0); onda.style.transform = `scale(${f3(1 + ko * 3)})`; }
      ass += `${f3(kb)}${apertado}${f3(ko)}`;
      if (cursor) {
        const rb = botao.getBoundingClientRect(), rr = raiz.getBoundingClientRect(), esc = rr.width ? rr.width / W : 1;
        const bx = (rb.left - rr.left) / esc + rb.width / esc * 0.62, by = (rb.top - rr.top) / esc + rb.height / esc * 0.55;
        const ini = clique - 1.1, km = sai((tl - ini) / 0.95);
        const x0 = Math.min(W * 0.92, bx + 0.3 * W), y0 = Math.min(H * 0.95, by + 0.18 * H);
        cursor.style.left = `${f3(x0 + (bx - x0) * km)}px`; cursor.style.top = `${f3(y0 + (by - y0) * km)}px`;
        cursor.style.opacity = f3(Math.min(lim((tl - ini) / 0.25), sa));
        cursor.style.transform = `scale(${apertado < 1 ? 0.88 : 1})`;
        ass += f3(km);
      }
    }
    return ass;
  };
}

// ---------- as receitas
/** Holofote e apagão (15/10). O escuro é um degradê com um furo de luz no rosto (sem rosto conhecido: no meio,
    um pouco acima); atrás da pessoa, escuro inteiro (a pessoa recortada fica por cima, acesa). A palavra entra no
    espaço livre: acima da cabeça se couber, senão embaixo do queixo. */
function montarLuz(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, modo: "holofote" | "apagao"): Desenho {
  const atras = sim(p.atras_da_pessoa);
  const forca = entre(Number(p.forca ?? (modo === "apagao" ? 0.93 : 0.78)), 0.3, 1);
  const r = p.rosto;
  const cx = r ? r.x + r.w / 2 : 0.5, cy = r ? r.y + r.h * 0.75 : 0.42;          // centro da luz: rosto e um pouco de ombro
  // luz do tamanho do rosto e um pouco de ombro; fora dela, escuro de verdade (holofote) ou quase preto (apagão,
  // em que até o rosto fica na penumbra)
  const rx = r ? Math.max(0.16, r.w * (modo === "apagao" ? 0.75 : 0.95)) : 0.3, ry = r ? Math.max(0.12, r.h * (modo === "apagao" ? 1.1 : 1.35)) : 0.22;
  const escuro = `rgba(0,0,0,${f3(forca)})`, miolo = modo === "apagao" ? `rgba(0,0,0,${f3(forca * 0.45)})` : "rgba(0,0,0,0)";
  const fundo = atras ? escuro
    : `radial-gradient(ellipse ${f3(rx * 100)}% ${f3(ry * 100)}% at ${f3(cx * 100)}% ${f3(cy * 100)}%, ${miolo} 0%, ${miolo} 40%, ${escuro} 100%)`;
  const sala = el(raiz, "div", `position:absolute;inset:0;background:${fundo};opacity:0`);
  const titulo = String(p.titulo ?? "").trim();
  let palavra: HTMLDivElement | null = null;
  if (titulo && titulo !== "-") {
    // acima da cabeça se houver espaço (área segura começa em ~11,5%), senão embaixo do queixo
    const topoCabeca = r ? r.y - r.h * 0.3 : 0.2, queixo = r ? r.y + r.h * 1.08 : 0.62;
    const y = topoCabeca - 0.12 >= 0.13 ? topoCabeca - 0.07 : Math.min(0.7, queixo + 0.08);
    palavra = el(raiz, "div", `position:absolute;left:50%;top:${f3(y * 100)}%;transform:translate(-50%,-50%);white-space:nowrap;font:900 ${f3(170 * e)}px/0.9 ${PESADA};`
      + `text-transform:uppercase;letter-spacing:-.02em;color:${p.cor ?? "#fff"};text-shadow:0 0 ${f3(40 * e)}px rgba(255,255,255,.35);opacity:0`, titulo);
    // palavra mais larga que a tela encolhe
    const largura = raiz.clientWidth || 1080 * e;
    if (palavra.scrollWidth > largura * 0.9) palavra.style.fontSize = `${f3((170 * e * largura * 0.9) / palavra.scrollWidth)}px`;
  }
  return (tl, dur) => {
    let a: number;
    if (modo === "apagao") {
      // corta seco (com uma piscada de um quadro) e volta seco
      a = tl < 0.04 ? 0.55 : tl < dur - 0.08 ? 1 : tl < dur - 0.04 ? 0.5 : 0;
    } else a = Math.min(sai(tl / 0.35), 1 - lim((tl - (dur - 0.35)) / 0.35));
    sala.style.opacity = f3(a);
    let pa = 0;
    if (palavra) {
      pa = modo === "apagao" ? (tl >= 0.08 && tl < dur - 0.08 ? 1 : 0) : Math.min(sai((tl - 0.25) / 0.3), 1 - lim((tl - (dur - 0.3)) / 0.3));
      const k = modo === "apagao" ? 1 + 0.06 * (1 - sai((tl - 0.08) / 0.25)) : 0.92 + 0.08 * sai((tl - 0.25) / 0.4);
      palavra.style.opacity = f3(pa);
      palavra.style.transform = `translate(-50%,-50%) scale(${f3(k)})`;
      return `${f3(a)}${f3(pa)}${f3(k)}`;
    }
    return `${f3(a)}${f3(pa)}`;
  };
}

/** Na página do motor (window.__dnosMotor) o quadro parado existe; no editor, um aviso diz que ele entra no final. */
const noEditor = () => typeof window !== "undefined" && !(window as unknown as { __dnosMotor?: boolean }).__dnosMotor;
function avisoDoEditor(raiz: HTMLElement, e: number, texto: string) {
  if (!noEditor()) return;
  el(raiz, "div", `position:absolute;left:50%;top:${f3(13 * 1)}%;transform:translateX(-50%);background:rgba(0,0,0,.6);color:#fff;font:600 ${f3(26 * e)}px ${SORA};padding:${f3(8 * e)}px ${f3(18 * e)}px;border-radius:999px;white-space:nowrap`, texto);
}
function quadroParado(raiz: HTMLElement, url: string | undefined) {
  if (!url) return null;
  const im = el(raiz, "img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:50% 40%");
  im.src = url;
  return im;
}

function montarCongelar(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const im = quadroParado(raiz, p.quadro_url);
  const clarao = el(raiz, "div", "position:absolute;inset:0;background:#fff;opacity:0");
  if (!im) avisoDoEditor(raiz, e, "a imagem congela no vídeo final");
  const r = p.rosto, cor = p.cor ?? AZUL;
  const cx = r ? r.x + r.w / 2 : 0.5, cy = r ? r.y + r.h / 2 : 0.4;
  const textos = String(p.rotulos ?? "").split(/\||\n/).map((x) => x.trim()).filter(Boolean).slice(0, 3);
  const W = raiz.clientWidth || 1080 * e, H = raiz.clientHeight || 1920 * e;
  const svg = raiz.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("style", "position:absolute;inset:0;width:100%;height:100%;overflow:visible");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  raiz.appendChild(svg);
  // onde cabem os rótulos: dos lados do rosto, se sobra pelo menos 34% da largura; senão embaixo do queixo
  const livreEsq = r ? cx - r.w * 0.55 : 0.5, livreDir = r ? 1 - (cx + r.w * 0.55) : 0.5;
  const lados: ("esq" | "dir" | "baixo")[] = livreEsq >= 0.34 && livreDir >= 0.34 ? ["dir", "esq", "dir"] : livreDir >= 0.34 ? ["dir", "dir", "dir"] : livreEsq >= 0.34 ? ["esq", "esq", "esq"] : ["baixo", "baixo", "baixo"];
  const queixo = r ? r.y + r.h * 1.08 : 0.6;
  const itens = textos.map((t, i) => {
    const lado = lados[i];
    const y = lado === "baixo" ? Math.min(0.74, queixo + 0.05 + 0.075 * i) : r ? Math.min(0.72, r.y + r.h * (0.15 + 0.4 * i)) : 0.55 + 0.08 * i;
    const pos = lado === "baixo" ? `left:50%;margin-left:${f3((i % 2 ? 0.08 : -0.08) * W)}px;transform:translate(-50%,-50%)`
      : lado === "dir" ? `left:${f3((cx + (r ? r.w * 0.55 : 0.05)) * 100)}%;transform:translateY(-50%)` : `right:${f3((1 - cx + (r ? r.w * 0.55 : 0.05)) * 100)}%;transform:translateY(-50%)`;
    const caixa = el(raiz, "div", `position:absolute;top:${f3(y * 100)}%;${pos};background:#fff;color:#0A0A0A;font:700 ${f3(38 * e)}px/1.15 ${SORA};`
      + `padding:${f3(14 * e)}px ${f3(24 * e)}px;border-radius:${f3(16 * e)}px;box-sizing:border-box;white-space:${lado === "baixo" ? "nowrap" : "normal"};`
      // do lado do rosto, o rótulo cabe no que sobra até a borda (margem de 4%)
      + `max-width:${f3((lado === "baixo" ? 0.8 : Math.max(0.2, (lado === "dir" ? livreDir : livreEsq) - 0.05)) * W)}px;`
      + `box-shadow:0 ${f3(10 * e)}px ${f3(30 * e)}px rgba(0,0,0,.35);opacity:0`, t);
    const linha = raiz.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "line");
    linha.setAttribute("stroke", cor); linha.setAttribute("stroke-width", String(5 * e)); linha.setAttribute("stroke-linecap", "round");
    svg.appendChild(linha);
    const ponto = raiz.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "circle");
    ponto.setAttribute("r", String(9 * e)); ponto.setAttribute("fill", cor);
    svg.appendChild(ponto);
    return { caixa, linha, ponto, lado, y };
  });
  return (tl, dur) => {
    const sa = lim((tl - (dur - 0.3)) / 0.3);
    if (im) { im.style.transform = `scale(${f3(1 + 0.04 * lim(tl / dur))})`; im.style.opacity = f3(1 - sa); }
    clarao.style.opacity = f3(0.55 * (1 - lim(tl / 0.12)));
    let ass = "";
    for (const [i, it] of itens.entries()) {
      const a = Math.min(sai((tl - 0.2 - i * 0.3) / 0.3), 1 - sa);
      it.caixa.style.opacity = f3(a);
      it.caixa.style.marginTop = `${f3((1 - a) * 20 * e)}px`; // sobe enquanto aparece
      // a linha sai da borda da caixa e chega no rosto
      const b = it.caixa.getBoundingClientRect(), R = raiz.getBoundingClientRect();
      const kx = W / (R.width || W), ky = H / (R.height || H);
      const baixo = it.lado === "baixo";
      const x1 = ((baixo ? b.left + b.width / 2 : it.lado === "dir" ? b.left : b.right) - R.left) * kx, y1 = ((baixo ? b.top : b.top + b.height / 2) - R.top) * ky;
      // a linha chega no queixo (rótulo embaixo) ou na bochecha do lado do rótulo
      const x2 = (baixo ? cx + (i % 2 ? 0.05 : -0.05) : cx + (it.lado === "dir" ? 1 : -1) * (r ? r.w * 0.3 : 0.05)) * W, y2 = (baixo ? queixo - 0.01 : r ? r.y + r.h * 0.55 : cy) * H;
      const k = lim((tl - 0.2 - i * 0.3) / 0.35);
      it.linha.setAttribute("x1", f3(x1)); it.linha.setAttribute("y1", f3(y1));
      it.linha.setAttribute("x2", f3(x1 + (x2 - x1) * k)); it.linha.setAttribute("y2", f3(y1 + (y2 - y1) * k));
      it.linha.setAttribute("opacity", f3(1 - sa)); it.ponto.setAttribute("cx", f3(x2)); it.ponto.setAttribute("cy", f3(y2)); it.ponto.setAttribute("opacity", f3(k >= 1 ? 1 - sa : 0));
      ass += `${f3(a)}${f3(k)}`;
    }
    return `${ass}${f3(sa)}${f3(lim(tl / dur))}`;
  };
}

function montarAntesDepois(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const im = quadroParado(raiz, p.quadro_url);
  if (!im) avisoDoEditor(raiz, e, "o quadro bruto entra no vídeo final");
  const barra = el(raiz, "div", `position:absolute;top:0;bottom:0;width:${f3(6 * e)}px;margin-left:-${f3(3 * e)}px;background:#fff;box-shadow:0 0 ${f3(24 * e)}px rgba(255,255,255,.8)`);
  const rot = (texto: string, lado: "esquerda" | "direita") => el(raiz, "div", `position:absolute;top:15%;${lado === "esquerda" ? "left" : "right"}:5%;background:${lado === "esquerda" ? AZUL : "rgba(0,0,0,.65)"};`
    + `color:#fff;font:800 ${f3(34 * e)}px ${SORA};letter-spacing:.06em;padding:${f3(10 * e)}px ${f3(22 * e)}px;border-radius:999px`, texto);
  const depois = rot(String(p.depois || "DEPOIS"), "esquerda"), antes = rot(String(p.antes || "ANTES"), "direita");
  return (tl, dur) => {
    // a linha atravessa em 80% do tempo: à esquerda dela o editado (o vídeo), à direita o bruto (o quadro parado)
    const x = sai(tl / (dur * 0.8)), sa = lim((tl - (dur - 0.25)) / 0.25);
    if (im) { im.style.clipPath = `inset(0 0 0 ${f3(x * 100)}%)`; im.style.opacity = f3(1 - sa); }
    barra.style.left = `${f3(x * 100)}%`; barra.style.opacity = f3(x > 0.995 ? 0 : 1 - sa);
    antes.style.opacity = f3(Math.min(1 - lim((x - 0.6) / 0.2), 1 - sa));
    depois.style.opacity = f3(Math.min(lim((x - 0.25) / 0.2), 1 - sa));
    return `${f3(x)}${f3(sa)}`;
  };
}

/** Lista "a | b | c" dos campos de texto. */
const listaDe = (v: unknown, max: number) => String(v ?? "").split("|").map((x) => x.trim()).filter(Boolean).slice(0, max);

function montarParedeDePalavras(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const W = raiz.clientWidth || 1080 * e, H = raiz.clientHeight || 1920 * e;
  const palavras = listaDe(p.palavras, 6).map((x) => x.toUpperCase());
  if (!palavras.length) palavras.push("TODO");
  if (p.fundo !== "nenhum") el(raiz, "div", "position:absolute;inset:0;background:rgba(8,8,10,.72)");
  const N = 7, T = H / N * 1.02, cor = p.cor ?? "#F2EDE4";
  const linhas = Array.from({ length: N }, (_, i) => el(raiz, "div", `position:absolute;left:0;top:${f3(i * (H / N) - T * 0.08)}px;white-space:nowrap;`
    + `font:400 ${f3(T)}px/1 ${ANTON};letter-spacing:-.01em;` + (i % 2 ? `color:transparent;-webkit-text-stroke:${f3(2.6 * e)}px ${cor};opacity:.8` : `color:${cor};opacity:.95`)));
  // quando cada palavra é dita (a linha do tempo põe em tempos); sem fala: dividido pelo tempo do efeito
  const marcas = temposDaLista(p, palavras.length);
  let atual = -1, desde = 0;
  return (tl, dur) => {
    let k = 0;
    const temFala = Array.isArray((p as Record<string, unknown>).tempos);
    for (let i = 0; i < palavras.length; i++) if (tl >= (temFala ? marcas[i] - 0.05 : (dur * i) / palavras.length)) k = i;
    if (k !== atual) {
      atual = k; desde = tl;
      linhas.forEach((l) => { l.textContent = `${palavras[k]} `.repeat(Math.ceil((W * 3) / (T * Math.max(2, palavras[k].length) * 0.5))); });
    }
    const a = Math.min(sai(tl / 0.25), 1 - lim((tl - (dur - 0.3)) / 0.3)), soco = 1 + 0.06 * (1 - sai((tl - desde) / 0.18));
    linhas.forEach((l, i) => {
      const dir = i % 2 ? 1 : -1, x = -W * 0.6 + dir * tl * W * 0.16;
      l.style.transform = `translateX(${f3(x)}px) scale(${f3(soco)})`;
      l.style.opacity = f3(a * (i % 2 ? 0.8 : 0.95));
    });
    return `${atual}${f3(a)}${f3(tl)}`;
  };
}

const FUNDOS_DA_TELA: Record<string, string> = { claro: "#F8FAFC", escuro: "#0E0E12", azul: AZUL };
function montarTelaDeFundo(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, ctx: Contexto): Desenho {
  const fundo = el(raiz, "div", `position:absolute;inset:0;background:${FUNDOS_DA_TELA[p.fundo ?? "claro"] ?? FUNDOS_DA_TELA.claro};opacity:0`);
  const url = p.midia ? ctx.midias?.[p.midia]?.url : undefined;
  const cartao = el(raiz, "div", `position:absolute;left:50%;top:${f3((p.y ?? 0.3) * 100)}%;width:${f3((p.largura ?? 0.9) * 100)}%;transform:translate(-50%,-50%);`
    + `border-radius:${f3(28 * e)}px;overflow:hidden;background:#fff;line-height:0;box-shadow:0 ${f3(40 * e)}px ${f3(90 * e)}px rgba(0,0,0,.28),0 0 0 ${f3(2 * e)}px rgba(0,0,0,.06)`);
  if (url) { const im = el(cartao, "img", "display:block;width:100%;height:auto"); im.src = url; }
  else el(cartao, "div", `display:grid;place-items:center;aspect-ratio:4/3;font:700 ${f3(44 * e)}px ${SORA};color:#888;line-height:1.2`, "Escolha a tela do app");
  return (tl, dur) => {
    const a = Math.min(sai(tl / 0.35), 1 - lim((tl - (dur - 0.35)) / 0.35));
    fundo.style.opacity = f3(a);
    const q = sai((tl - 0.1) / 0.45);
    cartao.style.opacity = f3(Math.min(q, 1 - lim((tl - (dur - 0.3)) / 0.3)));
    cartao.style.transform = `translate(-50%,-50%) translateY(${f3((1 - q) * 60 * e)}px) scale(${f3(0.92 + 0.08 * q)})`;
    return `${f3(a)}${f3(q)}`;
  };
}

function montarParedeDeCapas(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, ctx: Contexto): Desenho {
  const ids = listaDe(p.capas, 9), numeros = listaDe(p.numeros, 9);
  const urls = ids.map((id) => ctx.midias?.[id]?.url).filter((u): u is string => !!u);
  const parede = el(raiz, "div", "position:absolute;inset:-2%;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:0.6%;background:#0A0A0A;transform-origin:50% 45%");
  // ordem de chegada espalhada (não linha por linha)
  const ordem = [4, 0, 8, 2, 6, 1, 7, 3, 5];
  const blocos = Array.from({ length: 9 }, (_, i) => {
    const b = el(parede, "div", "position:relative;overflow:hidden;background:#1c1c22;opacity:0");
    const u = urls.length ? urls[i % urls.length] : undefined;
    if (u) { const im = el(b, "img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover"); im.src = u; }
    else if (i === 4) el(b, "div", `position:absolute;inset:0;display:grid;place-items:center;font:700 ${f3(30 * e)}px ${SORA};color:#777;text-align:center`, "Escolha as capas");
    const n = numeros.length ? numeros[i % numeros.length] : "";
    if (n) {
      el(b, "div", "position:absolute;left:0;right:0;bottom:0;height:30%;background:linear-gradient(transparent,rgba(0,0,0,.65))");
      el(b, "div", `position:absolute;left:6%;bottom:5%;color:#fff;font:700 ${f3(26 * e)}px ${SORA};text-shadow:0 1px 4px rgba(0,0,0,.6)`, `▷ ${n}`);
    }
    return b;
  });
  return (tl, dur) => {
    const sa = lim((tl - (dur - 0.35)) / 0.35);
    blocos.forEach((b, i) => {
      const q = sai((tl - 0.05 - ordem.indexOf(i) * 0.07) / 0.3);
      b.style.opacity = f3(Math.min(q, 1 - sa)); b.style.transform = `scale(${f3(0.86 + 0.14 * q)})`;
    });
    parede.style.transform = `scale(${f3(1 + 0.04 * lim(tl / dur))})`;
    return `${f3(lim(tl / dur))}${f3(sa)}`;
  };
}

function montarComentarioResposta(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, ctx: Contexto): Desenho {
  const texto = String(p.comentario || "ROCK").trim(), botao = String(p.botao ?? "Abrir link").trim();
  const caixa = el(raiz, "div", `position:absolute;left:${f3((p.x ?? 0.07) * 100)}%;top:${f3((p.y ?? 0.66) * 100)}%;display:flex;flex-direction:column;gap:${f3(18 * e)}px;font-family:${SORA}`);
  const avatar = (pai: HTMLElement, url?: string) => {
    const a = el(pai, "div", `flex:none;width:${f3(64 * e)}px;height:${f3(64 * e)}px;border-radius:50%;background:#C9CCD3 center/cover;border:${f3(3 * e)}px solid #fff;box-shadow:0 ${f3(4 * e)}px ${f3(12 * e)}px rgba(0,0,0,.25)`);
    if (url) a.style.backgroundImage = `url("${url}")`;
    return a;
  };
  const l1 = el(caixa, "div", `display:flex;align-items:center;gap:${f3(14 * e)}px;opacity:0`);
  avatar(l1);
  const balao = el(l1, "div", `position:relative;background:#fff;border-radius:${f3(26 * e)}px;padding:${f3(12 * e)}px ${f3(26 * e)}px;display:flex;align-items:baseline;gap:${f3(12 * e)}px;box-shadow:0 ${f3(8 * e)}px ${f3(24 * e)}px rgba(0,0,0,.25)`);
  el(balao, "span", `font:500 ${f3(24 * e)}px ${SORA};color:#9A9AA2`, "você");
  const digitado = el(balao, "span", `font:800 ${f3(46 * e)}px ${SORA};color:#0A0A0A;min-width:${f3(20 * e)}px`, "");
  const coracao = el(balao, "span", `position:absolute;right:${f3(-14 * e)}px;top:${f3(-14 * e)}px;width:${f3(36 * e)}px;height:${f3(36 * e)}px;border-radius:50%;background:#fff;display:grid;place-items:center;color:#FF3B6B;font-size:${f3(22 * e)}px;transform:scale(0);box-shadow:0 ${f3(2 * e)}px ${f3(8 * e)}px rgba(0,0,0,.25)`, "♥");
  const l2 = el(caixa, "div", `display:flex;align-items:center;gap:${f3(14 * e)}px;margin-left:${f3(40 * e)}px;opacity:0`);
  avatar(l2, p.foto ? ctx.midias?.[p.foto]?.url : undefined);
  const pilula = el(l2, "div", `display:flex;align-items:center;gap:${f3(16 * e)}px;background:rgba(14,14,18,.88);border-radius:999px;padding:${f3(12 * e)}px ${f3(14 * e)}px ${f3(12 * e)}px ${f3(26 * e)}px;color:#fff;font:600 ${f3(30 * e)}px ${SORA}`);
  el(pilula, "span", "", String(p.resposta || "Te mandei o link"));
  if (botao && botao !== "-") el(pilula, "span", `background:${p.cor ?? AMARELO};color:#0A0A0A;border-radius:999px;padding:${f3(8 * e)}px ${f3(20 * e)}px;font:700 ${f3(26 * e)}px ${SORA}`, `🔗 ${botao}`);
  const fimDigitar = 0.3 + texto.length * 0.07;
  return (tl, dur) => {
    const sa = lim((tl - (dur - 0.3)) / 0.3);
    const a1 = Math.min(sai(tl / 0.25), 1 - sa);
    l1.style.opacity = f3(a1); l1.style.transform = `translateY(${f3((1 - sai(tl / 0.25)) * 20 * e)}px)`;
    const n = Math.max(0, Math.min(texto.length, Math.floor((tl - 0.3) / 0.07) + 1));
    digitado.textContent = tl < 0.3 ? "" : texto.slice(0, n);
    const c = sai((tl - fimDigitar - 0.05) / 0.2);
    coracao.style.transform = `scale(${f3(c > 0 ? 0.6 + 0.4 * c + 0.25 * Math.sin(Math.PI * c) : 0)})`;
    const a2 = Math.min(sai((tl - fimDigitar - 0.4) / 0.3), 1 - sa);
    l2.style.opacity = f3(a2); l2.style.transform = `translateY(${f3((1 - a2) * 24 * e)}px)`;
    return `${n}${f3(a1)}${f3(c)}${f3(a2)}`;
  };
}

/** Recurso da linha Pro (15/10, pedido do Rodrigo: o selo "✦ Pro" no lugar de "Novo", sem prazo): o editor mostra o
    selo e o filtro "✦ Pro". proDesde guarda quando o recurso chegou. */
export function ehPro(r: Pick<Receita, "proDesde"> | undefined): boolean {
  return !!r?.proDesde;
}

// ---------- passo 2 (16/10): números rolando, gráfico que cresce, pilha de cartões, plaquinhas

/** Texto do número do odômetro (pt-BR, uma casa se não for inteiro). */
const textoDoOdometro = (p: ParametrosDeEfeito) => { const alvo = Math.max(0, Number(p.valor ?? 0)), casas = Number.isInteger(alvo) ? 0 : 1; return alvo.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }); };
/** Segundo (desde o início do efeito) em que cada dígito do odômetro para — o desenho e o som (passo 4) usam a mesma conta. */
export function paradasDoOdometro(p: ParametrosDeEfeito): number[] {
  const n = [...textoDoOdometro(p)].filter((c) => /\d/.test(c)).length;
  return Array.from({ length: n }, (_, i) => 0.2 + 1.1 + i * 0.12);
}
/** Segundo em que cada barra do gráfico começa a subir (sobe em 0,7 s). */
export function subidasDasBarras(n: number): number[] {
  const passo = Math.min(0.25, 1.2 / Math.max(1, n));
  return Array.from({ length: n }, (_, k) => 0.35 + k * passo);
}

/** Números rolando: cada dígito gira como um contador mecânico e para no lugar, da esquerda para a direita (os da
    direita giram mais voltas). Pontos e vírgulas ficam parados. */
function montarOdometro(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const texto = textoDoOdometro(p), paradas = paradasDoOdometro(p);
  const box = el(raiz, "div", "position:absolute;left:0;right:0;top:24%;text-align:center;opacity:0");
  const linha = el(box, "div", `display:inline-flex;align-items:flex-start;font:400 ${f3(280 * e)}px/1.1 ${ANTON};color:#fff;text-shadow:0 ${f3(20 * e)}px ${f3(90 * e)}px rgba(0,0,0,.6)`);
  if (p.prefixo) el(linha, "span", "", p.prefixo);
  const digitos = [...texto].filter((c) => /\d/.test(c)).length;
  const colunas: { a: HTMLElement; b: HTMLElement; passos: number; para: number }[] = [];
  let i = 0;
  for (const c of texto) {
    if (!/\d/.test(c)) { el(linha, "span", "", c); continue; }
    // só dois dígitos por coluna, o de agora e o próximo (parado, o próximo some: uma faixa de 0 a 9 alta atrapalhava
    // a medida do desvio do rosto, que soma tudo o que está dentro do efeito)
    const janela = el(linha, "span", "display:inline-block;position:relative;height:1.1em;overflow:hidden");
    const a = el(janela, "span", "display:block;height:1.1em", c);
    const b = el(janela, "span", "position:absolute;left:0;top:0;height:1.1em;display:none");
    // os dígitos andam dentro da janela (cortados por ela): quem conta no tamanho do efeito é a janela, não eles
    a.setAttribute("data-fora-da-medida", ""); b.setAttribute("data-fora-da-medida", "");
    // voltas: o último dígito gira mais; todos param em 1,1 s, um depois do outro (0,12 s)
    colunas.push({ a, b, passos: 10 * (1 + digitos - 1 - i) + Number(c), para: paradas[i] - 0.2 });
    i++;
  }
  if (p.sufixo) el(linha, "span", "", p.sufixo);
  if (p.rotulo) el(box, "div", `font:700 ${f3(58 * e)}px ${MONO};color:${p.cor ?? AMARELO};letter-spacing:.12em;padding:0 6%`, p.rotulo);
  return (tl, dur) => {
    const op = Math.min(lim(tl / 0.2), 1 - lim((tl - (dur - 0.4)) / 0.4));
    box.style.opacity = f3(op);
    let ass = f3(op);
    for (const c of colunas) {
      const pos = c.passos * sai((tl - 0.2) / c.para);
      const d = Math.floor(pos) % 10, frac = pos - Math.floor(pos);
      c.a.textContent = String(d); c.a.style.transform = `translateY(${f3(-frac * 1.1)}em)`;
      c.b.textContent = String((d + 1) % 10); c.b.style.display = frac > 0.001 ? "block" : "none"; c.b.style.transform = `translateY(${f3((1 - frac) * 1.1)}em)`;
      ass += f3(pos % 10);
    }
    return ass;
  };
}

/** "Jan 12 | Fev 18" → [["Jan", 12], ["Fev", 18]] (o último número de cada item é o valor). */
function barrasDe(v: unknown): { rotulo: string; valor: number }[] {
  return listaDe(v, 7).map((x) => {
    const m = x.match(/(-?\d+(?:[.,]\d+)?)\s*$/);
    return { rotulo: (m ? x.slice(0, m.index) : x).trim(), valor: m ? Number(m[1].replace(",", ".")) : 0 };
  });
}
/** Gráfico que cresce: barras sobem uma depois da outra (a última na cor de destaque) ou uma linha se desenha
    subindo até o último ponto. Num cartão escuro, para ler em cima de qualquer vídeo. */
function montarGrafico(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const dados = barrasDe(p.barras);
  const cor = p.cor ?? AZUL, max = Math.max(1, ...dados.map((d) => d.valor));
  if (raiz.clientHeight) e = Math.min(e, raiz.clientHeight / 900); // deitado, o cartão passava do pé do quadro (24/12, #2801)
  const cartao = el(raiz, "div", `position:absolute;left:7%;right:7%;top:20%;background:rgba(10,10,14,.82);border-radius:${f3(44 * e)}px;padding:${f3(44 * e)}px ${f3(48 * e)}px ${f3(36 * e)}px;box-shadow:0 ${f3(24 * e)}px ${f3(60 * e)}px rgba(0,0,0,.45);opacity:0`);
  if (p.titulo) el(cartao, "div", `font:800 ${f3(54 * e)}px/1.15 ${SORA};color:#fff;margin-bottom:${f3(30 * e)}px`, p.titulo);
  const area = el(cartao, "div", `position:relative;height:${f3(400 * e)}px`);
  const fmt = (n: number, alvo: number) => `${p.prefixo ?? ""}${n.toLocaleString("pt-BR", { maximumFractionDigits: Number.isInteger(alvo) ? 0 : 1, minimumFractionDigits: Number.isInteger(alvo) ? 0 : 1 })}${p.sufixo ?? ""}`;
  const subidas = subidasDasBarras(dados.length);
  if (p.tipo === "linha") {
    const Wv = 1000, Hv = 560;
    const s = svg(area, Wv, Hv);
    s.setAttribute("preserveAspectRatio", "none");
    const pts = dados.map((d, k) => [dados.length > 1 ? 40 + (k * (Wv - 80)) / (dados.length - 1) : Wv / 2, Hv - 70 - (d.valor / max) * (Hv - 150)]);
    const c = caminho(s, pts.map((q, k) => `${k ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" "), cor, 14);
    c.setAttribute("vector-effect", "non-scaling-stroke"); c.setAttribute("stroke-width", f3(12 * e));
    const L = c.getTotalLength?.() || 2000;
    c.setAttribute("stroke-dasharray", String(L));
    const pontos = pts.map((q) => el(area, "div", `position:absolute;left:${f3((q[0] / Wv) * 100)}%;top:${f3((q[1] / Hv) * 100)}%;width:${f3(26 * e)}px;height:${f3(26 * e)}px;margin:${f3(-13 * e)}px 0 0 ${f3(-13 * e)}px;border-radius:50%;background:#fff;border:${f3(6 * e)}px solid ${cor};box-sizing:border-box;transform:scale(0)`));
    dados.forEach((d, k) => el(area, "div", `position:absolute;left:${f3((pts[k][0] / Wv) * 100)}%;bottom:0;transform:translateX(-50%);font:600 ${f3(30 * e)}px ${SORA};color:rgba(255,255,255,.7);white-space:nowrap`, d.rotulo));
    const ultimo = pts[pts.length - 1];
    const valor = ultimo ? el(area, "div", `position:absolute;left:${f3((ultimo[0] / Wv) * 100)}%;top:${f3((ultimo[1] / Hv) * 100)}%;transform:translate(-100%,-150%);font:400 ${f3(110 * e)}px/1 ${ANTON};color:#fff;white-space:nowrap;opacity:0`) : null;
    return (tl, dur) => {
      const op = Math.min(sai(tl / 0.3), 1 - lim((tl - (dur - 0.4)) / 0.4));
      cartao.style.opacity = f3(op); cartao.style.transform = `translateY(${f3((1 - sai(tl / 0.3)) * 40 * e)}px)`;
      const q = sai((tl - 0.35) / 1.3);
      c.setAttribute("stroke-dashoffset", (L * (1 - q)).toFixed(1));
      pontos.forEach((pt, k) => { const a = dados.length > 1 ? k / (dados.length - 1) : 1; pt.style.transform = `scale(${f3(q >= a - 0.001 ? mola((tl - 0.35 - a * 1.3) / 0.35) : 0)})`; });
      if (valor) { const v = sai((tl - 1.4) / 0.4); valor.style.opacity = f3(v); valor.textContent = fmt(dados[dados.length - 1].valor * sai((tl - 0.35) / 1.5), dados[dados.length - 1].valor); }
      return `${f3(op)}${f3(q)}${valor?.textContent ?? ""}`;
    };
  }
  const linhaBarras = el(area, "div", `position:absolute;inset:0 0 ${f3(50 * e)}px 0;display:flex;align-items:flex-end;gap:${f3(22 * e)}px`);
  const barras = dados.map((d, k) => {
    const ultima = k === dados.length - 1;
    const col = el(linhaBarras, "div", "flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;position:relative");
    const num = el(col, "div", `font:400 ${f3((ultima ? 76 : 46) * e)}px/1 ${ANTON};color:${ultima ? "#fff" : "rgba(255,255,255,.85)"};margin-bottom:${f3(12 * e)}px;white-space:nowrap`);
    const barra = el(col, "div", `width:100%;border-radius:${f3(18 * e)}px ${f3(18 * e)}px ${f3(6 * e)}px ${f3(6 * e)}px;background:${ultima ? cor : "rgba(255,255,255,.28)"};height:0`);
    return { d, num, barra, alvo: (d.valor / max) * 0.78 };
  });
  const rotulos = el(area, "div", `position:absolute;left:0;right:0;bottom:0;display:flex;gap:${f3(22 * e)}px`);
  for (const d of dados) el(rotulos, "div", `flex:1;text-align:center;font:600 ${f3(30 * e)}px ${SORA};color:rgba(255,255,255,.7);white-space:nowrap;overflow:hidden`, d.rotulo);
  return (tl, dur) => {
    const op = Math.min(sai(tl / 0.3), 1 - lim((tl - (dur - 0.4)) / 0.4));
    cartao.style.opacity = f3(op); cartao.style.transform = `translateY(${f3((1 - sai(tl / 0.3)) * 40 * e)}px)`;
    let ass = f3(op);
    barras.forEach((b, k) => {
      const q = sai((tl - subidas[k]) / 0.7);
      b.barra.style.height = `${f3(b.alvo * q * 100)}%`;
      b.num.textContent = q > 0 ? fmt(b.d.valor * q, b.d.valor) : "";
      ass += f3(q);
    });
    return ass;
  };
}

/** Pilha de cartões: cada cartão cai em cima do anterior quando o item é dito (os de baixo ficam aparecendo, um
    pouco tortos). */
function montarPilhaDeCartoes(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const textos = listaDe(p.cartoes, 5);
  const cor = p.cor ?? AZUL;
  const pilha = el(raiz, "div", `position:absolute;left:10%;right:10%;top:44%;height:${f3(340 * e)}px`);
  const giros = [-4, 3, -2, 4, -1];
  const cartoes = textos.map((t, k) => {
    const c = el(pilha, "div", `position:absolute;inset:0;background:#fff;border-radius:${f3(40 * e)}px;padding:${f3(44 * e)}px ${f3(50 * e)}px;box-sizing:border-box;box-shadow:0 ${f3(20 * e)}px ${f3(50 * e)}px rgba(0,0,0,.35);display:flex;flex-direction:column;justify-content:center;gap:${f3(14 * e)}px;opacity:0`);
    el(c, "div", `font:700 ${f3(34 * e)}px ${MONO};color:${cor};letter-spacing:.1em`, String(k + 1).padStart(2, "0"));
    el(c, "div", `font:800 ${f3(66 * e)}px/1.12 ${SORA};color:#0A0A0A`, t);
    return c;
  });
  const marcas = temposDaLista(p, cartoes.length);
  return (tl, dur) => {
    const sa = lim((tl - (dur - 0.35)) / 0.35);
    pilha.style.opacity = f3(1 - sa);
    let ass = "";
    cartoes.forEach((c, k) => {
      const t0 = marcas[k] - 0.35, q = lim((tl - t0) / 0.35);
      // quantos caíram por cima deste: ele sobe um pouco e escurece
      const porCima = marcas.slice(k + 1).filter((m) => tl >= m - 0.35).length;
      const queda = sai(q), assenta = mola((tl - t0) / 0.6);
      c.style.opacity = queda > 0 ? "1" : "0";
      c.style.transform = `translateY(${f3((-porCima * 26 + (1 - queda) * 260) * e)}px) rotate(${f3(giros[k % giros.length] * (k ? 1 : 0.3))}deg) scale(${f3((1.12 - 0.12 * assenta) * (1 - porCima * 0.04))})`;
      c.style.filter = porCima ? `brightness(${f3(1 - Math.min(0.3, porCima * 0.12))})` : "";
      ass += `${f3(q)}${porCima}`;
    });
    return `${ass}${f3(sa)}`;
  };
}

/** Plaquinhas: etiquetas curtas aparecem em volta do rosto, uma de cada vez (na palavra dita), com um traço que
    aponta para você. Com o rosto grande demais para caber ao lado, elas vão para baixo do queixo. */
function montarPlaquinhas(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const textos = listaDe(p.rotulos, 4);
  const r = rostoDaTrilha(p.trilha, 0) ?? p.rosto ?? { x: 0.3, y: 0.24, w: 0.4, h: 0.22 };
  const cor = p.cor ?? AMARELO;
  const esq = r.x, dir = 1 - (r.x + r.w), CABE = 0.24, lado = Math.max(esq, dir) >= CABE;
  const placas = textos.map((t, k) => {
    // ao lado: alterna direita/esquerda (começa pelo lado mais largo), descendo do olho ao ombro
    const alterna = (k % 2 === 0) === (dir >= esq);
    const naDireita = lado ? (Math.min(esq, dir) >= CABE ? alterna : dir >= esq) : k % 2 === 0;
    const espaco = naDireita ? dir : esq;
    const y = lado ? r.y + r.h * (0.2 + 0.42 * k) : Math.min(AREA_SEGURA.baixo - 0.06, r.y + r.h * 1.15 + 0.07 * k);
    const pos = lado
      ? (naDireita ? `left:${f3((r.x + r.w + 0.03) * 100)}%` : `right:${f3((1 - r.x + 0.03) * 100)}%`)
      : (naDireita ? "right:6%" : "left:6%");
    const caixa = el(raiz, "div", `position:absolute;${pos};top:${f3(y * 100)}%;display:flex;align-items:center;flex-direction:${naDireita ? "row" : "row-reverse"};transform-origin:${naDireita ? "0" : "100%"} 50%;max-width:${f3((lado ? espaco - 0.06 : 0.6) * 100)}%`);
    if (lado) el(caixa, "span", `flex:none;width:${f3(34 * e)}px;height:${f3(4 * e)}px;background:#fff;border-radius:2px;box-shadow:0 0 ${f3(6 * e)}px rgba(0,0,0,.4)`);
    if (lado) el(caixa, "span", `flex:none;width:${f3(14 * e)}px;height:${f3(14 * e)}px;border-radius:50%;background:#fff;margin:0 ${f3(6 * e)}px;order:${naDireita ? -1 : 0}`);
    el(caixa, "span", `background:${cor};color:#0A0A0A;font:800 ${f3(44 * e)}px/1.15 ${SORA};padding:${f3(14 * e)}px ${f3(26 * e)}px;border-radius:${f3(16 * e)}px;box-shadow:0 ${f3(10 * e)}px ${f3(24 * e)}px rgba(0,0,0,.35)`, t);
    return { caixa, naDireita };
  });
  const marcas = temposDaLista(p, placas.length);
  // palavra comprida que não cabe no lado: a plaquinha volta para dentro do quadro (medida uma vez, sem a animação)
  // e, seguindo a pessoa (rastreio), andam só até a borda: limites medidos uma vez, sem a animação
  let recuo: { base: number; min: number; max: number; minY: number; maxY: number }[] | null = null;
  const medirRecuo = () => placas.map(({ caixa, naDireita }) => {
    const q = raiz.getBoundingClientRect(), t = caixa.style.transform;
    caixa.style.transform = "";
    // o que aparece de verdade (palavra comprida passa da caixa): a união dos filhos
    const rs = [caixa, ...Array.from(caixa.children)].map((n) => n.getBoundingClientRect()).filter((x) => x.width > 0);
    const b = rs.length ? { left: Math.min(...rs.map((x) => x.left)), right: Math.max(...rs.map((x) => x.right)), top: Math.min(...rs.map((x) => x.top)), bottom: Math.max(...rs.map((x) => x.bottom)), width: 1 } : caixa.getBoundingClientRect();
    caixa.style.transform = t;
    if (!q.width || !b.width) return { base: 0, min: -Infinity, max: Infinity, minY: -Infinity, maxY: Infinity };
    const m = q.width * 0.03, min = q.left + m - b.left, max = q.right - m - b.right;
    return { base: naDireita ? Math.min(0, max) : Math.max(0, min), min, max, minY: q.top + q.height * AREA_SEGURA.topo - b.top, maxY: q.top + q.height * AREA_SEGURA.baixo - b.bottom };
  });
  return (tl, dur) => {
    const sa = lim((tl - (dur - 0.3)) / 0.3);
    recuo ??= medirRecuo();
    // rastreio (16/10): as plaquinhas andam com o rosto
    const agora = rostoAgora(p, tl), W = raiz.clientWidth || 1080 * e, H = raiz.clientHeight || 1920 * e;
    const dx = agora ? (agora.x + agora.w / 2 - (r.x + r.w / 2)) * W : 0, dy = agora ? (agora.y + agora.h / 2 - (r.y + r.h / 2)) * H : 0;
    let ass = `${Math.round(dx)},${Math.round(dy)}`;
    placas.forEach(({ caixa: c }, k) => {
      const q = mola((tl - (marcas[k] - 0.15)) / 0.45);
      c.style.opacity = f3(tl >= marcas[k] - 0.15 ? 1 - sa : 0);
      const lim_ = recuo![k];
      c.style.transform = `translate(${f3(entre(lim_.base + dx, lim_.min, lim_.max))}px,${f3(entre(dy, lim_.minY, lim_.maxY))}px) scale(${f3(Math.max(0, q) * (1 - sa * 0.3))})`;
      ass += f3(q);
    });
    return `${ass}${f3(sa)}`;
  };
}

// ---------- passo 6 (16/10): rastreio — o corpo a partir do rosto (ombros, peito e cabeça pela caixa do rosto)
type CaixaRosto = { x: number; y: number; w: number; h: number };
/** O rosto no instante tl do efeito, entre as amostras da trilha (null = sem trilha). */
export function rostoDaTrilha(trilha: number[][] | undefined, tl: number): CaixaRosto | null {
  if (!Array.isArray(trilha) || !trilha.length) return null;
  let i = trilha.findIndex((x) => x[0] >= tl);
  if (i === -1) i = trilha.length - 1;
  const b = trilha[i], a = trilha[Math.max(0, i - 1)];
  const k = b[0] > a[0] ? lim((tl - a[0]) / (b[0] - a[0])) : 1;
  const m = (j: number) => a[j] + (b[j] - a[j]) * k;
  return { x: m(1), y: m(2), w: m(3), h: m(4) };
}
/** O rosto que o efeito usa agora: o do instante (segue a pessoa) ou, com "Segue a pessoa: não", o do começo. */
const rostoAgora = (p: ParametrosDeEfeito, tl: number) => rostoDaTrilha(p.trilha, p.segue === undefined || sim(p.segue) ? tl : 0);
export const PONTOS_DO_CORPO = ["ombro-direito", "ombro-esquerdo", "peito", "cabeca"] as const;
/** Onde fica o ponto do corpo (frações do quadro) para esta caixa de rosto: ombros um pouco abaixo e para fora do
    queixo, peito embaixo do meio, cabeça em cima. "Direito/esquerdo" é de quem assiste. */
export function pontoDoCorpo(r: CaixaRosto, ponto = "ombro-direito"): { x: number; y: number } {
  const cx = r.x + r.w / 2;
  const pt = ponto === "ombro-esquerdo" ? { x: cx - r.w * 0.75, y: r.y + r.h * 1.5 } : ponto === "peito" ? { x: cx, y: r.y + r.h * 2.2 }
    : ponto === "cabeca" ? { x: cx, y: r.y - r.h * 0.12 } : { x: cx + r.w * 0.75, y: r.y + r.h * 1.5 };
  // em plano fechado o ombro sai do quadro: o ponto fica na beirada visível do corpo
  return { x: entre(pt.x, 0.08, 0.92), y: entre(pt.y, 0.04, 0.92) };
}
const ROSTO_PADRAO = { x: 0.3, y: 0.24, w: 0.4, h: 0.22 };

/** Etiqueta presa no corpo: uma pílula com um traço até o ombro (peito ou cabeça), que anda junto com a pessoa. */
function montarEtiquetaNoCorpo(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const W = () => raiz.clientWidth || 1080 * e, H = () => raiz.clientHeight || 1920 * e;
  const ponto = String(p.ponto || "ombro-direito");
  const s = svg(raiz, 1000, 1000);
  s.setAttribute("preserveAspectRatio", "none");
  const linha = caminho(s, "M0 0", "#FFFFFF", 4);
  linha.setAttribute("vector-effect", "non-scaling-stroke"); linha.setAttribute("stroke-width", f3(4 * e));
  const bola = el(raiz, "div", `position:absolute;width:${f3(18 * e)}px;height:${f3(18 * e)}px;margin:${f3(-9 * e)}px 0 0 ${f3(-9 * e)}px;border-radius:50%;background:#fff;box-shadow:0 0 ${f3(8 * e)}px rgba(0,0,0,.45)`);
  const pilula = el(raiz, "div", `position:absolute;white-space:nowrap;background:${p.cor ?? AMARELO};color:#0A0A0A;font:800 ${f3(46 * e)}px/1.1 ${SORA};padding:${f3(14 * e)}px ${f3(26 * e)}px;border-radius:${f3(16 * e)}px;box-shadow:0 ${f3(10 * e)}px ${f3(24 * e)}px rgba(0,0,0,.35);transform-origin:0 50%`, String(p.rotulo || "Fundador"));
  return (tl, dur) => {
    const r = rostoAgora(p, tl) ?? p.rosto ?? ROSTO_PADRAO;
    const pt = pontoDoCorpo(r, ponto);
    // a pílula vai para fora do corpo (do lado do ponto) e um pouco acima; sem espaço, troca de lado
    const larg = pilula.offsetWidth / W(), alt = pilula.offsetHeight / H();
    // a pílula fica do lado do ponto (fora do corpo) e um pouco acima; sem espaço, encosta na borda e desce para o
    // peito/braço — nunca atravessa para o outro lado por cima do rosto
    const esquerda = ponto === "ombro-esquerdo" || (ponto !== "ombro-direito" && pt.x > 0.5);
    const fx = esquerda ? Math.max(0.03 + larg, pt.x - 0.08) : Math.min(0.97 - larg, pt.x + 0.08);
    let fy = pt.y - 0.06;
    const xs = esquerda ? [fx - larg, fx] : [fx, fx + larg];
    if (xs[1] > r.x && xs[0] < r.x + r.w && fy + alt / 2 > r.y && fy - alt / 2 < r.y + r.h * 1.15) fy = Math.max(pt.y + 0.07, r.y + r.h * 1.15 + alt / 2 + 0.01);
    const q = sai(tl / 0.35), op = Math.min(lim(tl / 0.15), 1 - lim((tl - (dur - 0.3)) / 0.3));
    linha.setAttribute("d", `M${f3(pt.x * 1000)} ${f3(pt.y * 1000)} L${f3((pt.x + (fx - pt.x) * q) * 1000)} ${f3((pt.y + (fy - pt.y) * q) * 1000)}`);
    s.style.opacity = f3(op); bola.style.opacity = f3(op);
    bola.style.left = `${f3(pt.x * 100)}%`; bola.style.top = `${f3(pt.y * 100)}%`;
    const px = fx * W() - (esquerda ? pilula.offsetWidth : 0), py = fy * H() - pilula.offsetHeight / 2;
    pilula.style.left = `${f3(px)}px`; pilula.style.top = `${f3(py)}px`; pilula.style.transformOrigin = esquerda ? "100% 50%" : "0 50%";
    pilula.style.opacity = f3(op); pilula.style.transform = `scale(${f3(mola((tl - 0.2) / 0.45))})`;
    return `${Math.round(pt.x * 1000)},${Math.round(pt.y * 1000)}/${f3(q)}/${f3(op)}/${esquerda ? 1 : 0}`;
  };
}

/** Cartões ligados: até 4 cartões nos cantos (dentro da área segura), cada um preso à pessoa por uma linha que segue
    o corpo; cada cartão entra quando é dito. */
function montarCartoesLigados(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const textos = listaDe(p.cartoes, 4);
  const cor = p.cor ?? "#4DE38A";
  const LUGARES = [{ x: 0.05, y: 0.16, ponto: "cabeca", dir: false }, { x: 0.95, y: 0.2, ponto: "ombro-direito", dir: true },
    { x: 0.05, y: 0.62, ponto: "ombro-esquerdo", dir: false }, { x: 0.95, y: 0.66, ponto: "peito", dir: true }];
  const s = svg(raiz, 1000, 1000);
  s.setAttribute("preserveAspectRatio", "none");
  const cartoes = textos.map((t, k) => {
    const l = LUGARES[k];
    const linha = caminho(s, "M0 0", cor, 3);
    linha.setAttribute("vector-effect", "non-scaling-stroke"); linha.setAttribute("stroke-width", f3(3 * e));
    const bola = el(raiz, "div", `position:absolute;width:${f3(14 * e)}px;height:${f3(14 * e)}px;margin:${f3(-7 * e)}px 0 0 ${f3(-7 * e)}px;border-radius:50%;background:${cor}`);
    const c = el(raiz, "div", `position:absolute;top:${f3(l.y * 100)}%;${l.dir ? `right:${f3((1 - l.x) * 100)}%` : `left:${f3(l.x * 100)}%`};max-width:36%;background:rgba(10,10,14,.86);color:#fff;border:${f3(3 * e)}px solid ${cor};`
      + `font:700 ${f3(38 * e)}px/1.15 ${SORA};padding:${f3(16 * e)}px ${f3(22 * e)}px;border-radius:${f3(18 * e)}px;transform-origin:${l.dir ? "100%" : "0"} 50%`, t);
    return { l, linha, bola, c };
  });
  const marcas = temposDaLista(p, cartoes.length);
  return (tl, dur) => {
    const r = rostoAgora(p, tl) ?? p.rosto ?? ROSTO_PADRAO;
    const sa = lim((tl - (dur - 0.3)) / 0.3), Wp = raiz.clientWidth || 1080 * e, Hp = raiz.clientHeight || 1920 * e;
    let ass = "";
    cartoes.forEach(({ l, linha, bola, c }, k) => {
      const t0 = marcas[k] - 0.35, q = sai((tl - t0) / 0.35), vis = tl >= t0;
      const pt = pontoDoCorpo(r, l.ponto);
      // a linha sai da borda do cartão virada para a pessoa
      const b = c.offsetWidth / Wp, h = c.offsetHeight / Hp;
      const ax = l.dir ? l.x - b : l.x + b, ay = l.y + h / 2;
      linha.setAttribute("d", `M${f3(ax * 1000)} ${f3(ay * 1000)} L${f3((ax + (pt.x - ax) * q) * 1000)} ${f3((ay + (pt.y - ay) * q) * 1000)}`);
      linha.style.opacity = f3(vis ? 1 - sa : 0);
      bola.style.left = `${f3(pt.x * 100)}%`; bola.style.top = `${f3(pt.y * 100)}%`; bola.style.opacity = f3(q >= 0.99 ? 1 - sa : 0);
      c.style.opacity = f3(vis ? 1 - sa : 0); c.style.transform = `scale(${f3(vis ? mola((tl - t0) / 0.45) : 0)})`;
      ass += `${Math.round(pt.x * 1000)},${Math.round(pt.y * 1000)}/${f3(q)};`;
    });
    return `${ass}${f3(sa)}`;
  };
}

const FUNDOS_DO_ADESIVO: Record<string, string> = { kraft: "#C9A57A", escuro: "#141419", claro: "#F1EEE6" };
function montarAdesivo(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const W = raiz.clientWidth || 1080 * e;
  const fundo = el(raiz, "div", `position:absolute;inset:0;background:${FUNDOS_DO_ADESIVO[p.fundo ?? "kraft"] ?? FUNDOS_DO_ADESIVO.kraft};opacity:0`);
  const recortado = sim(p.quadro_recortado);
  const caixa = el(raiz, "div", `position:absolute;left:50%;top:52%;width:${f3(0.74 * W)}px;transform:translate(-50%,-50%) rotate(-4deg);opacity:0`);
  if (p.quadro_url) {
    const im = el(caixa, "img", `display:block;width:100%;height:auto;${recortado ? `filter:drop-shadow(0 ${f3(18 * e)}px ${f3(26 * e)}px rgba(0,0,0,.45))`
      : `background:#fff;padding:${f3(18 * e)}px ${f3(18 * e)}px ${f3(70 * e)}px;box-sizing:border-box;box-shadow:0 ${f3(24 * e)}px ${f3(50 * e)}px rgba(0,0,0,.45)`}`);
    im.src = p.quadro_url;
  } else {
    avisoDoEditor(raiz, e, "o adesivo aparece no vídeo final");
    el(caixa, "div", `aspect-ratio:9/14;border:${f3(14 * e)}px solid #fff;border-radius:${f3(40 * e)}px;background:rgba(255,255,255,.15)`);
  }
  const notas = listaDe(p.rotulos, 3);
  // nos cantos livres em volta do adesivo (ele ocupa o meio): alto à esquerda, alto à direita, embaixo à esquerda
  const lugares = [{ x: 0.05, y: 0.17, giro: -6, lado: "esq" }, { x: 0.62, y: 0.2, giro: 5, lado: "dir" }, { x: 0.06, y: 0.8, giro: -3, lado: "esq" }];
  const escritas = notas.map((t, i) => {
    const l = lugares[i];
    return el(raiz, "div", `position:absolute;left:${f3(l.x * 100)}%;top:${f3(l.y * 100)}%;max-width:${f3(0.36 * W)}px;transform:rotate(${l.giro}deg);`
      + `font:italic 400 ${f3(54 * e)}px/1.02 ${SERIFA};color:${p.fundo === "claro" ? "#111" : "#FFF7D6"};text-shadow:0 ${f3(2 * e)}px ${f3(8 * e)}px rgba(0,0,0,.35);opacity:0`, t);
  });
  return (tl, dur) => {
    const sa = lim((tl - (dur - 0.3)) / 0.3), q = sai(tl / 0.3);
    fundo.style.opacity = f3(Math.min(q, 1 - sa));
    const tapa = lim((tl - 0.1) / 0.22);
    caixa.style.opacity = f3(Math.min(tapa > 0 ? 1 : 0, 1 - sa));
    caixa.style.transform = `translate(-50%,-50%) rotate(${f3(-4 - 6 * (1 - sai(tapa)))}deg) scale(${f3(1.18 - 0.18 * sai(tapa))})`;
    let ass = "";
    escritas.forEach((n, i) => { const o = f3(Math.min(sai((tl - 0.45 - i * 0.35) / 0.3), 1 - sa)); n.style.opacity = o; ass += o; });
    // a assinatura diz ao motor se o quadro mudou: tudo o que se mexe entra nela
    return `${f3(q)}${f3(tapa)}${ass}${f3(sa)}`;
  };
}

function montarOrbita(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, ctx: Contexto): Desenho {
  const W = raiz.clientWidth || 1080 * e, H = raiz.clientHeight || 1920 * e, r = p.rosto;
  const ids = listaDe(p.capas, 8), numeros = listaDe(p.numeros, 8);
  const imgs = ids.map((id) => ctx.midias?.[id]).filter((m): m is NonNullable<typeof m> => !!m?.url);
  const urls = imgs.map((m) => m.url);
  const n = Math.max(5, Math.min(8, urls.length || 6));
  // a órbita passa na altura do peito, em volta do centro do rosto
  // 16/10: tamanho e lugar escolhidos na prévia (puxar os cantos / arrastar) mexem aqui dentro, igual nas duas metades
  const sx = Number(p.escala_x) > 0 ? Number(p.escala_x) : 1, sy = Number(p.escala_y) > 0 ? Number(p.escala_y) : 1, sc = Math.sqrt(sx * sy);
  const cx = ((r ? r.x + r.w / 2 : 0.5) + (Number(p.desloc_x) || 0)) * W, cy = (Math.min(0.62, r ? r.y + r.h * 1.6 : 0.55) + (Number(p.desloc_y) || 0)) * H;
  const rx = 0.46 * W * sx, ry = 0.06 * H * sy;
  // 16/10: o cartão segue o formato da imagem (capa em pé, avatar quadrado, print deitado) — antes era sempre 9:16 e
  // imagem quadrada saía cortada e espremida. Formato preso entre 9:16 e 4:3; a área fica parecida com a da capa em pé,
  // mas a largura tem teto (0,28 da tela) para os cartões não se atropelarem na órbita
  const area = 0.24 * W * (0.24 * W * 16 / 9) * sc * sc;
  const medida = (aspecto: number) => {
    const a = Math.min(4 / 3, Math.max(9 / 16, aspecto || 9 / 16));
    const w = Math.min(0.28 * W * sc, Math.sqrt(area * a));
    return { w, h: w / a };
  };
  const tamanho = (c: HTMLElement, aspecto: number) => {
    const { w, h } = medida(aspecto);
    c.style.width = `${f3(w)}px`; c.style.height = `${f3(h)}px`; c.style.margin = `${f3(-h / 2)}px 0 0 ${f3(-w / 2)}px`;
  };
  const cartas = Array.from({ length: n }, (_, i) => {
    const c = el(raiz, "div", `position:absolute;left:0;top:0;border-radius:${f3(18 * e)}px;overflow:hidden;`
      + `background:#1c1c22;box-shadow:0 ${f3(16 * e)}px ${f3(40 * e)}px rgba(0,0,0,.5);border:${f3(3 * e)}px solid rgba(255,255,255,.85)`);
    const m = imgs.length ? imgs[i % imgs.length] : undefined;
    tamanho(c, m?.aspecto ?? 9 / 16);
    if (m) {
      const im = el(c, "img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover") as HTMLImageElement;
      // sem o tamanho guardado na mídia, mede quando a imagem chega
      if (!m.aspecto) im.onload = () => { if (im.naturalWidth && im.naturalHeight) tamanho(c, im.naturalWidth / im.naturalHeight); };
      im.src = m.url;
    }
    const num = numeros.length ? numeros[i % numeros.length] : "";
    if (num) el(c, "div", `position:absolute;left:6%;bottom:4%;color:#fff;font:700 ${f3(24 * e * sc)}px ${SORA};text-shadow:0 1px 4px rgba(0,0,0,.7)`, `▷ ${num}`);
    return c;
  });
  const metade = p._camada;
  return (tl, dur) => {
    const a = Math.min(sai(tl / 0.45), 1 - lim((tl - (dur - 0.4)) / 0.4));
    let ass = "";
    cartas.forEach((c, i) => {
      const th = -Math.PI / 2 + (i * 2 * Math.PI) / n + tl * 0.9;
      const prof = Math.sin(th);               // < 0 = atrás da pessoa, > 0 = na frente
      const vis = !metade || (metade === "atras" ? prof < 0 : prof >= 0);
      const k = 0.78 + 0.26 * (prof + 1) / 2;
      const x = cx + Math.cos(th) * rx, y = cy + prof * ry - (1 - a) * 80 * e;
      c.style.display = vis ? "block" : "none";
      c.style.transform = `translate(${f3(x)}px,${f3(y)}px) scale(${f3(k * (0.85 + 0.15 * a))}) rotateY(${f3(Math.cos(th) * -25)}deg)`;
      c.style.opacity = f3(a * (prof < 0 ? 0.85 : 1));
      c.style.zIndex = String(Math.round((prof + 1) * 100));
      ass += vis ? "1" : "0";
    });
    return `${f3(tl)}${ass}${f3(a)}`;
  };
}

/** Efeitos de trás e da frente (15/10). Com a pessoa recortada, o que vai atrás dela fica na camada de trás; o que
    vai nas duas (órbita) entra nas duas, cada uma desenhando a sua metade. Sem recorte, tudo numa camada só. */
export function dividirPorCamada<T extends Pick<EfeitoParaDesenhar, "receita" | "parametros">>(efeitos: T[], comPessoa: boolean): { atras: T[]; frente: T[] } {
  if (!comPessoa) return { atras: [], frente: efeitos };
  const marcar = (x: T, camada: "atras" | "frente") => (RECEITAS[x.receita]?.duasCamadas ? { ...x, parametros: { ...(x.parametros ?? {}), _camada: camada } } : x);
  return {
    atras: efeitos.filter((x) => vaiAtras(x)).map((x) => marcar(x, "atras")),
    frente: efeitos.filter((x) => !vaiAtras(x) || RECEITAS[x.receita]?.duasCamadas).map((x) => marcar(x, "frente")),
  };
}

function montarParedeDeManchetes(raiz: HTMLElement, p: ParametrosDeEfeito, e: number): Desenho {
  const W = raiz.clientWidth || 1080 * e;
  if (p.fundo !== "nenhum") el(raiz, "div", "position:absolute;inset:0;background:rgba(10,10,12,.55)");
  const textos = listaDe(p.manchetes, 6);
  if (!textos.length) textos.push("Escreva as manchetes");
  // lugares na parede: duas colunas, de cima para baixo, cada uma levemente torta
  const lugares = [[0.27, 0.18, -4], [0.73, 0.24, 3], [0.25, 0.43, 2], [0.75, 0.5, -3], [0.28, 0.68, -2], [0.72, 0.74, 4]];
  const cartoes = textos.map((t, i) => {
    const [x, y, giro] = lugares[i % lugares.length];
    const c = el(raiz, "div", `position:absolute;left:${f3(x * 100)}%;top:${f3(y * 100)}%;width:${f3(0.42 * W)}px;transform:translate(-50%,-50%) rotate(${giro}deg);`
      + `background:#F4EFE4;color:#111;padding:${f3(22 * e)}px ${f3(24 * e)}px ${f3(26 * e)}px;border-radius:${f3(4 * e)}px;box-shadow:0 ${f3(18 * e)}px ${f3(40 * e)}px rgba(0,0,0,.45);opacity:0`);
    el(c, "div", `position:absolute;left:50%;top:${f3(-10 * e)}px;width:${f3(22 * e)}px;height:${f3(22 * e)}px;margin-left:${f3(-11 * e)}px;border-radius:50%;background:#E41A11;box-shadow:0 ${f3(3 * e)}px ${f3(6 * e)}px rgba(0,0,0,.4)`);
    el(c, "div", `font:700 ${f3(17 * e)}px ${MONO};letter-spacing:.12em;color:#E41A11;margin-bottom:${f3(10 * e)}px`, "NOTÍCIA");
    el(c, "div", `font:400 ${f3(40 * e)}px/1.08 ${SERIFA};letter-spacing:-.01em`, t);
    return { c, giro };
  });
  return (tl, dur) => {
    const sa = lim((tl - (dur - 0.35)) / 0.35);
    cartoes.forEach(({ c, giro }, i) => {
      const q = lim((tl - 0.1 - i * 0.22) / 0.16), batida = q < 1 ? 1.25 - 0.25 * sai(q) : 1;
      c.style.opacity = f3(Math.min(q > 0 ? 1 : 0, 1 - sa));
      c.style.transform = `translate(-50%,-50%) rotate(${giro}deg) scale(${f3(batida)})`;
    });
    return `${f3(tl)}${f3(sa)}`;
  };
}

function montarCelular3D(raiz: HTMLElement, p: ParametrosDeEfeito, e: number, ctx: Contexto): Desenho {
  const W = raiz.clientWidth || 1080 * e, H = raiz.clientHeight || 1920 * e, r = p.rosto;
  // lado livre: o celular vai para o lado onde o rosto não está; na altura do peito
  const cx = r ? r.x + r.w / 2 : 0.5, direita = cx <= 0.5;
  const cy = Math.min(0.62, Math.max(0.36, r ? r.y + r.h * 1.35 : 0.5));
  const larg = 0.38 * W, alt = larg * 2.05;
  const palco = el(raiz, "div", `position:absolute;left:${f3((direita ? 0.72 : 0.28) * 100)}%;top:${f3(cy * 100)}%;width:${f3(larg)}px;height:${f3(alt)}px;margin:${f3(-alt / 2)}px 0 0 ${f3(-larg / 2)}px;perspective:${f3(1600 * e)}px`);
  const fone = el(palco, "div", `position:absolute;inset:0;border-radius:${f3(56 * e)}px;background:#0b0b0d;padding:${f3(13 * e)}px;box-sizing:border-box;`
    + `box-shadow:0 ${f3(50 * e)}px ${f3(90 * e)}px rgba(0,0,0,.55),inset 0 0 0 ${f3(3 * e)}px #2a2a30;transform-style:preserve-3d`);
  const tela = el(fone, "div", `position:relative;width:100%;height:100%;border-radius:${f3(44 * e)}px;overflow:hidden;background:#1d1d24`);
  const url = p.midia ? ctx.midias?.[p.midia]?.url : undefined;
  if (url) { const im = el(tela, "img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top"); im.src = url; }
  else el(tela, "div", `position:absolute;inset:0;display:grid;place-items:center;text-align:center;font:700 ${f3(28 * e)}px ${SORA};color:#888;padding:10%`, "Escolha a tela do app");
  el(tela, "div", `position:absolute;left:50%;top:${f3(12 * e)}px;width:30%;height:${f3(26 * e)}px;margin-left:-15%;border-radius:999px;background:#000`); // ilha
  // toques: um anel que pulsa em lugares diferentes da tela, na hora em que a palavra é dita
  const toques = listaDe(p.toques, 6);
  const marcas = temposDaLista(p, toques.length);
  const temFala = Array.isArray((p as Record<string, unknown>).tempos);
  const lugares = [[0.5, 0.62], [0.3, 0.42], [0.7, 0.78], [0.5, 0.3], [0.32, 0.7], [0.68, 0.5]];
  const aneis = toques.map((_, i) => el(tela, "div", `position:absolute;left:${f3(lugares[i % 6][0] * 100)}%;top:${f3(lugares[i % 6][1] * 100)}%;width:${f3(70 * e)}px;height:${f3(70 * e)}px;`
    + `margin:${f3(-35 * e)}px 0 0 ${f3(-35 * e)}px;border-radius:50%;background:rgba(255,255,255,.45);border:${f3(4 * e)}px solid #fff;opacity:0`));
  const giroFinal = direita ? -16 : 16;
  return (tl, dur) => {
    const q = sai(tl / 0.6), sa = lim((tl - (dur - 0.4)) / 0.4);
    const vem = (direita ? 1 : -1) * (1 - q) * W * 0.5, flutua = Math.sin(tl * 1.8) * 8 * e;
    fone.style.transform = `translate(${f3(vem)}px,${f3(flutua + (1 - q) * 60 * e)}px) rotateY(${f3(giroFinal + (1 - q) * (direita ? -40 : 40))}deg) rotateX(${f3(6 + (1 - q) * 14)}deg) rotateZ(${f3((1 - q) * (direita ? 12 : -12))}deg)`;
    palco.style.opacity = f3(Math.min(lim(tl / 0.25), 1 - sa));
    let ass = "";
    aneis.forEach((a, i) => {
      const t0 = temFala ? marcas[i] : 0.8 + (i * (dur - 1.4)) / Math.max(1, aneis.length);
      const k = lim((tl - t0) / 0.45);
      a.style.opacity = f3(k > 0 && k < 1 ? 1 - k : 0);
      a.style.transform = `scale(${f3(0.6 + 0.8 * k)})`;
      ass += f3(k);
    });
    return `${f3(q)}${f3(flutua)}${ass}${f3(sa)}`;
  };
}

/** Zoom no rosto (16/10): o zoom cresce em volta do rosto (quando a análise achou um) ou do meio da tela. */
const CAMPO_DO_CENTRO: Campo = { chave: "centro", rotulo: "Aproxima em volta de", tipo: "escolha", opcoes: [{ valor: "rosto", rotulo: "Rosto" }, { valor: "meio", rotulo: "Meio da tela" }] };
export const RECEITAS: Record<string, Receita> = {
  "titulo-abertura": {
    id: "titulo-abertura", nome: "Título de abertura", descricao: "A frase do gancho entra grande e assenta, nos primeiros segundos.",
    duracao: 2.5, camada: "sobre", padrao: { titulo: "Seu detector", destaque: "em dia", cor: AMARELO }, exemplos: ["titulo", "destaque"],
    campos: [{ chave: "titulo", rotulo: "Linha 1", tipo: "texto" }, { chave: "destaque", rotulo: "Linha 2 (em destaque)", tipo: "texto" }, { chave: "cor", rotulo: "Cor do destaque", tipo: "cor" }],
    montar: (raiz, p, e) => {
      const box = el(raiz, "div", `position:absolute;left:8%;right:8%;top:30%;text-align:center;font:900 ${162 * e}px/1 ${PESADA};color:#fff;text-transform:uppercase;text-shadow:0 ${22 * e}px 0 ${AZUL};transform-origin:50% 50%`);
      const linhas = [el(box, "div", "", p.titulo ?? "")];
      if (p.destaque) linhas.push(el(box, "div", `color:${p.cor ?? AMARELO}`, p.destaque));
      // palavra comprida (10/10: "DESENHADO" já passava da tela): as palavras quebram de linha como antes; a letra só
      // diminui quando uma palavra sozinha não cabe (a linha fica mais larga que a caixa).
      // Medido a cada quadro porque a fonte pode terminar de carregar depois de montar; mínimo de 70 px.
      const base = 162 * e;
      const caber = () => {
        box.style.fontSize = `${base}px`;
        const larg = Math.max(...linhas.map((l) => l.scrollWidth));
        let px = larg > box.clientWidth ? Math.max(70 * e, (base * box.clientWidth) / larg) : base;
        box.style.fontSize = `${px.toFixed(1)}px`;
        // vídeo deitado (24/12, #2801): a letra segue a largura e a terceira linha saía por baixo do quadro. Vai de 30% a 94% da altura.
        const cabe = raiz.clientHeight * 0.64;
        while (cabe > 0 && box.offsetHeight > cabe && px > 30 * e) box.style.fontSize = `${(px *= 0.92).toFixed(1)}px`;
      };
      return (tl, dur) => {
        caber();
        const q = sai(tl / 0.45), op = Math.min(q, 1 - lim((tl - (dur - 0.4)) / 0.4));
        box.style.opacity = f3(op); box.style.transform = `scale(${f3(1.6 - 0.6 * q)})`; box.style.filter = q < 0.99 ? `blur(${((1 - q) * 30 * e).toFixed(1)}px)` : "";
        return `${f3(op)}${f3(q)}`;
      };
    },
  },
  "nome-cargo": {
    id: "nome-cargo", nome: "Nome e cargo", descricao: "Faixa com nome e cargo de quem fala, logo acima da legenda. Entra deslizando e sai sozinha.",
    duracao: 3.5, camada: "sobre", padrao: { titulo: "Seu nome", subtitulo: "Cargo · Empresa", cor: AZUL }, exemplos: ["titulo", "subtitulo"],
    campos: [{ chave: "titulo", rotulo: "Nome", tipo: "texto" }, { chave: "subtitulo", rotulo: "Cargo", tipo: "texto" }, { chave: "cor", rotulo: "Cor da faixa do cargo", tipo: "cor" }],
    montar: (raiz, p, e) => {
      // 14/11: nascia em cima da legenda (de 68% a 78% da altura, e ainda passava da área segura do Reels). Agora fica
      // logo acima dela (de 46% a 56%); o desvio do rosto tira de cima do rosto. Quem já tinha movido à mão continua
      // contando do lugar antigo, para a faixa não pular no vídeo que a pessoa arrumou.
      const movido = !!(Number(p.desloc_x) || Number(p.desloc_y));
      const box = el(raiz, "div", `position:absolute;left:6%;bottom:${movido ? 22 : 44}%;display:flex;flex-direction:column;align-items:flex-start;gap:${8 * e}px`);
      el(box, "b", `font:800 ${70 * e}px ${SORA};color:#111;background:#fff;padding:${14 * e}px ${36 * e}px;border-radius:${18 * e}px ${18 * e}px ${18 * e}px 0`, p.titulo ?? "");
      if (p.subtitulo) el(box, "span", `font:700 ${46 * e}px ${MONO};color:#fff;background:${p.cor ?? AZUL};padding:${12 * e}px ${36 * e}px;border-radius:0 ${18 * e}px ${18 * e}px ${18 * e}px`, p.subtitulo);
      return (tl, dur) => {
        const ent = sai(tl / 0.4), sa = lim((tl - (dur - 0.35)) / 0.35);
        box.style.transform = `translateX(${((-120 * (1 - ent)) - 140 * sa).toFixed(1)}%)`; box.style.opacity = f3(1 - sa);
        return `${f3(ent)}${f3(sa)}`;
      };
    },
  },
  numero: {
    id: "numero", nome: "Número em destaque", descricao: "O número cresce contando até o valor, com o rótulo embaixo. Para resultado e prova.",
    duracao: 3, camada: "sobre", padrao: { valor: 1240, prefixo: "", sufixo: "", rotulo: "DETECTORES CALIBRADOS NO MÊS", cor: AMARELO },
    campos: [{ chave: "valor", rotulo: "Número", tipo: "numero", min: 0, max: 1e9, passo: 1 }, { chave: "prefixo", rotulo: "Antes do número (ex.: R$)", tipo: "texto" },
      { chave: "sufixo", rotulo: "Depois do número (ex.: %, mil)", tipo: "texto" }, { chave: "rotulo", rotulo: "Rótulo", tipo: "texto" }, { chave: "cor", rotulo: "Cor do rótulo", tipo: "cor" }],
    montar: (raiz, p, e) => {
      const box = el(raiz, "div", "position:absolute;left:0;right:0;top:24%;text-align:center");
      const v = el(box, "div", `font:400 ${300 * e}px/1 ${ANTON};color:#fff;text-shadow:0 ${20 * e}px ${90 * e}px rgba(0,0,0,.6)`);
      if (p.rotulo) el(box, "div", `font:700 ${58 * e}px ${MONO};color:${p.cor ?? AMARELO};letter-spacing:.12em;padding:0 6%`, p.rotulo);
      const alvo = Number(p.valor ?? 0), casas = Number.isInteger(alvo) ? 0 : 1;
      return (tl, dur) => {
        const q = sai((tl - 0.3) / 1.4), n = alvo * q;
        v.textContent = `${p.prefixo ?? ""}${n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}${p.sufixo ?? ""}`;
        const op = Math.min(lim(tl / 0.2), 1 - lim((tl - (dur - 0.4)) / 0.4));
        box.style.opacity = f3(op); box.style.transform = `scale(${f3(0.85 + 0.15 * sai((tl - 0.3) / 0.3))})`;
        return `${v.textContent}${f3(op)}`;
      };
    },
  },
  seta: {
    id: "seta", nome: "Seta apontando", descricao: "Seta desenhada à mão aponta para um ponto da tela. Para mostrar onde clicar ou o que olhar.",
    duracao: 2.5, camada: "sobre", padrao: { x: 0.3, y: 0.58, cor: AMARELO },
    campos: [{ chave: "x", rotulo: "Ponta: horizontal", tipo: "fracao" }, { chave: "y", rotulo: "Ponta: vertical", tipo: "fracao" }, { chave: "cor", rotulo: "Cor", tipo: "cor" }],
    montar: (raiz, p) => {
      const W = 1000, H = Math.round(1000 * (raiz.clientHeight || 1920) / (raiz.clientWidth || 1080));
      const s = svg(raiz, W, H);
      const x = (p.x ?? 0.3) * W, y = (p.y ?? 0.58) * H;
      const sx = Math.min(W * 0.92, x + W * 0.45), sy = Math.max(H * 0.06, y - H * 0.22);
      const d = `M${sx} ${sy} C ${sx - W * 0.08} ${sy + H * 0.16}, ${x + W * 0.12} ${y - H * 0.04}, ${x + W * 0.02} ${y - H * 0.01}`;
      const corpo = caminho(s, d, p.cor ?? AMARELO, 30);
      const L = corpo.getTotalLength?.() || 900;
      corpo.setAttribute("stroke-dasharray", String(L));
      const ponta = caminho(s, `M${x - W * 0.07} ${y - H * 0.03} L${x} ${y} L${x + W * 0.02} ${y - H * 0.06}`, p.cor ?? AMARELO, 30);
      return (tl, dur) => {
        const q = sai((tl - 0.2) / 0.7), op = 1 - lim((tl - (dur - 0.4)) / 0.4);
        corpo.setAttribute("stroke-dashoffset", (L * (1 - q)).toFixed(1));
        ponta.style.opacity = q > 0.95 ? "1" : "0"; s.style.opacity = f3(op);
        return `${f3(q)}${f3(op)}`;
      };
    },
  },
  circulo: {
    id: "circulo", nome: "Círculo desenhado", descricao: "Um círculo se desenha em volta do que importa na tela.",
    duracao: 2.5, camada: "sobre", padrao: { x: 0.5, y: 0.66, tamanho: 0.38, cor: "#FF5A5F" },
    campos: [{ chave: "x", rotulo: "Centro: horizontal", tipo: "fracao" }, { chave: "y", rotulo: "Centro: vertical", tipo: "fracao" },
      { chave: "tamanho", rotulo: "Largura", tipo: "fracao" }, { chave: "cor", rotulo: "Cor", tipo: "cor" }],
    montar: (raiz, p) => {
      const W = 1000, H = Math.round(1000 * (raiz.clientHeight || 1920) / (raiz.clientWidth || 1080));
      const s = svg(raiz, W, H);
      const cx = (p.x ?? 0.5) * W, cy = (p.y ?? 0.66) * H, rx = (p.tamanho ?? 0.38) * W, ry = rx * 0.26;
      // elipse desenhada à mão: começa e passa um pouco do ponto de partida
      const d = `M${cx + rx} ${cy} A ${rx} ${ry} -3 1 1 ${cx - rx} ${cy} A ${rx} ${ry} -3 1 1 ${cx + rx * 0.98} ${cy - ry * 0.35}`;
      const c = caminho(s, d, p.cor ?? "#FF5A5F", 22);
      const L = c.getTotalLength?.() || 2 * Math.PI * rx;
      c.setAttribute("stroke-dasharray", String(L));
      return (tl, dur) => {
        const q = sai((tl - 0.2) / 0.8), op = 1 - lim((tl - (dur - 0.4)) / 0.4);
        c.setAttribute("stroke-dashoffset", (L * (1 - q)).toFixed(1)); s.style.opacity = f3(op);
        return `${f3(q)}${f3(op)}`;
      };
    },
  },
  "zoom-impacto": {
    id: "zoom-impacto", nome: "Zoom de impacto", descricao: "A imagem dá um soco de zoom no rosto, na palavra forte, e volta. Sem texto, só ritmo.",
    duracao: 0.8, camada: "imagem", usaRosto: true, padrao: { forca: 0.16, centro: "rosto" },
    campos: [{ chave: "forca", rotulo: "Força", tipo: "fracao", min: 0.04, max: 0.4, passo: 0.01 }, CAMPO_DO_CENTRO],
  },
  // zoom de corte seco (05/10, pedido do Rodrigo): a imagem pula para mais perto de uma vez, fica e volta seca —
  // parece troca de câmera. Dá ritmo e disfarça a emenda entre dois trechos da mesma fala.
  "zoom-seco": {
    id: "zoom-seco", nome: "Zoom seco", descricao: "A imagem pula para mais perto de uma vez, fica e volta seca. Parece troca de câmera; dá ritmo e esconde a emenda.",
    duracao: 2.5, camada: "imagem", usaRosto: true, padrao: { forca: 0.25, centro: "rosto" },
    campos: [{ chave: "forca", rotulo: "Quanto aproxima", tipo: "fracao", min: 0.08, max: 0.6, passo: 0.01 }, CAMPO_DO_CENTRO],
  },
  // passo 2 (16/10): aproximação lenta — a câmera vai chegando no rosto durante a frase (sem volta: termine no corte)
  aproximacao: {
    id: "aproximacao", proDesde: "2026-10-16", nome: "Aproximação lenta", descricao: "A câmera vai chegando devagar no seu rosto durante a frase, como num filme. Termine no corte ou num zoom seco.",
    duracao: 4, camada: "imagem", usaRosto: true, padrao: { forca: 0.14, centro: "rosto" },
    campos: [{ chave: "forca", rotulo: "Quanto chega perto", tipo: "fracao", min: 0.04, max: 0.4, passo: 0.01 }, CAMPO_DO_CENTRO],
  },
  flash: {
    id: "flash", fixo: true, nome: "Flash", descricao: "Um clarão branco rápido marca a virada do vídeo.",
    duracao: 0.5, camada: "sobre", padrao: { cor: "#FFFFFF" },
    campos: [{ chave: "cor", rotulo: "Cor", tipo: "cor" }],
    montar: (raiz, p) => {
      const f = el(raiz, "div", `position:absolute;inset:0;background:${p.cor ?? "#fff"}`);
      return (tl, dur) => { const k = 1 - lim(tl / dur); f.style.opacity = f3(k); return f3(k); };
    },
  },
  progresso: {
    id: "progresso", nome: "Barra de progresso", descricao: "Linha fina no topo mostra quanto falta do vídeo. Segura a pessoa até o fim.",
    duracao: 0, inteira: true, camada: "sobre", padrao: { cor: AZUL },
    campos: [{ chave: "cor", rotulo: "Cor", tipo: "cor" }],
    montar: (raiz, p, e, ctx) => {
      const trilho = el(raiz, "div", `position:absolute;left:0;right:0;top:0;height:${16 * e}px;background:rgba(255,255,255,.25)`);
      const b = el(trilho, "div", `height:100%;width:0;background:${p.cor ?? AZUL}`);
      return (_tl, _dur, tg) => { const w = lim(tg / Math.max(0.1, ctx.duracaoVideo)); b.style.width = `${(w * 100).toFixed(2)}%`; return (w * 100).toFixed(1); };
    },
  },
  // passo 5 (16/10): tarjas de cinema (estilo Filme antigo) — duas faixas pretas, em cima e embaixo
  "tarjas-de-cinema": {
    id: "tarjas-de-cinema", proDesde: "2026-10-16", fixo: true, nome: "Tarjas de cinema", descricao: "Duas faixas pretas, em cima e embaixo, como tela de cinema. Ficam o trecho todo (no estilo Filme antigo, o vídeo inteiro).",
    duracao: 10, camada: "sobre", padrao: { altura: 0.075 },
    campos: [{ chave: "altura", rotulo: "Altura de cada faixa", tipo: "fracao", min: 0.03, max: 0.2, passo: 0.005 }],
    montar: (raiz, p) => {
      const h = f3(entre(Number(p.altura ?? 0.075), 0.03, 0.2) * 100);
      el(raiz, "div", `position:absolute;left:0;right:0;top:0;height:${h}%;background:#000`);
      el(raiz, "div", `position:absolute;left:0;right:0;bottom:0;height:${h}%;background:#000`);
      return () => "t";
    },
  },
  pergunta: {
    id: "pergunta", nome: "Pergunta ao agente", descricao: "A pergunta feita ao agente aparece num balão de chat.",
    duracao: 3.5, camada: "sobre", padrao: { titulo: "VOCÊ → GUARDI", subtitulo: "O que eu confiro antes de entrar em espaço confinado?", cor: AZUL },
    campos: [{ chave: "titulo", rotulo: "Quem fala com quem", tipo: "texto" }, { chave: "subtitulo", rotulo: "Pergunta", tipo: "texto" }, { chave: "cor", rotulo: "Cor do topo", tipo: "cor" }],
    montar: (raiz, p, e) => {
      const b = el(raiz, "div", `position:absolute;left:8%;right:8%;top:16%;background:#fff;border-radius:${60 * e}px;padding:${48 * e}px ${58 * e}px;box-shadow:0 ${50 * e}px ${150 * e}px rgba(0,0,0,.35);font:600 ${62 * e}px/1.3 ${SORA};color:#111`);
      el(b, "div", `font:700 ${46 * e}px ${MONO};color:${p.cor ?? AZUL};margin-bottom:${18 * e}px`, p.titulo ?? "");
      el(b, "div", "", p.subtitulo ?? "");
      return (tl, dur) => {
        const q = sai((tl - 0.1) / 0.45), op = Math.min(q, 1 - lim((tl - (dur - 0.4)) / 0.4));
        b.style.transform = `translateY(${((1 - q) * 150 * e).toFixed(1)}px) scale(${f3(0.92 + 0.08 * q)})`; b.style.opacity = f3(op);
        return `${f3(q)}${f3(op)}`;
      };
    },
  },
  checklist: {
    id: "checklist", nome: "Lista que se marca", descricao: "Itens aparecem um a um e ganham o visto. Para resumir o que o agente entregou.",
    duracao: 3.5, camada: "sobre", padrao: { itens: ["Bateria carregada", "Detector calibrado", "Teste feito"], cor: "#4DE38A" },
    campos: [{ chave: "itens", rotulo: "Itens (um por linha, até 5)", tipo: "lista" }, { chave: "cor", rotulo: "Cor do visto", tipo: "cor" }],
    montar: (raiz, p, e) => {
      const box = el(raiz, "div", `position:absolute;left:9%;right:9%;top:22%;display:flex;flex-direction:column;gap:${30 * e}px;font:800 ${66 * e}px ${POPPINS};color:#fff`);
      const linhas = (p.itens ?? []).slice(0, 5).map((txt) => {
        const l = el(box, "div", `display:flex;align-items:center;gap:${40 * e}px;background:rgba(0,0,0,.6);border-radius:${40 * e}px;padding:${30 * e}px ${46 * e}px`);
        const v = el(l, "span", `flex:none;width:${80 * e}px;height:${80 * e}px;border-radius:50%;border:${10 * e}px solid ${p.cor ?? "#4DE38A"};display:grid;place-items:center;font-size:${50 * e}px;color:#0b0b0c;box-sizing:border-box`);
        el(l, "span", "", txt);
        return { l, v };
      });
      const marcas = temposDaLista(p, linhas.length);
      return (tl, dur) => {
        const sa = lim((tl - (dur - 0.4)) / 0.4);
        let ass = "";
        linhas.forEach(({ l, v }, i) => {
          // 15/10: com os tempos da fala, o item entra um pouco antes de ser dito e marca quando é dito
          const q = sai((tl - (marcas[i] - 0.4)) / 0.3), ok = tl > marcas[i];
          l.style.opacity = f3(Math.min(q, 1 - sa)); l.style.transform = `translateX(${((1 - q) * -100 * e).toFixed(1)}px)`;
          v.style.background = ok ? (p.cor ?? "#4DE38A") : "transparent"; v.textContent = ok ? "✓" : "";
          ass += `${f3(q)}${ok ? 1 : 0}`;
        });
        return `${ass}${f3(sa)}`;
      };
    },
  },
  cta: {
    id: "cta", fixo: true, nome: "Chamada final com logo", descricao: "Fechamento com a marca e a ação: comentar, seguir ou clicar. Entra no fim do vídeo.",
    duracao: 3, camada: "sobre",
    padrao: { marca: "SUA MARCA", titulo: "Comente QUERO e receba o link", destaque: "QUERO", subtitulo: "seusite.com.br",
      cor: "#FFFFFF", cor_destaque: AMARELO, cor_botao: "#FFFFFF", cor_texto_botao: "#111111", tamanho_botao: 1, tamanho_logo: 0.42, logo_x: 0, logo_y: 0 },
    // 06/10: logo de verdade (PNG transparente fica recortado), cor de cada parte e tamanho do botão
    campos: [{ chave: "midia", rotulo: "Logo (imagem PNG)", tipo: "midia", aceita: ["imagem"] },
      { chave: "tamanho_logo", rotulo: "Tamanho do logo", tipo: "fracao", min: 0.12, max: 0.9, passo: 0.01 },
      { chave: "logo_x", rotulo: "Logo para o lado (arraste o logo na prévia)", tipo: "fracao", min: -0.5, max: 0.5, passo: 0.01 },
      { chave: "logo_y", rotulo: "Logo para cima/baixo", tipo: "fracao", min: -0.5, max: 0.5, passo: 0.01 },
      { chave: "marca", rotulo: "Marca em texto (sem logo; - tira)", tipo: "texto" }, { chave: "titulo", rotulo: "Chamada", tipo: "texto" },
      { chave: "cor", rotulo: "Cor da chamada", tipo: "cor" },
      { chave: "destaque", rotulo: "Palavras em destaque (vírgula separa)", tipo: "texto" }, { chave: "cor_destaque", rotulo: "Cor da palavra em destaque", tipo: "cor" },
      { chave: "subtitulo", rotulo: "Botão / link (- tira)", tipo: "texto" },
      { chave: "cor_botao", rotulo: "Cor do botão", tipo: "cor" }, { chave: "cor_texto_botao", rotulo: "Cor do texto do botão", tipo: "cor" },
      { chave: "tamanho_botao", rotulo: "Tamanho do botão", tipo: "fracao", min: 0.5, max: 1.8, passo: 0.05 }],
    montar: (raiz, p, e, ctx) => {
      const box = el(raiz, "div", `position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${54 * e}px;background:rgba(10,10,12,.84)`);
      const logo = p.midia ? ctx.midias?.[p.midia]?.url : undefined;
      // 06/10: o logo se move livre (arrastando na prévia): logo_x/logo_y em frações do quadro, a partir do lugar dele
      const solto = `position:relative;left:${f3((Number(p.logo_x) || 0) * 1080 * e)}px;top:${f3((Number(p.logo_y) || 0) * 1920 * e)}px`;
      if (logo) {
        const i = el(box, "img", `display:block;width:${entre(Number(p.tamanho_logo) || 0.42, 0.12, 0.9) * 100}%;max-height:30%;height:auto;object-fit:contain;${solto}`) as HTMLImageElement;
        i.src = logo; i.dataset.parte = "logo";
      } else if (p.marca && p.marca.trim() !== "-") (el(box, "div", `font:700 ${118 * e}px ${MONO};color:#fff;${solto}`, p.marca) as HTMLElement).dataset.parte = "logo";
      const chamada = el(box, "div", `font:800 ${76 * e}px/1.25 ${SORA};color:${p.cor || "#fff"};text-align:center;padding:0 12%`);
      // destaque: uma ou várias palavras/trechos separados por vírgula, todos na cor do destaque
      const titulo = p.titulo ?? "", baixo = titulo.toLowerCase();
      const trechos = (p.destaque ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      const marcas: [number, number][] = [];
      for (const t of trechos) {
        let k = baixo.indexOf(t.toLowerCase());
        while (k >= 0) { if (!marcas.some(([a, b]) => k < b && k + t.length > a)) marcas.push([k, k + t.length]); k = baixo.indexOf(t.toLowerCase(), k + t.length); }
      }
      marcas.sort((a, b) => a[0] - b[0]);
      let ult = 0;
      for (const [a, b] of marcas) { chamada.append(titulo.slice(ult, a)); el(chamada, "span", `color:${p.cor_destaque || AMARELO}`, titulo.slice(a, b)); ult = b; }
      chamada.append(titulo.slice(ult));
      if (p.subtitulo && p.subtitulo.trim() !== "-") {
        const k = entre(Number(p.tamanho_botao) || 1, 0.5, 1.8);
        el(box, "div", `font:700 ${54 * e * k}px ${SORA};color:${p.cor_texto_botao || "#111"};background:${p.cor_botao || "#fff"};border-radius:99px;padding:${30 * e * k}px ${76 * e * k}px;max-width:88%;text-align:center;box-sizing:border-box`, p.subtitulo);
      }
      return (tl, dur) => {
        const q = sai(tl / 0.5), op = Math.min(q, 1 - lim((tl - (dur - 0.3)) / 0.3));
        box.style.opacity = f3(op); box.style.transform = `scale(${f3(1.06 - 0.06 * q)})`;
        return `${f3(op)}`;
      };
    },
  },
  // cena animada livre (06/10): HTML + desenhar(t) escrito pela Cora ou um dos modelos (lib/video/motion.ts)
  motion: {
    id: "motion", fixo: true, nome: "Cena animada", descricao: "Uma cena inteira em motion graphics (abertura, app em cena, tipografia, número) ou escrita do zero pela Cora.",
    duracao: 4.5, camada: "sobre", padrao: { modelo: "abertura" },
    campos: [],
    montar: (raiz, p, e, ctx) => montarMotion(raiz, p as Record<string, unknown>, e, ctx.midias, ctx.proporcao),
  },
  // ---------- 2ª leva (03/10): escolhidas no catálogo 2
  "imagem-por-cima": {
    id: "imagem-por-cima", nome: "Imagem com moldura", descricao: "Uma imagem (print, gráfico, logo, foto) entra na frase certa, com moldura, sem cobrir o rosto.",
    duracao: 3, camada: "sobre", padrao: { y: 0.08, largura: 0.8, cor: "#FFFFFF" },
    campos: [{ chave: "midia", rotulo: "Imagem", tipo: "midia", aceita: ["imagem"] }, { chave: "y", rotulo: "Altura na tela", tipo: "fracao", max: 0.7 },
      { chave: "largura", rotulo: "Largura", tipo: "fracao", min: 0.3, max: 1 }, { chave: "cor", rotulo: "Cor da borda", tipo: "cor" }],
    montar: (raiz, p, e, ctx) => {
      const L = p.largura ?? 0.8, url = p.midia ? ctx.midias?.[p.midia]?.url : undefined;
      const caixa = el(raiz, "div", `position:absolute;left:${((1 - L) / 2) * 100}%;width:${L * 100}%;top:${(p.y ?? 0.08) * 100}%;border-radius:${28 * e}px;overflow:hidden;border:${6 * e}px solid ${p.cor ?? "#fff"};box-shadow:0 ${28 * e}px ${80 * e}px rgba(0,0,0,.5);background:#16161b;line-height:0`);
      if (url) { const i = el(caixa, "img", "display:block;width:100%;height:auto"); i.src = url; }
      else el(caixa, "div", `display:grid;place-items:center;aspect-ratio:4/3;font:700 ${46 * e}px ${SORA};color:rgba(255,255,255,.55);line-height:1.2`, "Escolha a imagem");
      return (tl, dur) => {
        const q = sai((tl - 0.05) / 0.4), op = Math.min(q, 1 - lim((tl - (dur - 0.35)) / 0.35));
        caixa.style.opacity = f3(op); caixa.style.transform = `translateY(${((1 - q) * 60 * e).toFixed(1)}px) scale(${f3(0.94 + 0.06 * q)})`;
        return `${f3(q)}${f3(op)}`;
      };
    },
  },
  "cartao-agente": {
    id: "cartao-agente", nome: "Cartão do agente", descricao: "Foto do agente, nome e função, entrando com um salto. Quando o agente é citado.",
    duracao: 3, camada: "sobre", padrao: { titulo: "Nome", subtitulo: "O QUE FAZ", y: 0.16, cor: AZUL },
    campos: [{ chave: "foto", rotulo: "Foto (vazio = inicial do nome)", tipo: "midia", aceita: ["imagem"] }, { chave: "titulo", rotulo: "Nome", tipo: "texto" },
      { chave: "subtitulo", rotulo: "Função", tipo: "texto" }, { chave: "cor", rotulo: "Cor da bolinha", tipo: "cor" }, { chave: "y", rotulo: "Altura na tela", tipo: "fracao", max: 0.85 }],
    montar: (raiz, p, e, ctx) => {
      const k = el(raiz, "div", `position:absolute;left:8%;right:8%;top:${(p.y ?? 0.16) * 100}%;display:flex;align-items:center;gap:${44 * e}px;background:rgba(14,14,18,.9);border:${3 * e}px solid rgba(255,255,255,.14);border-radius:${70 * e}px;padding:${40 * e}px ${48 * e}px;box-shadow:0 ${30 * e}px ${90 * e}px rgba(0,0,0,.45)`);
      avatar(k, p, 190 * e, ctx);
      const txt = el(k, "div", `min-width:0`);
      el(txt, "div", `font:800 ${70 * e}px/1.1 ${SORA};color:#fff`, p.titulo ?? "");
      if (p.subtitulo) el(txt, "div", `font:700 ${38 * e}px ${MONO};color:${AZUL_CLARO};letter-spacing:.08em;margin-top:${10 * e}px`, p.subtitulo);
      return (tl, dur) => {
        const op = Math.min(lim(tl / 0.25), 1 - lim((tl - (dur - 0.35)) / 0.35));
        k.style.opacity = f3(op); k.style.transform = `scale(${f3(0.6 + 0.4 * mola((tl - 0.05) / 0.6))})`;
        return `${f3(op)}${f3(mola((tl - 0.05) / 0.6))}`;
      };
    },
  },
  "agente-responde": {
    id: "agente-responde", nome: "Agente responde", descricao: "A foto do agente com um balão onde a resposta vai sendo digitada. Mostra o agente trabalhando.",
    duracao: 4, camada: "sobre", padrao: { titulo: "Guardi", subtitulo: "Achei 3 itens para conferir: bateria, calibração e teste antes do uso.", y: 0.14, cor: AZUL },
    campos: [{ chave: "foto", rotulo: "Foto (vazio = inicial do nome)", tipo: "midia", aceita: ["imagem"] }, { chave: "titulo", rotulo: "Nome do agente", tipo: "texto" },
      { chave: "subtitulo", rotulo: "Resposta", tipo: "texto" }, { chave: "cor", rotulo: "Cor da bolinha", tipo: "cor" }, { chave: "y", rotulo: "Altura na tela", tipo: "fracao", max: 0.8 }],
    montar: (raiz, p, e, ctx) => {
      const r = el(raiz, "div", `position:absolute;left:7%;right:7%;top:${(p.y ?? 0.14) * 100}%;display:flex;gap:${30 * e}px;align-items:flex-start`);
      avatar(r, p, 130 * e, ctx);
      const b = el(r, "div", `flex:1;background:#fff;border-radius:${14 * e}px ${60 * e}px ${60 * e}px ${60 * e}px;padding:${36 * e}px ${44 * e}px;font:600 ${50 * e}px/1.35 ${SORA};color:#111;min-height:${70 * e}px;box-shadow:0 ${30 * e}px ${90 * e}px rgba(0,0,0,.35)`);
      const txt = p.subtitulo ?? "";
      return (tl, dur) => {
        const op = Math.min(lim(tl / 0.25), 1 - lim((tl - (dur - 0.35)) / 0.35));
        const digita = Math.max(0.6, Math.min(2.4, dur - 1.4));
        const n = Math.floor(lim((tl - 0.4) / digita) * txt.length);
        const cursor = n < txt.length && Math.floor(tl * 3) % 2 === 1 ? "▌" : "";
        b.textContent = txt.slice(0, n) + cursor; r.style.opacity = f3(op);
        return `${n}${cursor}${f3(op)}`;
      };
    },
  },
  "icone-desenha": {
    id: "icone-desenha", nome: "Ícone que se desenha", descricao: "Um ícone se desenha sozinho e se completa, como numa explicação à mão.",
    duracao: 3.5, camada: "sobre", padrao: { icone: "calendario", rotulo: "", x: 0.5, y: 0.32, tamanho: 0.5, cor: "#4DE38A" },
    campos: [{ chave: "icone", rotulo: "Ícone", tipo: "escolha", opcoes: Object.entries(ICONES).map(([valor, i]) => ({ valor, rotulo: i.nome })) },
      { chave: "rotulo", rotulo: "Texto embaixo (opcional)", tipo: "texto" }, { chave: "cor", rotulo: "Cor do destaque", tipo: "cor" },
      { chave: "x", rotulo: "Centro: horizontal", tipo: "fracao" }, { chave: "y", rotulo: "Centro: vertical", tipo: "fracao" }, { chave: "tamanho", rotulo: "Tamanho", tipo: "fracao", min: 0.2, max: 0.9 }],
    montar: (raiz, p, e) => {
      const ic = ICONES[p.icone ?? ""] ?? ICONES.calendario, T = p.tamanho ?? 0.5;
      const box = el(raiz, "div", `position:absolute;left:${((p.x ?? 0.5) - T / 2) * 100}%;width:${T * 100}%;top:${(p.y ?? 0.32) * 100}%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;gap:${24 * e}px`);
      const area = el(box, "div", "position:relative;width:100%;aspect-ratio:1");
      const s = svg(area, 100, 100);
      const tracos = [...ic.traco.map((d) => ({ d, cor: "#fff" })), ...ic.destaque.map((d) => ({ d, cor: p.cor ?? "#4DE38A" }))].map(({ d, cor }) => {
        const c = caminho(s, d, cor, 4.5); c.setAttribute("pathLength", "1"); c.setAttribute("stroke-dasharray", "1"); c.setAttribute("stroke-dashoffset", "1");
        c.style.filter = `drop-shadow(0 ${4 * e}px ${10 * e}px rgba(0,0,0,.55))`; return c;
      });
      const rot = p.rotulo ? el(box, "div", `font:800 ${64 * e}px ${SORA};color:#fff;text-align:center;text-shadow:0 ${6 * e}px ${24 * e}px rgba(0,0,0,.6)`, p.rotulo) : null;
      const nBase = ic.traco.length;
      return (tl, dur) => {
        const op = 1 - lim((tl - (dur - 0.4)) / 0.4);
        let ass = "";
        tracos.forEach((c, i) => {
          const q = i < nBase ? sai((tl - 0.15 - i * 0.15) / 1) : sai((tl - 1.3 - (i - nBase) * 0.4) / 0.35);
          c.setAttribute("stroke-dashoffset", f3(1 - q)); ass += f3(q);
        });
        if (rot) rot.style.opacity = f3(sai((tl - 0.9) / 0.4));
        box.style.opacity = f3(op);
        return `${ass}${f3(op)}`;
      };
    },
  },
  "letreiro-mascara": {
    id: "letreiro-mascara", nome: "Palavra revelada", descricao: "A palavra sobe letra a letra por trás de uma máscara e ganha um sublinhado.",
    duracao: 2.5, camada: "sobre", padrao: { titulo: "ATENÇÃO", y: 0.38, cor: AMARELO },
    campos: [{ chave: "titulo", rotulo: "Palavra", tipo: "texto" }, { chave: "cor", rotulo: "Cor do sublinhado", tipo: "cor" }, { chave: "y", rotulo: "Altura na tela", tipo: "fracao" }],
    montar: (raiz, p, e) => {
      const box = el(raiz, "div", `position:absolute;left:4%;right:4%;top:${(p.y ?? 0.38) * 100}%;transform:translateY(-50%);text-align:center;font:400 ${200 * e}px/1 ${ANTON};color:#fff;letter-spacing:.03em;text-transform:uppercase;text-shadow:0 ${10 * e}px ${40 * e}px rgba(0,0,0,.5)`);
      const linha = el(box, "div", "white-space:nowrap");
      const letras = [...(p.titulo ?? "")].map((l) => el(el(linha, "span", "display:inline-block;clip-path:inset(-.4em -.15em -.25em -.15em);vertical-align:bottom;padding:0 .01em"), "span", "display:inline-block", l === " " ? " " : l));
      const sub = el(box, "div", `height:${16 * e}px;background:${p.cor ?? AMARELO};margin:${18 * e}px auto 0;width:0;border-radius:${8 * e}px`);
      return (tl, dur) => {
        let ass = "";
        letras.forEach((l, i) => { const q = sai((tl - 0.1 - i * 0.06) / 0.32); l.style.transform = `translateY(${((1 - q) * 140).toFixed(1)}%)`; ass += f3(q); });
        const u = sai((tl - 0.2 - letras.length * 0.06) / 0.4), op = 1 - lim((tl - (dur - 0.35)) / 0.35);
        sub.style.width = `${(u * 70).toFixed(1)}%`; box.style.opacity = f3(op);
        return `${ass}${f3(u)}${f3(op)}`;
      };
    },
  },
  "letreiro-espacado": {
    id: "letreiro-espacado", nome: "Letras que se juntam", descricao: "A palavra começa com as letras bem espaçadas e elas se aproximam até assentar.",
    duracao: 2.5, camada: "sobre", padrao: { titulo: "CLAREZA", y: 0.4, cor: "#FFFFFF" },
    campos: [{ chave: "titulo", rotulo: "Palavra ou frase curta", tipo: "texto" }, { chave: "cor", rotulo: "Cor", tipo: "cor" }, { chave: "y", rotulo: "Altura na tela", tipo: "fracao" }],
    montar: (raiz, p, e) => {
      const t = el(raiz, "div", `position:absolute;left:0;right:0;top:${(p.y ?? 0.4) * 100}%;transform:translateY(-50%);text-align:center;white-space:nowrap;font:800 ${118 * e}px ${SORA};color:${p.cor ?? "#fff"};text-shadow:0 ${8 * e}px ${32 * e}px rgba(0,0,0,.55)`, p.titulo ?? "");
      return (tl, dur) => {
        const q = sai((tl - 0.05) / 1.3), op = Math.min(lim(tl / 0.3), 1 - lim((tl - (dur - 0.35)) / 0.35));
        t.style.letterSpacing = `${((1 - q) * 0.9).toFixed(3)}em`; t.style.opacity = f3(op);
        return `${f3(q)}${f3(op)}`;
      };
    },
  },
  scanner: {
    id: "scanner", fixo: true, nome: "Faixa de luz", descricao: "Uma faixa de luz varre a tela para destacar um recurso, como um scanner.",
    duracao: 1.8, camada: "sobre", padrao: { cor: "#47A6E1" },
    campos: [{ chave: "cor", rotulo: "Cor da luz", tipo: "cor" }],
    montar: (raiz, p) => {
      const c = p.cor ?? "#47A6E1";
      const z = el(raiz, "div", `position:absolute;top:-10%;bottom:-10%;width:34%;background:linear-gradient(90deg,transparent,${c}8c,rgba(255,255,255,.8),${c}8c,transparent);mix-blend-mode:screen;transform:skewX(-14deg)`);
      return (tl, dur) => {
        const q = sai(tl / Math.max(0.4, dur - 0.2));
        z.style.left = `${(-45 + q * 150).toFixed(2)}%`; z.style.opacity = q >= 1 ? "0" : "1";
        return f3(q);
      };
    },
  },
  imagem: {
    id: "imagem", nome: "Imagem solta", descricao: "Uma imagem da Mídia por cima do vídeo, sem moldura (PNG transparente fica recortado). Mova e mude o tamanho na prévia.",
    duracao: 3, camada: "sobre", padrao: { largura: 0.6, x: 0.5, y: 0.5 },
    campos: [{ chave: "midia", rotulo: "Imagem", tipo: "midia", aceita: ["imagem"] }, { chave: "largura", rotulo: "Largura", tipo: "fracao", min: 0.05, max: 1 },
      { chave: "x", rotulo: "Centro: horizontal", tipo: "fracao" }, { chave: "y", rotulo: "Centro: vertical", tipo: "fracao" }],
    montar: (raiz, p, e, ctx) => {
      const url = p.midia ? ctx.midias?.[p.midia]?.url : undefined;
      const caixa = el(raiz, "div", `position:absolute;left:${(p.x ?? 0.5) * 100}%;top:${(p.y ?? 0.5) * 100}%;width:${(p.largura ?? 0.6) * 100}%;transform:translate(-50%,-50%);line-height:0`);
      if (url) el(caixa, "img", "display:block;width:100%;height:auto").src = url;
      else el(caixa, "div", `display:grid;place-items:center;aspect-ratio:4/3;border:${4 * e}px dashed rgba(255,255,255,.6);border-radius:${20 * e}px;font:700 ${44 * e}px ${SORA};color:rgba(255,255,255,.7);line-height:1.2`, "Escolha a imagem");
      return (tl, dur) => { const op = Math.min(lim(tl / 0.15), 1 - lim((tl - (dur - 0.15)) / 0.15)); caixa.style.opacity = f3(op); return f3(op); };
    },
  },
  "caixa-pergunta": {
    id: "caixa-pergunta", nome: "Caixa de perguntas (Stories)", descricao: "A caixinha de perguntas do Instagram, igual à do Stories: a chamada na faixa de cima e a pergunta do seguidor embaixo. Aparece sem animação.",
    duracao: 4, camada: "sobre", padrao: { titulo: "Me faça uma pergunta", subtitulo: "Como sei se o meu detector está em dia?", fundo: "instagram", y: 0.09, cor: "#1F89CA" },
    campos: [{ chave: "titulo", rotulo: "Chamada (faixa de cima)", tipo: "texto" }, { chave: "subtitulo", rotulo: "Pergunta do seguidor", tipo: "texto" },
      { chave: "foto", rotulo: "Foto do perfil (vazio = sem foto)", tipo: "midia", aceita: ["imagem"] },
      { chave: "fundo", rotulo: "Cor da faixa", tipo: "escolha", opcoes: [{ valor: "instagram", rotulo: "Instagram (degradê)" }, { valor: "cor", rotulo: "Cor escolhida" }, { valor: "branco", rotulo: "Branca" }] },
      { chave: "cor", rotulo: "Cor (quando 'Cor escolhida')", tipo: "cor" }, { chave: "y", rotulo: "Altura na tela", tipo: "fracao", max: 0.8 }],
    montar: (raiz, p, e, ctx) => {
      const faixa = p.fundo === "branco" ? "#FFFFFF" : p.fundo === "cor" ? `linear-gradient(135deg,${p.cor ?? AZUL},${p.cor ?? AZUL}cc)` : "linear-gradient(135deg,#833AB4,#FD1D1D 60%,#FCAF45)";
      const corDaChamada = p.fundo === "branco" ? "#262626" : "#FFFFFF";
      const url = p.foto ? ctx.midias?.[p.foto]?.url : undefined;
      const card = el(raiz, "div", `position:absolute;left:12%;right:12%;top:${(p.y ?? 0.09) * 100}%;background:#fff;border-radius:${46 * e}px;box-shadow:0 ${30 * e}px ${90 * e}px rgba(0,0,0,.35);text-align:center;transform-origin:50% 0`);
      if (url) {
        const av = el(card, "div", `position:absolute;left:50%;top:${-62 * e}px;width:${124 * e}px;height:${124 * e}px;margin-left:${-62 * e}px;border-radius:50%;overflow:hidden;border:${8 * e}px solid #fff;box-sizing:border-box;background:#ddd;z-index:1`);
        el(av, "img", "width:100%;height:100%;object-fit:cover;display:block").src = url;
      }
      el(card, "div", `background:${faixa};border-radius:${46 * e}px ${46 * e}px 0 0;padding:${(url ? 78 : 34) * e}px ${48 * e}px ${32 * e}px;font:500 ${42 * e}px/1.3 ${PESADA};color:${corDaChamada};${p.fundo === "branco" ? `border-bottom:${3 * e}px solid #efefef;` : ""}`, p.titulo ?? "");
      const perg = el(card, "div", `padding:${42 * e}px ${50 * e}px ${48 * e}px;font:500 ${60 * e}px/1.25 ${PESADA};color:#262626`, p.subtitulo ?? "");
      // como no Stories: sem animação, aparece e some (pedido de 03/10)
      return () => "1";
    },
  },
  // ---------- molduras: o vídeo sai da tela cheia para uma janela (o motor encolhe e move o vídeo; aqui, o fundo em volta)
  moldura: {
    id: "moldura", fixo: true, nome: "Apresentador em moldura", descricao: "O vídeo encolhe para uma moldura sobre um fundo da marca, abrindo espaço para um título; depois volta à tela cheia. O texto nunca cobre o vídeo.",
    duracao: 4.5, camada: "sobre", fundo: true, padrao: { titulo: "3 PASSOS", destaque: "ANTES", subtitulo: "DE ENTRAR", x: 0.7, y: 0.68, largura: 0.5, altura: 0.5, foco: 0.4, fundo: "escuro", cor: "#22D3EE" },
    janela: (p) => janelaDosParametros(p), alca: (p) => janelaDosParametros(p),
    campos: [{ chave: "titulo", rotulo: "Linha 1", tipo: "texto" }, { chave: "destaque", rotulo: "Linha 2 (em destaque)", tipo: "texto" }, { chave: "subtitulo", rotulo: "Linha 3", tipo: "texto" },
      { chave: "cor", rotulo: "Cor do destaque", tipo: "cor" }, { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: OPCOES_DE_FUNDO },
      ...CAMPOS_DA_JANELA],
    montar: (raiz, p, e) => montarMoldura(raiz, p, e, (area, fs, tema) => {
      const box = el(area, "div", `font:400 ${fs(150)}px/1.04 ${ANTON};color:${tema.texto};text-transform:uppercase`);
      for (const [txt, cor] of [[p.titulo, tema.texto], [p.destaque, p.cor ?? "#22D3EE"], [p.subtitulo, tema.texto]] as const) if (txt) el(box, "div", `color:${cor}`, txt);
      return (q) => { box.style.opacity = f3(lim((q - 0.55) / 0.45)); box.style.transform = `translateY(${((1 - lim((q - 0.55) / 0.45)) * 40 * e).toFixed(1)}px)`; return f3(q); };
    }),
  },
  // cartão arredondado sobre preto (06/10, referências da Vinci): o que está na tela (de preferência um trecho de
  // apoio, foto ou vídeo de outra fase) encolhe para um cartão; a legenda continua por cima
  cartao: {
    id: "cartao", fixo: true, nome: "Cartão sobre preto", descricao: "A imagem da tela encolhe para um cartão de cantos redondos sobre fundo preto, com a legenda por cima. Para fotos e trechos de apoio, como nos perfis de marca.",
    duracao: 3, camada: "sobre", fundo: true, padrao: { x: 0.5, y: 0.45, largura: 0.96, altura: 0.5, foco: 0.4, fundo: "preto" },
    janela: (p) => janelaDosParametros(p), alca: (p) => janelaDosParametros(p),
    campos: [{ chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: OPCOES_DE_FUNDO }, ...CAMPOS_DA_JANELA],
    montar: (raiz, p, e) => montarMoldura(raiz, p, e, () => () => ""),
  },
  "moldura-cartoes": {
    id: "moldura-cartoes", fixo: true, nome: "Moldura + quadro de explicação", descricao: "Você vai para uma moldura e o resto da tela vira um quadro de explicação: título em duas linhas e os itens entrando quando você fala cada um, com o da vez em destaque. Quadros seguidos mantêm você na moldura. O quadro nunca cobre o vídeo.",
    duracao: 6, camada: "sobre", fundo: true, padrao: { titulo: "", destaque: "", itens: ["Ligue o detector", "Faça o teste", "Libere a entrada"], tipo: "lista", destacar: "sim", arranjo: "", x: 0.5, y: 0.72, largura: 0.84, altura: 0.44, foco: 0.35, fundo: "dnos-escuro", cor: AZUL },
    janela: (p) => janelaDosParametros(p), alca: (p) => janelaDosParametros(p),
    campos: [{ chave: "rotulo", rotulo: "Rótulo pequeno acima do título (opcional)", tipo: "texto" },
      { chave: "titulo", rotulo: "Título: linha 1 (opcional)", tipo: "texto" }, { chave: "destaque", rotulo: "Título: linha 2, na cor (opcional)", tipo: "texto" },
      { chave: "itens", rotulo: "Itens (um por linha, até 5; \"lampada: Ideia\" põe um ícone)", tipo: "lista" },
      { chave: "tipo", rotulo: "Desenho", tipo: "escolha", opcoes: [{ valor: "lista", rotulo: "Lista" }, { valor: "passos", rotulo: "Passos ligados por uma linha" }] },
      { chave: "destacar", rotulo: "Destacar o item que está sendo dito", tipo: "sim_nao" },
      { chave: "cor", rotulo: "Cor do destaque", tipo: "cor" }, { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: OPCOES_DE_FUNDO },
      { chave: "arranjo", rotulo: "Onde você fica", tipo: "escolha", opcoes: OPCOES_DE_ARRANJO },
      { chave: "apoio", rotulo: "Frase de apoio ao lado da moldura (\"Um passo | de cada vez\"; opcional)", tipo: "texto" },
      ...CAMPOS_DA_JANELA],
    montar: (raiz, p, e, ctx) => montarMoldura(raiz, p, e, (area, fs, tema, dur) => montarQuadroDeExplicacao(area, p, e, fs, tema, dur), ctx),
  },
  "convite-aula": {
    id: "convite-aula", nome: "Convite com play", descricao: "Um cartão com a aula (miniatura com o play pulsando), o rótulo e o título, e o botão \"Saiba mais\" que um cursor vem clicar. Para o convite final: aula gratuita, lista, material.",
    duracao: 5, camada: "sobre", quadroParado: "editado", padrao: { rotulo: "AULA GRATUITA", titulo: "Como conferir o seu detector", subtitulo: "Assista hoje, sem custo", botao: "Saiba mais", cursor: "sim", fundo: "dnos-escuro", cor: AZUL },
    exemplos: ["titulo", "subtitulo"],
    campos: [{ chave: "rotulo", rotulo: "Rótulo (\"-\" = sem)", tipo: "texto" }, { chave: "titulo", rotulo: "Título", tipo: "texto" }, { chave: "subtitulo", rotulo: "Linha de baixo (opcional)", tipo: "texto" },
      { chave: "midia", rotulo: "Miniatura (imagem; vazio = fundo da marca)", tipo: "midia", aceita: ["imagem"] },
      { chave: "botao", rotulo: "Botão (\"-\" = sem)", tipo: "texto" }, { chave: "cursor", rotulo: "Cursor clicando no botão", tipo: "sim_nao" },
      { chave: "fundo", rotulo: "Visual", tipo: "escolha", opcoes: [{ valor: "dnos-escuro", rotulo: "Escuro" }, { valor: "dnos-claro", rotulo: "Claro" }] },
      { chave: "cor", rotulo: "Cor do destaque", tipo: "cor" }, { chave: "x", rotulo: "Centro: horizontal", tipo: "fracao" }, { chave: "y", rotulo: "Topo do cartão", tipo: "fracao" }],
    montar: (raiz, p, e, ctx) => montarConviteAula(raiz, p, e, ctx),
  },
  // metáfora em 3D (21/11): a pessoa na moldura e, no espaço livre, um objeto que se abre em peças; cada peça acende com
  // o que ela significa quando a fala diz (metaforas-3d.ts)
  "metafora-3d": {
    id: "metafora-3d", fixo: true, nome: "Metáfora em 3D", descricao: "Você vai para uma moldura e um objeto 3D se abre em peças ao lado (vista explodida); cada peça acende com o que ela significa quando você fala. Para explicar com metáfora: o detector é um carro (motor = sensor, combustível = calibração…).",
    duracao: 8, camada: "sobre", fundo: true, padrao: { objeto: "carro", pecas: "motor: o sensor | combustivel: a calibração | volante: o procedimento | motorista: você", rotulo: "", titulo: "", destaque: "",
      arranjo: "", x: 0.5, y: 0.72, largura: 0.84, altura: 0.44, foco: 0.35, fundo: "dnos-escuro", cor: AZUL },
    janela: (p) => janelaDosParametros(p), alca: (p) => janelaDosParametros(p),
    campos: [{ chave: "objeto", rotulo: "Objeto", tipo: "escolha", opcoes: Object.values(OBJETOS_DA_METAFORA).map((o) => ({ valor: o.id, rotulo: o.nome })) },
      { chave: "pecas", rotulo: "Peças e o que significam (\"motor: o sensor | combustivel: a calibração\"; na ordem da fala)", tipo: "texto" },
      { chave: "rotulo", rotulo: "Rótulo acima do título (opcional)", tipo: "texto" }, { chave: "titulo", rotulo: "Título: linha 1 (opcional)", tipo: "texto" },
      { chave: "destaque", rotulo: "Título: linha 2, na cor (opcional)", tipo: "texto" },
      { chave: "cor", rotulo: "Cor do destaque", tipo: "cor" }, { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: OPCOES_DE_FUNDO },
      { chave: "arranjo", rotulo: "Onde você fica", tipo: "escolha", opcoes: OPCOES_DE_ARRANJO }, ...CAMPOS_DA_JANELA],
    montar: (raiz, p, e, ctx) => montarMoldura(raiz, p, e, (area, fs, tema, dur) => montarMetafora3D(area, p, e, fs, tema, dur), ctx),
  },
  // cena pronta (26/11): a pessoa na moldura e, no espaço livre, uma animação do catálogo do Remocn (MIT) desenhada
  // pelo nosso motor com a peça de compatibilidade (cenas-prontas/): frase palavra por palavra, gráfico de barras com
  // mola ou um agente de IA trabalhando. Some junto com a moldura.
  "cena-pronta": {
    id: "cena-pronta", fixo: true, nome: "Cena pronta", descricao: "Você vai para a moldura e, ao lado, roda uma animação pronta: a frase entrando palavra por palavra, um gráfico de barras que sobe com mola ou um agente de IA trabalhando (pergunta, plano, ferramentas e a resposta).",
    duracao: 5, camada: "sobre", fundo: true,
    padrao: { cena: "texto", props: "", titulo: "", barras: "", pergunta: "", plano: "", passos: "", resposta: "", arranjo: "", x: 0.5, y: 0.72, largura: 0.84, altura: 0.44, foco: 0.35, fundo: "dnos-escuro", cor: AZUL },
    janela: (p) => janelaDosParametros(p), alca: (p) => janelaDosParametros(p),
    campos: [{ chave: "cena", rotulo: "Cena", tipo: "escolha", opcoes: CENAS_PRONTAS.map((c) => ({ valor: c.valor, rotulo: c.rotulo })) },
      { chave: "props", rotulo: "Campos da animação do catálogo (JSON)", tipo: "texto" },
      { chave: "titulo", rotulo: "Frase (cena frase) ou título do painel (cena agente)", tipo: "texto" },
      { chave: "barras", rotulo: "Barras (cena gráfico): \"Jan 18 | Fev 31 | Mar 47\"", tipo: "texto" },
      { chave: "pergunta", rotulo: "Pergunta ao agente", tipo: "texto" },
      { chave: "plano", rotulo: "Plano do agente (\"Comparar o funil | Separar por canal\")", tipo: "texto" },
      { chave: "passos", rotulo: "Ferramentas (\"grafico: Consultar o funil — 7 dias | banco: Rodar a consulta\")", tipo: "texto" },
      { chave: "resposta", rotulo: "Resposta (\"Título | frase | - item | - item\")", tipo: "texto" },
      { chave: "cor", rotulo: "Cor do destaque", tipo: "cor" }, { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: OPCOES_DE_FUNDO },
      { chave: "arranjo", rotulo: "Onde você fica", tipo: "escolha", opcoes: [...OPCOES_DE_ARRANJO, { valor: "cheia", rotulo: "Tela cheia: só a animação" }] }, ...CAMPOS_DA_JANELA],
    montar: (raiz, p, e, ctx) => p.arranjo === "cheia" ? montarTelaCheia(raiz, p, (area, dur) => montarCenaPronta(area, p, dur))
      : montarMoldura(raiz, p, e, (area, _fs, _tema, dur) => montarCenaPronta(area, p, dur), ctx),
  },
  // ---------- 3ª leva (04/10): o formato dos anúncios com telas e palavras grandes
  // luz (15/10, do Creator Studio reescrito): a sala escurece e quem fala fica aceso (holofote), ou a luz cai de vez
  // e volta (apagão). Sem tirar o fundo, o escuro abre um círculo de luz no rosto (a linha do tempo diz onde ele
  // está); com o fundo tirado e "atrás da pessoa", só a sala escurece e a pessoa fica inteira acesa.
  holofote: {
    id: "holofote", proDesde: "2026-10-15", nome: "Holofote", descricao: "A sala escurece e só quem fala fica aceso; uma palavra grande pode aparecer no escuro. Para a frase mais importante.",
    duracao: 2.5, camada: "sobre", usaRosto: true, padrao: { titulo: "", forca: 0.78, cor: "#FFFFFF" },
    campos: [{ chave: "titulo", rotulo: "Palavra no escuro (vazio = sem)", tipo: "texto" }, { chave: "forca", rotulo: "Quanto escurece", tipo: "fracao", min: 0.4, max: 0.95, passo: 0.01 },
      { chave: "cor", rotulo: "Cor da palavra", tipo: "cor" }],
    montar: (raiz, p, e) => montarLuz(raiz, p, e, "holofote"),
  },
  apagao: {
    id: "apagao", proDesde: "2026-10-15", nome: "Apagão", descricao: "A luz cai de uma vez na frase forte e volta na seguinte; a palavra bate no escuro. Para virada ou revelação.",
    duracao: 1.6, camada: "sobre", usaRosto: true, padrao: { titulo: "", forca: 0.93, cor: "#FFFFFF" },
    campos: [{ chave: "titulo", rotulo: "Palavra no escuro (vazio = sem)", tipo: "texto" }, { chave: "forca", rotulo: "Quanto escurece", tipo: "fracao", min: 0.6, max: 1, passo: 0.01 },
      { chave: "cor", rotulo: "Cor da palavra", tipo: "cor" }],
    montar: (raiz, p, e) => montarLuz(raiz, p, e, "apagao"),
  },
  // quadro parado (15/10): a imagem congela enquanto a fala segue, com rótulos apontando para a pessoa; ou uma linha
  // passa e revela o vídeo editado por cima do quadro bruto. O quadro vem do motor (quadro_url); na prévia do editor
  // ele não existe, então aparecem só os rótulos/linha por cima do vídeo andando, com um aviso.
  congelar: {
    id: "congelar", proDesde: "2026-10-15", fixo: true, nome: "Congelar com rótulos", descricao: "A imagem congela enquanto a fala continua e rótulos apontam para quem fala. Para apresentar alguém ou destacar um detalhe.",
    duracao: 2.5, camada: "sobre", usaRosto: true, quadroParado: "editado", padrao: { rotulos: "Técnico de segurança | 15 anos de campo", cor: AZUL },
    campos: [{ chave: "rotulos", rotulo: "Rótulos (separe com |, até 3)", tipo: "texto" }, { chave: "cor", rotulo: "Cor da linha", tipo: "cor" }],
    montar: (raiz, p, e) => montarCongelar(raiz, p, e),
  },
  "antes-depois": {
    id: "antes-depois", proDesde: "2026-10-15", fixo: true, nome: "Antes e depois", descricao: "Uma linha atravessa a tela e troca o vídeo bruto pelo editado. Para mostrar o que a edição (ou o produto) faz.",
    duracao: 2.5, camada: "sobre", quadroParado: "bruto", padrao: { antes: "ANTES", depois: "DEPOIS" },
    campos: [{ chave: "antes", rotulo: "Rótulo do lado bruto", tipo: "texto" }, { chave: "depois", rotulo: "Rótulo do lado editado", tipo: "texto" }],
    montar: (raiz, p, e) => montarAntesDepois(raiz, p, e),
  },
  // 15/10 (2), do Creator Studio reescrito: a parede de palavras, a tela do app com você na frente, a parede de capas
  // e o comentário com resposta. As três primeiras nascem "atrás da pessoa" (com o fundo tirado, você fica na frente).
  "parede-palavras": {
    id: "parede-palavras", proDesde: "2026-10-15", fixo: true, atrasDaPessoa: true, nome: "Parede de palavras", descricao: "Uma parede de palavras gigantes repetidas, umas cheias e outras vazadas, andando atrás de você; a palavra troca quando você a fala. Para o gancho ou a tese.",
    duracao: 3.5, camada: "sobre", padrao: { palavras: "TODO | DIA", cor: "#F2EDE4", fundo: "escuro", atras_da_pessoa: "sim" },
    campos: [{ chave: "palavras", rotulo: "Palavras (separe com |; trocam quando você fala cada uma)", tipo: "texto" }, { chave: "cor", rotulo: "Cor das letras", tipo: "cor" },
      { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: [{ valor: "escuro", rotulo: "Escurece a sala" }, { valor: "nenhum", rotulo: "Só as palavras" }] },
      { chave: "atras_da_pessoa", rotulo: "Atrás da pessoa (precisa tirar o fundo)", tipo: "sim_nao" }],
    montar: (raiz, p, e) => montarParedeDePalavras(raiz, p, e),
  },
  "tela-de-fundo": {
    id: "tela-de-fundo", proDesde: "2026-10-15", fixo: true, atrasDaPessoa: true, nome: "Tela de fundo", descricao: "A tela do app ocupa o fundo e você fica na frente dela (com o fundo tirado). Para mostrar a ferramenta enquanto fala dela.",
    duracao: 4, camada: "sobre", padrao: { fundo: "claro", y: 0.3, largura: 0.9, atras_da_pessoa: "sim" },
    campos: [{ chave: "midia", rotulo: "Tela do app (imagem)", tipo: "midia", aceita: ["imagem"] },
      { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: [{ valor: "claro", rotulo: "Claro" }, { valor: "escuro", rotulo: "Escuro" }, { valor: "azul", rotulo: "Azul" }] },
      { chave: "y", rotulo: "Altura da tela", tipo: "fracao" }, { chave: "largura", rotulo: "Largura da tela", tipo: "fracao", min: 0.5, max: 1 },
      { chave: "atras_da_pessoa", rotulo: "Atrás da pessoa (precisa tirar o fundo)", tipo: "sim_nao" }],
    montar: (raiz, p, e, ctx) => montarTelaDeFundo(raiz, p, e, ctx),
  },
  "parede-capas": {
    id: "parede-capas", proDesde: "2026-10-15", fixo: true, atrasDaPessoa: true, nome: "Parede de capas", descricao: "As capas dos seus vídeos viram uma grade na parede atrás de você, com as visualizações reais. Para prova social.",
    duracao: 3.5, camada: "sobre", padrao: { capas: "", numeros: "", atras_da_pessoa: "sim" },
    campos: [{ chave: "capas", rotulo: "Capas (até 9)", tipo: "midias", max: 9 },
      { chave: "numeros", rotulo: "Visualizações reais, na mesma ordem (ex.: 1,07M | 534K); vazio = sem número", tipo: "texto" },
      { chave: "atras_da_pessoa", rotulo: "Atrás da pessoa (precisa tirar o fundo)", tipo: "sim_nao" }],
    montar: (raiz, p, e, ctx) => montarParedeDeCapas(raiz, p, e, ctx),
  },
  "comentario-resposta": {
    id: "comentario-resposta", proDesde: "2026-10-15", nome: "Comentário com resposta", descricao: "Ao lado do rosto, o comentário se digita, ganha um coração e a sua resposta com o link chega. Para o \"comente X\" no meio ou no fim do vídeo.",
    duracao: 3.5, camada: "sobre", padrao: { comentario: "DETECTOR", resposta: "Te mandei o link", botao: "Abrir link", cor: AMARELO, x: 0.07, y: 0.66 },
    campos: [{ chave: "comentario", rotulo: "O comentário (a palavra do comente)", tipo: "texto" }, { chave: "resposta", rotulo: "Sua resposta", tipo: "texto" },
      { chave: "botao", rotulo: "Botão (\"-\" = sem)", tipo: "texto" }, { chave: "foto", rotulo: "Sua foto (opcional)", tipo: "midia", aceita: ["imagem"] },
      { chave: "cor", rotulo: "Cor do botão", tipo: "cor" }, { chave: "x", rotulo: "Lado (esquerda)", tipo: "fracao" }, { chave: "y", rotulo: "Altura", tipo: "fracao" }],
    montar: (raiz, p, e, ctx) => montarComentarioResposta(raiz, p, e, ctx),
  },
  // passo 1 (15/10): parede de manchetes (atrás da pessoa) e celular 3D ao lado (no lado livre do rosto)
  clone: {
    id: "clone", proDesde: "2026-10-15", fixo: true, atrasDaPessoa: true, nome: "Clone", descricao: "Cópias de você aparecem ao seu lado, uma de cada vez, e somem juntas. Para \"eu faço o trabalho de 3\" ou uma lista de papéis.",
    duracao: 3, camada: "sobre", padrao: { copias: 2, atras_da_pessoa: "sim" },
    campos: [{ chave: "copias", rotulo: "Quantas cópias (1 a 4)", tipo: "numero", min: 1, max: 4, passo: 1 }],
    // as cópias são feitas no motor (a pessoa recortada, deslocada); a camada não desenha nada
    montar: () => () => "",
  },
  "moldura-rompida": {
    id: "moldura-rompida", proDesde: "2026-10-15", fixo: true, atrasDaPessoa: true, nome: "Moldura que você rompe", descricao: "O vídeo encolhe para um cartão e você sai dele: a cabeça passa por cima da borda. Para chamar atenção num momento forte.",
    duracao: 3.5, camada: "sobre", padrao: { x: 0.5, y: 0.66, largura: 0.86, altura: 0.46, foco: 0.7, fundo: "escuro", atras_da_pessoa: "sim" },
    janela: (p) => janelaDosParametros(p),
    campos: [{ chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: OPCOES_DE_FUNDO }, ...CAMPOS_DA_JANELA],
    montar: (raiz, p, e) => montarMoldura(raiz, p, e, () => () => ""),
  },
  "adesivo-congelado": {
    id: "adesivo-congelado", proDesde: "2026-10-15", fixo: true, recortaPessoa: true, quadroParado: "editado", nome: "Adesivo congelado", descricao: "A imagem congela e você vira um adesivo recortado, com contorno branco e anotações à mão em volta. Para apresentar alguém com personalidade.",
    duracao: 3, camada: "sobre", padrao: { rotulos: "eu, antes do café | 15 anos de campo", fundo: "kraft" },
    campos: [{ chave: "rotulos", rotulo: "Anotações (separe com |, até 3)", tipo: "texto" },
      { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: [{ valor: "kraft", rotulo: "Papel kraft" }, { valor: "escuro", rotulo: "Escuro" }, { valor: "claro", rotulo: "Claro" }] }],
    montar: (raiz, p, e) => montarAdesivo(raiz, p, e),
  },
  orbita: {
    id: "orbita", proDesde: "2026-10-15", escalaPropria: true, atrasDaPessoa: true, duasCamadas: true, nome: "Órbita", descricao: "As capas dos seus vídeos giram em volta de você, passando por trás e pela frente. Para prova social com movimento.",
    duracao: 4, camada: "sobre", usaRosto: true, padrao: { capas: "", numeros: "", atras_da_pessoa: "sim" },
    campos: [{ chave: "capas", rotulo: "Capas (até 8)", tipo: "midias", max: 8 },
      { chave: "numeros", rotulo: "Visualizações reais, na mesma ordem (vazio = sem número)", tipo: "texto" },
      { chave: "atras_da_pessoa", rotulo: "Passa atrás da pessoa (precisa tirar o fundo)", tipo: "sim_nao" }],
    montar: (raiz, p, e, ctx) => montarOrbita(raiz, p, e, ctx),
  },
  "parede-manchetes": {
    id: "parede-manchetes", proDesde: "2026-10-15", fixo: true, atrasDaPessoa: true, nome: "Parede de manchetes", descricao: "Manchetes de jornal batem e ficam presas na parede atrás de você, uma a uma. Para notícia, tendência ou \"todo mundo está falando disso\".",
    duracao: 3.5, camada: "sobre", padrao: { manchetes: "Conferir o detector antes do uso evita susto | Equipe treinada trabalha com mais segurança | Calibração em dia faz diferença no campo", fundo: "escuro", atras_da_pessoa: "sim" },
    campos: [{ chave: "manchetes", rotulo: "Manchetes (separe com |, até 6; reais ou claramente de exemplo)", tipo: "texto" },
      { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: [{ valor: "escuro", rotulo: "Escurece a sala" }, { valor: "nenhum", rotulo: "Só as manchetes" }] },
      { chave: "atras_da_pessoa", rotulo: "Atrás da pessoa (precisa tirar o fundo)", tipo: "sim_nao" }],
    montar: (raiz, p, e) => montarParedeDeManchetes(raiz, p, e),
  },
  "celular-3d": {
    id: "celular-3d", proDesde: "2026-10-15", nome: "Celular 3D ao lado", descricao: "Um celular em 3D voa para o lado livre de você mostrando a tela do app; os toques caem nas palavras que você fala. Para mostrar um app ou um fluxo.",
    duracao: 4, camada: "sobre", usaRosto: true, padrao: { toques: "" },
    campos: [{ chave: "midia", rotulo: "Tela do celular (imagem)", tipo: "midia", aceita: ["imagem"] },
      { chave: "toques", rotulo: "Palavras em que o dedo toca (separe com |; vazio = sem toque)", tipo: "texto" }],
    montar: (raiz, p, e, ctx) => montarCelular3D(raiz, p, e, ctx),
  },
  // passo 2 (16/10): números rolando, gráfico que cresce, pilha de cartões, plaquinhas (aproximação lenta: junto dos zooms)
  odometro: {
    id: "odometro", proDesde: "2026-10-16", nome: "Números rolando", descricao: "Cada dígito gira como um contador mecânico e para no lugar, um depois do outro. Para faturamento, seguidores, resultado.",
    duracao: 3, camada: "sobre", padrao: { valor: 12480, prefixo: "", sufixo: "", rotulo: "HORAS DE TRABALHO SEGURO", cor: AMARELO },
    campos: [{ chave: "valor", rotulo: "Número", tipo: "numero", min: 0, max: 1e9, passo: 1 }, { chave: "prefixo", rotulo: "Antes do número (ex.: R$)", tipo: "texto" },
      { chave: "sufixo", rotulo: "Depois do número (ex.: %, mil)", tipo: "texto" }, { chave: "rotulo", rotulo: "Rótulo", tipo: "texto" }, { chave: "cor", rotulo: "Cor do rótulo", tipo: "cor" }],
    montar: (raiz, p, e) => montarOdometro(raiz, p, e),
  },
  grafico: {
    id: "grafico", proDesde: "2026-10-16", nome: "Gráfico que cresce", descricao: "Barras sobem uma depois da outra (a última em destaque) ou uma linha se desenha subindo. Para crescimento e comparação, com números reais.",
    duracao: 3.5, camada: "sobre", padrao: { titulo: "Calibrações por mês", barras: "Jan 120 | Fev 180 | Mar 310 | Abr 640", tipo: "barras", prefixo: "", sufixo: "", cor: AZUL },
    campos: [{ chave: "titulo", rotulo: "Título", tipo: "texto" }, { chave: "barras", rotulo: "Valores: rótulo e número, separados por | (até 7)", tipo: "texto" },
      { chave: "tipo", rotulo: "Tipo", tipo: "escolha", opcoes: [{ valor: "barras", rotulo: "Barras" }, { valor: "linha", rotulo: "Linha" }] },
      { chave: "prefixo", rotulo: "Antes do número", tipo: "texto" }, { chave: "sufixo", rotulo: "Depois do número", tipo: "texto" }, { chave: "cor", rotulo: "Cor de destaque", tipo: "cor" }],
    montar: (raiz, p, e) => montarGrafico(raiz, p, e),
  },
  "pilha-cartoes": {
    id: "pilha-cartoes", proDesde: "2026-10-16", nome: "Pilha de cartões", descricao: "Cada cartão cai em cima do anterior quando você diz o item, formando uma pilha. Para passos, motivos ou erros numerados.",
    duracao: 4, camada: "sobre", padrao: { cartoes: "Vistoria | Calibração | Equipe pronta", cor: AZUL },
    campos: [{ chave: "cartoes", rotulo: "Cartões (separe com |, até 5)", tipo: "texto" }, { chave: "cor", rotulo: "Cor do número", tipo: "cor" }],
    montar: (raiz, p, e) => montarPilhaDeCartoes(raiz, p, e),
  },
  plaquinhas: {
    id: "plaquinhas", proDesde: "2026-10-16", nome: "Plaquinhas", descricao: "Etiquetas curtas aparecem em volta do seu rosto, uma de cada vez, apontando para você, e andam junto quando você se mexe. Para apresentar quem fala ou listar atributos.",
    duracao: 3.5, camada: "sobre", usaRosto: true, rastreia: true, padrao: { rotulos: "Técnico de segurança | 15 anos de campo | Instrutor", cor: AMARELO, segue: "sim" },
    campos: [{ chave: "rotulos", rotulo: "Plaquinhas (separe com |, até 4)", tipo: "texto" }, { chave: "cor", rotulo: "Cor", tipo: "cor" }, { chave: "segue", rotulo: "Segue a pessoa", tipo: "sim_nao" }],
    montar: (raiz, p, e) => montarPlaquinhas(raiz, p, e),
  },
  // passo 6 (16/10): rastreio — seguem a pessoa quadro a quadro
  "etiqueta-corpo": {
    id: "etiqueta-corpo", proDesde: "2026-10-16", fixo: true, usaRosto: true, rastreia: true, nome: "Etiqueta presa no corpo", descricao: "Uma etiqueta com um traço até o seu ombro (ou peito, ou cabeça) que anda junto quando você se mexe. Para nome, cargo ou um dado sobre você.",
    duracao: 3, camada: "sobre", padrao: { rotulo: "Detector de gases", ponto: "ombro-direito", cor: AMARELO, segue: "sim" },
    campos: [{ chave: "rotulo", rotulo: "Texto da etiqueta", tipo: "texto" },
      { chave: "ponto", rotulo: "Presa em", tipo: "escolha", opcoes: [{ valor: "ombro-direito", rotulo: "Ombro (direita da tela)" }, { valor: "ombro-esquerdo", rotulo: "Ombro (esquerda da tela)" }, { valor: "peito", rotulo: "Peito" }, { valor: "cabeca", rotulo: "Cabeça" }] },
      { chave: "cor", rotulo: "Cor", tipo: "cor" }, { chave: "segue", rotulo: "Segue a pessoa", tipo: "sim_nao" }],
    montar: (raiz, p, e) => montarEtiquetaNoCorpo(raiz, p, e),
  },
  "cartoes-ligados": {
    id: "cartoes-ligados", proDesde: "2026-10-16", fixo: true, usaRosto: true, rastreia: true, nome: "Cartões ligados", descricao: "Até 4 cartões nos cantos, cada um ligado a você por uma linha que acompanha o seu corpo; entram quando você fala deles. Para atributos, ferramentas ou etapas ligadas a você.",
    duracao: 4, camada: "sobre", padrao: { cartoes: "NR-33 | NR-35 | Espaço confinado", cor: "#4DE38A", segue: "sim" },
    campos: [{ chave: "cartoes", rotulo: "Cartões (separe com |, até 4)", tipo: "texto" }, { chave: "cor", rotulo: "Cor da linha", tipo: "cor" }, { chave: "segue", rotulo: "Segue a pessoa", tipo: "sim_nao" }],
    montar: (raiz, p, e) => montarCartoesLigados(raiz, p, e),
  },
  "palavra-gigante": {
    id: "palavra-gigante", nome: "Palavra gigante", descricao: "Uma palavra enorme passa pela tela (atravessa, entra e para, ou surge no lugar), misturando letra reta com itálico e, se quiser, uma imagem na mesma linha. Fica ótima atrás da pessoa.",
    duracao: 3.5, camada: "sobre", padrao: { titulo: "VIDA", destaque: "mais", y: 0.42, tamanho: 330, lado: "esquerda", movimento: "atravessa", cor: AMARELO },
    campos: [{ chave: "titulo", rotulo: "Palavra em letra reta (\"-\" = sem)", tipo: "texto" }, { chave: "destaque", rotulo: "Palavra em itálico (\"-\" = sem)", tipo: "texto" },
      { chave: "midia", rotulo: "Imagem na linha (opcional: logo, ícone, produto)", tipo: "midia", aceita: ["imagem"] },
      { chave: "movimento", rotulo: "Movimento", tipo: "escolha", opcoes: [{ valor: "atravessa", rotulo: "Atravessa a tela" }, { valor: "entra-e-fica", rotulo: "Entra e para no meio" }, { valor: "surge", rotulo: "Surge no lugar" }] },
      // 16/10 (pedido do Rodrigo): velocidade da passagem, sem mexer na duração. 1× (vazio) = atravessa em toda a duração;
      // 2× = em metade dela, 3× = num terço. Passa UMA vez: depois o resto do bloco fica sem a palavra
      { chave: "velocidade", rotulo: "Velocidade da passagem", tipo: "escolha", opcoes: [{ valor: "", rotulo: "1×" }, { valor: "1.5", rotulo: "1,5×" }, { valor: "2", rotulo: "2×" }, { valor: "3", rotulo: "3×" }] },
      { chave: "lado", rotulo: "Direção", tipo: "escolha", opcoes: [{ valor: "esquerda", rotulo: "Para a esquerda" }, { valor: "direita", rotulo: "Para a direita" }, { valor: "sobe", rotulo: "De baixo para cima" }, { valor: "desce", rotulo: "De cima para baixo" }] },
      { chave: "cor", rotulo: "Cor do itálico", tipo: "cor" }, { chave: "y", rotulo: "Altura na tela", tipo: "fracao" },
      { chave: "tamanho", rotulo: "Tamanho da letra", tipo: "numero", min: 120, max: 600, passo: 10 }],
    montar: (raiz, p, e, ctx) => {
      const W = raiz.clientWidth || 1080 * e, H = raiz.clientHeight || 1920 * e, T = entre(Number(p.tamanho ?? 330), 80, 800) * e;
      const img = p.midia ? ctx.midias?.[p.midia] : undefined;
      const linha = el(raiz, "div", `position:absolute;left:0;top:0;white-space:nowrap;display:flex;align-items:baseline;gap:${T * 0.12}px;transform-origin:50% 50%;text-shadow:0 ${12 * e}px ${50 * e}px rgba(0,0,0,.35)`);
      // "-" tira a palavra (vazio volta ao padrão): assim dá para passar só a imagem, ou só uma das palavras
      const reta = p.titulo?.trim() === "-" ? "" : p.titulo, italico = p.destaque?.trim() === "-" ? "" : p.destaque;
      if (reta) el(linha, "span", `font:900 ${T}px/0.9 ${PESADA};color:#fff;text-transform:uppercase;letter-spacing:-.02em`, reta);
      // imagem (logo, ícone, produto) na mesma linha, na altura das letras: entre as duas palavras ou sozinha
      if (img && img.tipo === "imagem") { const im = el(linha, "img", `height:${T * 0.86}px;width:auto;align-self:center;display:block`); im.src = img.url; }
      if (italico) el(linha, "span", `font:italic 400 ${T * 1.12}px/0.9 ${SERIFA};color:${p.cor ?? AMARELO};letter-spacing:-.01em`, italico);
      const lado = ["direita", "sobe", "desce"].includes(p.lado ?? "") ? p.lado! : "esquerda", mov = ["entra-e-fica", "surge"].includes(p.movimento ?? "") ? p.movimento! : "atravessa";
      const vertical = lado === "sobe" || lado === "desce";
      return (tl, dur) => {
        const L = linha.scrollWidth || W, h = linha.offsetHeight || T;
        // atravessar na horizontal é passar maior que a tela; nos outros casos, a palavra cabe na largura
        const s = !vertical && mov === "atravessa" ? 1 : Math.min(1, (0.92 * W) / L), Ls = L * s, hs = h * s;
        const cx0 = W / 2, cy0 = (p.y ?? 0.42) * H; // onde ela para (centro)
        const fora = { esquerda: [[W + Ls / 2, cy0], [-Ls / 2, cy0]], direita: [[-Ls / 2, cy0], [W + Ls / 2, cy0]],
          sobe: [[cx0, H + hs / 2], [cx0, -hs / 2]], desce: [[cx0, -hs / 2], [cx0, H + hs / 2]] }[lado] as [number, number][];
        const [ini, fim] = fora;
        let cx = cx0, cy = cy0, k = 1, borrao = 0, op = 1;
        if (mov === "atravessa") {
          // ritmo quase constante, com leve desaceleração no meio, onde dá para ler. Velocidade 2× = atravessa em metade da
          // duração, 3× num terço; passa uma vez só e sai (a ponta final fica fora da tela)
          const vel = Math.max(1, Number(p.velocidade) || 1), passada = dur / vel;
          const u = lim(tl / passada), v = 0.5 + (u - 0.5) * (0.6 + 0.4 * Math.abs(2 * u - 1));
          cx = ini[0] + v * (fim[0] - ini[0]); cy = ini[1] + v * (fim[1] - ini[1]);
          op = Math.min(lim(tl / 0.2), 1 - lim((tl - (dur - 0.2)) / 0.2));
        } else if (mov === "entra-e-fica") {
          const a = Math.min(0.7, dur / 3), z = Math.min(0.5, dur / 4);
          const qe = sai(tl / a), qs = lim((tl - (dur - z)) / z) ** 3;
          cx = ini[0] + qe * (cx0 - ini[0]) + qs * (fim[0] - cx0); cy = ini[1] + qe * (cy0 - ini[1]) + qs * (fim[1] - cy0);
        } else {
          const q = sai(tl / 0.5); k = 0.55 + 0.45 * q; borrao = (1 - q) * 24 * e;
          op = Math.min(q, 1 - lim((tl - (dur - 0.35)) / 0.35));
        }
        linha.style.transform = `translate(${(cx - L / 2).toFixed(1)}px,${(cy - h / 2).toFixed(1)}px) scale(${f3(s * k)})`;
        linha.style.opacity = f3(op); linha.style.filter = borrao > 0.1 ? `blur(${borrao.toFixed(1)}px)` : "";
        return `${cx.toFixed(1)}|${cy.toFixed(1)}|${f3(k)}|${f3(op)}`;
      };
    },
  },
  "telas-flutuantes": {
    id: "telas-flutuantes", nome: "Telas flutuantes", descricao: "Prints do produto entram flutuando em 3D e se empilham, um por vez, na ordem da fala. Use telas reais (gravação ou print).",
    duracao: 5, camada: "sobre", padrao: { x: 0.5, y: 0.62, largura: 0.66 },
    campos: [{ chave: "midia", rotulo: "Tela 1", tipo: "midia", aceita: ["imagem"] }, { chave: "midia2", rotulo: "Tela 2", tipo: "midia", aceita: ["imagem"] },
      { chave: "midia3", rotulo: "Tela 3 (opcional)", tipo: "midia", aceita: ["imagem"] }, { chave: "midia4", rotulo: "Tela 4 (opcional)", tipo: "midia", aceita: ["imagem"] },
      { chave: "largura", rotulo: "Largura das telas", tipo: "fracao", min: 0.3, max: 0.95 },
      { chave: "x", rotulo: "Centro: horizontal", tipo: "fracao" }, { chave: "y", rotulo: "Centro: vertical", tipo: "fracao" }],
    montar: (raiz, p, e, ctx) => {
      const ids = [p.midia, p.midia2, p.midia3, p.midia4].filter((x): x is string => !!x);
      const palco = el(raiz, "div", `position:absolute;left:${(p.x ?? 0.5) * 100}%;top:${(p.y ?? 0.62) * 100}%;width:${(p.largura ?? 0.66) * 100}%;transform:translate(-50%,-50%);perspective:${1800 * e}px;transform-style:preserve-3d`);
      const telas = (ids.length ? ids : [""]).map((id, i) => {
        const url = id ? ctx.midias?.[id]?.url : undefined;
        const t = el(palco, "div", `position:${i ? "absolute" : "relative"};left:0;top:0;width:100%;border-radius:${22 * e}px;overflow:hidden;background:#16161b;line-height:0;border:${3 * e}px solid rgba(255,255,255,.35);box-shadow:0 ${50 * e}px ${110 * e}px rgba(0,0,0,.55),0 ${8 * e}px ${24 * e}px rgba(0,0,0,.35);transform-origin:50% 60%;z-index:${i + 1}`);
        if (url) { const im = el(t, "img", "display:block;width:100%;height:auto"); im.src = url; }
        else el(t, "div", `display:grid;place-items:center;aspect-ratio:16/10;font:700 ${46 * e}px ${SORA};color:rgba(255,255,255,.55);line-height:1.2`, "Escolha as telas");
        return t;
      });
      return (tl, dur) => {
        const n = telas.length, passo = Math.max(0.45, (dur - 1) / n), saida = 1 - lim((tl - (dur - 0.4)) / 0.4);
        let ass = "";
        telas.forEach((t, i) => {
          const q = sai((tl - 0.1 - i * passo) / 0.6);  // chegada desta tela
          // quantas chegaram depois dela (com a mesma suavidade): cada uma empurra esta para trás e para cima
          let k = 0; for (let j = i + 1; j < n; j++) k += sai((tl - 0.1 - j * passo) / 0.6);
          const flutua = Math.sin(tl * 1.7 + i * 1.3) * 10 * e;
          const x = -k * 7, y = -k * 11, esc = 1 - k * 0.07;
          const ry = -16 - (1 - q) * 22, rx = 9 + (1 - q) * 12;
          t.style.transform = `translate(${(x + (1 - q) * 18).toFixed(2)}%,${(y + (1 - q) * 28).toFixed(2)}%) translateY(${flutua.toFixed(1)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${f3(esc * (0.86 + 0.14 * q))})`;
          // as de trás escurecem (sem ficar transparentes: uma por cima da outra, a de trás não aparece)
          t.style.opacity = f3(Math.min(q, saida)); t.style.filter = k > 0.01 ? `brightness(${f3(1 - Math.min(0.5, k * 0.22))})` : "";
          ass += `${f3(q)}${f3(k)}${flutua.toFixed(1)}`;
        });
        return `${ass}${f3(saida)}`;
      };
    },
  },
  "demo-e-pessoa": {
    id: "demo-e-pessoa", fixo: true, nome: "Demonstração + você", descricao: "A tela do produto (imagem ou vídeo) num cartão e você no resto da tela, no mesmo fundo, sem linha dura. Arraste e estique o cartão na prévia: no alto, você fica embaixo; embaixo, você vai para cima.",
    duracao: 6, camada: "sobre", fundo: true, padrao: { x: 0.5, y: 0.2, largura: 0.88, altura: 0.31, foco: 0.04, inicio_midia: 0, fundo: "escuro" },
    janela: (p) => arranjoDaDemo(p).voce,
    outra: (p) => { const a = arranjoDaDemo(p); return { janela: a.cartao, vem: [0, a.emCima ? -1.4 : 1.4] }; },
    alca: (p) => arranjoDaDemo(p).cartao,
    campos: [{ chave: "midia", rotulo: "Imagem ou vídeo da demonstração", tipo: "midia", aceita: ["imagem", "video"] },
      { chave: "x", rotulo: "Cartão: horizontal (ou arraste na prévia)", tipo: "fracao" }, { chave: "y", rotulo: "Cartão: vertical (no alto = você embaixo)", tipo: "fracao" },
      { chave: "largura", rotulo: "Cartão: largura", tipo: "fracao", min: 0.3, max: 1 }, { chave: "altura", rotulo: "Cartão: altura", tipo: "fracao", min: 0.12, max: 0.62 },
      { chave: "foco", rotulo: "Enquadrar o rosto (sobe / desce)", tipo: "fracao" },
      { chave: "inicio_midia", rotulo: "Vídeo da demonstração começa em (s)", tipo: "numero", min: 0, max: 36000, passo: 0.1 },
      { chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: OPCOES_DE_FUNDO }],
    montar: (raiz, p, e, ctx) => {
      const W = raiz.clientWidth || 1080, H = raiz.clientHeight || 1920;
      const { cartao: c, voce: v, emCima } = arranjoDaDemo(p), tema = TEMAS[p.fundo ?? ""] ?? TEMAS.escuro;
      const base = tema.paradas[1], mid = p.midia ? ctx.midias?.[p.midia] : undefined;
      // fundo do lado do cartão (com o furo dele) + uma faixa que esfuma a borda do seu vídeo naquele lado
      const s = svg(raiz, W, H), doc = raiz.ownerDocument, id = `dnos-demo-${++gradientes}`;
      const g = doc.createElementNS(SVG, "radialGradient"); g.setAttribute("id", id); g.setAttribute("cx", "0.25"); g.setAttribute("cy", emCima ? "0.05" : "0.95"); g.setAttribute("r", "0.9");
      tema.paradas.forEach((cor, i) => { const st = doc.createElementNS(SVG, "stop"); st.setAttribute("offset", String(i * 0.7)); st.setAttribute("stop-color", cor); g.appendChild(st); });
      const defs = doc.createElementNS(SVG, "defs"); defs.appendChild(g); s.appendChild(defs);
      const fundo = doc.createElementNS(SVG, "path"); fundo.setAttribute("fill", `url(#${id})`); fundo.setAttribute("fill-rule", "evenodd"); s.appendChild(fundo);
      const FX = 0.12 * H;
      const faixa = el(raiz, "div", `position:absolute;left:0;right:0;height:${FX}px;background:linear-gradient(${emCima ? "180deg" : "0deg"},${base},${base}00)`);
      const moldura = el(raiz, "div", `position:absolute;box-sizing:border-box;border-radius:${26 * e}px;border:${3 * e}px solid rgba(255,255,255,.3);box-shadow:0 ${40 * e}px ${90 * e}px rgba(0,0,0,.5);overflow:hidden;line-height:0`);
      if (mid && mid.tipo !== "video") { const im = el(moldura, "img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 0"); im.src = mid.url; }
      else if (!mid) el(moldura, "div", `position:absolute;inset:0;display:grid;place-items:center;background:#16161b;font:700 ${44 * e}px ${SORA};color:rgba(255,255,255,.55);line-height:1.2`, "Escolha a demonstração");
      return (tl, dur) => {
        const q = progressoDaJanela(tl, dur);
        // a borda do seu vídeo do lado do cartão, como o motor faz (a janela sai da tela cheia)
        const corte = emCima ? v.y * q : 1 - q * (1 - v.y - v.h);
        const x = c.x * W, w = c.w * W, h = c.h * H, y = (c.y + (emCima ? -1 : 1) * 1.4 * (1 - q) * c.h) * H, r = 26 * e;
        const lado = emCima ? `M0 0H${W}V${(corte * H).toFixed(1)}H0Z` : `M0 ${(corte * H).toFixed(1)}H${W}V${H}H0Z`;
        fundo.setAttribute("d", `${lado} M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`);
        fundo.style.opacity = f3(lim(q * 2.5));
        faixa.style.top = `${(emCima ? corte * H : corte * H - FX).toFixed(1)}px`; faixa.style.opacity = f3(lim(q * 2.5));
        Object.assign(moldura.style, { left: `${x}px`, top: `${y.toFixed(1)}px`, width: `${w}px`, height: `${h}px` });
        return `${f3(q)}`;
      };
    },
  },
  // vídeo de produto "modelo Notion" (28/11): a gravação do produto num cartão branco sobre o creme, com câmera por
  // área (vai de uma área da tela para outra, rápido, e para), título palavra a palavra e selo. O vídeo é desenhado
  // por baixo (como o Vídeo por cima); a camada pinta o creme em volta do cartão, o título, o selo e o logo.
  "janela-apresentador": {
    id: "janela-apresentador", fixo: true, letraPropria: true, usaRosto: true, nome: "Janela do apresentador", descricao: "Você numa janela no canto, por cima da cena inteira (frase, organograma, tela do produto). Cantos suaves ou cápsula; o rosto sempre no centro.",
    duracao: 5, camada: "sobre",
    padrao: { forma: "retangulo", canto: "direita", largura: 0.31, zoom: 2 },
    campos: [{ chave: "forma", rotulo: "Forma", tipo: "escolha", opcoes: [{ valor: "retangulo", rotulo: "Retângulo de cantos suaves" }, { valor: "capsula", rotulo: "Cápsula" }] },
      { chave: "canto", rotulo: "Onde (direita, esquerda, centro; + baixo)", tipo: "texto" },
      { chave: "largura", rotulo: "Largura", tipo: "fracao", min: 0.15, max: 0.6 },
      { chave: "zoom", rotulo: "Aproximar o rosto", tipo: "fracao", min: 1, max: 3, passo: 0.05 },
      { chave: "midia", rotulo: "Vídeo (vazio = o trecho da fala, no mesmo segundo)", tipo: "midia", aceita: ["video"] }],
    montar: (raiz, p) => montarSombraDaJanela(raiz, p as { forma?: string; canto?: string; largura?: number }),
  },
  "organograma-ao-vivo": {
    id: "organograma-ao-vivo", fixo: true, letraPropria: true, nome: "Organograma ao vivo", descricao: "Pessoas e agentes no mesmo organograma. A câmera desce pelo fio do pedido (que acende em azul), abre a entrega real com \"✓ aprovado por você\" e volta com o time inteiro aceso.",
    duracao: 10, camada: "sobre",
    padrao: { time: "Ana > Bruno, Nina, Carla | Bruno > Midas | Nina > Cora | Carla > Guardi", cargos: "Ana: Direção | Bruno: Comercial | Carla: Operação", caminho: "Ana > Nina > Cora",
      midia: "", entrega_texto: "", titulo: "", destaque: "", versao: "light", caminho_em: 1.5, entrega_em: 4, fim_em: 7 },
    campos: [{ chave: "time", rotulo: "Time (\"Chefe > Fulano, Agente | Fulano > Agente, Agente\")", tipo: "texto" }, { chave: "cargos", rotulo: "Cargos dos humanos (\"Nome: cargo | …\")", tipo: "texto" },
      { chave: "caminho", rotulo: "Caminho do pedido (\"Ana > Nina > Cora\")", tipo: "texto" },
      { chave: "midia", rotulo: "A entrega real (imagem)", tipo: "midia", aceita: ["imagem"] }, { chave: "entrega_texto", rotulo: "Selo da entrega (vazio = ✓ aprovado por você)", tipo: "texto" },
      { chave: "titulo", rotulo: "Título no alto", tipo: "texto" }, { chave: "destaque", rotulo: "Palavras em azul", tipo: "texto" },
      { chave: "versao", rotulo: "Versão", tipo: "escolha", opcoes: [{ valor: "light", rotulo: "Creme com pontos" }, { valor: "escura", rotulo: "Preto com pontos" }] },
      { chave: "caminho_em", rotulo: "A câmera começa a descer em (s)", tipo: "numero", min: 0, max: 60, passo: 0.1 },
      { chave: "entrega_em", rotulo: "A entrega abre em (s)", tipo: "numero", min: 0, max: 60, passo: 0.1 },
      { chave: "fim_em", rotulo: "Volta ao time inteiro em (s)", tipo: "numero", min: 0, max: 60, passo: 0.1 }],
    montar: (raiz, p, _e, ctx) => montarOrganograma(raiz, p as Record<string, never>, ctx as { midias?: Record<string, { url?: string; tipo?: string }> }),
  },
  "tela-de-produto": {
    id: "tela-de-produto", fixo: true, letraPropria: true, nome: "Tela de produto", descricao: "A gravação do produto num cartão branco sobre fundo claro, com a câmera indo de uma área da tela para outra, título no alto palavra a palavra e selo embaixo.",
    duracao: 5, camada: "sobre",
    padrao: { midia: "", inicio_midia: 0, velocidade: "1", trechos: "", areas: "", formato: "auto", chamada: false, chamada_dur: 1.8, titulo: "", destaque: "", selo: "", selo_em: 0.6 },
    campos: [{ chave: "midia", rotulo: "Gravação do produto", tipo: "midia", aceita: ["video"] },
      { chave: "inicio_midia", rotulo: "A gravação começa em (s)", tipo: "numero", min: 0, max: 36000, passo: 0.1 },
      { chave: "velocidade", rotulo: "Velocidade (corta a espera: 1,2× a 2,6×)", tipo: "numero", min: 0.5, max: 4, passo: 0.1 },
      { chave: "trechos", rotulo: "Trechos da gravação (\"começa dura velocidade | …\"; vazio = um só)", tipo: "texto" },
      { chave: "titulo", rotulo: "Título no alto", tipo: "texto" },
      { chave: "destaque", rotulo: "Palavras do título em azul (1 ou 2)", tipo: "texto" },
      { chave: "selo", rotulo: "Selo embaixo (curto)", tipo: "texto" },
      { chave: "chamada", rotulo: "Chamada: o título entra grande e encolhe enquanto a tela aparece", tipo: "sim_nao" },
      { chave: "chamada_dur", rotulo: "Duração da chamada (s)", tipo: "numero", min: 0.8, max: 4, passo: 0.1 },
      { chave: "areas", rotulo: "Câmera: áreas da tela (\"segundo: x0 y0 x1 y1 | …\", frações da gravação)", tipo: "texto" },
      { chave: "formato", rotulo: "Formato do cartão (auto = o da área da câmera; 16:9, 4:3, 1:1…)", tipo: "texto" }],
    montar: (raiz, p, _e, ctx) => {
      const desenho = montarTelaDeProduto(raiz, p as ParametrosDaTela, ctx as { midias?: Record<string, { aspecto?: number }> });
      return (tl) => desenho(tl);
    },
  },
  // ---- identidade da H&S para redes: logo embaixo, escura ou light
  "fundo-hs": {
    id: "fundo-hs", fixo: true, letraPropria: true, nome: "Fundo H&S", descricao: "Os 6 fundos da identidade: marinho com luz azul, marinho, azul H&S, claro com luz azul, claro e gelo. Vai por baixo de tudo.",
    duracao: 5, camada: "sobre", fundo: true,
    padrao: { fundo: "marinho-luz" },
    campos: [{ chave: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: Object.entries(FUNDOS_HS).map(([v, f]) => ({ valor: v, rotulo: f.nome })) }],
    montar: (raiz, p) => montarFundoHs(raiz, p as { fundo?: string }),
  },
  "marca-hs": {
    id: "marca-hs", fixo: true, letraPropria: true, nome: "Marca H&S (logo e exemplo)", descricao: "O logo da H&S embaixo e no centro em todo quadro e, se a tela for simulada, o rótulo \"exemplo\" no canto. Dura o vídeo inteiro.",
    duracao: 0, inteira: true, camada: "sobre",
    padrao: { versao: "escura", exemplo: false, logo: true },
    campos: [{ chave: "versao", rotulo: "Versão", tipo: "escolha", opcoes: [{ valor: "escura", rotulo: "Escura (logo branco)" }, { valor: "light", rotulo: "Light (logo colorido)" }] },
      { chave: "exemplo", rotulo: "Rótulo \"exemplo\" (tela simulada)", tipo: "sim_nao" }, { chave: "logo", rotulo: "Logo da H&S", tipo: "sim_nao" }],
    montar: (raiz, p) => montarMarcaHs(raiz, p as { versao?: string; exemplo?: boolean | string; logo?: boolean | string }),
  },
  "frase-grande": {
    id: "frase-grande", fixo: true, letraPropria: true, nome: "Frase grande", descricao: "Frase na letra da H&S com a palavra-chave forte no azul, palavra a palavra. A virada do vídeo e o fecho (com o logo do produto em cima).",
    duracao: 2.5, camada: "sobre",
    padrao: { titulo: "", destaque: "", subtitulo: "", versao: "escura", lado: "", midia: "", y: 0 },
    campos: [{ chave: "titulo", rotulo: "Frase (quebra de linha com Enter)", tipo: "texto" }, { chave: "destaque", rotulo: "Palavras em azul", tipo: "texto" },
      { chave: "subtitulo", rotulo: "Frase menor embaixo", tipo: "texto" },
      { chave: "versao", rotulo: "Versão", tipo: "escolha", opcoes: [{ valor: "escura", rotulo: "Escura" }, { valor: "light", rotulo: "Light" }] },
      { chave: "lado", rotulo: "Alinhamento (vazio = à esquerda; centro)", tipo: "texto" },
      { chave: "midia", rotulo: "Logo do produto em cima (imagem; fecho)", tipo: "midia", aceita: ["imagem"] }],
    montar: (raiz, p, _e, ctx) => montarFraseGrande(raiz, p as Record<string, never>, ctx as { midias?: Record<string, { url?: string; tipo?: string }> }),
  },
  "celular-notificacoes": {
    id: "celular-notificacoes", fixo: true, letraPropria: true, nome: "Celular com notificações dos agentes", descricao: "Um celular com o relógio andando e as notificações dos agentes chegando (a mais nova em cima): o time trabalhando sozinho.",
    duracao: 8, camada: "sobre",
    padrao: { passos: "0 07:00 | 2 08:12 Guardi: Resumo do dia pronto: 3 pontos. | 4.5 13:20 Cora: Vídeo da semana pronto para aprovar.", versao: "escura" },
    campos: [{ chave: "passos", rotulo: "Passos (\"segundo hora Agente: texto + Agente: texto | …\")", tipo: "texto" },
      { chave: "versao", rotulo: "Versão", tipo: "escolha", opcoes: [{ valor: "escura", rotulo: "Escura" }, { valor: "light", rotulo: "Light" }] }],
    montar: (raiz, p) => montarCelular(raiz, p as { passos?: string; versao?: string }),
  },
  "cartoes-aprovacao": {
    id: "cartoes-aprovacao", fixo: true, letraPropria: true, nome: "Cartões de aprovação", descricao: "Os pedidos de aprovação dos agentes chegando um a um (e-mail, pagamento, envio); no segundo escolhido, todos aprovados. Nada sai sem o seu OK.",
    duracao: 6, camada: "sobre",
    padrao: { aprovacoes: "0.3: E-MAIL · GUARDI :: Enviar a resposta para o cliente? :: Enviar | 1.5: VÍDEO · CORA :: Publicar o vídeo da semana? :: Publicar", aprovado_em: 0, versao: "escura", y: 0 },
    campos: [{ chave: "aprovacoes", rotulo: "Cartões (\"segundo: RÓTULO :: pergunta :: botão | …\")", tipo: "texto" },
      { chave: "aprovado_em", rotulo: "Segundo em que tudo fica aprovado (0 = nunca)", tipo: "numero", min: 0, max: 60, passo: 0.1 },
      { chave: "versao", rotulo: "Versão", tipo: "escolha", opcoes: [{ valor: "escura", rotulo: "Escura" }, { valor: "light", rotulo: "Light" }] }],
    montar: (raiz, p) => montarAprovacoes(raiz, p as Record<string, never>),
  },
  "entregas-minds": {
    id: "entregas-minds", fixo: true, letraPropria: true, nome: "Entregas dos agentes", descricao: "Cada agente aparece com a sua parte e ganha o ✓ quando entrega. Um pedido, várias entregas.",
    duracao: 6, camada: "sobre",
    padrao: { entregas: "0.3: Cora: vídeo | 1: Guardi: resumo | 1.7: Midas: relatório", versao: "escura", y: 0 },
    campos: [{ chave: "entregas", rotulo: "Entregas (\"segundo: Agente: o que entrega | …\")", tipo: "texto" },
      { chave: "versao", rotulo: "Versão", tipo: "escolha", opcoes: [{ valor: "escura", rotulo: "Escura" }, { valor: "light", rotulo: "Light" }] }],
    montar: (raiz, p) => montarEntregas(raiz, p as Record<string, never>),
  },
  // abertura e fecho do vídeo de produto (28/11): frase no creme palavra a palavra, com o logo do produto
  "letreiro-de-produto": {
    id: "letreiro-de-produto", fixo: true, letraPropria: true, nome: "Letreiro de produto", descricao: "Abertura ou fecho do vídeo de produto: a frase no fundo claro, palavra a palavra (1 ou 2 em azul), com o logo do produto em cima.",
    duracao: 3, camada: "sobre",
    padrao: { titulo: "", destaque: "", subtitulo: "", midia: "" },
    campos: [{ chave: "titulo", rotulo: "Frase", tipo: "texto" }, { chave: "destaque", rotulo: "Palavras em azul", tipo: "texto" },
      { chave: "subtitulo", rotulo: "Frase menor embaixo (fecho)", tipo: "texto" },
      { chave: "midia", rotulo: "Logo do produto (imagem)", tipo: "midia", aceita: ["imagem"] }],
    montar: (raiz, p, _e, ctx) => montarLetreiroDeProduto(raiz, p as ParametrosDoLetreiro, ctx as { midias?: Record<string, { url?: string; tipo?: string }> }),
  },
  // ligação simulada (28/11): só quando não dá para gravar a ligação ao vivo; painel com ondas e a fala de cada um
  "ligacao": {
    id: "ligacao", fixo: true, letraPropria: true, nome: "Ligação (simulada)", descricao: "Painel de ligação por cima da tela: ondas que mexem enquanto alguém fala, a fala de cada um por vez e, no fim, o resultado da ligação.",
    duracao: 6, camada: "sobre",
    padrao: { titulo: "", subtitulo: "", falas: "", fim: "", cor: AZUL, formato: "" },
    campos: [{ chave: "titulo", rotulo: "Título (ex.: Guardi em ligação com Carla)", tipo: "texto" }, { chave: "subtitulo", rotulo: "Depois do tempo (ex.: atendimento)", tipo: "texto" },
      { chave: "falas", rotulo: "Falas (\"segundo: quem: frase | …\")", tipo: "texto" }, { chave: "fim", rotulo: "No fim (ex.: Ligação encerrada · objetivo atingido)", tipo: "texto" },
      { chave: "formato", rotulo: "Formato do cartão da tela de baixo (o mesmo dela)", tipo: "texto" }, { chave: "cor", rotulo: "Cor", tipo: "cor" }],
    montar: (raiz, p) => montarLigacao(raiz, p as ParametrosDaLigacao),
  },
  // narração (28/11): a fala de quem narra numa pílula com microfone e ondas
  "narracao": {
    id: "narracao", fixo: true, letraPropria: true, nome: "Narração", descricao: "A fala de quem narra o vídeo numa pílula escura embaixo, com microfone e ondas que mexem enquanto ela fala.",
    duracao: 4, camada: "sobre",
    padrao: { falas: "", cor: AZUL },
    campos: [{ chave: "falas", rotulo: "Falas (\"segundo: frase | …\")", tipo: "texto" }, { chave: "cor", rotulo: "Cor do microfone", tipo: "cor" }],
    montar: (raiz, p) => montarNarracao(raiz, p as ParametrosDaNarracao),
  },
  video: {
    id: "video", nome: "Vídeo por cima", descricao: "Outro vídeo da Mídia por cima do principal, onde você quiser (reação, tutorial com o rosto no canto). Com o fundo tirado, entra só a pessoa. Mova e mude o tamanho na prévia.",
    duracao: 5, camada: "sobre", padrao: { largura: 0.42, x: 0.72, y: 0.3, inicio_midia: 0, sem_fundo: false, forma: "retangulo" },
    campos: [{ chave: "da_fala", rotulo: "Mostrar quem está falando (o trecho da fala, no mesmo segundo)", tipo: "sim_nao" },
      { chave: "forma", rotulo: "Forma", tipo: "escolha", opcoes: [{ valor: "retangulo", rotulo: "Retângulo" }, { valor: "circulo", rotulo: "Bolinha (círculo)" }] },
      { chave: "zoom", rotulo: "Aproximar (rosto)", tipo: "fracao", min: 1, max: 3, passo: 0.05 },
      { chave: "foco", rotulo: "Altura do rosto no vídeo", tipo: "fracao" },
      { chave: "midia", rotulo: "Vídeo", tipo: "midia", aceita: ["video"] },
      { chave: "sem_fundo", rotulo: "Sem o fundo (só a pessoa)", tipo: "sim_nao" },
      { chave: "inicio_midia", rotulo: "O vídeo começa em (s)", tipo: "numero", min: 0, max: 36000, passo: 0.1 },
      { chave: "largura", rotulo: "Largura", tipo: "fracao", min: 0.1, max: 1 },
      { chave: "x", rotulo: "Centro: horizontal", tipo: "fracao" }, { chave: "y", rotulo: "Centro: vertical", tipo: "fracao" }],
    // o vídeo em si é desenhado pelo editor (no quadro) e pelo motor (no ffmpeg); aqui fica só a caixa,
    // transparente, do tamanho dele, para arrastar e redimensionar como qualquer efeito
    montar: (raiz, p, e, ctx) => {
      const mid = p.midia ? ctx.midias?.[p.midia] : undefined;
      const redondo = p.forma === "circulo";
      const caixa = el(raiz, "div", `position:absolute;left:${(p.x ?? 0.42) * 100}%;top:${(p.y ?? 0.3) * 100}%;width:${(p.largura ?? 0.42) * 100}%;aspect-ratio:${redondo ? 1 : mid?.aspecto ?? 9 / 16};transform:translate(-50%,-50%);${redondo ? "border-radius:50%" : ""}`);
      if (!mid || mid.tipo !== "video") el(caixa, "div", `position:absolute;inset:0;display:grid;place-items:center;border:${4 * e}px dashed rgba(255,255,255,.6);border-radius:${20 * e}px;font:700 ${40 * e}px ${SORA};color:rgba(255,255,255,.7);text-align:center`, "Escolha o vídeo");
      return () => "v";
    },
  },
  "tela-dividida": {
    id: "tela-dividida", fixo: true, nome: "Tela dividida", descricao: "O vídeo vai para metade da tela e a outra metade mostra uma imagem ou outro vídeo (print, demonstração).",
    duracao: 5, camada: "sobre", fundo: true, padrao: { lado: "baixo", foco: 0.4, inicio_midia: 0, cor: "#FFFFFF" },
    janela: (p) => metades(p.lado).voce,
    outra: (p) => { const m = metades(p.lado); return { janela: m.outra, vem: m.vem }; },
    campos: [{ chave: "midia", rotulo: "Imagem ou vídeo da outra metade", tipo: "midia", aceita: ["imagem", "video"] },
      { chave: "lado", rotulo: "Onde fica você", tipo: "escolha", opcoes: [{ valor: "baixo", rotulo: "Embaixo" }, { valor: "cima", rotulo: "Em cima" }, { valor: "esquerda", rotulo: "À esquerda" }, { valor: "direita", rotulo: "À direita" }] },
      { chave: "foco", rotulo: "Enquadrar o rosto (sobe / desce)", tipo: "fracao" },
      { chave: "inicio_midia", rotulo: "Vídeo da outra metade começa em (s)", tipo: "numero", min: 0, max: 36000, passo: 0.1 },
      { chave: "cor", rotulo: "Cor da linha do meio", tipo: "cor" }],
    montar: (raiz, p, e, ctx) => {
      const m = metades(p.lado), o = m.outra, mid = p.midia ? ctx.midias?.[p.midia] : undefined;
      const pos = (j: Janela) => `left:${j.x * 100}%;top:${j.y * 100}%;width:${j.w * 100}%;height:${j.h * 100}%`;
      const painel = el(raiz, "div", `position:absolute;${pos(o)};overflow:hidden;background:${mid?.tipo === "video" ? "transparent" : "radial-gradient(circle at 30% 20%,#1A2F4A,#0D1B2A 75%)"}`);
      if (mid && mid.tipo !== "video") { const i = el(painel, "img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover"); i.src = mid.url; }
      else if (!mid) el(painel, "div", `position:absolute;inset:0;display:grid;place-items:center;font:700 ${44 * e}px ${SORA};color:rgba(255,255,255,.5)`, "Escolha a imagem ou o vídeo");
      const vertical = m.vem[0] === 0;
      const linha = el(raiz, "div", `position:absolute;background:${p.cor ?? "#fff"};${vertical ? `left:0;right:0;height:${8 * e}px;margin-top:${-4 * e}px` : `top:0;bottom:0;width:${8 * e}px;margin-left:${-4 * e}px`}`);
      return (tl, dur) => {
        const q = progressoDaJanela(tl, dur);
        painel.style.transform = `translate(${(m.vem[0] * (1 - q) * 100).toFixed(2)}%,${(m.vem[1] * (1 - q) * 100).toFixed(2)}%)`;
        const corte = m.corte(q);
        if (vertical) linha.style.top = `${(corte * 100).toFixed(2)}%`; else linha.style.left = `${(corte * 100).toFixed(2)}%`;
        linha.style.opacity = f3(lim(q * 3));
        return f3(q);
      };
    },
  },
};

// todo efeito com texto ganha o campo Fonte (05/10): a pessoa troca pela que quiser, entre as do dn.estudio
const OPCOES_DE_FONTE = [{ valor: "padrao", rotulo: "A do efeito" }, ...FONTES_LIVRES.map((l) => ({ valor: l.id, rotulo: l.nome }))];
for (const r of Object.values(RECEITAS)) {
  if (r.montar && r.campos.some((c) => c.tipo === "texto" || c.tipo === "lista") && !r.campos.some((c) => c.chave === "fonte"))
    r.campos.push({ chave: "fonte", rotulo: "Fonte", tipo: "escolha", opcoes: OPCOES_DE_FONTE });
}

/** Ocupa a tela inteira de propósito (não se move nem muda de tamanho)? Cena animada "por cima do vídeo" (07/10) se move. */
export function efeitoFixo(receita: string, p?: Record<string, unknown>): boolean {
  if (!RECEITAS[receita]?.fixo) return false;
  if (receita === "motion") {
    const v = p?.por_cima;
    if (v === undefined || v === "") return !MODELOS_DE_MOTION[String(p?.modelo || "abertura")]?.porCima || typeof p?.codigo === "string" && p.codigo.trim() !== "";
    return !(v === true || v === "sim" || v === "true");
  }
  return true;
}

nomesAntigos(RECEITAS, { "fundo-dnia": "fundo-hs", "marca-dnia": "marca-hs" });
export const ORDEM_DAS_RECEITAS = ["fundo-hs", "marca-hs", "frase-grande", "celular-notificacoes", "cartoes-aprovacao", "entregas-minds", "organograma-ao-vivo", "janela-apresentador", "tela-de-produto", "letreiro-de-produto", "ligacao", "narracao", "etiqueta-corpo", "cartoes-ligados", "tarjas-de-cinema", "aproximacao", "odometro", "grafico", "pilha-cartoes", "plaquinhas", "clone", "moldura-rompida", "adesivo-congelado", "orbita", "parede-manchetes", "celular-3d", "titulo-abertura", "nome-cargo", "numero", "seta", "circulo", "zoom-impacto", "zoom-seco", "flash", "holofote", "apagao", "congelar", "antes-depois",
  "parede-palavras", "tela-de-fundo", "parede-capas", "comentario-resposta", "progresso", "pergunta", "checklist", "cta", "convite-aula",
  "imagem", "video", "imagem-por-cima", "caixa-pergunta", "cartao-agente", "agente-responde", "icone-desenha", "letreiro-mascara", "letreiro-espacado", "scanner", "moldura", "cartao", "moldura-cartoes", "metafora-3d", "cena-pronta", "tela-dividida", "palavra-gigante", "telas-flutuantes", "demo-e-pessoa"];

/** Parâmetros do efeito com o padrão da receita por baixo (o que veio vazio fica com o padrão). */
export function parametrosEfetivos(receita: string, p: Record<string, unknown> = {}): ParametrosDeEfeito {
  const r = RECEITAS[receita];
  const limpo = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== "" && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)));
  const padrao = { ...(r?.padrao ?? {}) } as Record<string, unknown>;
  // preenchida uma linha de texto de exemplo, as outras ficam vazias em vez de mostrar o exemplo
  if (r?.exemplos?.some((k) => k in limpo)) for (const k of r.exemplos) if (!(k in limpo)) delete padrao[k];
  // kit do vídeo (14/11): a cor de destaque genérica do efeito (o azul ou o amarelo de fábrica) vira a cor do kit, a
  // não ser que o efeito tenha a dele. Cor com sentido próprio (verde de "feito", vermelho de alerta, a do mind) fica.
  if (typeof limpo.kit_cor === "string") for (const k of Object.keys(padrao)) {
    if (/^cor/.test(k) && !(k in limpo) && CORES_GENERICAS.has(String(padrao[k]).toUpperCase())) padrao[k] = limpo.kit_cor;
  }
  return { ...padrao, ...limpo } as ParametrosDeEfeito;
}
/** As cores de destaque "de fábrica" que o kit do vídeo substitui (o azul da marca e o amarelo dos destaques). */
export const CORES_GENERICAS = new Set(["#1F89CA", "#FFE14D"]);

/**
 * Camada dos efeitos "sobre" dentro de `raiz` (o quadro de saída). Os tempos de
 * `efeitos` estão na mesma base do `t` de desenhar (no motor: relativos à janela;
 * ctx.inicioJanela devolve o tempo do vídeo final, para a barra de progresso).
 */
export function criarCamadaDeEfeitos(raiz: HTMLElement, efeitos: EfeitoParaDesenhar[], escala = 1, ctx: Contexto = { duracaoVideo: 0, inicioJanela: 0 }, raizDoFundo?: HTMLElement) {
  const doc = raiz.ownerDocument;
  const caixaEm = (pai: HTMLElement, primeiro: boolean) => {
    if ((doc.defaultView?.getComputedStyle(pai).position ?? "static") === "static") pai.style.position = "relative";
    const caixa = doc.createElement("div");
    caixa.setAttribute("data-camada", "efeitos");
    caixa.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
    if (primeiro) pai.insertBefore(caixa, pai.firstChild); else pai.appendChild(caixa);
    return caixa;
  };
  const caixa = caixaEm(raiz, false);
  // fundo das molduras: por baixo da legenda (no editor, num elemento próprio; no motor, o primeiro do quadro)
  let caixaDoFundo: HTMLElement | null = null;
  const fundo = () => (caixaDoFundo ??= caixaEm(raizDoFundo ?? raiz, !raizDoFundo));
  const camadas = camadasDosEfeitos(efeitos);
  const itens = efeitos.filter((x) => RECEITAS[x.receita]?.camada === "sobre" && RECEITAS[x.receita].montar).map((x) => {
    const c = doc.createElement("div");
    c.style.cssText = `position:absolute;inset:0;display:none;z-index:${camadas.get(x.id) ?? 0}`;
    // quem é quem na tela (14/11): a conferência mede o texto de cada efeito no render (texto-na-tela.ts)
    c.dataset.efeito = x.id; c.dataset.receita = x.receita;
    if (vaiAtras(x)) c.dataset.atras = "1";
    (RECEITAS[x.receita].fundo ? fundo() : caixa).appendChild(c);
    // o desenho vai num miolo: a posição/escala livres (desloc_*, escala_*) transformam o miolo,
    // e quem arrasta na prévia transforma a caixa de fora sem perder isso
    const miolo = doc.createElement("div");
    miolo.style.cssText = "position:absolute;inset:0";
    c.appendChild(miolo);
    const pe = parametrosEfetivos(x.receita, x.parametros);
    // ligação (29/11): o véu e o painel seguem o cartão da tela de produto que está embaixo, no mesmo tempo
    if (x.receita === "ligacao") {
      const tela = efeitos.find((y) => y.receita === "tela-de-produto" && y.inicio < x.fim && y.fim > x.inicio);
      if (tela) {
        const pt = parametrosEfetivos(tela.receita, tela.parametros), m = pt.midia ? ctx.midias?.[pt.midia as string] : undefined;
        (pe as Record<string, unknown>).aspecto_da_tela = aspectoDoCartaoDaTela(pt.formato, pt.areas, m?.aspecto && m.aspecto > 0 ? m.aspecto : 16 / 9);
      }
    }
    const livre = efeitoFixo(x.receita, x.parametros) || RECEITAS[x.receita].escalaPropria ? null : {
      dx: Number(pe.desloc_x) || 0, dy: Number(pe.desloc_y) || 0,
      sx: Number(pe.escala_x) > 0 ? Number(pe.escala_x) : 1, sy: Number(pe.escala_y) > 0 ? Number(pe.escala_y) : 1,
    };
    const mexe = !!livre && (livre.dx !== 0 || livre.dy !== 0 || livre.sx !== 1 || livre.sy !== 1);
    // desvio do rosto (15/10): só sem lugar escolhido e fora de "atrás da pessoa"
    const rosto = pe.rosto as { x: number; y: number; w: number; h: number } | undefined;
    const desvia = !mexe && !!rosto && DESVIA_DO_ROSTO.has(x.receita) && !sim(pe.atras_da_pessoa);
    let desvio: number | null = null;
    let desenho: Desenho | null = null, origem: [number, number] | null = null;
    return { x, c, miolo, pronto: false, livre: mexe ? livre : null, montar: () => (desenho ??= (() => { const d = RECEITAS[x.receita].montar!(miolo, pe, escala, ctx); trocarFonte(miolo, pe.fonte as string | undefined, RECEITAS[x.receita].letraPropria ? undefined : (pe as Record<string, unknown>).kit_fonte as string | undefined); return d; })()),
      /** quanto descer (fração da altura) para o desenho assentado sair de cima do rosto; 0 = já está livre */
      desvio: (d: Desenho, dur: number) => {
        if (desvio !== null) return desvio;
        desvio = 0;
        if (!desvia || !rosto) return desvio;
        miolo.style.transform = "";
        d(dur * 0.6, dur, 0);
        const r = miolo.getBoundingClientRect();
        if (!r.width || !r.height) return desvio;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        miolo.querySelectorAll("*").forEach((n) => {
          const b = n.getBoundingClientRect();
          if (b.width < 1 || b.height < 1 || (b.width > r.width * 0.95 && b.height > r.height * 0.95) || n.closest("[data-fora-da-medida]")) return;
          x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom);
        });
        if (!Number.isFinite(x0)) return desvio;
        const topo = (y0 - r.top) / r.height, altura = (y1 - y0) / r.height;
        const vertical = r.height / r.width >= 1.6;
        const centro = centroForaDoRosto({ topo, altura, esquerda: (x0 - r.left) / r.width, direita: (x1 - r.left) / r.width }, rosto,
          vertical ? AREA_SEGURA : { topo: 0.04, baixo: 0.96 });
        if (centro !== null) desvio = centro - (topo + altura / 2);
        return desvio;
      },
      /** centro do desenho já assentado (meio do efeito): é em volta dele que a escala acontece */
      origem: (d: Desenho, dur: number) => {
        if (origem) return origem;
        miolo.style.transform = "";
        d(dur * 0.6, dur, 0);
        const r = miolo.getBoundingClientRect();
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        miolo.querySelectorAll("*").forEach((n) => {
          const b = n.getBoundingClientRect();
          if (b.width < 1 || b.height < 1 || (b.width > r.width * 0.95 && b.height > r.height * 0.95) || n.closest("[data-fora-da-medida]")) return;
          x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom);
        });
        origem = Number.isFinite(x0) ? [(x0 + x1) / 2 - r.left, (y0 + y1) / 2 - r.top] : [r.width / 2, r.height / 2];
        return origem;
      } };
  });
  // 06/12 (auditoria, prévia firme): o efeito era montado e medido (getBoundingClientRect em cada peça) no 1º quadro
  // em que aparecia — tocando, isso dava um tranco bem na entrada dele. Agora os que ainda vão entrar são montados e
  // medidos antes, escondidos, um por vez, do mais perto da agulha para o mais longe, no tempo livre entre os quadros
  // (sem requestIdleCallback, como no Safari/app do Mac, com folga de 60 ms). O editor abre parado: quando der play,
  // quase sempre já está tudo pronto.
  let adiantando = false, agulha = 0, destruido = false;
  const adiantar = () => {
    if (adiantando || destruido) return;
    let it: (typeof itens)[number] | undefined;
    for (const i of itens) if (!i.pronto && i.x.inicio > agulha && (!it || i.x.inicio < it.x.inicio)) it = i;
    if (!it) return;
    const alvo = it;
    adiantando = true;
    const fazer = () => {
      adiantando = false;
      if (destruido) return;
      if (!alvo.pronto && alvo.c.style.display !== "block") {
        alvo.pronto = true;
        const { c } = alvo, dur = alvo.x.fim - alvo.x.inicio;
        c.style.visibility = "hidden"; c.style.display = "block";
        const d = alvo.montar();
        if (alvo.livre) alvo.origem(d, dur); else alvo.desvio(d, dur);
        c.style.display = "none"; c.style.visibility = "";
      }
      adiantar(); // o próximo
    };
    const ocioso = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ocioso) ocioso(fazer, { timeout: 1000 }); else setTimeout(fazer, 60);
  };
  return {
    desenhar(t: number): string {
      const partes: string[] = [];
      agulha = t; adiantar();
      for (const it of itens) {
        const { x, c, montar } = it;
        const ativo = t >= x.inicio && t < x.fim;
        c.style.display = ativo ? "block" : "none";
        if (!ativo) continue;
        const d = montar(), dur = x.fim - x.inicio;
        if (!it.livre && it.desvio(d, dur)) it.miolo.style.transform = `translateY(${(it.desvio(d, dur) * 100).toFixed(2)}%)`;
        if (it.livre) {
          const [ox, oy] = it.origem(d, dur);
          const W = it.miolo.clientWidth || raiz.clientWidth, H = it.miolo.clientHeight || raiz.clientHeight;
          it.miolo.style.transformOrigin = `${ox.toFixed(1)}px ${oy.toFixed(1)}px`;
          it.miolo.style.transform = `translate(${(it.livre.dx * W).toFixed(1)}px,${(it.livre.dy * H).toFixed(1)}px) scale(${it.livre.sx.toFixed(3)},${it.livre.sy.toFixed(3)})`;
        }
        partes.push(`${x.id}:${d(t - x.inicio, dur, t + ctx.inicioJanela)}`);
      }
      return partes.join("|");
    },
    /** Efeitos à mostra agora (o editor usa para arrastar o efeito na prévia). */
    visiveis(): { id: string; el: HTMLElement }[] { return itens.filter(({ c }) => c.style.display === "block").map(({ x, c }) => ({ id: x.id, el: c })); },
    /** Monta todos os efeitos já (o motor espera as imagens carregarem antes de gravar). */
    preparar() { for (const it of itens) { it.pronto = true; it.c.style.display = "block"; it.montar(); it.c.style.display = "none"; } },
    destruir() { destruido = true; caixa.remove(); caixaDoFundo?.remove(); },
  };
}

/**
 * Camada de cada efeito na faixa Efeitos: a escolhida (camada) ou, sem escolha, a primeira livre naquele
 * intervalo (efeitos ao mesmo tempo não se escondem). A de número maior aparece por cima, no editor e no motor.
 */
export function camadasDosEfeitos(efeitos: { id: string; receita?: string; inicio: number; fim: number; camada?: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  const ocupado: { ini: number; fim: number }[][] = [];
  const marcar = (l: number, ini: number, fim: number) => { (ocupado[l] ??= []).push({ ini, fim }); };
  for (const e of efeitos) if (Number.isInteger(e.camada)) { out.set(e.id, e.camada!); marcar(e.camada!, e.inicio, e.fim); }
  for (const e of [...efeitos].sort((a, b) => a.inicio - b.inicio)) {
    if (out.has(e.id)) continue;
    // barra de progresso (vídeo inteiro) não ocupa camada: fica na de baixo, sem empurrar os outros
    if (e.receita && RECEITAS[e.receita]?.inteira) { out.set(e.id, 0); continue; }
    let l = 0;
    while ((ocupado[l] ?? []).some((o) => e.inicio < o.fim - 0.001 && e.fim > o.ini + 0.001)) l++;
    out.set(e.id, l); marcar(l, e.inicio, e.fim);
  }
  return out;
}

const ZOOMS = new Set(["zoom-impacto", "zoom-seco", "aproximacao"]);
const suave = (x: number) => { const p = lim(x); return p * p * (3 - 2 * p); };

/** Quanto a imagem cresce no instante t (zoom de impacto: sobe e desce; zoom seco: pula e fica; aproximação: vai
    chegando): 1 = nada. */
export function zoomDosEfeitos(efeitos: EfeitoParaDesenhar[], t: number): number {
  let z = 1;
  for (const x of efeitos) {
    if (!ZOOMS.has(x.receita) || t < x.inicio || t >= x.fim) continue;
    const forca = Number(parametrosEfetivos(x.receita, x.parametros).forca ?? RECEITAS[x.receita].padrao.forca);
    const q = lim((t - x.inicio) / (x.fim - x.inicio));
    z *= x.receita === "zoom-seco" ? 1 + forca : x.receita === "aproximacao" ? 1 + forca * suave(q) : 1 + forca * Math.sin(q * Math.PI);
  }
  return z;
}

/** Ponto que fica parado no zoom (frações do quadro final): o rosto (entre os olhos, um pouco acima do meio da caixa)
    ou o meio. Vários zooms juntos: vale o último que começou. */
function centroDe(x: EfeitoParaDesenhar): { x: number; y: number } {
  const p = parametrosEfetivos(x.receita, x.parametros), r = p.rosto;
  if (p.centro === "meio" || !r) return { x: 0.5, y: 0.5 };
  return { x: entre(r.x + r.w / 2, 0, 1), y: entre(r.y + r.h * 0.45, 0, 1) };
}
export function centroDoZoom(efeitos: EfeitoParaDesenhar[], t: number): { x: number; y: number } {
  let c = { x: 0.5, y: 0.5 };
  for (const x of efeitos) if (ZOOMS.has(x.receita) && t >= x.inicio && t < x.fim) c = centroDe(x);
  return c;
}

/** A mesma conta numa expressão do ffmpeg (variável t), ou null se não há zoom de impacto. */
export function expressaoDeZoom(efeitos: EfeitoParaDesenhar[]): string | null {
  // produto, como na prévia: dois zooms ao mesmo tempo se multiplicam
  const zs = efeitos.filter((x) => ZOOMS.has(x.receita)).map((x) => {
    const forca = Number(parametrosEfetivos(x.receita, x.parametros).forca ?? RECEITAS[x.receita].padrao.forca).toFixed(3);
    const a = x.inicio.toFixed(3), d = Math.max(0.05, x.fim - x.inicio).toFixed(3), b = (x.inicio + Number(d)).toFixed(3);
    if (x.receita === "zoom-seco") return `(1+${forca}*gte(t,${a})*lt(t,${b}))`;
    if (x.receita === "aproximacao") return `(1+${forca}*gte(t,${a})*lt(t,${b})*pow(clip((t-${a})/${d},0,1),2)*(3-2*clip((t-${a})/${d},0,1)))`;
    return `(1+if(between(t,${a},${b}),${forca}*sin(PI*(t-${a})/${d}),0))`;
  });
  return zs.length ? `(${zs.join("*")})` : null;
}

/** O ponto parado do zoom em expressões do ffmpeg (x, y em frações), igual a centroDoZoom. O motor corta o quadro
    ampliado em (iw-W)*x, (ih-H)*y. */
export function expressaoDoCentroDoZoom(efeitos: EfeitoParaDesenhar[]): { x: string; y: string } {
  let x = "0.5", y = "0.5";
  for (const f of efeitos.filter((e) => ZOOMS.has(e.receita)).sort((a, b) => a.inicio - b.inicio)) {
    const c = centroDe(f), dentro = `gte(t,${f.inicio.toFixed(3)})*lt(t,${f.fim.toFixed(3)})`;
    x = `if(${dentro},${n4(c.x)},${x})`; y = `if(${dentro},${n4(c.y)},${y})`;
  }
  return { x, y };
}

// ---------- janela do vídeo (moldura e tela dividida): a mesma conta no editor e no motor
const efeitosDeJanela = (efeitos: EfeitoParaDesenhar[]) => efeitos.filter((x) => RECEITAS[x.receita]?.janela && x.fim > x.inicio);
const focoDe = (x: EfeitoParaDesenhar) => entre(Number(parametrosEfetivos(x.receita, x.parametros).foco ?? 0.5), 0, 1);

/**
 * Onde o vídeo é desenhado no instante t, em frações do quadro: escala s (1 = tela cheia) e canto
 * (x, y). O vídeo cobre a janela inteira (o que sobra fica por baixo do fundo da moldura) e o foco
 * escolhe que faixa dele aparece. null = tela cheia.
 */
export function janelaDoVideo(efeitos: EfeitoParaDesenhar[], t: number): { s: number; x: number; y: number } | null {
  const x = efeitosDeJanela(efeitos).find((f) => t >= f.inicio && t < f.fim);
  if (!x) return null;
  const q = progressoDaJanela(t - x.inicio, x.fim - x.inicio, emendaDe(x.parametros));
  if (q <= 0) return null;
  const j = misturar(RECEITAS[x.receita].janela!(parametrosEfetivos(x.receita, x.parametros)), q);
  const s = Math.max(j.w, j.h);
  return { s, x: j.x - (s - j.w) * 0.5, y: j.y - (s - j.h) * focoDe(x) };
}

const n4 = (x: number) => (Math.round(x * 10000) / 10000).toString();
/** O progresso da janela numa expressão do ffmpeg (variável t), igual a progressoDaJanela. */
function progressoFfmpeg(x: EfeitoParaDesenhar) {
  const dur = x.fim - x.inicio, a = Math.min(0.6, dur / 3), em = emendaDe(x.parametros);
  const entra = em.inicio ? "1" : `(1-pow(1-clip((t-${n4(x.inicio)})/${n4(a)},0,1),3))`;
  const sai_ = em.fim ? "1" : `pow(1-clip((t-${n4(x.fim - a)})/${n4(a)},0,1),3)`;
  return `(${entra}*${sai_})`;
}
/** A mesma conta de janelaDoVideo em expressões do ffmpeg (s, x, y em frações), ou null se não há moldura. */
export function expressaoDaJanela(efeitos: EfeitoParaDesenhar[]): { s: string; x: string; y: string } | null {
  const fs = efeitosDeJanela(efeitos);
  if (!fs.length) return null;
  const s: string[] = [], xs: string[] = [], ys: string[] = [];
  for (const f of fs) {
    const alvo = RECEITAS[f.receita].janela!(parametrosEfetivos(f.receita, f.parametros)), P = progressoFfmpeg(f);
    const w = `(1+(${n4(alvo.w - 1)})*${P})`, h = `(1+(${n4(alvo.h - 1)})*${P})`, S = `max(${w},${h})`;
    // [inicio, fim) como no editor: com emenda, o fim de um é o começo do outro e os dois não podem somar no mesmo quadro
    const dentro = `(gte(t,${n4(f.inicio)})*lt(t,${n4(f.fim)}))`;
    s.push(`if(${dentro},${S}-1,0)`);
    xs.push(`if(${dentro},${n4(alvo.x)}*${P}-(${S}-${w})*0.5,0)`);
    ys.push(`if(${dentro},${n4(alvo.y)}*${P}-(${S}-${h})*${n4(focoDe(f))},0)`);
  }
  return { s: `(1+${s.join("+")})`, x: `(${xs.join("+")})`, y: `(${ys.join("+")})` };
}

export interface OutraMetade { id: string; midia: string; inicio: number; fim: number; inicio_midia: number; janela: Janela; vem: [number, number]; progresso: string }
/** Tela dividida com VÍDEO na outra metade: o editor e o motor desenham esse vídeo por baixo da camada. */
export function videosDaOutraMetade(efeitos: EfeitoParaDesenhar[], midias: MidiasDosEfeitos | Record<string, { tipo: string }>): OutraMetade[] {
  return efeitos.filter((x) => RECEITAS[x.receita]?.outra && x.fim > x.inicio).flatMap((x) => {
    const p = parametrosEfetivos(x.receita, x.parametros), o = RECEITAS[x.receita].outra!(p);
    if (!o || !p.midia || midias[p.midia]?.tipo !== "video") return [];
    return [{ id: x.id, midia: p.midia, inicio: x.inicio, fim: x.fim, inicio_midia: Math.max(0, Number(p.inicio_midia ?? 0)), janela: o.janela, vem: o.vem, progresso: progressoFfmpeg(x) }];
  });
}
/** Deslocamento da outra metade no instante t (ela entra deslizando junto com a janela). */
export function deslizeDaOutraMetade(o: OutraMetade, t: number): { x: number; y: number } {
  const q = progressoDaJanela(t - o.inicio, o.fim - o.inicio);
  return { x: o.janela.x + o.vem[0] * (1 - q) * o.janela.w, y: o.janela.y + o.vem[1] * (1 - q) * o.janela.h };
}

// ---------- tirar o fundo (04/10)
const sim = (v: unknown) => v === true || v === "sim" || v === "true" || v === 1;
/** Efeitos que podem ir atrás da pessoa: os que ficam por cima, mexem e não duram o vídeo todo. */
export const podeIrAtras = (receita: string, p?: Record<string, unknown>) => {
  // cena animada por cima do vídeo também passa atrás da pessoa (07/10: abertura cromada atrás da cabeça)
  if (receita === "motion") return !efeitoFixo("motion", p);
  const r = RECEITAS[receita]; return !!r && r.camada === "sobre" && (!r.fixo || !!r.atrasDaPessoa) && !r.inteira && receita !== "video";
};
/** A legenda some enquanto um efeito pede (07/10: na colagem a frase no papel faz o papel da legenda). */
/** Efeitos que ocupam o meio de baixo da tela, onde a legenda fica (16/10, visto nos estilos Lista na fala e Blocos de
    cor: a lista caía em cima da legenda). Enquanto estão na tela, a legenda sai — o efeito já mostra o que é dito.
    `esconde_legenda: "nao"` no efeito mantém a legenda. */
const OCUPA_A_LEGENDA = new Set(["checklist", "pilha-cartoes", "grafico", "odometro", "numero", "comentario-resposta",
  // 16/10 (teste com IMG_3077): o título do gancho e o apagão encostavam na legenda; o holofote só quando tem palavra
  "titulo-abertura", "apagao",
  // 21/11 (amostra da moldura + quadro): a legenda branca caía em cima dos itens e, em pé, sumia no fundo claro e
  // cobria o rosto no cartão. O quadro já escreve o que é dito
  "moldura-cartoes",
  // convite com play (21/11): o cartão já escreve o convite; a legenda grande batia nele no vídeo deitado
  "convite-aula", "metafora-3d",
  // cena pronta (26/11): a cena escreve o que é dito (frase, gráfico, resposta do agente) no espaço ao lado da moldura
  "cena-pronta"]);
export const escondeLegenda = (efeitos: Pick<EfeitoParaDesenhar, "receita" | "parametros" | "inicio" | "fim">[], t: number) =>
  efeitos.some((e) => {
    if (t < e.inicio || t >= e.fim) return false;
    const pr = (e.parametros ?? {}) as Record<string, unknown>;
    if (pr.esconde_legenda === "nao" || pr.esconde_legenda === false) return false;
    // cena de tela cheia (14/11, vídeo do Milo): a cena fica POR CIMA da legenda — com fundo meio transparente a legenda
    // aparecia apagada por baixo do cartão "2 minutos". Enquanto a cena ocupa a tela, a legenda sai; `esconde_legenda:
    // "nao"` mantém (cena de fundo transparente que só desenha por cima deve ser `por_cima`, e aí a legenda fica).
    if (e.receita === "motion") return pr.modelo === "colagem" || sim(pr.esconde_legenda) || efeitoFixo("motion", pr);
    if (e.receita === "holofote") return typeof pr.titulo === "string" && pr.titulo.trim() !== "";
    return OCUPA_A_LEGENDA.has(e.receita);
  });
/** O efeito vai atrás da pessoa (só faz diferença onde o vídeo tem o fundo tirado). */
/** O efeito usa a pessoa recortada (o tirar_fundo recorta o trecho dele): atrás dela ou o adesivo (15/10). */
export const usaPessoaRecortada = (x: Pick<EfeitoParaDesenhar, "receita" | "parametros">) => vaiAtras(x) || !!RECEITAS[x.receita]?.recortaPessoa;
// vale o padrão da receita (15/10: parede de palavras, tela de fundo e parede de capas nascem atrás da pessoa)
export const vaiAtras = (x: Pick<EfeitoParaDesenhar, "receita" | "parametros">) => podeIrAtras(x.receita, x.parametros as Record<string, unknown>)
  && sim(x.parametros?.atras_da_pessoa ?? RECEITAS[x.receita]?.padrao.atras_da_pessoa);

export interface VideoPorCima { id: string; midia: string; inicio: number; fim: number; inicio_midia: number; semFundo: boolean;
  /** bolinha (06/10): o vídeo recortado em círculo (a caixa é quadrada no quadro) */
  circulo?: boolean;
  /** enquadramento dentro da caixa: aproxima (1 = cobre a caixa) e centra na altura foco (0 topo, 1 base) */
  zoom: number; foco: number;
  /** atrás da pessoa (06/10, cartões de vídeo da referência da Kaw): entra entre o fundo e a pessoa recortada */
  atras?: boolean;
  /** centro e tamanho em frações do quadro, já com a posição/escala livres */
  cx: number; cy: number; w: number; h: number;
  /** tela de produto (28/11): câmera por área dentro do cartão e a velocidade da gravação */
  /** janela do apresentador (29/11): entra ACIMA de tudo (depois da camada desenhada), com cantos arredondados
      (raio = fração do lado menor; 0,5 = cápsula) e o recorte centrado no rosto (fx = x do rosto) */
  acima?: boolean; raio?: number; fx?: number;
  /** o recorte segue o rosto da mídia ao longo do tempo (midia.rostos), com o rosto um pouco acima do meio da janela */
  seguirRosto?: boolean;
  camera?: { areas: AreaDaCamera[]; aspectoCaixa: number; aspectoMidia: number; /** trechos: segundos da tela antes desta caixa */ desde?: number };
  velocidade?: number }
/** Efeito "Vídeo por cima": onde fica cada vídeo (a mesma conta no editor e no motor). proporcao = largura/altura do quadro. */
export function videosPorCima(efeitos: EfeitoParaDesenhar[], midias: MidiasDosEfeitos | Record<string, { tipo: string; aspecto?: number }>, proporcao: number): VideoPorCima[] {
  return efeitos.filter((x) => (x.receita === "video" || x.receita === "tela-de-produto" || x.receita === "janela-apresentador") && x.fim > x.inicio).flatMap((x): VideoPorCima[] => {
    const p = parametrosEfetivos(x.receita, x.parametros), m = p.midia ? midias[p.midia] : undefined;
    if (x.receita === "janela-apresentador") {
      if (!m || m.tipo !== "video") return [];
      const j = janelaDoApresentador(p as { forma?: string; canto?: string; largura?: number }, 1 / proporcao);
      const rosto = p.rosto as { x: number; y: number; w: number; h: number } | undefined;
      return [{ id: x.id, midia: p.midia!, inicio: x.inicio, fim: x.fim, inicio_midia: Math.max(0, Number(p.inicio_midia ?? 0)), semFundo: false,
        zoom: entre(Number(p.zoom) || 2, 1, 3), foco: rosto ? entre(rosto.y + rosto.h / 2, 0, 1) : 0.32, fx: rosto ? entre(rosto.x + rosto.w / 2, 0, 1) : 0.5,
        cx: j.cx, cy: j.cy, w: j.w, h: j.h, acima: true, raio: j.raio, seguirRosto: true }];
    }
    if (x.receita === "tela-de-produto") {
      if (!m || m.tipo !== "video") return [];
      const aspectoMidia = m.aspecto && m.aspecto > 0 ? m.aspecto : 16 / 9;
      const c = cartaoDaTela(p as ParametrosDaTela, aspectoMidia, 1 / proporcao);
      const v = Number(p.velocidade);
      const camera = { areas: lerAreas(p.areas), aspectoCaixa: aspectoDoCartaoDaTela(p.formato, p.areas, aspectoMidia), aspectoMidia };
      const caixa = { midia: p.midia!, semFundo: false, zoom: 1, foco: 0.5, cx: c.cx, cy: c.cy, w: c.w, h: c.h };
      const trechos = lerTrechos(p.trechos);
      if (!trechos.length) return [{ id: x.id, ...caixa, inicio: x.inicio, fim: x.fim, inicio_midia: Math.max(0, Number(p.inicio_midia ?? 0)), velocidade: v > 0.2 && v <= 6 ? v : 1, camera }];
      // trechos (28/11): uma caixa por trecho, em sequência; a câmera segue o tempo da tela inteira (desde)
      const out: VideoPorCima[] = [];
      let desde = 0;
      trechos.forEach((t, i) => {
        const ini = x.inicio + desde, ultimo = i === trechos.length - 1, fim = ultimo ? x.fim : Math.min(x.fim, ini + t.dur);
        if (fim - ini > 0.01) out.push({ id: i ? `${x.id}~${i}` : x.id, ...caixa, inicio: ini, fim, inicio_midia: t.de, velocidade: t.vel, camera: { ...camera, desde } });
        desde += t.dur;
      });
      return out;
    }
    if (!m || m.tipo !== "video") return [];
    const aspecto = m.aspecto && m.aspecto > 0 ? m.aspecto : 9 / 16;
    const sx = Number(p.escala_x) > 0 ? Number(p.escala_x) : 1, sy = Number(p.escala_y) > 0 ? Number(p.escala_y) : 1;
    const largura = entre(Number(p.largura ?? 0.42), 0.02, 2);
    const circulo = p.forma === "circulo";
    const k = circulo ? Math.max(sx, sy) : 1; // círculo não deforma: escala por igual
    // bolinha de quem fala: por padrão aproxima no rosto (o vídeo da fala costuma ter a pessoa de corpo)
    const zoom = entre(Number(p.zoom) || (circulo && sim(p.da_fala) ? 1.8 : 1), 1, 3), foco = entre(Number(p.foco ?? (circulo ? 0.3 : 0.5)), 0, 1);
    return [{ id: x.id, midia: p.midia!, inicio: x.inicio, fim: x.fim, inicio_midia: Math.max(0, Number(p.inicio_midia ?? 0)), semFundo: sim(p.sem_fundo), zoom, foco,
      ...(sim(p.atras_da_pessoa) ? { atras: true } : {}),
      cx: Number(p.x ?? 0.42) + (Number(p.desloc_x) || 0), cy: Number(p.y ?? 0.3) + (Number(p.desloc_y) || 0),
      ...(circulo ? { circulo: true, w: largura * k, h: largura * proporcao * k } : { w: largura * sx, h: ((largura * proporcao) / aspecto) * sy })}];
  });
}
