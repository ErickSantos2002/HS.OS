/* Raio-x do texto na tela (14/11, pedido do Rodrigo: "acabamento conferido por máquina").

   No vídeo do Milo a legenda continuou por baixo do cartão "2 minutos", saiu em três linhas e o vídeo teve quatro
   letras diferentes. A regra já estava na skill ("nunca dois textos brigando"); dependia de a Cora lembrar. Aqui o
   motor MEDE: enquanto grava a camada da legenda e dos efeitos, duas vezes por segundo ele pergunta à página onde
   está cada texto, com que letra e com que cor. O resumo vai no resultado do render e vira aviso na conferência
   (roteiro-visual.ts), antes de o vídeo chegar à pessoa.

   Medir no render (e não adivinhar pela receita) vale para qualquer efeito, inclusive a cena animada com código
   próprio: ela roda num iframe isolado e responde pela ponte (motion.ts, mensagem "medir").

   `medirTextoNaTela` roda na página (navegador); `resumirTexto` é conta pura (motor e testes). */

export interface CaixaDeTexto { x: number; y: number; w: number; h: number } // frações do quadro
/** `textos[i]` é o que está escrito em `caixas[i]` (para dizer qual pedaço cobre a legenda). */
export interface TextoDoEfeito { id: string; receita: string; atras: boolean; caixas: CaixaDeTexto[]; textos?: string[]; familias: string[]; cores: string[]; texto: string }
/** `ultima_linha`: largura da última linha sobre a da mais larga (0,3 = ficou um toco embaixo). */
export interface LegendaNaTela { caixa: CaixaDeTexto; linhas: number; palavras: number; palavras_na_ultima: number; ultima_linha: number; texto: string; familias: string[]; cores: string[] }
export interface AmostraDeTexto { t: number; legenda: LegendaNaTela | null; efeitos: TextoDoEfeito[] }

export interface ResumoDoTexto {
  /** efeito com texto em cima da legenda por pelo menos duas medições seguidas */
  colisoes: { efeito: string; receita: string; de: number; ate: number; texto: string }[];
  legenda: { tres_linhas: { t: number; texto: string }[]; orfas: { t: number; texto: string }[] };
  /** cada família de letra que apareceu, por quanto tempo e onde ("legenda" ou o id do efeito) */
  familias: { familia: string; segundos: number; onde: string[] }[];
  /** cores de destaque do texto (sem branco, preto e cinza), juntadas por tom */
  cores: { cor: string; segundos: number; onde: string[] }[];
}

const r4 = (x: number) => Math.round(x * 10000) / 10000;
/** A primeira família da lista do CSS, sem aspas ("Sora", system-ui → Sora). */
export const familiaPrincipal = (css: string) => (css.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "");

// ---------- na página

interface ItemDaCena { x: number; y: number; w: number; h: number; f: string; c: string; s: string }
let pergunta = 0;
/** Pergunta à cena animada (iframe isolado) o texto que ela está mostrando; sem resposta em 400 ms, segue sem. */
function textosDaCena(f: HTMLIFrameElement): Promise<ItemDaCena[]> {
  const win = f.ownerDocument.defaultView;
  if (!win || !f.contentWindow) return Promise.resolve([]);
  return new Promise((ok) => {
    const n = ++pergunta;
    const fim = (itens: ItemDaCena[]) => { win.removeEventListener("message", ouvir); win.clearTimeout(prazo); ok(itens); };
    const ouvir = (ev: MessageEvent) => {
      const m = ev.data as { motion?: number; tipo?: string; n?: number; itens?: ItemDaCena[] } | null;
      if (ev.source === f.contentWindow && m && m.motion === 1 && m.tipo === "textos" && m.n === n) fim(Array.isArray(m.itens) ? m.itens : []);
    };
    const prazo = win.setTimeout(() => fim([]), 400);
    win.addEventListener("message", ouvir);
    f.contentWindow!.postMessage({ motion: 1, tipo: "medir", n }, "*");
  });
}

/** Opacidade de verdade do elemento (a dele vezes a dos pais, até a raiz); 0 se algum está escondido. */
function opacidade(el: Element, raiz: Element): number {
  const win = el.ownerDocument.defaultView!;
  let op = 1;
  for (let n: Element | null = el; n && n !== raiz.parentElement; n = n.parentElement) {
    const cs = win.getComputedStyle(n);
    if (cs.display === "none" || cs.visibility === "hidden") return 0;
    op *= Number(cs.opacity);
  }
  return op;
}

/** Onde está cada texto agora. `quadro` é o elemento do tamanho do vídeo onde as camadas foram criadas. */
export async function medirTextoNaTela(quadro: HTMLElement, t: number): Promise<AmostraDeTexto> {
  const doc = quadro.ownerDocument, win = doc.defaultView!;
  const q = quadro.getBoundingClientRect();
  const fr = (b: { left: number; top: number; width: number; height: number }): CaixaDeTexto =>
    ({ x: r4((b.left - q.left) / q.width), y: r4((b.top - q.top) / q.height), w: r4(b.width / q.width), h: r4(b.height / q.height) });
  const dentro = (b: DOMRect) => b.width >= 2 && b.height >= 2 && b.right > q.left && b.bottom > q.top && b.left < q.right && b.top < q.bottom;

  // ---- legenda: as palavras do bloco na tela (a caixa principal é a primeira peça da camada)
  let legenda: LegendaNaTela | null = null;
  const caixaDaLegenda = quadro.querySelector<HTMLElement>('[data-camada="legenda"]');
  if (caixaDaLegenda && opacidade(caixaDaLegenda, quadro) > 0.15) {
    const palavras = [...caixaDaLegenda.querySelectorAll<HTMLElement>("[data-midia]")].map((el) => ({ el, b: el.getBoundingClientRect() })).filter((x) => x.b.width >= 2 && x.b.height >= 2);
    if (palavras.length) {
      // linhas: palavras cujo meio está na mesma altura (folga de meia letra)
      const linhas: { y: number; n: number; x0: number; x1: number }[] = [];
      for (const p of palavras) {
        const meio = p.b.top + p.b.height / 2;
        const l = linhas.find((x) => Math.abs(x.y - meio) < p.b.height * 0.5);
        if (l) { l.n++; l.x0 = Math.min(l.x0, p.b.left); l.x1 = Math.max(l.x1, p.b.right); } else linhas.push({ y: meio, n: 1, x0: p.b.left, x1: p.b.right });
      }
      linhas.sort((a, b) => a.y - b.y);
      const maisLarga = Math.max(...linhas.map((l) => l.x1 - l.x0)), ultima = linhas[linhas.length - 1];
      const x0 = Math.min(...palavras.map((p) => p.b.left)), y0 = Math.min(...palavras.map((p) => p.b.top));
      const x1 = Math.max(...palavras.map((p) => p.b.right)), y1 = Math.max(...palavras.map((p) => p.b.bottom));
      const estilos = palavras.map((p) => win.getComputedStyle(p.el));
      legenda = {
        caixa: fr({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }), linhas: linhas.length, palavras: palavras.length, palavras_na_ultima: ultima.n, ultima_linha: maisLarga > 0 ? r4((ultima.x1 - ultima.x0) / maisLarga) : 1,
        texto: palavras.map((p) => p.el.textContent ?? "").join(" ").slice(0, 80),
        familias: [...new Set(estilos.map((e) => familiaPrincipal(e.fontFamily)))], cores: [...new Set(estilos.map((e) => e.color))],
      };
    }
  }

  // ---- efeitos: cada pedaço de texto visível, por efeito
  const efeitos: TextoDoEfeito[] = [];
  for (const c of quadro.querySelectorAll<HTMLElement>("[data-efeito]")) {
    if (win.getComputedStyle(c).display === "none") continue;
    const caixas: CaixaDeTexto[] = [], familias = new Set<string>(), cores = new Set<string>(), ditos: string[] = [];
    const andar = doc.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let no = andar.nextNode(); no && caixas.length < 40; no = andar.nextNode()) {
      const s = (no.nodeValue ?? "").trim(), el = no.parentElement;
      if (!s || !el || el.tagName === "SCRIPT" || el.tagName === "STYLE" || opacidade(el, c) < 0.15) continue;
      const faixa = doc.createRange(); faixa.selectNodeContents(no);
      const b = faixa.getBoundingClientRect();
      if (!dentro(b)) continue;
      const e = win.getComputedStyle(el);
      caixas.push(fr(b)); familias.add(familiaPrincipal(e.fontFamily)); cores.add(e.color); ditos.push(s);
    }
    for (const f of c.querySelectorAll<HTMLIFrameElement>("iframe")) {
      const r = f.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || opacidade(f, c) < 0.15) continue;
      for (const it of await textosDaCena(f)) {
        const b = { left: r.left + it.x * r.width, top: r.top + it.y * r.height, width: it.w * r.width, height: it.h * r.height };
        if (b.left + b.width <= q.left || b.top + b.height <= q.top || b.left >= q.right || b.top >= q.bottom) continue;
        caixas.push(fr(b)); familias.add(familiaPrincipal(it.f)); cores.add(it.c); ditos.push(it.s);
      }
    }
    if (caixas.length) efeitos.push({ id: c.dataset.efeito ?? "", receita: c.dataset.receita ?? "", atras: c.dataset.atras === "1", caixas, textos: ditos.map((d) => d.slice(0, 40)), familias: [...familias], cores: [...cores], texto: ditos.join(" ").slice(0, 60) });
  }
  return { t, legenda, efeitos };
}

// ---------- a conta (pura)

const area = (c: CaixaDeTexto) => Math.max(0, c.w) * Math.max(0, c.h);
function cruza(a: CaixaDeTexto, b: CaixaDeTexto): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
/** O texto do efeito cobre a legenda: algum pedaço dele cruza pelo menos 20% da menor das duas caixas. */
export const qualCobreALegenda = (legenda: CaixaDeTexto, caixas: CaixaDeTexto[]) =>
  caixas.findIndex((c) => { const menor = Math.min(area(legenda), area(c)); return menor > 0 && cruza(legenda, c) / menor >= 0.2; });
export const cobreALegenda = (legenda: CaixaDeTexto, caixas: CaixaDeTexto[]) => qualCobreALegenda(legenda, caixas) >= 0;

/** Cor de destaque: "rgb(…)" que não é branco, preto, cinza nem quase transparente → o tom (0 a 11, de 30 em 30 graus). */
export function tomDaCor(css: string): number | null {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+%?))?\s*\)/.exec(css);
  if (!m) return null;
  const alfa = m[4] === undefined ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  if (alfa < 0.5) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => Number(x) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (sat < 0.3 || l > 0.9 || l < 0.12) return null;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(h * 60 / 30) % 12;
}
const hex = (css: string) => {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(css);
  return m ? `#${[m[1], m[2], m[3]].map((x) => Math.round(Number(x)).toString(16).padStart(2, "0")).join("")}`.toUpperCase() : css;
};

/** Junta as medições (uma a cada `passo` segundos) no que a conferência usa. `linhasDaLegenda: false` para a legenda que
    monta as linhas à mão (em camadas, duas linhas, uma palavra por vez): ali três linhas é o desenho. */
/** `fotos: true` (19/11): as medições são fotos soltas (uma por momento do vídeo), não uma sequência: um texto em cima
    da legenda numa foto já conta (no render, pede duas medições seguidas para não acusar o que só passa). */
export function resumirTexto(amostras: AmostraDeTexto[], passo: number, opcoes: { linhasDaLegenda?: boolean; fotos?: boolean } = {}): ResumoDoTexto {
  const ordem = [...amostras].sort((a, b) => a.t - b.t);
  const colisoes: ResumoDoTexto["colisoes"] = [];
  const aberta = new Map<string, { efeito: string; receita: string; de: number; ate: number; texto: string; n: number }>();
  const fechar = (id: string) => { const c = aberta.get(id); aberta.delete(id); if (c && c.n >= (opcoes.fotos ? 1 : 2)) colisoes.push({ efeito: c.efeito, receita: c.receita, de: r4(c.de), ate: r4(c.ate + passo), texto: c.texto }); };
  const tres = new Map<string, number>(), orfas = new Map<string, number>();
  const familias = new Map<string, { n: number; onde: Set<string> }>(), cores = new Map<number, { cor: string; n: number; onde: Set<string> }>();
  const somar = (lista: string[], doTexto: string[], onde: string) => {
    for (const f of new Set(lista.filter(Boolean))) { const x = familias.get(f) ?? { n: 0, onde: new Set<string>() }; x.n++; x.onde.add(onde); familias.set(f, x); }
    const tons = new Map<number, string>();
    for (const c of doTexto) { const tom = tomDaCor(c); if (tom !== null && !tons.has(tom)) tons.set(tom, c); }
    for (const [tom, c] of tons) { const x = cores.get(tom) ?? { cor: hex(c), n: 0, onde: new Set<string>() }; x.n++; x.onde.add(onde); cores.set(tom, x); }
  };
  for (const a of ordem) {
    const agora = new Set<string>();
    if (a.legenda) {
      somar(a.legenda.familias, a.legenda.cores, "legenda");
      if (opcoes.linhasDaLegenda !== false) {
        if (a.legenda.linhas >= 3 && !tres.has(a.legenda.texto)) tres.set(a.legenda.texto, a.t);
        // palavra sozinha embaixo: uma só, e curta perto da linha de cima (palavra comprida sozinha é quebra boa)
        else if (a.legenda.linhas === 2 && a.legenda.palavras >= 3 && a.legenda.palavras_na_ultima === 1 && a.legenda.ultima_linha < 0.4 && !orfas.has(a.legenda.texto)) orfas.set(a.legenda.texto, a.t);
      }
    }
    for (const e of a.efeitos) {
      somar(e.familias, e.cores, e.id);
      const qual = !a.legenda || e.atras ? -1 : qualCobreALegenda(a.legenda.caixa, e.caixas);
      if (qual < 0) continue;
      agora.add(e.id);
      const c = aberta.get(e.id);
      if (c) { c.ate = a.t; c.n++; } else aberta.set(e.id, { efeito: e.id, receita: e.receita, de: a.t, ate: a.t, texto: e.textos?.[qual] ?? e.texto, n: 1 });
    }
    for (const id of [...aberta.keys()]) if (opcoes.fotos || !agora.has(id)) fechar(id);
  }
  for (const id of [...aberta.keys()]) fechar(id);
  const lista = <T extends { n: number; onde: Set<string> }>(x: T) => ({ segundos: r4(x.n * passo), onde: [...x.onde] });
  return {
    colisoes: colisoes.sort((a, b) => a.de - b.de),
    legenda: { tres_linhas: [...tres].map(([texto, t]) => ({ t, texto })), orfas: [...orfas].map(([texto, t]) => ({ t, texto })) },
    familias: [...familias].map(([familia, x]) => ({ familia, ...lista(x) })).sort((a, b) => b.segundos - a.segundos),
    cores: [...cores.values()].map((x) => ({ cor: x.cor, ...lista(x) })).sort((a, b) => b.segundos - a.segundos),
  };
}
