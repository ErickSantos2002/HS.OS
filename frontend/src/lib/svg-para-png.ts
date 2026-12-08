/**
 * Converte um SVG que está na tela em PNG.
 *
 * O detalhe que faz isso ser mais que três linhas: os gráficos e diagramas do
 * chat pintam com tokens do design system (`hsl(var(--chart-1))`). Esses
 * tokens vivem na cascata do CSS do documento — assim que o SVG é serializado
 * para virar imagem, ele sai desse contexto e TODA cor vira preto.
 *
 * Por isso o clone passa por uma cópia de estilo: para cada elemento, lemos o
 * valor JÁ COMPUTADO no original (que o navegador resolveu para rgb) e
 * gravamos como atributo no clone. O que sai é um SVG autossuficiente.
 *
 * A escala 2 existe porque o destino provável é slide e print — 1× vira uma
 * imagem borrada em tela retina.
 */

/** Propriedades que carregam a aparência de um nó de gráfico/diagrama. */
const PROPRIEDADES = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-opacity",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "color",
] as const;

function copiarEstilos(original: Element, clone: Element) {
  const computado = getComputedStyle(original);
  for (const prop of PROPRIEDADES) {
    const valor = computado.getPropertyValue(prop);
    if (valor && valor !== "none" && valor !== "normal") {
      (clone as SVGElement).setAttribute(prop, valor.trim());
    }
  }
}

export interface OpcoesDePng {
  /** Cor de fundo. PNG transparente sobre slide claro some. */
  fundo?: string;
  escala?: number;
  /** Margem em pixels ao redor do desenho. */
  respiro?: number;
}

export async function svgParaPng(
  svg: SVGSVGElement,
  { fundo, escala = 2, respiro = 16 }: OpcoesDePng = {},
): Promise<Blob> {
  const caixa = svg.getBoundingClientRect();
  const largura = Math.max(1, Math.round(caixa.width));
  const altura = Math.max(1, Math.round(caixa.height));

  const clone = svg.cloneNode(true) as SVGSVGElement;
  const originais = svg.querySelectorAll("*");
  const clonados = clone.querySelectorAll("*");
  copiarEstilos(svg, clone);
  for (let i = 0; i < originais.length && i < clonados.length; i++) {
    copiarEstilos(originais[i], clonados[i]);
  }

  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(largura));
  clone.setAttribute("height", String(altura));
  if (!clone.getAttribute("viewBox")) {
    clone.setAttribute("viewBox", `0 0 ${largura} ${altura}`);
  }

  const textoSvg = new XMLSerializer().serializeToString(clone);
  // Data URI em vez de blob: URL — um blob de SVG "suja" o canvas em alguns
  // navegadores e o toBlob seguinte estoura com SecurityError.
  const fonte = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(textoSvg)}`;

  const imagem = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não consegui montar a imagem do gráfico."));
    img.src = fonte;
  });

  const canvas = document.createElement("canvas");
  canvas.width = (largura + respiro * 2) * escala;
  canvas.height = (altura + respiro * 2) * escala;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador não deixou desenhar a imagem.");
  ctx.scale(escala, escala);
  if (fundo) {
    ctx.fillStyle = fundo;
    ctx.fillRect(0, 0, largura + respiro * 2, altura + respiro * 2);
  }
  ctx.drawImage(imagem, respiro, respiro, largura, altura);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Falhou ao gerar o PNG."))),
      "image/png",
    );
  });
}

/** Resolve um token do design system para a cor real (rgb) que o canvas aceita. */
export function corResolvida(expressao: string, padrao = "#0A0A0A"): string {
  if (typeof document === "undefined") return padrao;
  // ⚠️ Variável que não existe (`var(--lux-surface-2)` no HS.OS) não invalida a
  // cor: ela HERDA a do pai — no tema escuro, branco. Os cartões de KPI saíam
  // brancos com o número invisível. A sonda mora num pai de cor-sentinela; se
  // voltar a sentinela, a expressão não resolveu e vale o padrão.
  const SENTINELA = "rgb(1, 2, 3)";
  const pai = document.createElement("span");
  pai.style.color = SENTINELA;
  pai.style.display = "none";
  const sonda = document.createElement("span");
  sonda.style.color = expressao;
  pai.appendChild(sonda);
  document.body.appendChild(pai);
  const cor = getComputedStyle(sonda).color;
  pai.remove();
  return cor && cor !== SENTINELA ? cor : padrao;
}

export function baixarBlob(blob: Blob, nomeDoArquivo: string) {
  // O DN.OS passa pela casca desktop (`salvar-como`); aqui é download simples.
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeDoArquivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Copia a imagem para a área de transferência.
 *
 * Devolve false em vez de estourar: Firefox não implementa ClipboardItem para
 * imagem e o contexto precisa ser seguro (https ou localhost). Quem chama
 * oferece o download como saída.
 */
export async function copiarImagem(blob: Blob): Promise<boolean> {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}
