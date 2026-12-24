/* Cena pronta (26/11): a pessoa vai para a moldura e, no espaço livre, roda uma animação do catálogo do Remocn (MIT,
   ./remocn) desenhada pelo nosso motor quadro a quadro, com a peça de compatibilidade (./motor-de-cena). Três cenas:
   texto palavra por palavra, gráfico de barras com mola e um agente de IA trabalhando (pergunta, plano, ferramentas,
   resposta). A receita fica em efeitos.ts ("cena-pronta"); aqui estão os campos → props e o palco. */
import { Component, createElement, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PalcoDaCena, esperasPendentes } from "./motor-de-cena";
import { esperarAntesDaFoto } from "../motion";
import { AZUL, FONTE_DA_MARCA, LOGO_BRANCO, LOGO_COR } from "../marca-hs";
import { CARREGADORES } from "./carregadores";
import PALCO from "./catalogo-palco.json";
import TEXTOS from "./textos-das-cenas.json";
import { CenteredWordBuild } from "./catalogo/registry/remocn/centered-word-build";
import { AnimatedBarChart } from "./catalogo/registry/remocn/animated-bar-chart";
import { AgentRun, type AgentRunIcon, type AgentRunStep } from "./catalogo/registry/remocn/agent-run";

export const CENAS_PRONTAS = [
  { valor: "texto", rotulo: "Frase palavra por palavra" },
  { valor: "grafico", rotulo: "Gráfico de barras" },
  { valor: "agente", rotulo: "Agente de IA trabalhando" },
] as const;
export type CenaPronta = (typeof CENAS_PRONTAS)[number]["valor"];

/** a cena começa depois de a pessoa ir para a moldura (s) */
export const ENTRA_EM = 0.45;
const FPS_DA_CENA = 30;
/** cenas que apagam o próprio texto no fim: param no último momento inteiro (parte da duração; medido com folha-de-cenas) */
const PARA_EM: Record<string, number> = { "centered-word-build": 0.6, "shadow-sweep-text": 0.68, "feature-headline": 0.85,
  "focus-blur-resolve": 0.85, "line-by-line-slide": 0.85, "sheen-slide-in": 0.85 };

/** campos que a cena lê (os outros são da moldura) */
export interface CamposDaCena {
  cena?: string; titulo?: string; barras?: string; cor?: string;
  pergunta?: string; plano?: string; passos?: string; resposta?: string;
  /** catálogo (28/11): os campos da animação escolhida, como objeto ou JSON */
  props?: unknown; kit_cor?: string; kit_fonte?: string;
}

/* ---------- catálogo de animações (28/11): as animações do Remocn escolhidas pelo Rodrigo, carregadas sob demanda */
type CampoDoEditor = { n: string; t: "texto" | "lista" | "numeros" | "numero" | "dado"; m?: string; r?: string };
type DadosDoPalco = { l: number; a: number; fps: number; q: number; p: Record<string, unknown>; n?: string; c?: string; u?: string; i?: number; f?: CampoDoEditor[] };
/* Exemplos em português, de segurança do trabalho (entrega 4): o catálogo veio em inglês e com o nome da Remocn. Cena sem
   linha em textos-das-cenas.json não é oferecida (os motivos: estudio-video/cenas-fora.json), mas projeto salvo abre. */
const EM_PORTUGUES = TEXTOS as Record<string, Record<string, unknown>>;
const DADOS: Record<string, DadosDoPalco> = Object.fromEntries(Object.entries(PALCO as Record<string, DadosDoPalco>)
  .map(([chave, d]) => [chave, EM_PORTUGUES[chave] ? { ...d, p: { ...d.p, ...EM_PORTUGUES[chave] } } : d]));
export const ANIMACOES_DO_CATALOGO = Object.keys(DADOS).filter((chave) => chave in EM_PORTUGUES);

/** Galeria do editor (aba Animações, 28/11): nome e uso em português, categoria, duração e se é indicada. */
export interface AnimacaoDoCatalogo { chave: string; nome: string; uso: string; categoria: string; segundos: number; indicada: boolean }
export const ANIMACOES_INFO: AnimacaoDoCatalogo[] = ANIMACOES_DO_CATALOGO.map((chave) => [chave, DADOS[chave]] as const).map(([chave, d]) => ({
  chave, nome: d.n ?? chave, uso: d.u ?? "", categoria: d.c ?? "outros", segundos: Math.round((d.q / d.fps) * 10) / 10, indicada: d.i === 1,
}));
/** Categorias da galeria, na ordem em que aparecem. */
export const CATEGORIAS_DAS_ANIMACOES: { id: string; nome: string }[] = [
  { id: "typography", nome: "Texto e frases" }, { id: "numbers", nome: "Números e gráficos" }, { id: "ai", nome: "IA e agentes" },
  { id: "product-scenes", nome: "Telas de produto" }, { id: "ui-blocks", nome: "Blocos de tela" }, { id: "social", nome: "Redes sociais" },
  { id: "motion-graphics", nome: "Formas e movimento" }, { id: "logo-stings", nome: "Logo e encerramento" }, { id: "icons", nome: "Ícones" },
  { id: "ui", nome: "Peças de interface" }, { id: "effects", nome: "Efeitos" }, { id: "filters", nome: "Filtros" }, { id: "graphic-looks", nome: "Estéticas" },
  { id: "camera", nome: "Câmera" }, { id: "media", nome: "Fotos e vídeo" }, { id: "layout", nome: "Composição" }, { id: "compositions", nome: "Cenas montadas" },
  { id: "templates", nome: "Modelos completos" },
];
/** Duração natural da animação no vídeo (s): a dela, mais a entrada da moldura. */
export const duracaoDaAnimacao = (chave: string) => (DADOS[chave] ? Math.round((DADOS[chave].q / DADOS[chave].fps + ENTRA_EM + 0.3) * 10) / 10 : 5);
export const ehDoCatalogo = (cena: unknown): cena is string => typeof cena === "string" && cena in DADOS && cena in CARREGADORES;

/** Os campos que a Cora mandou (objeto ou texto JSON). */
export function propsDaCora(v: unknown): Record<string, unknown> {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === "string" && v.trim().startsWith("{")) { try { const o = JSON.parse(v); if (o && typeof o === "object" && !Array.isArray(o)) return o; } catch { /* campo inválido: fica nos padrões */ } }
  return {};
}

const CLARO = "#F2F2F3";
const CAMPOS_DE_TINTA = /^(color|ink|textColor|labelColor|boxColor|strokeColor|iconColor|fg|foreground|numberColor|valueColor|baseColor|fill)$/;
/** cor em #hex com luminância baixa (texto feito para fundo claro) */
function escura(c: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.35;
}
const CAMPOS_DE_DESTAQUE = /^(accent|accentColor|accentColour|primary|primaryColor|highlight|highlightColor|activeColor|markerColor|barColor|lineColor|brandColor|tint)$/;
const EH_COR = /^\s*(#|rgb|hsl|oklch|var\(|transparent|currentcolor)/i;
/** Camada de marca (28/11): toda animação nasce com a cara da H&S (fundo escuro, azul de destaque, a letra da marca)
    ou, com kit no vídeo, com a letra e a cor do kit. O que a Cora mandar no campo vale por cima. Só mexe nos campos que a
    animação tem. */
export function comMarca(padroes: Record<string, unknown>, daCora: Record<string, unknown>, kit: { cor?: string; fonte?: string }, fundoBranco = false): Record<string, unknown> {
  const marca: Record<string, unknown> = {};
  const cor = kit.cor && /^#[0-9a-f]{6}$/i.test(kit.cor) ? kit.cor : AZUL;
  for (const k of Object.keys(padroes)) {
    const v = padroes[k];
    if (k === "theme" && typeof v === "string" && /light|dark/.test(v)) marca[k] = "dark";
    // em algumas cenas `highlight` é a palavra marcada, não a cor: a frase saía "… com #1F89CA"
    else if (CAMPOS_DE_DESTAQUE.test(k) && typeof v === "string" && EH_COR.test(v)) marca[k] = cor;
    else if (k === "fontFamily" && typeof v === "string") marca[k] = kit.fonte || FONTE_DA_MARCA;
    // sem tema, a animação vem com letra escura (feita para fundo claro): no fundo escuro da moldura, ela fica clara
    else if (!fundoBranco && CAMPOS_DE_TINTA.test(k) && typeof v === "string" && escura(v)) marca[k] = CLARO;
  }
  return { ...padroes, ...marca, ...daCora };
}

/** Cenas que desenham o logo da Remocn quando ninguém passa outro: recebem o da H&S, nesta altura (px do palco delas). */
const ALTURA_DO_LOGO: Record<string, number> = { "changelog-scroll": 32, "combo-counter": 42, countdown: 40, "duet-split": 52, "figure-to-label": 32,
  "ghost-complete": 36, "index-list": 36, "intelligence-glow": 38, "level-up": 38, "neural-pulse": 60, "shape-pack": 44, "slash-wipe": 38,
  "speed-trap": 40, "versus-split": 84 };
// na shape-pack ele fica num bloco claro
const logoDaMarca = (chave: string, altura = ALTURA_DO_LOGO[chave]) => createElement("img", { src: chave === "shape-pack" ? LOGO_COR : LOGO_BRANCO, alt: "", style: { display: "block", height: altura, width: "auto", maxWidth: "none" } });
/** Cenas com fundo branco próprio: a letra fica escura, senão some. */
const FUNDO_BRANCO = new Set(["inline-highlight", "marker-highlight", "shimmer-sweep", "strikethrough-replace"]);

const lista = (v: unknown, max = 12): string[] =>
  (Array.isArray(v) ? v.map(String) : String(v ?? "").split(/\s*\|\s*|\n/)).map((x) => x.trim()).filter(Boolean).slice(0, max);

/** "Jan 18 | Fev 31" ou "Jan: 18" → rótulos e valores (o último número de cada item é o valor) */
export function barrasDaCena(v: unknown): { rotulos: string[]; valores: number[] } {
  const itens = lista(v, 8).map((x) => {
    const m = x.match(/(-?\d+(?:[.,]\d+)?)\s*%?\s*$/);
    return { rotulo: (m ? x.slice(0, m.index) : x).replace(/[:=\s]+$/, "").trim(), valor: m ? Number(m[1].replace(",", ".")) : 0 };
  }).filter((x) => x.valor > 0);
  return { rotulos: itens.map((x) => x.rotulo), valores: itens.map((x) => x.valor) };
}

const ICONES: [RegExp, AgentRunIcon][] = [
  [/^(grafico|gráfico|funil|metrica|métrica|analise|análise|chart)/i, "chart"],
  [/^(banco|dados|sql|consulta|planilha|database)/i, "database"],
  [/^(busca|buscar|procurar|pesquisa|pesquisar|search|registro)/i, "search"],
  [/^(ler|leitura|livro|fontes|documentos|book)/i, "book"],
  [/^(web|site|internet|navegador|globe)/i, "globe"],
  [/^(terminal|codigo|código|comando|script)/i, "terminal"],
  [/^(arquivo|documento|pdf|file)/i, "file"],
];
/** "grafico: Consultar o funil — últimos 7 dias" → passo com ícone, nome e detalhe */
export function passosDoAgente(v: unknown): AgentRunStep[] {
  return lista(v, 6).map((x, i) => {
    let resto = x, icon: AgentRunIcon | undefined;
    const m = x.match(/^([^:—–-]{2,14}):\s*(.+)$/);
    if (m) { const achou = ICONES.find(([re]) => re.test(m[1].trim())); if (achou) { icon = achou[1]; resto = m[2]; } }
    const [nome, ...detalhe] = resto.split(/\s+[—–-]\s+/);
    return { name: nome.trim(), detail: detalhe.join(" — ").trim() || undefined, duration: [1.4, 2, 1.2, 1.7, 1.1, 1.5][i % 6], icon: icon ?? "terminal" };
  });
}
/** "O pagamento travou no celular | As vendas caíram 18%… | - Celular: 3,1% → 1,6%" → resposta do agente (1ª parte = título) */
export function respostaDoAgente(v: unknown): string {
  const partes = lista(v, 10);
  if (!partes.length) return "Pronto.";
  const [titulo, ...resto] = partes;
  const blocos: string[] = [titulo.startsWith("#") ? titulo : `## ${titulo}`];
  let itens: string[] = [];
  const fecha = () => { if (itens.length) { blocos.push(itens.join("\n")); itens = []; } };
  for (const p of resto) {
    if (/^[-•*]\s*/.test(p)) itens.push(`- ${p.replace(/^[-•*]\s*/, "")}`);
    else { fecha(); blocos.push(p); }
  }
  fecha();
  return blocos.join("\n\n");
}

/** Tamanho da frase para caber na largura livre com a aproximação de câmera da animação (+3,5% por palavra). */
export function tamanhoDaFrase(texto: string, larguraLivre: number, medir: (t: string, px: number) => number): number {
  const palavras = Math.max(1, texto.trim().split(/\s+/).length);
  const em100 = Math.max(1, medir(texto, 100)) / 100;
  const fs = (larguraLivre * 0.88) / (em100 * (1 + 0.035 * (palavras - 1)));
  return Math.round(Math.max(30, Math.min(128, fs)));
}

interface Montagem { componente: ComponentType<Record<string, unknown>>; props: Record<string, unknown>; largura?: number; altura?: number }

/** Os campos do efeito viram as props da animação (a cena desconhecida vira a frase). */
export function montagemDaCena(p: CamposDaCena, quadros: number, larguraLivre: number, medir: (t: string, px: number) => number): Montagem {
  const cor = p.cor || AZUL;
  if (p.cena === "grafico") {
    const { rotulos, valores } = barrasDaCena(p.barras);
    const dados = valores.length >= 2 ? { data: valores, labels: rotulos.some(Boolean) ? rotulos : undefined } : { data: [18, 31, 47, 69, 94], labels: ["Jan", "Fev", "Mar", "Abr", "Mai"] };
    return { componente: AnimatedBarChart as unknown as Montagem["componente"], props: { ...dados, barColor: cor, width: 700, height: 440 }, largura: 700, altura: 440 };
  }
  if (p.cena === "agente") {
    const plano = lista(p.plano, 4);
    return {
      componente: AgentRun as unknown as Montagem["componente"],
      props: { theme: "dark", accentColor: cor, run: {
        title: (p.titulo || "").trim() || undefined,
        prompt: (p.pergunta || "").trim() || "O que mudou nas vendas desta semana?",
        plan: plano.length ? plano : undefined,
        steps: passosDoAgente(p.passos),
        answer: respostaDoAgente(p.resposta),
      } },
    };
  }
  const texto = (p.titulo || "").trim() || "Opere com IA.";
  // a saída da frase termina antes de a moldura voltar
  return {
    componente: CenteredWordBuild as unknown as Montagem["componente"],
    props: { text: texto, fontSize: tamanhoDaFrase(texto, larguraLivre, medir), color: "#FFFFFF", fontWeight: 700, exitAt: Math.max(30, quadros - 42) },
  };
}

let medidor: CanvasRenderingContext2D | null = null;
function medirLetra(doc: Document) {
  return (t: string, px: number) => {
    medidor ??= doc.createElement("canvas").getContext("2d");
    if (!medidor) return t.length * px * 0.58;
    medidor.font = `700 ${px}px "${FONTE_DA_MARCA}", sans-serif`;
    return medidor.measureText(t).width;
  };
}

// cenas montadas no editor: quando a camada é refeita (mudou a linha do tempo), a caixa sai da página e a raiz do
// React dela é desmontada na próxima montagem (fora do ciclo do React do app)
const montadas = new Set<{ palco: HTMLElement; raiz: ReturnType<typeof createRoot> }>();
function faxina() {
  for (const m of montadas) if (!m.palco.isConnected) { montadas.delete(m); setTimeout(() => m.raiz.unmount(), 0); }
}
/** Cena que dá erro ao desenhar (campo no formato errado, por exemplo) some e avisa no console; o resto do vídeo sai. */
export class CenaSegura extends Component<{ cena: string; children?: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false };
  static getDerivedStateFromError() { return { quebrou: true }; }
  componentDidCatch(erro: unknown) { console.warn(`cena ${this.props.cena} não desenhou:`, erro); }
  render() { return this.state.quebrou ? null : this.props.children; }
}

/** no motor (página das camadas) o quadro tem de estar pronto antes da foto; no editor o React do app pode estar no
    meio do trabalho dele (efeito, render), e aí desenhar no próximo ciclo basta */
const noMotor = () => typeof window !== "undefined" && (window as unknown as { __dnosMotor?: boolean }).__dnosMotor === true;

/** Monta a cena no espaço livre da moldura; devolve o desenho de cada quadro (q = quanto a pessoa já foi para a
    moldura, tl = segundos desde o começo do efeito). */
export function montarCenaPronta(area: HTMLElement, p: CamposDaCena, dur: number) {
  if (ehDoCatalogo(p.cena)) return montarDoCatalogo(area, p, dur);
  const aw = Math.max(1, area.clientWidth), ah = Math.max(1, area.clientHeight);
  const quadros = Math.max(1, Math.round((dur - ENTRA_EM) * FPS_DA_CENA));
  const m = montagemDaCena(p, quadros, aw, medirLetra(area.ownerDocument));
  const L = Math.round(m.largura ?? aw), A = Math.round(m.altura ?? ah);
  const s = Math.min(aw / L, ah / A);
  const palco = area.ownerDocument.createElement("div");
  palco.style.cssText = `position:absolute;left:${(aw - L * s) / 2}px;top:${(ah - A * s) / 2}px;width:${L}px;height:${A}px;transform:scale(${s});transform-origin:0 0;overflow:hidden;font-family:Inter,sans-serif;opacity:0`;
  // as animações pedem a letra pela variável --font-geist-sans: aqui ela é a da marca
  palco.style.setProperty("--font-geist-sans", FONTE_DA_MARCA);
  area.style.position = "absolute";
  area.appendChild(palco);
  faxina();
  const raiz = createRoot(palco);
  montadas.add({ palco, raiz });
  const config = { width: L, height: A, fps: FPS_DA_CENA, durationInFrames: quadros, id: String(p.cena ?? "texto"), defaultProps: {}, props: m.props };
  let ultimo = -1;
  return (q: number, tl: number) => {
    // some junto com a moldura: quando a pessoa volta para a tela cheia, a cena já saiu
    const opacidade = Math.round(Math.max(0, Math.min(1, (q - 0.55) / 0.45)) * 1000) / 1000;
    palco.style.opacity = String(opacidade);
    const quadro = Math.max(0, Math.min(quadros, Math.round((tl - ENTRA_EM) * FPS_DA_CENA)));
    if (quadro !== ultimo) {
      ultimo = quadro;
      const cena = createElement(CenaSegura, { cena: String(p.cena ?? "texto") }, createElement(PalcoDaCena, { frame: quadro, config }, createElement(m.componente, m.props)));
      if (noMotor()) flushSync(() => raiz.render(cena)); // o motor fotografa logo depois
      else raiz.render(cena);
    }
    return `c${quadro}o${opacidade}`;
  };
}

/** Uma animação do catálogo no espaço livre da moldura: o palco no tamanho dela, encolhido para caber; o quadro é o
    tempo desde que a cena entrou, no fps dela, parado no último depois do fim. */
function montarDoCatalogo(area: HTMLElement, p: CamposDaCena, dur: number) {
  const chave = p.cena as string;
  const d = DADOS[chave];
  const aw = Math.max(1, area.clientWidth), ah = Math.max(1, area.clientHeight);
  const L = d.l, A = d.a;
  // ícone (palco pequeno, ex.: 48×48) não ocupa a área inteira: no máximo 45% do lado menor
  const s = Math.min(aw / L, ah / A) * (Math.max(L, A) <= 200 ? 0.45 : 1);
  const palco = area.ownerDocument.createElement("div");
  palco.style.cssText = `position:absolute;left:${(aw - L * s) / 2}px;top:${(ah - A * s) / 2}px;width:${L}px;height:${A}px;transform:scale(${s});transform-origin:0 0;overflow:hidden;font-family:Inter,sans-serif;opacity:0`;
  palco.style.setProperty("--font-geist-sans", p.kit_fonte || FONTE_DA_MARCA);
  area.style.position = "absolute";
  area.appendChild(palco);
  faxina();
  const raiz = createRoot(palco);
  montadas.add({ palco, raiz });
  const props = comMarca(d.p, propsDaCora(p.props), { cor: p.kit_cor ?? p.cor, fonte: p.kit_fonte }, FUNDO_BRANCO.has(chave));
  if (chave in ALTURA_DO_LOGO) props.logo = logoDaMarca(chave);
  const config = { width: L, height: A, fps: d.fps, durationInFrames: d.q, id: chave, defaultProps: d.p, props };
  let Comp: ComponentType<Record<string, unknown>> | null = null;
  const carregando = CARREGADORES[chave]().then((c) => { Comp = c; }).catch(() => { Comp = () => null; });
  if (noMotor()) esperarAntesDaFoto(carregando);
  let ultimo = "";
  const ultimoInteiro = Math.round((d.q - 1) * (PARA_EM[chave] ?? 1));
  void dur;
  return (q: number, tl: number) => {
    const opacidade = Math.round(Math.max(0, Math.min(1, (q - 0.55) / 0.45)) * 1000) / 1000;
    palco.style.opacity = String(opacidade);
    const quadro = Math.max(0, Math.min(ultimoInteiro, Math.round((tl - ENTRA_EM) * d.fps)));
    if (!Comp) {
      // ainda carregando: no motor a foto espera; no editor desenha quando chegar
      if (!noMotor()) void carregando.then(() => { ultimo = ""; });
      return `c${quadro}o${opacidade}:m`;
    }
    const marca = `${quadro}`;
    if (marca !== ultimo) {
      ultimo = marca;
      const cena = createElement(CenaSegura, { cena: chave }, createElement(PalcoDaCena, { frame: quadro, config }, createElement(Comp, props)));
      if (noMotor()) flushSync(() => raiz.render(cena));
      else raiz.render(cena);
    }
    // letra, imagem ou dado que a animação pediu para esperar (delayRender): o motor espera antes da foto
    if (noMotor() && esperasPendentes() > 0) {
      esperarAntesDaFoto(new Promise<void>((ok) => { const fim = Date.now() + 8000; const ver = () => (esperasPendentes() === 0 || Date.now() > fim ? ok() : setTimeout(ver, 20)); ver(); }));
      return `c${quadro}o${opacidade}:m`;
    }
    return `c${quadro}o${opacidade}`;
  };
}

/** Galeria do editor (28/11): a animação sozinha numa caixa (sem a moldura), com a marca; devolve o desenho pelo tempo
    desde o começo da animação e o destruir. */
export function montarAnimacaoSolta(caixa: HTMLElement, chave: string) {
  const desenho = montarDoCatalogo(caixa, { cena: chave }, duracaoDaAnimacao(chave));
  return {
    desenhar: (t: number) => desenho(1, t + ENTRA_EM),
    destruir: () => { caixa.textContent = ""; faxina(); },
  };
}

/* ---------- campos da animação no editor (28/11): no lugar do JSON, um campo para cada conteúdo */
const ROTULOS: Record<string, string> = {
  title: "Título", heading: "Título", headline: "Título", subtitle: "Subtítulo", subhead: "Subtítulo", eyebrow: "Sobretítulo", label: "Rótulo",
  text: "Texto", words: "Palavras", value: "Valor", from: "De", to: "Até", items: "Itens", steps: "Passos", outcome: "Resultado", quote: "Citação",
  quotes: "Citações", name: "Nome", role: "Cargo", company: "Empresa", data: "Valores", labels: "Rótulos", entries: "Itens", lines: "Linhas",
  prompt: "Pergunta", answer: "Resposta", query: "Pergunta", sources: "Fontes", short: "Sigla", full: "Por extenso", caption: "Legenda",
  beforeLabel: "Rótulo do antes", afterLabel: "Rótulo do depois", milestones: "Marcos", workspace: "Espaço", brand: "Marca", cta: "Chamada",
  prefix: "Antes do número", suffix: "Depois do número", run: "Roteiro do agente", messages: "Mensagens", tagline: "Frase", url: "Endereço",
};
const rotuloDoCampo = (n: string) => ROTULOS[n] ?? n.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
/** Partes de texto de um item (ex.: Step { title; detail? } → ["title", "detail"]), quando todas são texto. */
function partesDoItem(forma?: string): string[] | null {
  const m = forma?.match(/\{([^{}]*)\}/);
  if (!m) return null;
  const campos = [...m[1].matchAll(/(\w+)\??\s*:\s*([^;]+);/g)].map((x) => ({ nome: x[1], tipo: x[2].trim() }));
  if (!campos.length || campos.some((c) => !/^(string|number|boolean)$/.test(c.tipo))) return null;
  return campos.filter((c) => c.tipo !== "boolean").map((c) => c.nome);
}
export type CampoDaAnimacao = { nome: string; rotulo: string; tipo: "texto" | "lista" | "numeros" | "numero" | "linhas" | "dado"; partes?: string[]; forma?: string };
export function camposDaAnimacao(chave: string): { campos: CampoDaAnimacao[]; padroes: Record<string, unknown> } {
  const d = DADOS[chave];
  if (!d) return { campos: [], padroes: {} };
  const campos = (d.f ?? []).map((f): CampoDaAnimacao => {
    const rotulo = f.r ?? rotuloDoCampo(f.n);
    if (f.t !== "dado") return { nome: f.n, rotulo, tipo: f.t };
    const partes = partesDoItem(f.m);
    return partes ? { nome: f.n, rotulo, tipo: "linhas", partes } : { nome: f.n, rotulo, tipo: "dado", forma: f.m };
  });
  return { campos, padroes: d.p };
}
/** Valor do campo → texto da caixa (lista e linhas: um item por linha, partes separadas por " | "). */
export function campoParaTexto(c: CampoDaAnimacao, v: unknown): string {
  if (v === undefined || v === null) return "";
  if (c.tipo === "lista" || c.tipo === "numeros") return Array.isArray(v) ? v.map(String).join("\n") : String(v);
  if (c.tipo === "linhas") return Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? (c.partes ?? []).map((p) => String((x as Record<string, unknown>)[p] ?? "")).join(" | ").replace(/( \| )+$/, "") : String(x))).join("\n") : "";
  if (c.tipo === "dado") return JSON.stringify(v, null, 2);
  return String(v);
}
/** Texto da caixa → valor do campo (undefined = não deu para ler, fica como estava). */
export function textoParaCampo(c: CampoDaAnimacao, t: string): unknown {
  const linhas = t.split("\n").map((x) => x.trim()).filter(Boolean);
  if (c.tipo === "numero") { const n = Number(t.replace(",", ".")); return Number.isFinite(n) ? n : undefined; }
  if (c.tipo === "lista") return linhas;
  if (c.tipo === "numeros") { const ns = linhas.map((x) => Number(x.replace(",", "."))); return ns.every(Number.isFinite) ? ns : undefined; }
  if (c.tipo === "linhas") return linhas.map((l) => { const ps = l.split(/\s*\|\s*/); return Object.fromEntries((c.partes ?? []).map((p, i) => [p, ps[i] ?? ""]).filter(([, x]) => x !== "")); });
  if (c.tipo === "dado") { try { return JSON.parse(t); } catch { return undefined; } }
  return t;
}
