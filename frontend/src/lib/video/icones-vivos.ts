/* Ícones que contam a ideia (21/11, referência: aulas de motion explicativo). O ícone não só aparece: o calendário
   marca os dias, o checklist se preenche, o prato é montado, o gráfico sobe, o relógio anda. Regra de direção: ícone
   sem relação com a fala é enfeite — escolha o que diz a mesma coisa que a palavra.

   Cada ícone (caixa de 100×100, traço na cor do destaque):
     - base: o contorno, desenhado primeiro (traço que se escreve);
     - passos: o que acontece depois, um de cada vez — "desenha" (traço que se escreve) ou "surge" (cresce do centro);
     - gira (opcional): uma peça que gira sem parar enquanto o ícone está na tela (ponteiro, engrenagem).
   Tudo é função do tempo (sem animação CSS), como o resto dos efeitos. */

export type ModoDoPasso = "desenha" | "surge";
export interface IconeVivo {
  nome: string;
  base: string[];
  passos: { d: string[]; modo: ModoDoPasso }[];
  gira?: { d: string[]; cx: number; cy: number; voltasPorSegundo: number };
}

const marca = (x: number, y: number) => `M${x - 6} ${y} l4 4 l8 -9`;
const circulo = (cx: number, cy: number, r: number) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
const caixa = (x: number, y: number, w: number, h: number, r = 6) =>
  `M${x + r} ${y} h${w - 2 * r} a${r} ${r} 0 0 1 ${r} ${r} v${h - 2 * r} a${r} ${r} 0 0 1 ${-r} ${r} h${-(w - 2 * r)} a${r} ${r} 0 0 1 ${-r} ${-r} v${-(h - 2 * r)} a${r} ${r} 0 0 1 ${r} ${-r} z`;

export const ICONES_VIVOS: Record<string, IconeVivo> = {
  calendario: { nome: "Calendário (dias marcados)", base: [caixa(12, 20, 76, 70), "M12 40 h76", "M32 12 v16 M68 12 v16"],
    passos: [[30, 56], [50, 56], [70, 56], [30, 74], [50, 74], [70, 74]].map(([x, y]) => ({ d: [marca(x, y)], modo: "desenha" as const })) },
  checklist: { nome: "Checklist (se preenchendo)", base: [caixa(20, 16, 60, 76), caixa(38, 10, 24, 12, 4)],
    passos: [36, 54, 72].flatMap((y) => [{ d: [marca(34, y)], modo: "desenha" as const }, { d: [`M50 ${y} h20`], modo: "desenha" as const }]) },
  grafico: { nome: "Gráfico subindo", base: ["M14 12 v74 h76"],
    passos: [{ d: ["M22 72 L40 54 L54 62 L82 30"], modo: "desenha" }, { d: ["M70 30 h12 v12"], modo: "surge" }] },
  barras: { nome: "Barras crescendo", base: ["M12 88 h78"],
    passos: [[22, 66], [40, 52], [58, 38], [76, 20]].map(([x, y]) => ({ d: [`M${x} 88 V${y}`], modo: "desenha" as const })) },
  prato: { nome: "Prato montado", base: [circulo(50, 50, 38), circulo(50, 50, 26)],
    passos: [{ d: [circulo(40, 44, 7)], modo: "surge" }, { d: [circulo(60, 42, 8)], modo: "surge" }, { d: ["M40 62 q10 -8 22 0 q-11 8 -22 0 z"], modo: "surge" }] },
  relogio: { nome: "Relógio andando", base: [circulo(50, 50, 38)],
    passos: [{ d: ["M50 16 v6 M84 50 h-6 M50 84 v-6 M16 50 h6"], modo: "desenha" }],
    gira: { d: ["M50 50 V24"], cx: 50, cy: 50, voltasPorSegundo: 0.5 } },
  moedas: { nome: "Moedas empilhando", base: ["M14 88 h72"],
    passos: [76, 64, 52, 40].map((y) => ({ d: [`M28 ${y} a22 7 0 1 0 44 0 a22 7 0 1 0 -44 0`], modo: "surge" as const })) },
  alvo: { nome: "Alvo acertado", base: [circulo(46, 54, 34), circulo(46, 54, 18)],
    passos: [{ d: ["M88 12 L48 52"], modo: "desenha" }, { d: ["M48 52 l12 -3 M48 52 l3 -12"], modo: "surge" }] },
  lampada: { nome: "Ideia acendendo", base: ["M50 18 a24 24 0 0 1 14 43 c-3 3 -5 7 -5 12 h-18 c0 -5 -2 -9 -5 -12 a24 24 0 0 1 14 -43 z", "M41 82 h18 M44 90 h12"],
    passos: [{ d: ["M43 52 l7 -9 l7 9"], modo: "desenha" }, { d: ["M50 2 v8 M18 12 l6 6 M82 12 l-6 6 M6 42 h8 M86 42 h8"], modo: "desenha" }] },
  foguete: { nome: "Foguete subindo", base: ["M50 8 c14 10 20 28 16 52 h-32 c-4 -24 2 -42 16 -52 z", "M34 52 l-12 14 v10 l14 -8 M66 52 l12 14 v10 l-14 -8", circulo(50, 32, 6)],
    passos: [{ d: ["M43 66 l7 26 l7 -26"], modo: "surge" }] },
  equipe: { nome: "Equipe chegando", base: [circulo(50, 32, 11), "M30 76 a20 20 0 0 1 40 0"],
    passos: [{ d: [circulo(22, 42, 8), "M8 80 a14 14 0 0 1 28 0"], modo: "surge" }, { d: [circulo(78, 42, 8), "M64 80 a14 14 0 0 1 28 0"], modo: "surge" }] },
  mensagem: { nome: "Mensagem chegando", base: ["M14 20 h72 a6 6 0 0 1 6 6 v38 a6 6 0 0 1 -6 6 h-44 l-16 14 v-14 h-12 a6 6 0 0 1 -6 -6 v-38 a6 6 0 0 1 6 -6 z"],
    passos: [36, 50, 64].map((x) => ({ d: [circulo(x, 45, 3)], modo: "surge" as const })) },
  escudo: { nome: "Escudo (protegido)", base: ["M50 8 l34 12 v24 c0 24 -16 38 -34 46 c-18 -8 -34 -22 -34 -46 v-24 z"],
    passos: [{ d: ["M36 48 l10 10 l20 -22"], modo: "desenha" }] },
  documento: { nome: "Documento escrito", base: ["M24 8 h36 l18 18 v66 h-54 z", "M60 8 v18 h18"],
    passos: [40, 52, 64, 76].map((y, i) => ({ d: [`M34 ${y} h${i === 3 ? 20 : 34}`], modo: "desenha" as const })) },
  engrenagem: { nome: "Engrenagem girando", base: [], passos: [],
    gira: { d: [circulo(50, 50, 24), circulo(50, 50, 9), ...Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `M${(50 + 24 * Math.cos(a)).toFixed(1)} ${(50 + 24 * Math.sin(a)).toFixed(1)} L${(50 + 36 * Math.cos(a)).toFixed(1)} ${(50 + 36 * Math.sin(a)).toFixed(1)}`; })], cx: 50, cy: 50, voltasPorSegundo: 0.15 } },
  raio: { nome: "Raio (rapidez)", base: ["M56 6 L22 56 h24 l-6 38 l36 -54 h-24 z"], passos: [{ d: ["M82 14 l6 -6 M88 30 h8 M14 74 l-6 6"], modo: "desenha" }] },
  casa: { nome: "Casa", base: ["M12 48 L50 14 L88 48", "M22 40 v48 h56 v-48"], passos: [{ d: ["M42 88 v-22 h16 v22"], modo: "desenha" }, { d: [caixa(28, 52, 12, 12, 2), caixa(60, 52, 12, 12, 2)], modo: "surge" }] },
  coracao: { nome: "Coração", base: ["M50 84 C14 60 10 30 30 22 C42 18 48 26 50 32 C52 26 58 18 70 22 C90 30 86 60 50 84 z"],
    passos: [{ d: ["M20 52 h16 l6 -10 l8 20 l6 -10 h24"], modo: "desenha" }] },
  lupa: { nome: "Lupa (análise)", base: [circulo(42, 42, 26), "M62 62 L88 88"], passos: [{ d: ["M30 48 l8 -8 l6 6 l10 -12"], modo: "desenha" }] },
  check: { nome: "Feito", base: [circulo(50, 50, 38)], passos: [{ d: ["M32 52 l12 12 l24 -28"], modo: "desenha" }] },
};

/** Nomes alternativos que a Cora pode usar ("lampada" e "ideia" dão no mesmo). */
const SINONIMOS: Record<string, string> = { ideia: "lampada", "lâmpada": "lampada", dinheiro: "moedas", grana: "moedas", tempo: "relogio", "relógio": "relogio",
  pessoas: "equipe", time: "equipe", chat: "mensagem", conversa: "mensagem", seguranca: "escudo", "segurança": "escudo", texto: "documento",
  contrato: "documento", processo: "engrenagem", automacao: "engrenagem", "automação": "engrenagem", rapido: "raio", "rápido": "raio",
  crescimento: "grafico", "gráfico": "grafico", meta: "alvo", objetivo: "alvo", lista: "checklist", agenda: "calendario", "calendário": "calendario",
  saude: "coracao", "saúde": "coracao", analise: "lupa", "análise": "lupa", busca: "lupa", comida: "prato", alimentacao: "prato", "alimentação": "prato" };
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** O id do ícone vivo para um nome (ou sinônimo), ou null. */
export function iconeVivo(nome: string | undefined): string | null {
  if (!nome) return null;
  const k = nome.trim().toLowerCase();
  if (ICONES_VIVOS[k]) return k;
  const s = SINONIMOS[k] ?? SINONIMOS[semAcento(k)];
  if (s) return s;
  return ICONES_VIVOS[semAcento(k)] ? semAcento(k) : null;
}

const SVG = "http://www.w3.org/2000/svg";
const lim = (x: number) => Math.max(0, Math.min(1, x));
const sai = (x: number) => 1 - (1 - lim(x)) ** 3;
const mola = (x: number) => { const p = lim(x); return p === 0 ? 0 : p === 1 ? 1 : 2 ** (-9 * p) * Math.sin((p * 10 - 0.75) * (2 * Math.PI) / 3) + 1; };

/**
 * Monta o ícone num <svg> 100×100 dentro de `pai` e devolve o desenho: `desenhar(t)` com t = segundos desde que o
 * ícone começou a contar (negativo = ainda escondido), e `pintar(cor)` para trocar a cor do traço (aceso/apagado).
 * A animação inteira dura `duracao` s (base no primeiro terço, passos no resto). Devolve a assinatura do quadro.
 */
export function montarIconeVivo(pai: HTMLElement, id: string, tamanho: number, opcoes: { cor: string; largura?: number; duracao?: number }) {
  const ic = ICONES_VIVOS[id] ?? ICONES_VIVOS.check;
  const doc = pai.ownerDocument;
  const s = doc.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", "0 0 100 100");
  s.setAttribute("style", `width:${tamanho}px;height:${tamanho}px;overflow:visible;display:block`);
  pai.appendChild(s);
  const larg = String(opcoes.largura ?? 6);
  const traco = (d: string, g: Element) => {
    const c = doc.createElementNS(SVG, "path");
    c.setAttribute("d", d); c.setAttribute("fill", "none"); c.setAttribute("stroke", opcoes.cor); c.setAttribute("stroke-width", larg);
    c.setAttribute("stroke-linecap", "round"); c.setAttribute("stroke-linejoin", "round");
    g.appendChild(c);
    return c as SVGPathElement;
  };
  const grupo = (g: Element = s) => { const x = doc.createElementNS(SVG, "g"); g.appendChild(x); return x as SVGGElement; };
  const base = ic.base.map((d) => { const c = traco(d, s); c.setAttribute("pathLength", "1"); c.setAttribute("stroke-dasharray", "1"); c.setAttribute("stroke-dashoffset", "1"); return c; });
  const passos = ic.passos.map((p) => {
    const g = grupo();
    g.setAttribute("style", "transform-box:fill-box;transform-origin:center");
    const cs = p.d.map((d) => { const c = traco(d, g); if (p.modo === "desenha") { c.setAttribute("pathLength", "1"); c.setAttribute("stroke-dasharray", "1"); c.setAttribute("stroke-dashoffset", "1"); } return c; });
    return { g, cs, modo: p.modo };
  });
  const giro = ic.gira ? (() => { const g = grupo(); ic.gira!.d.forEach((d) => traco(d, g)); return g; })() : null;
  const todos = () => [...base, ...passos.flatMap((p) => p.cs), ...(giro ? [...giro.querySelectorAll("path")] : [])];
  const dur = opcoes.duracao ?? 1.4;
  return {
    svg: s,
    pintar(cor: string) { for (const c of todos()) c.setAttribute("stroke", cor); },
    desenhar(t: number): string {
      const p = t / dur;
      const kb = sai(p / 0.35);
      for (const c of base) c.setAttribute("stroke-dashoffset", (1 - kb).toFixed(3));
      let ass = kb.toFixed(3);
      const n = Math.max(1, passos.length), ini = 0.3, fatia = 0.7 / n;
      passos.forEach((ps, i) => {
        const k = (p - (ini + i * fatia)) / (fatia * 1.1);
        if (ps.modo === "desenha") { const v = sai(k); for (const c of ps.cs) c.setAttribute("stroke-dashoffset", (1 - v).toFixed(3)); ass += v.toFixed(3); }
        else { const v = lim(k) > 0 ? mola(k) : 0; ps.g.style.transform = `scale(${(0.2 + 0.8 * v).toFixed(3)})`; ps.g.style.opacity = lim(k * 3).toFixed(3); ass += v.toFixed(3); }
      });
      if (giro && ic.gira) {
        const a = t > 0 ? (t * ic.gira.voltasPorSegundo * 360) % 360 : 0;
        giro.setAttribute("transform", `rotate(${a.toFixed(1)} ${ic.gira.cx} ${ic.gira.cy})`);
        giro.style.opacity = sai(p / 0.3).toFixed(3);
        ass += a.toFixed(1);
      }
      return ass;
    },
  };
}
