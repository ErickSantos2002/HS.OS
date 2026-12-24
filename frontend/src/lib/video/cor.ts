/* Looks de cor do dn.estudio (03/10). Cada look é um conjunto de ajustes que a
   pessoa pode mexer à vontade (e salvar como look da equipe): exposição,
   contraste, saturação, temperatura, cor das sombras, cor dos realces,
   desbotar, granulação e vinheta.

   A mesma conta roda nos dois lados, com os modos de mistura padrão (W3C):
   - editor: CSS filter (brilho/contraste/saturação) + composição no canvas
     (luz suave para a temperatura, "clarear" com a cor das sombras, "escurecer"
     com a cor dos realces, "clarear" com cinza para desbotar);
   - motor: eq + blend do ffmpeg com fontes de cor, nos mesmos modos e forças.
   Ordem: exposição/contraste/saturação → temperatura → sombras → realces →
   desbotar → granulação → vinheta. */
import { nomesAntigos } from "./marca-hs";

export interface Grade {
  exposicao: number;    // -0.3 … 0.3 (brilho somado)
  contraste: number;    // 0.6 … 1.5
  saturacao: number;    // 0 … 1.8 (0 = preto e branco)
  temperatura: number;  // -1 (frio) … 1 (quente)
  sombras: { cor: string; forca: number };   // forca 0 … 1
  realces: { cor: string; forca: number };
  desbotar: number;     // 0 … 1 (preto lavado de filme)
  granulacao: number;   // 0 … 1
  vinheta: number;      // 0 … 1
}

export interface Look { id: string; nome: string; descricao: string; grade: Grade }

const NEUTRO: Grade = { exposicao: 0, contraste: 1, saturacao: 1, temperatura: 0, sombras: { cor: "#000000", forca: 0 }, realces: { cor: "#ffffff", forca: 0 }, desbotar: 0, granulacao: 0, vinheta: 0 };
const g = (x: Partial<Grade>): Grade => ({ ...NEUTRO, ...x });

export const LOOKS: Record<string, Look> = {
  natural: { id: "natural", nome: "Natural", descricao: "Sem tratamento de cor.", grade: NEUTRO },
  hs: { id: "hs", nome: "H&S", descricao: "Sombras puxadas para o azul da marca, realce levemente quente: gráficos e cartões parecem parte da imagem.",
    grade: g({ contraste: 1.07, saturacao: 0.94, temperatura: -0.05, sombras: { cor: "#1F89CA", forca: 0.32 }, realces: { cor: "#F6EBDD", forca: 0.18 }, vinheta: 0.22 }) },
  "cinema-quente": { id: "cinema-quente", nome: "Cinema quente", descricao: "Tom dourado e acolhedor, sombras marrons. Bom para história e depoimento.",
    grade: g({ contraste: 1.08, saturacao: 0.95, temperatura: 0.38, sombras: { cor: "#3A2614", forca: 0.3 }, realces: { cor: "#FFD9A0", forca: 0.22 }, vinheta: 0.3 }) },
  "teal-laranja": { id: "teal-laranja", nome: "Teal & laranja", descricao: "O look de blockbuster: sombras azul-petróleo, pele alaranjada. Energia e contraste.",
    grade: g({ contraste: 1.12, saturacao: 1.05, temperatura: 0.1, sombras: { cor: "#0F4C5C", forca: 0.55 }, realces: { cor: "#FFB070", forca: 0.32 }, vinheta: 0.25 }) },
  "frio-tech": { id: "frio-tech", nome: "Frio tecnológico", descricao: "Azulado e limpo, sombras azul-marinho. Para tecnologia, dados e IA.",
    grade: g({ contraste: 1.1, saturacao: 0.88, temperatura: -0.42, sombras: { cor: "#0D1B3A", forca: 0.45 }, realces: { cor: "#D5ECFF", forca: 0.2 }, vinheta: 0.2 }) },
  "filme-desbotado": { id: "filme-desbotado", nome: "Filme desbotado", descricao: "Preto lavado, cores suaves e grão: cara de filme antigo, nostálgico.",
    grade: g({ contraste: 0.9, saturacao: 0.78, temperatura: 0.1, sombras: { cor: "#26352A", forca: 0.22 }, desbotar: 0.6, granulacao: 0.35, vinheta: 0.2 }) },
  "pb-dramatico": { id: "pb-dramatico", nome: "Preto e branco dramático", descricao: "Sem cor, contraste alto e vinheta. Para frases de impacto.",
    grade: g({ contraste: 1.3, saturacao: 0, granulacao: 0.25, vinheta: 0.45 }) },
  vintage: { id: "vintage", nome: "Vintage", descricao: "Quente, desbotado e com grão, sombras arroxeadas. Clima de lembrança.",
    grade: g({ saturacao: 0.75, temperatura: 0.45, sombras: { cor: "#3A2A40", forca: 0.3 }, realces: { cor: "#FFE7B0", forca: 0.3 }, desbotar: 0.45, granulacao: 0.4, vinheta: 0.35 }) },
  // 9 cores novas (04/10), junto com os presets novos
  matte: { id: "matte", nome: "Matte moderno", descricao: "Preto levantado e cor contida: a cara dos cortes de podcast.",
    grade: g({ contraste: 0.95, saturacao: 0.9, sombras: { cor: "#1E2430", forca: 0.25 }, realces: { cor: "#F2EDE6", forca: 0.12 }, desbotar: 0.35, vinheta: 0.15 }) },
  documental: { id: "documental", nome: "Documental", descricao: "Pouca cor, leve frio e grão fino. Verdade, sem enfeite.",
    grade: g({ contraste: 1.04, saturacao: 0.8, temperatura: -0.08, sombras: { cor: "#1D2628", forca: 0.2 }, granulacao: 0.15, vinheta: 0.15 }) },
  luxo: { id: "luxo", nome: "Luxo", descricao: "Preto profundo e realces dourados. Lançamento e premium.",
    grade: g({ contraste: 1.18, saturacao: 0.85, temperatura: 0.2, sombras: { cor: "#0B0906", forca: 0.5 }, realces: { cor: "#E8C27A", forca: 0.3 }, vinheta: 0.4 }) },
  neon: { id: "neon", nome: "Neon", descricao: "Sombras roxas e realces ciano. Noite, evento, energia.",
    grade: g({ contraste: 1.15, saturacao: 1.25, temperatura: -0.15, sombras: { cor: "#5B1BB3", forca: 0.5 }, realces: { cor: "#2CF2FF", forca: 0.25 }, vinheta: 0.35 }) },
  verao: { id: "verao", nome: "Verão", descricao: "Quente, vivo e claro. Leve e otimista.",
    grade: g({ exposicao: 0.04, contraste: 1.06, saturacao: 1.22, temperatura: 0.3, realces: { cor: "#FFE2A8", forca: 0.25 }, vinheta: 0.1 }) },
  pastel: { id: "pastel", nome: "Pastel", descricao: "Claro e suave, sombras lilás. Acolhedor.",
    grade: g({ exposicao: 0.06, contraste: 0.88, saturacao: 0.8, temperatura: 0.05, sombras: { cor: "#B9A6D6", forca: 0.25 }, realces: { cor: "#FFD9E4", forca: 0.2 }, desbotar: 0.3 }) },
  impacto: { id: "impacto", nome: "Alto contraste", descricao: "Contraste e cor fortes, sombras azul-noite. Para parar o dedo.",
    grade: g({ contraste: 1.25, saturacao: 1.15, sombras: { cor: "#071226", forca: 0.3 }, vinheta: 0.3 }) },
  vhs: { id: "vhs", nome: "VHS anos 90", descricao: "Grão forte, rosa nos realces, preto lavado. Nostalgia de fita.",
    grade: g({ contraste: 0.95, saturacao: 1.1, temperatura: 0.15, sombras: { cor: "#2A1840", forca: 0.35 }, realces: { cor: "#FFB3C7", forca: 0.2 }, desbotar: 0.35, granulacao: 0.6, vinheta: 0.3 }) },
  fresco: { id: "fresco", nome: "Fresco", descricao: "Verde nas sombras, ar limpo. Bem-estar e gente.",
    grade: g({ exposicao: 0.03, contraste: 1.04, saturacao: 1.02, temperatura: -0.1, sombras: { cor: "#1F3B2D", forca: 0.3 }, realces: { cor: "#E9FFF1", forca: 0.18 } }) },
};
nomesAntigos(LOOKS, { dnia: "hs" });
export const ORDEM_DOS_LOOKS = ["natural", "hs", "cinema-quente", "teal-laranja", "frio-tech", "filme-desbotado", "pb-dramatico", "vintage",
  "matte", "documental", "luxo", "neon", "verao", "pastel", "impacto", "vhs", "fresco"];

const lim = (x: number, a: number, b: number) => Math.max(a, Math.min(b, Number.isFinite(x) ? x : a));
const hex = (c: string, padrao: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : padrao);

/**
 * Grade efetiva a partir do grupo "imagem" do estilo: o look escolhido por baixo
 * e os ajustes por cima. Aceita o formato antigo (contraste, saturacao, vinheta: true).
 */
export function gradeDoEstilo(imagem: Record<string, unknown> = {}): Grade {
  const base = LOOKS[String(imagem.look ?? "")]?.grade ?? NEUTRO;
  const num = (k: keyof Grade, a: number, b: number) => (typeof imagem[k] === "number" ? lim(imagem[k] as number, a, b) : (base[k] as number));
  const tom = (k: "sombras" | "realces") => {
    const v = (imagem[k] ?? {}) as { cor?: string; forca?: number };
    return { cor: hex(v.cor ?? base[k].cor, base[k].cor), forca: typeof v.forca === "number" ? lim(v.forca, 0, 1) : base[k].forca };
  };
  // "melhorar as cores" (04/10): um realce leve por cima do look (mais contraste e cor, um pouco mais de luz)
  const r = imagem.realce === true;
  return {
    exposicao: lim(num("exposicao", -0.3, 0.3) + (r ? 0.03 : 0), -0.3, 0.3), contraste: lim(num("contraste", 0.6, 1.5) * (r ? 1.07 : 1), 0.6, 1.5), saturacao: lim(num("saturacao", 0, 1.8) * (r ? 1.12 : 1), 0, 1.8),
    temperatura: num("temperatura", -1, 1), sombras: tom("sombras"), realces: tom("realces"),
    desbotar: num("desbotar", 0, 1), granulacao: num("granulacao", 0, 1),
    vinheta: imagem.vinheta === true ? Math.max(base.vinheta, 0.35) : imagem.vinheta === false ? 0 : num("vinheta", 0, 1),
  };
}

const QUENTE = "#FF9A3C", FRIO = "#3C8CFF";
// forças máximas de cada camada (as mesmas no canvas e no ffmpeg)
const K = { temperatura: 0.35, sombras: 0.5, realces: 0.4, desbotar: 0.14 };
const ehNeutra = (gr: Grade) => JSON.stringify(gr) === JSON.stringify(NEUTRO);

/** CSS filter da primeira etapa (o canvas aplica ao desenhar o quadro). */
export function filtroCss(gr: Grade): string {
  const f: string[] = [];
  if (gr.exposicao) f.push(`brightness(${(1 + gr.exposicao).toFixed(3)})`);
  if (gr.contraste !== 1) f.push(`contrast(${gr.contraste.toFixed(3)})`);
  if (gr.saturacao !== 1) f.push(`saturate(${gr.saturacao.toFixed(3)})`);
  return f.join(" ") || "none";
}

const anguloDaVinheta = (forca: number) => Math.PI / (5.5 - forca * 2.5);
/** Fundo CSS da vinheta com a conta do filtro `vignette` do ffmpeg (cos⁴ da distância ao centro): a prévia escurecia bem menos que o final. */
export function vinhetaCss(gr: Grade): string {
  if (gr.vinheta <= 0) return "none";
  const a = Number(anguloDaVinheta(gr.vinheta).toFixed(3));
  const paradas = Array.from({ length: 17 }, (_, i) => `rgba(0,0,0,${(1 - Math.cos(a * i / 16) ** 4).toFixed(3)}) ${i * 6.25}%`);
  return `radial-gradient(circle farthest-corner at center, ${paradas.join(", ")})`;
}

let ruido: HTMLCanvasElement | null = null;
/** Depois do quadro desenhado: temperatura, sombras, realces, desbotar e granulação, por composição. */
export function comporGrade(ctx: CanvasRenderingContext2D, gr: Grade, W: number, H: number, t = 0) {
  if (ehNeutra(gr)) return;
  ctx.save();
  ctx.filter = "none";
  const camada = (modo: GlobalCompositeOperation, cor: string, alfa: number) => {
    if (alfa <= 0.001) return;
    ctx.globalCompositeOperation = modo; ctx.globalAlpha = alfa; ctx.fillStyle = cor; ctx.fillRect(0, 0, W, H);
  };
  camada("soft-light", gr.temperatura >= 0 ? QUENTE : FRIO, Math.abs(gr.temperatura) * K.temperatura);
  camada("lighten", gr.sombras.cor, gr.sombras.forca * K.sombras);
  camada("darken", gr.realces.cor, gr.realces.forca * K.realces);
  if (gr.desbotar > 0) { const v = Math.round(255 * gr.desbotar * K.desbotar); camada("lighten", `rgb(${v},${v},${v})`, 1); }
  if (gr.granulacao > 0) {
    if (!ruido) {
      ruido = document.createElement("canvas"); ruido.width = ruido.height = 128;
      const c = ruido.getContext("2d")!, img = c.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
      c.putImageData(img, 0, 0);
    }
    ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = gr.granulacao * 0.22;
    const dx = Math.floor(t * 24 * 37) % 128, dy = Math.floor(t * 24 * 61) % 128; // grão que muda a cada quadro
    ctx.fillStyle = ctx.createPattern(ruido, "repeat")!;
    ctx.translate(-dx, -dy); ctx.fillRect(dx, dy, W, H);
  }
  ctx.restore();
}

/**
 * A mesma grade no ffmpeg, para um trecho: recebe o rótulo de entrada e devolve
 * os filtros (filter_complex) e o rótulo de saída. Fontes de cor do tamanho do quadro.
 */
export function grafoFfmpeg(gr: Grade, entrada: string, W: number, H: number, fps: number, prefixo: string): { filtros: string[]; saida: string } {
  if (ehNeutra(gr)) return { filtros: [], saida: entrada };
  const f: string[] = [];
  let atual = entrada, n = 0;
  const prox = () => `[${prefixo}${n++}]`;
  const eq: string[] = [];
  if (gr.exposicao) eq.push(`brightness=${gr.exposicao.toFixed(3)}`);
  if (gr.contraste !== 1) eq.push(`contrast=${gr.contraste.toFixed(3)}`);
  if (gr.saturacao !== 1) eq.push(`saturation=${gr.saturacao.toFixed(3)}`);
  if (eq.length) { const s = prox(); f.push(`${atual}eq=${eq.join(":")}${s}`); atual = s; }
  // blend precisa de RGB nas duas entradas; a cor é uma fonte do tamanho do quadro
  const camada = (modo: string, cor: string, alfa: number) => {
    if (alfa <= 0.001) return;
    const c = prox(), s = prox(), base = prox();
    f.push(`${atual}format=gbrp${base}`);
    f.push(`color=c=0x${cor.slice(1)}:s=${W}x${H}:r=${fps},format=gbrp${c}`);
    f.push(`${base}${c}blend=all_mode=${modo}:all_opacity=${alfa.toFixed(3)}:shortest=1${s}`);
    atual = s;
  };
  camada("softlight", gr.temperatura >= 0 ? QUENTE : FRIO, Math.abs(gr.temperatura) * K.temperatura);
  camada("lighten", gr.sombras.cor, gr.sombras.forca * K.sombras);
  camada("darken", gr.realces.cor, gr.realces.forca * K.realces);
  if (gr.desbotar > 0) { const v = Math.round(255 * gr.desbotar * K.desbotar).toString(16).padStart(2, "0"); camada("lighten", `#${v}${v}${v}`, 1); }
  const fim: string[] = [];
  if (gr.granulacao > 0) fim.push(`noise=alls=${Math.round(gr.granulacao * 14)}:allf=t`);
  if (gr.vinheta > 0) fim.push(`vignette=angle=${anguloDaVinheta(gr.vinheta).toFixed(3)}`);
  fim.push("format=yuv420p");
  const s = prox();
  f.push(`${atual}${fim.join(",")}${s}`);
  return { filtros: f, saida: s };
}
