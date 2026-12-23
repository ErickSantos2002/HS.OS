/* Tela de produto (28/11): a camada do vídeo de produto "modelo Notion". O vídeo da gravação é desenhado por baixo
   (editor: no quadro; motor: no ffmpeg) dentro do cartão; esta camada pinta o creme em volta do cartão (um recorte de
   cantos redondos com sombra suave), o título no alto palavra a palavra (1 ou 2 palavras em azul), o selo escuro
   embaixo e o logo da dn.ia no canto. Regras do Rodrigo: uma mensagem por tela, mostrar o resultado, sem pausa morta. */
import { aspectoDoCartao, aspectoDoCartaoDaTela, cartaoNoQuadro } from "./camera-de-produto";
import { LOGO_DNIA_ESCURO } from "./logo-dnia-escuro";

export const CREME = "#F6F5F1";
const AZUL = "#3D61FF";

export interface ParametrosDaTela {
  midia?: string; formato?: string; areas?: unknown; titulo?: string; destaque?: string; selo?: string; selo_em?: number;
  fundo_cor?: string; logo?: boolean | string;
  /** 29/11: o título entra grande no meio, sozinho, e encolhe até o alto enquanto a tela aparece (destaca o momento) */
  chamada?: boolean | string; chamada_dur?: number;
}

const sim = (v: unknown) => v === true || v === "sim" || v === "true";
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Onde fica o cartão nesta tela (o mesmo que o motor e o editor usam para pôr o vídeo). */
export function cartaoDaTela(p: ParametrosDaTela, aspectoMidia: number, proporcao: number) {
  // o cartão fica sempre no mesmo lugar, com ou sem título (29/11): a ligação por cima conta com esse lugar, e a Cora
  // deixou uma tela sem título e o véu da ligação saiu desalinhado
  void p.titulo;
  return cartaoNoQuadro(aspectoDoCartaoDaTela(p.formato, p.areas, aspectoMidia), proporcao, { comTitulo: true });
}

type Ctx = { midias?: Record<string, { aspecto?: number }> };

export function montarTelaDeProduto(raiz: HTMLElement, p: ParametrosDaTela, ctx: Ctx) {
  const doc = raiz.ownerDocument;
  const W = Math.max(1, raiz.clientWidth), H = Math.max(1, raiz.clientHeight);
  const aspectoMidia = (p.midia && ctx.midias?.[p.midia]?.aspecto) || 16 / 9;
  const c = cartaoDaTela(p, aspectoMidia, H / W);
  const px = (f: number) => `${(f * W).toFixed(2)}px`;
  const fundo = /^#[0-9a-f]{6}$/i.test(String(p.fundo_cor ?? "")) ? String(p.fundo_cor) : CREME;

  // creme em volta do cartão: um recorte transparente com sombra e uma "sombra" enorme da cor do fundo
  const furo = doc.createElement("div");
  furo.style.cssText = `position:absolute;left:${(c.cx - c.w / 2) * 100}%;top:${(c.cy - c.h / 2) * 100}%;width:${c.w * 100}%;height:${c.h * 100}%;`
    + `border-radius:${px(c.raio)};box-shadow:0 ${px(0.008)} ${px(0.028)} rgba(20,22,34,.10),0 0 0 ${px(0.004)} rgba(20,22,34,.05),0 0 0 ${Math.ceil(W * 3)}px ${fundo};pointer-events:none`;
  raiz.appendChild(furo);

  // chamada (29/11): antes da tela, o título sozinho, grande, no meio do creme; depois ele encolhe até o alto e a tela
  // aparece. Um véu creme cobre o cartão enquanto isso (o vídeo já anda por baixo).
  const comChamada = sim(p.chamada) && !!String(p.titulo ?? "").trim();
  const durChamada = Math.max(0.8, Math.min(4, Number(p.chamada_dur) || 1.8));
  let veu: HTMLDivElement | null = null;
  if (comChamada) {
    veu = doc.createElement("div");
    const folga = 0.012;
    veu.style.cssText = `position:absolute;left:${(c.cx - c.w / 2 - folga) * 100}%;top:${(c.cy - c.h / 2 - folga * W / H) * 100}%;width:${(c.w + 2 * folga) * 100}%;height:${(c.h + 2 * folga * W / H) * 100}%;background:${fundo};pointer-events:none`;
  }

  // título: palavra a palavra; as palavras do destaque em azul
  const titulo = String(p.titulo ?? "").trim();
  let linhaDoTitulo: HTMLDivElement | null = null, deslocChamada = 0;
  const destaques = new Set(String(p.destaque ?? "").split(/[\s,|]+/).map(semAcento).filter(Boolean));
  const palavras: HTMLSpanElement[] = [];
  if (titulo) {
    const linha = doc.createElement("div");
    linhaDoTitulo = linha;
    const topo = (c.cy - c.h / 2) / 2;
    deslocChamada = (0.5 - topo) * H; // do alto até o meio do quadro, em px
    linha.style.cssText = `position:absolute;left:6%;right:6%;top:${topo * 100}%;transform:translateY(-50%);text-align:center;`
      + `font:600 ${px(0.0205)} Inter, system-ui, sans-serif;letter-spacing:-0.01em;color:#16171d;white-space:normal`;
    titulo.split(/\s+/).forEach((w, i) => {
      const s = doc.createElement("span");
      s.textContent = w + " ";
      s.style.cssText = `display:inline-block;white-space:pre;opacity:0;${destaques.has(semAcento(w)) ? `color:${AZUL};` : ""}`;
      s.dataset.i = String(i);
      palavras.push(s); linha.appendChild(s);
    });
    raiz.appendChild(linha);
  }
  // o véu fica ATRÁS do título (o título grande passa por cima da área do cartão)
  if (veu) raiz.insertBefore(veu, linhaDoTitulo ?? null);

  // selo: pílula escura no canto de baixo do cartão
  const textoSelo = String(p.selo ?? "").trim();
  let selo: HTMLDivElement | null = null;
  if (textoSelo) {
    selo = doc.createElement("div");
    selo.textContent = `• ${textoSelo}`;
    selo.style.cssText = `position:absolute;left:${(c.cx - c.w / 2 + 0.012) * 100}%;top:${(c.cy + c.h / 2) * 100}%;transform:translateY(-140%);`
      + `background:#17181d;color:#fff;border-radius:999px;padding:${px(0.0042)} ${px(0.0085)};font:600 ${px(0.0094)} Inter, system-ui, sans-serif;`
      + `box-shadow:0 ${px(0.003)} ${px(0.01)} rgba(0,0,0,.18);opacity:0;white-space:nowrap`;
    raiz.appendChild(selo);
  }

  // logo da dn.ia no canto (regra: logo em todo quadro)
  if (p.logo === undefined || sim(p.logo)) {
    const logo = doc.createElement("img");
    logo.src = LOGO_DNIA_ESCURO;
    logo.alt = "";
    logo.style.cssText = `position:absolute;right:1.6%;bottom:2.2%;width:${px(0.034)};height:auto;opacity:.9`;
    raiz.appendChild(logo);
  }

  const seloEm = (Number.isFinite(Number(p.selo_em)) ? Number(p.selo_em) : 0.6) + (comChamada ? durChamada : 0);
  const GRANDE = 2.3; // a chamada é 2,3× o título
  return (tl: number) => {
    let marca = "";
    if (comChamada && linhaDoTitulo && veu) {
      // até durChamada - 0,5: grande no meio; nos 0,5 s finais encolhe e sobe; o véu sai junto
      // o título sobe e encolhe nos 0,55 s finais; a tela aparece logo depois de ele começar a subir
      const suave = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
      const e = suave((tl - (durChamada - 0.55)) / 0.55), v = suave((tl - (durChamada - 0.3)) / 0.45);
      const k = GRANDE + (1 - GRANDE) * e;
      linhaDoTitulo.style.transform = `translateY(-50%) translateY(${(deslocChamada * (1 - e)).toFixed(1)}px) scale(${k.toFixed(4)})`;
      veu.style.opacity = (1 - v).toFixed(3);
      veu.style.transform = `scale(${(1 + 0.03 * (1 - v)).toFixed(4)})`;
      marca = `c${Math.round(e * 30)}`;
    }
    // cada palavra sobe e aparece em 0,22 s, uma a cada 0,07 s
    let assinatura = "";
    palavras.forEach((s, i) => {
      const u = Math.max(0, Math.min(1, (tl - 0.1 - i * 0.07) / 0.22));
      const e = 1 - (1 - u) * (1 - u) * (1 - u);
      s.style.opacity = e.toFixed(3);
      s.style.transform = `translateY(${((1 - e) * 0.35).toFixed(3)}em)`;
      assinatura += Math.round(e * 20);
    });
    if (selo) {
      const u = Math.max(0, Math.min(1, (tl - seloEm) / 0.25));
      selo.style.opacity = u.toFixed(3);
      assinatura += `s${Math.round(u * 20)}`;
    }
    return `tp${marca}${assinatura}`;
  };
}

/* ---------- letreiro (abertura e fecho): frase no creme, palavra a palavra, com o logo do produto (imagem da Mídia) */
export interface ParametrosDoLetreiro { titulo?: string; destaque?: string; midia?: string; subtitulo?: string; fundo_cor?: string; logo?: boolean | string }
export function montarLetreiroDeProduto(raiz: HTMLElement, p: ParametrosDoLetreiro, ctx: { midias?: Record<string, { url?: string; tipo?: string }> }) {
  const doc = raiz.ownerDocument;
  const W = Math.max(1, raiz.clientWidth);
  const px = (f: number) => `${(f * W).toFixed(2)}px`;
  const fundo = /^#[0-9a-f]{6}$/i.test(String(p.fundo_cor ?? "")) ? String(p.fundo_cor) : CREME;
  const caixa = doc.createElement("div");
  caixa.style.cssText = `position:absolute;inset:0;background:${fundo};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(0.018)}`;
  raiz.appendChild(caixa);
  const titulo0 = String(p.titulo ?? "").trim();
  const img = p.midia ? ctx.midias?.[p.midia] : undefined;
  let marca: HTMLImageElement | null = null;
  if (img?.url && img.tipo === "imagem") {
    marca = doc.createElement("img");
    marca.src = img.url; marca.alt = "";
    marca.style.cssText = `height:${px(titulo0 ? 0.045 : 0.075)};width:auto;opacity:0`;
    caixa.appendChild(marca);
  }
  const destaques = new Set(String(p.destaque ?? "").split(/[\s,|]+/).map(semAcento).filter(Boolean));
  const palavras: HTMLSpanElement[] = [];
  const titulo = String(p.titulo ?? "").trim();
  if (titulo) {
    const linha = doc.createElement("div");
    linha.style.cssText = `max-width:70%;text-align:center;font:600 ${px(0.032)}/1.15 Inter, system-ui, sans-serif;letter-spacing:-0.015em;color:#16171d`;
    titulo.split(/\s+/).forEach((w) => {
      const s = doc.createElement("span");
      s.textContent = w + " ";
      s.style.cssText = `display:inline-block;white-space:pre;opacity:0;${destaques.has(semAcento(w)) ? `color:${AZUL};` : ""}`;
      palavras.push(s); linha.appendChild(s);
    });
    caixa.appendChild(linha);
  }
  const sub = String(p.subtitulo ?? "").trim();
  let subEl: HTMLDivElement | null = null;
  if (sub) {
    subEl = doc.createElement("div");
    subEl.style.cssText = `font:600 ${px(0.0125)} Inter, system-ui, sans-serif;color:#16171d;opacity:0`;
    sub.split(/\s+/).forEach((w) => { const s = doc.createElement("span"); s.textContent = w + " "; if (destaques.has(semAcento(w))) s.style.color = AZUL; subEl!.appendChild(s); });
    caixa.appendChild(subEl);
  }
  if (p.logo === undefined || sim(p.logo)) {
    const logo = doc.createElement("img");
    logo.src = LOGO_DNIA_ESCURO; logo.alt = "";
    logo.style.cssText = `position:absolute;right:1.6%;bottom:2.2%;width:${px(0.034)};height:auto;opacity:.9`;
    raiz.appendChild(logo);
  }
  return (tl: number) => {
    let a = "";
    if (marca) { const u = Math.max(0, Math.min(1, tl / 0.35)); marca.style.opacity = u.toFixed(3); marca.style.transform = `translateY(${((1 - u) * 8).toFixed(2)}px)`; a += Math.round(u * 20); }
    const atraso = marca ? 0.3 : 0.1;
    palavras.forEach((s, i) => {
      const u = Math.max(0, Math.min(1, (tl - atraso - i * 0.08) / 0.25)), e = 1 - (1 - u) ** 3;
      s.style.opacity = e.toFixed(3); s.style.transform = `translateY(${((1 - e) * 0.3).toFixed(3)}em)`; a += Math.round(e * 20);
    });
    if (subEl) { const u = Math.max(0, Math.min(1, (tl - atraso - palavras.length * 0.08 - 0.15) / 0.3)); subEl.style.opacity = u.toFixed(3); a += `s${Math.round(u * 20)}`; }
    return `lp${a}`;
  };
}

/* ---------- ligação (simulação honesta: só quando não dá para gravar ao vivo): painel com ondas que mexem, a fala
   de cada um por vez e, no fim, o resultado da ligação. A tela de trás escurece um pouco. */
export interface ParametrosDaLigacao { titulo?: string; subtitulo?: string; falas?: string; fim?: string; cor?: string; formato?: string;
  /** posto pela camada (29/11): o formato do cartão da tela de produto que está embaixo, no mesmo tempo */
  aspecto_da_tela?: number }
interface Fala { em: number; quem: string; texto: string }
export function lerFalas(v: unknown): Fala[] {
  return String(v ?? "").split(/\s*\|\s*|\n/).map((x) => {
    const m = x.match(/^\s*(-?[\d.,]+)\s*:\s*([^:]{1,30}):\s*(.+)$/);
    return m ? { em: Number(m[1].replace(",", ".")), quem: m[2].trim(), texto: m[3].trim() } : null;
  }).filter((x): x is Fala => !!x).sort((a, b) => a.em - b.em);
}
export function montarLigacao(raiz: HTMLElement, p: ParametrosDaLigacao) {
  const doc = raiz.ownerDocument;
  const W = Math.max(1, raiz.clientWidth);
  const px = (f: number) => `${(f * W).toFixed(2)}px`;
  const cor = /^#[0-9a-f]{6}$/i.test(String(p.cor ?? "")) ? String(p.cor) : AZUL;
  const falas = lerFalas(p.falas);
  // o véu escurece só o cartão da tela de produto (o mesmo formato dela), não o título nem o creme
  const H = Math.max(1, raiz.clientHeight);
  const c = cartaoNoQuadro(Number(p.aspecto_da_tela) > 0 ? Number(p.aspecto_da_tela) : aspectoDoCartao(p.formato, 16 / 9), H / W, { comTitulo: true });
  const veu = doc.createElement("div");
  veu.style.cssText = `position:absolute;left:${((c.cx - c.w / 2) * 100).toFixed(3)}%;top:${((c.cy - c.h / 2) * 100).toFixed(3)}%;width:${(c.w * 100).toFixed(3)}%;height:${(c.h * 100).toFixed(3)}%;`
    + `border-radius:${px(c.raio)};background:rgba(20,20,28,.38);opacity:0`;
  raiz.appendChild(veu);
  const painel = doc.createElement("div");
  painel.style.cssText = `position:absolute;left:50%;top:${(c.cy * 100).toFixed(3)}%;width:${px(0.36)};transform:translate(-50%,-50%) scale(.96);opacity:0;background:#fff;border-radius:${px(0.016)};`
    + `box-shadow:0 ${px(0.014)} ${px(0.045)} rgba(0,0,0,.25);padding:${px(0.02)} ${px(0.022)};font-family:Inter, system-ui, sans-serif;color:#16171d`;
  painel.innerHTML = "";
  const topo = doc.createElement("div");
  topo.style.cssText = `display:flex;align-items:center;gap:${px(0.009)}`;
  const icone = doc.createElement("div");
  icone.style.cssText = `width:${px(0.03)};height:${px(0.03)};border-radius:50%;background:${cor}1f;display:grid;place-items:center;color:${cor};font:700 ${px(0.016)} Inter`;
  icone.textContent = "✆";
  const textos = doc.createElement("div");
  const t1 = doc.createElement("div"); t1.style.cssText = `font:700 ${px(0.0145)} Inter`; t1.textContent = String(p.titulo ?? "Ligação em andamento");
  const t2 = doc.createElement("div"); t2.style.cssText = `font:500 ${px(0.0105)} Inter;color:#6b6b75`;
  textos.append(t1, t2); topo.append(icone, textos); painel.appendChild(topo);
  const ondas = doc.createElement("div");
  ondas.style.cssText = `display:flex;align-items:center;gap:${px(0.0016)};height:${px(0.045)};margin:${px(0.014)} 0`;
  const barras: HTMLDivElement[] = [];
  for (let i = 0; i < 38; i++) { const b = doc.createElement("div"); b.style.cssText = `flex:1;border-radius:2px;background:${cor};height:20%`; barras.push(b); ondas.appendChild(b); }
  painel.appendChild(ondas);
  const legenda = doc.createElement("div");
  legenda.style.cssText = `min-height:${px(0.034)};font:500 ${px(0.0128)}/1.35 Inter`;
  painel.appendChild(legenda);
  raiz.appendChild(painel);
  const fim = String(p.fim ?? "").trim();
  const sub = String(p.subtitulo ?? "").trim();
  return (tl: number, dur: number) => {
    const entra = Math.max(0, Math.min(1, tl / 0.3)), sai = Math.max(0, Math.min(1, (dur - tl) / 0.3)), q = Math.min(entra, sai);
    veu.style.opacity = q.toFixed(3);
    painel.style.opacity = q.toFixed(3);
    painel.style.transform = `translate(-50%,-50%) scale(${(0.96 + 0.04 * q).toFixed(4)})`;
    const seg = Math.max(0, Math.floor(tl));
    t2.textContent = `${String(Math.floor(seg / 60)).padStart(2, "0")}:${String(seg % 60).padStart(2, "0")}${sub ? ` · ${sub}` : ""}`;
    const acabou = !!fim && tl >= dur - 1.2;
    const atual = [...falas].reverse().find((f) => tl >= f.em);
    // ondas: mexem só enquanto alguém fala (quadro a quadro, sem sorteio: o mesmo tempo dá o mesmo desenho)
    const fala = !!atual && !acabou;
    const fr = Math.floor(tl * 30);
    barras.forEach((b, i) => {
      const h = fala ? 18 + 72 * Math.abs(Math.sin(fr * 0.37 + i * 0.9) * Math.cos(fr * 0.11 + i * 0.35)) : 12;
      b.style.height = `${h.toFixed(0)}%`;
      b.style.opacity = fala && atual && atual.quem === falas[0]?.quem ? "1" : fala ? ".55" : ".35";
    });
    if (acabou) { legenda.textContent = fim; legenda.style.color = "#2f7a46"; }
    else if (atual) {
      legenda.textContent = "";
      const quem = doc.createElement("b"); quem.textContent = `${atual.quem}: `; quem.style.color = atual.quem === falas[0]?.quem ? cor : "#16171d";
      legenda.append(quem, doc.createTextNode(atual.texto)); legenda.style.color = "#16171d";
    } else legenda.textContent = "";
    return `lg${Math.round(q * 20)}${fala ? fr : "p"}${acabou ? "f" : atual?.em ?? ""}${seg}`;
  };
}

/* ---------- narração (28/11): a voz que conta o vídeo vira uma pílula escura embaixo, com o microfone, ondas que
   mexem enquanto ela fala e a frase da vez ("segundo: frase | …"). */
export interface ParametrosDaNarracao { falas?: string; cor?: string }
export function montarNarracao(raiz: HTMLElement, p: ParametrosDaNarracao) {
  const doc = raiz.ownerDocument;
  const W = Math.max(1, raiz.clientWidth);
  const px = (f: number) => `${(f * W).toFixed(2)}px`;
  const cor = /^#[0-9a-f]{6}$/i.test(String(p.cor ?? "")) ? String(p.cor) : AZUL;
  const falas = String(p.falas ?? "").split(/\s*\|\s*|\n/).map((x) => {
    const m = x.match(/^\s*(-?[\d.,]+)\s*:\s*(.+)$/);
    return m ? { em: Number(m[1].replace(",", ".")), texto: m[2].trim() } : null;
  }).filter((x): x is { em: number; texto: string } => !!x).sort((a, b) => a.em - b.em);
  const pilula = doc.createElement("div");
  pilula.style.cssText = `position:absolute;left:50%;bottom:${px(0.035)};transform:translateX(-50%);display:flex;align-items:center;gap:${px(0.008)};`
    + `max-width:70%;padding:${px(0.007)} ${px(0.014)} ${px(0.007)} ${px(0.008)};border-radius:999px;background:rgba(22,23,29,.9);color:#fff;opacity:0;`
    + `font:500 ${px(0.0115)}/1.3 Inter, system-ui, sans-serif;box-shadow:0 ${px(0.006)} ${px(0.02)} rgba(0,0,0,.18)`;
  const mic = doc.createElement("div");
  mic.style.cssText = `flex:none;width:${px(0.02)};height:${px(0.02)};border-radius:50%;background:${cor};display:grid;place-items:center`;
  mic.innerHTML = `<svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
  const ondas = doc.createElement("div");
  ondas.style.cssText = `flex:none;display:flex;align-items:center;gap:${px(0.0014)};height:${px(0.016)};width:${px(0.03)}`;
  const barras: HTMLDivElement[] = [];
  for (let i = 0; i < 7; i++) { const b = doc.createElement("div"); b.style.cssText = "flex:1;border-radius:2px;background:#fff;height:30%"; barras.push(b); ondas.appendChild(b); }
  const texto = doc.createElement("div");
  pilula.append(mic, ondas, texto);
  raiz.appendChild(pilula);
  return (tl: number, dur: number) => {
    const q = Math.max(0, Math.min(1, tl / 0.25, (dur - tl) / 0.25));
    pilula.style.opacity = q.toFixed(3);
    const atual = [...falas].reverse().find((f) => tl >= f.em);
    texto.textContent = atual?.texto ?? "";
    const fr = Math.floor(tl * 30);
    barras.forEach((b, i) => { b.style.height = `${atual ? (25 + 70 * Math.abs(Math.sin(fr * 0.41 + i * 1.1) * Math.cos(fr * 0.13 + i * 0.5))).toFixed(0) : 25}%`; });
    return `nr${Math.round(q * 20)}${atual ? `${atual.em}:${fr}` : "-"}`;
  };
}
