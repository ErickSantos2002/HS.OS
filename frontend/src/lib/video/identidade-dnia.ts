/* Identidade da dn.ia para redes (aprovada pelo Rodrigo em 29/11, kit em Novo site/storyboard-redes/). Peças do
   dn.estudio que reproduzem o gabarito, nas duas versões:
   - escura: fundos quente (madeira escura, luz de cima), quente com luz dn.ia e escuro dn.os; texto branco, destaque
     azul claro #8FA6FF; logo branco;
   - light: fundos creme, creme com luz dn.ia e areia; texto #0B0B0C, destaque no azul #3D61FF; logo preto.
   Letra só Sora (nunca 200). Logo da dn.ia embaixo e no centro em todo quadro; rótulo "exemplo" quando é simulado.
   As medidas saem do storyboard (quadro de 200×356): x em frações da largura, tamanhos em frações da largura. */
import { AVATARES } from "./avatares-minds";
import { LOGO_DNIA_CLARO } from "./logo-dnia-claro";
import { LOGO_DNIA_ESCURO } from "./logo-dnia-escuro";

export const AZUL = "#3D61FF", AZUL_CLARO = "#8FA6FF";
export const CORES_DOS_MINDS: Record<string, string> = { lia: "#3D61FF", milo: "#10B981", kira: "#E845A3", sigma: "#FACC15", rock: "#E7464A", radar: "#8B5CF6", malu: "#06B6D4", cora: "#FF7A59" };

/** Os 6 fundos aprovados (os 3 escuros e os 3 claros). Reprovados: textura (papel, madeira clara, linho…) e branco
    com degradê de azul forte. */
export const FUNDOS: Record<string, { css: string; claro: boolean; nome: string }> = {
  "quente": { claro: false, nome: "Quente", css: "radial-gradient(ellipse 75% 45% at 50% 28%,#4a3526 0%,#24180f 55%,#0d0906 100%)" },
  "quente-luz": { claro: false, nome: "Quente com luz dn.ia", css: "radial-gradient(circle at 12% 8%,rgba(61,97,255,.38),transparent 42%),radial-gradient(circle at 95% 95%,rgba(139,92,246,.22),transparent 40%),radial-gradient(ellipse 75% 45% at 50% 28%,#3e2e24 0%,#1d140e 55%,#0b0806 100%)" },
  "escuro": { claro: false, nome: "Escuro dn.os", css: "radial-gradient(circle at 80% 0%,rgba(61,97,255,.3),transparent 45%),#0A0A0C" },
  "creme": { claro: true, nome: "Creme", css: "#F6F5F1" },
  "creme-luz": { claro: true, nome: "Creme com luz dn.ia", css: "radial-gradient(circle at 10% 6%,rgba(61,97,255,.20),transparent 40%),radial-gradient(circle at 96% 96%,rgba(139,92,246,.16),transparent 42%),#F6F5F1" },
  "areia": { claro: true, nome: "Areia", css: "radial-gradient(ellipse 80% 50% at 50% 25%,#FFFDF8 0%,#EFE8DC 60%,#E4DACB 100%)" },
};
const ehClaro = (versao: unknown) => /^(light|clar)/i.test(String(versao ?? ""));
const sim = (v: unknown) => v === true || v === "sim" || v === "true";
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const SORA = "Sora, system-ui, sans-serif";
const suave = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const medida = (raiz: HTMLElement) => { const W = Math.max(1, raiz.clientWidth), H = Math.max(1, raiz.clientHeight); return { W, H, px: (f: number) => `${(f * W).toFixed(2)}px` }; };

/** Avatar redondo de um mind (pelo nome), do Tuca, do WhatsApp ou a inicial numa bolinha. */
function avatar(doc: Document, quem: string, tam: string): HTMLElement {
  const k = semAcento(quem);
  if (AVATARES[k]) { const i = doc.createElement("img"); i.src = AVATARES[k]; i.alt = ""; i.style.cssText = `width:${tam};height:${tam};border-radius:99px;flex-shrink:0;object-fit:cover;background:#0b0b10`; return i; }
  const d = doc.createElement("div");
  const wpp = k.includes("whatsapp") || k === "cliente";
  d.style.cssText = `width:${tam};height:${tam};border-radius:99px;flex-shrink:0;background:${wpp ? "#25D366" : AZUL};color:#fff;display:grid;place-items:center;font:700 calc(${tam} * .5) ${SORA}`;
  if (!wpp) d.textContent = quem.trim().charAt(0).toUpperCase();
  return d;
}

/* ---------- fundo (vai por baixo da legenda) */
export function montarFundoDnia(raiz: HTMLElement, p: { fundo?: string }) {
  const f = FUNDOS[String(p.fundo ?? "")] ?? FUNDOS["quente-luz"];
  const d = raiz.ownerDocument.createElement("div");
  d.style.cssText = `position:absolute;inset:0;background:${f.css}`;
  raiz.appendChild(d);
  return () => "fd";
}

/* ---------- marca: logo embaixo e no centro + "exemplo" no canto (o vídeo inteiro) */
export function montarMarcaDnia(raiz: HTMLElement, p: { versao?: string; exemplo?: boolean | string; logo?: boolean | string }) {
  const doc = raiz.ownerDocument, { H, px } = medida(raiz);
  const claro = ehClaro(p.versao);
  if (p.logo === undefined || sim(p.logo)) {
    const l = doc.createElement("img");
    l.src = claro ? LOGO_DNIA_ESCURO : LOGO_DNIA_CLARO; l.alt = "";
    // 11 px de altura num quadro de 200: ~5,5% da largura
    l.style.cssText = `position:absolute;left:50%;bottom:${(10 / 356) * H}px;height:${px(0.055)};width:auto;transform:translateX(-50%);opacity:.92`;
    raiz.appendChild(l);
  }
  if (sim(p.exemplo)) {
    const e = doc.createElement("div");
    e.textContent = "exemplo";
    e.style.cssText = `position:absolute;right:${px(0.045)};top:${px(0.04)};font:400 ${px(0.0375)} ${SORA};color:${claro ? "rgba(11,11,12,.45)" : "rgba(255,255,255,.55)"}`;
    raiz.appendChild(e);
  }
  return () => "md";
}

/* ---------- frase grande: Sora 400 com a palavra-chave em 700 no azul (claro no escuro); virada e fecho */
export interface ParametrosDaFrase { titulo?: string; destaque?: string; versao?: string; y?: number; lado?: string; midia?: string; subtitulo?: string }
export function montarFraseGrande(raiz: HTMLElement, p: ParametrosDaFrase, ctx: { midias?: Record<string, { url?: string; tipo?: string }> }) {
  const doc = raiz.ownerDocument, { px } = medida(raiz);
  const claro = ehClaro(p.versao), centro = /centr/i.test(String(p.lado ?? "")) || !!p.midia;
  const cor = claro ? "#0B0B0C" : "#FFFFFF", corDestaque = claro ? AZUL : AZUL_CLARO;
  const caixa = doc.createElement("div");
  const y = Number.isFinite(Number(p.y)) && Number(p.y) > 0 ? Number(p.y) : centro ? 0.42 : 0.36;
  caixa.style.cssText = `position:absolute;left:7%;right:7%;top:${y * 100}%;transform:translateY(-50%);text-align:${centro ? "center" : "left"};color:${cor}`;
  const img = p.midia ? ctx.midias?.[p.midia] : undefined;
  let logo: HTMLImageElement | null = null;
  if (img?.url && img.tipo === "imagem") {
    logo = doc.createElement("img"); logo.src = img.url; logo.alt = "";
    logo.style.cssText = `display:block;margin:0 auto ${px(0.05)};height:${px(0.12)};width:auto;opacity:0`;
    caixa.appendChild(logo);
  }
  const linha = doc.createElement("div");
  // 17 px num quadro de 200 = 8,5% da largura (≈ 90 px no 1080); moderado, como o Rodrigo pediu
  linha.style.cssText = `font:400 ${px(0.085)}/1.12 ${SORA};letter-spacing:-0.02em`;
  const destaques = new Set(String(p.destaque ?? "").split(/[\s,|]+/).map(semAcento).filter(Boolean));
  const palavras: HTMLSpanElement[] = [];
  String(p.titulo ?? "").split(/(\s+|\n)/).forEach((w) => {
    if (w === "\n" || /^\s*\n\s*$/.test(w)) { linha.appendChild(doc.createElement("br")); return; }
    if (!w.trim()) { linha.appendChild(doc.createTextNode(" ")); return; }
    const s = doc.createElement("span");
    s.textContent = w;
    s.style.cssText = `display:inline-block;opacity:0;${destaques.has(semAcento(w)) ? `font-weight:700;color:${corDestaque};` : ""}`;
    palavras.push(s); linha.appendChild(s);
  });
  caixa.appendChild(linha);
  let sub: HTMLDivElement | null = null;
  if (String(p.subtitulo ?? "").trim()) {
    sub = doc.createElement("div");
    sub.textContent = String(p.subtitulo);
    sub.style.cssText = `margin-top:${px(0.03)};font:400 ${px(0.04)}/1.35 ${SORA};opacity:0;color:${claro ? "rgba(11,11,12,.7)" : "rgba(255,255,255,.75)"}`;
    caixa.appendChild(sub);
  }
  raiz.appendChild(caixa);
  return (tl: number) => {
    let a = "";
    if (logo) { const u = suave(tl / 0.35); logo.style.opacity = u.toFixed(3); a += Math.round(u * 10); }
    const ini = logo ? 0.3 : 0.1;
    palavras.forEach((s, i) => { const e = suave((tl - ini - i * 0.09) / 0.3); s.style.opacity = e.toFixed(3); s.style.transform = `translateY(${((1 - e) * 0.25).toFixed(3)}em)`; a += Math.round(e * 10); });
    if (sub) { const u = suave((tl - ini - palavras.length * 0.09 - 0.1) / 0.35); sub.style.opacity = u.toFixed(3); a += `s${Math.round(u * 10)}`; }
    return `fg${a}`;
  };
}

/* ---------- celular com as notificações dos minds, o relógio andando (o time trabalhando sozinho) */
export interface PassoDoCelular { em: number; hora: string; notas: { quem: string; texto: string }[] }
/** "0 07:00 | 2 08:12 Lia: Resumo do dia pronto. | 4.5 13:20 Rock: Proposta enviada. + Kira: Post pronto para aprovar."
    = segundo, hora e as notificações que chegam nessa hora (várias com +). A mais nova fica em cima. */
export function lerPassosDoCelular(v: unknown): PassoDoCelular[] {
  return String(v ?? "").split(/\s*\|\s*|\n/).map((parte) => {
    const m = parte.trim().match(/^(-?[\d.,]+)\s+(\d{1,2}[:h]\d{2})\s*(.*)$/);
    if (!m) return null;
    const notas = m[3].split(/\s*\+\s*/).map((n) => n.match(/^([^:]{1,24}):\s*(.+)$/)).filter((x): x is RegExpMatchArray => !!x).map((x) => ({ quem: x[1].trim(), texto: x[2].trim() }));
    return { em: Number(m[1].replace(",", ".")), hora: m[2].replace("h", ":"), notas };
  }).filter((x): x is PassoDoCelular => !!x).sort((a, b) => a.em - b.em);
}
export function montarCelularDnia(raiz: HTMLElement, p: { passos?: string; versao?: string }) {
  const doc = raiz.ownerDocument, { W, H, px } = medida(raiz);
  const claro = ehClaro(p.versao);
  const passos = lerPassosDoCelular(p.passos);
  // 140×250 num quadro de 200×356: 70% da largura; altura proporcional (o celular é sempre em pé)
  const cw = Math.min(0.7 * W, 0.7 * H * (140 / 250)), ch = cw * (250 / 140);
  const cel = doc.createElement("div");
  // em cima (9% da altura): a legenda B fica logo abaixo do celular, como no storyboard
  cel.style.cssText = `position:absolute;left:50%;top:${Math.max(0, Math.min(H * 0.09, H - ch - H * 0.2))}px;width:${cw}px;height:${ch}px;transform:translateX(-50%);border-radius:${cw * 0.157}px;overflow:hidden;`
    + (claro ? `background:linear-gradient(180deg,#EEF1FF,#F6F5F1);color:#0B0B0C;box-shadow:0 ${cw * 0.1}px ${cw * 0.2}px -${cw * 0.08}px rgba(20,20,40,.35),0 0 0 ${cw * 0.014}px #1c1c20,0 0 0 ${cw * 0.018}px #3a3a40;`
      : `background:#08080b;color:#fff;box-shadow:0 0 0 ${cw * 0.014}px #1c1c20,0 0 0 ${cw * 0.021}px #3a3a40;`);
  raiz.appendChild(cel);
  const relogio = doc.createElement("div");
  relogio.style.cssText = `text-align:center;font:300 ${cw * 0.2}px ${SORA};letter-spacing:-0.035em;margin-top:${cw * 0.13}px;font-variant-numeric:tabular-nums`;
  cel.appendChild(relogio);
  const lista = doc.createElement("div");
  cel.appendChild(lista);
  const fonte = cw * 0.043;
  // uma caixa por notificação, na ordem de chegada; a mais nova entra em cima
  const notas: { el: HTMLDivElement; em: number }[] = [];
  for (const ps of passos) for (const n of ps.notas) {
    const el = doc.createElement("div");
    el.style.cssText = `margin:${cw * 0.03}px ${cw * 0.043}px 0;padding:${cw * 0.03}px ${cw * 0.036}px;border-radius:${cw * 0.05}px;display:flex;gap:${cw * 0.03}px;align-items:flex-start;`
      + `font:400 ${fonte}px/1.3 ${SORA};${claro ? "background:rgba(255,255,255,.88);box-shadow:0 4px 12px -6px rgba(0,0,0,.18);" : "background:rgba(40,40,46,.78);"}`;
    el.appendChild(avatar(doc, n.quem, `${cw * 0.086}px`));
    const t = doc.createElement("div");
    const b = doc.createElement("b"); b.textContent = n.quem; b.style.fontWeight = "600";
    const h = doc.createElement("span"); h.textContent = ` · ${ps.hora}`; h.style.opacity = ".6";
    t.append(b, h, doc.createElement("br"), doc.createTextNode(n.texto));
    el.appendChild(t);
    notas.push({ el, em: ps.em });
  }
  notas.slice().reverse().forEach((x) => lista.appendChild(x.el));
  return (tl: number) => {
    const atual = [...passos].reverse().find((x) => tl >= x.em) ?? passos[0];
    const prox = atual ? passos.find((x) => x.em > atual.em) : undefined;
    relogio.textContent = atual?.hora ?? "";
    // a hora nova entra suave
    relogio.style.opacity = atual ? suave((tl - atual.em) / 0.2 + (atual === passos[0] ? 1 : 0)).toFixed(3) : "0";
    let a = atual?.hora ?? "";
    for (const n of notas) {
      const e = suave((tl - n.em) / 0.35);
      n.el.style.display = tl >= n.em ? "flex" : "none";
      n.el.style.opacity = e.toFixed(3);
      n.el.style.transform = `translateY(${(-(1 - e) * fonte * 2).toFixed(1)}px) scale(${(0.96 + 0.04 * e).toFixed(3)})`;
      a += Math.round(e * 10);
    }
    void prox;
    return `ce${a}`;
  };
}

/* ---------- cartões de aprovação: nada sai sem o seu OK */
export interface CartaoDeAprovacao { em: number; rotulo: string; texto: string; botao: string }
/** "3: E-MAIL · KIRA :: Enviar a resposta para o Fernando? :: Enviar | 6: PIX · SIGMA :: Pagar R$ 189,90? :: Pagar" */
export function lerAprovacoes(v: unknown): CartaoDeAprovacao[] {
  return String(v ?? "").split(/\s*\|\s*|\n/).map((parte) => {
    const m = parte.trim().match(/^(-?[\d.,]+)\s*:\s*(.+)$/);
    if (!m) return null;
    const [rotulo = "", texto = "", botao = "Aprovar"] = m[2].split(/\s*::\s*/);
    return texto ? { em: Number(m[1].replace(",", ".")), rotulo: rotulo.trim(), texto: texto.trim(), botao: botao.trim() || "Aprovar" } : null;
  }).filter((x): x is CartaoDeAprovacao => !!x).sort((a, b) => a.em - b.em);
}
export function montarAprovacoes(raiz: HTMLElement, p: { aprovacoes?: string; aprovado_em?: number; versao?: string; y?: number }) {
  const doc = raiz.ownerDocument, { px } = medida(raiz);
  const claro = ehClaro(p.versao);
  const cartoes = lerAprovacoes(p.aprovacoes);
  const pilha = doc.createElement("div");
  const y = Number(p.y) > 0 ? Number(p.y) : 0.12;
  pilha.style.cssText = `position:absolute;left:7%;right:7%;top:${y * 100}%`;
  raiz.appendChild(pilha);
  const itens = cartoes.map((c) => {
    const el = doc.createElement("div");
    el.style.cssText = `margin-bottom:${px(0.03)};padding:${px(0.03)} ${px(0.035)};border-radius:${px(0.04)};font:400 ${px(0.0375)}/1.35 ${SORA};`
      + (claro ? "background:#fff;color:#0B0B0C;box-shadow:0 10px 24px -12px rgba(20,20,40,.3);" : "background:rgba(28,28,34,.92);color:#fff;box-shadow:0 0 0 1px rgba(255,255,255,.08);");
    const r = doc.createElement("div"); r.textContent = c.rotulo.toUpperCase();
    r.style.cssText = `font:600 ${px(0.0275)} ${SORA};letter-spacing:.08em;color:${claro ? AZUL : AZUL_CLARO};margin-bottom:${px(0.008)}`;
    const t = doc.createElement("div"); t.textContent = c.texto;
    const b = doc.createElement("span"); b.textContent = c.botao;
    b.style.cssText = `display:inline-block;margin-top:${px(0.015)};padding:${px(0.01)} ${px(0.03)};border-radius:99px;background:${AZUL};color:#fff;font:600 ${px(0.034)} ${SORA}`;
    el.append(r, t, b); pilha.appendChild(el);
    return { el, b, c };
  });
  const aprovadoEm = Number(p.aprovado_em) > 0 ? Number(p.aprovado_em) : Infinity;
  return (tl: number) => {
    let a = "";
    for (const it of itens) {
      const e = suave((tl - it.c.em) / 0.35);
      it.el.style.opacity = e.toFixed(3);
      it.el.style.transform = `translateY(${((1 - e) * 12).toFixed(1)}px)`;
      const ok = tl >= aprovadoEm;
      it.b.textContent = ok ? `✓ ${it.c.botao}` : it.c.botao;
      it.b.style.background = ok ? "#1A8F57" : AZUL;
      a += Math.round(e * 10) + (ok ? "k" : "");
    }
    return `ap${a}`;
  };
}

/* ---------- entregas dos minds: cada mind entrega a sua parte (✓) */
export function lerEntregas(v: unknown): { em: number; quem: string; texto: string }[] {
  return String(v ?? "").split(/\s*\|\s*|\n/).map((parte) => {
    const m = parte.trim().match(/^(-?[\d.,]+)\s*:\s*([^:]{1,24}):\s*(.+)$/);
    return m ? { em: Number(m[1].replace(",", ".")), quem: m[2].trim(), texto: m[3].trim() } : null;
  }).filter((x): x is { em: number; quem: string; texto: string } => !!x).sort((a, b) => a.em - b.em);
}
export function montarEntregas(raiz: HTMLElement, p: { entregas?: string; versao?: string; y?: number }) {
  const doc = raiz.ownerDocument, { px } = medida(raiz);
  const claro = ehClaro(p.versao);
  const lista = doc.createElement("div");
  const y = Number(p.y) > 0 ? Number(p.y) : 0.3;
  lista.style.cssText = `position:absolute;left:6%;right:6%;top:${y * 100}%`;
  raiz.appendChild(lista);
  const itens = lerEntregas(p.entregas).map((x) => {
    const el = doc.createElement("div");
    el.style.cssText = `display:flex;gap:${px(0.025)};align-items:center;margin-bottom:${px(0.02)};padding:${px(0.02)} ${px(0.03)};border-radius:${px(0.035)};font:500 ${px(0.0375)} ${SORA};`
      + (claro ? "background:rgba(255,255,255,.85);color:#0B0B0C;" : "background:rgba(255,255,255,.07);color:#fff;");
    el.appendChild(avatar(doc, x.quem, px(0.075)));
    const t = doc.createElement("span"); t.textContent = `${x.quem} · ${x.texto}`;
    const ok = doc.createElement("b"); ok.textContent = "✓"; ok.style.cssText = `margin-left:auto;color:#3ddc97`;
    el.append(t, ok); lista.appendChild(el);
    return { el, ok, em: x.em };
  });
  return (tl: number) => {
    let a = "";
    for (const it of itens) {
      const e = suave((tl - it.em) / 0.3), ok = suave((tl - it.em - 0.6) / 0.2);
      it.el.style.opacity = e.toFixed(3);
      it.el.style.transform = `translateX(${((1 - e) * -14).toFixed(1)}px)`;
      it.ok.style.opacity = ok.toFixed(3);
      a += Math.round(e * 10) + "" + Math.round(ok * 5);
    }
    return `en${a}`;
  };
}

/* ---------- organogram.ia ao vivo (29/11, a peça principal): humanos e minds no mesmo organograma. A câmera sai do
   plano aberto, desce pelo fio do pedido (que acende em azul), abre a entrega real com "✓ aprovado por você" e volta
   ao plano aberto com o time inteiro aceso, cada um com o seu ✓. */
export const FUNCOES_DOS_MINDS: Record<string, string> = { lia: "orquestra", milo: "dados", kira: "marketing", sigma: "operações", rock: "comercial", radar: "mercado", malu: "sucesso do cliente", cora: "vídeo" };
interface No { nome: string; filhos: No[]; nivel: number; x: number; y: number; cargo: string; mind: boolean }
/** "Rodrigo > Ana, Lia, Pedro | Ana > Rock, Malu | Lia > Sigma, Milo | Pedro > Radar, Kira, Cora" */
export function lerTime(v: unknown, cargos: unknown): No | null {
  const pais = new Map<string, string[]>();
  let raiz: string | null = null;
  for (const parte of String(v ?? "").split(/\s*\|\s*|\n/)) {
    const m = parte.match(/^\s*([^>]+?)\s*>\s*(.+)$/);
    if (!m) continue;
    if (!raiz) raiz = m[1].trim();
    pais.set(m[1].trim(), m[2].split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean));
  }
  if (!raiz) return null;
  const mapaCargos = new Map(String(cargos ?? "").split(/\s*\|\s*/).map((x) => x.split(/\s*:\s*/)).filter((x) => x.length === 2).map(([a, b]) => [semAcento(a), b.trim()]));
  const fazer = (nome: string, nivel: number, vistos: Set<string>): No => {
    const k = semAcento(nome), mind = !!AVATARES[k] && k !== "tuca";
    const filhos = vistos.has(nome) ? [] : (pais.get(nome) ?? []).map((f) => fazer(f, nivel + 1, new Set([...vistos, nome])));
    return { nome, filhos, nivel, x: 0, y: 0, cargo: mapaCargos.get(k) ?? (mind ? FUNCOES_DOS_MINDS[k] ?? "" : ""), mind };
  };
  return fazer(raiz, 0, new Set());
}
export function montarOrganograma(raiz: HTMLElement, p: { time?: string; cargos?: string; caminho?: string; midia?: string; entrega_texto?: string; versao?: string; caminho_em?: number; entrega_em?: number; fim_em?: number; titulo?: string; destaque?: string }, ctx: { midias?: Record<string, { url?: string; tipo?: string }> }) {
  const doc = raiz.ownerDocument, { W, H, px } = medida(raiz);
  const claro = ehClaro(p.versao);
  const arvore = lerTime(p.time, p.cargos);
  const fundo = doc.createElement("div");
  fundo.style.cssText = claro ? `position:absolute;inset:0;background:#F4F1EA radial-gradient(rgba(11,11,12,.13) ${px(0.0028)},transparent ${px(0.0032)}) 0 0/${px(0.04)} ${px(0.04)}`
    : `position:absolute;inset:0;background:#0A0A0C radial-gradient(rgba(255,255,255,.10) ${px(0.0028)},transparent ${px(0.0032)}) 0 0/${px(0.04)} ${px(0.04)}`;
  raiz.appendChild(fundo);
  if (!arvore) return () => "og-";
  // posições: as folhas espalhadas por igual; cada pai no meio dos filhos; níveis de cima para baixo
  const folhas: No[] = [], todos: No[] = [];
  const visitar = (n: No) => { todos.push(n); if (!n.filhos.length) folhas.push(n); n.filhos.forEach(visitar); };
  visitar(arvore);
  const niveis = Math.max(...todos.map((n) => n.nivel)) + 1;
  const margem = 0.08, larg = 1 - 2 * margem;
  folhas.forEach((f, i) => { f.x = margem + (folhas.length === 1 ? larg / 2 : (larg * i) / (folhas.length - 1)); });
  const posicionar = (n: No): number => { if (n.filhos.length) n.x = n.filhos.map(posicionar).reduce((a, b) => a + b, 0) / n.filhos.length; return n.x; };
  posicionar(arvore);
  const topo = p.titulo ? 0.3 : 0.22, passoY = Math.min(0.17, 0.42 / Math.max(1, niveis - 1));
  todos.forEach((n) => { n.y = topo + n.nivel * passoY; });
  const raio = Math.min(0.055, (larg / Math.max(1, folhas.length - 1)) * 0.36) * W;
  // mundo: o organograma inteiro; a câmera é a transformação dele
  const mundo = doc.createElement("div");
  mundo.style.cssText = "position:absolute;inset:0;transform-origin:0 0";
  raiz.appendChild(mundo);
  const azul = claro ? AZUL : "#5B7BFF", linhaCor = claro ? "rgba(11,11,12,.22)" : "rgba(255,255,255,.22)", texto = claro ? "#0B0B0C" : "#FFFFFF";
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(W)); svg.setAttribute("height", String(H)); svg.setAttribute("style", "position:absolute;left:0;top:0;overflow:visible");
  mundo.appendChild(svg);
  // ligações em cotovelo: do pai desce até o meio, anda na horizontal e desce até o filho
  const ligacoes: { de: No; para: No; base: SVGPathElement; acesa: SVGPathElement; comp: number }[] = [];
  for (const n of todos) for (const f of n.filhos) {
    const xm = n.x * W, ym = (n.y + passoY / 2) * H;
    const d = `M${n.x * W},${n.y * H + raio} L${xm},${ym} L${f.x * W},${ym} L${f.x * W},${f.y * H - raio}`;
    const comp = Math.abs(ym - (n.y * H + raio)) + Math.abs(f.x * W - xm) + Math.abs(f.y * H - raio - ym);
    const base = doc.createElementNS("http://www.w3.org/2000/svg", "path"); base.setAttribute("d", d); base.setAttribute("fill", "none"); base.setAttribute("stroke", linhaCor); base.setAttribute("stroke-width", String(W * 0.0035));
    const acesa = doc.createElementNS("http://www.w3.org/2000/svg", "path"); acesa.setAttribute("d", d); acesa.setAttribute("fill", "none"); acesa.setAttribute("stroke", azul); acesa.setAttribute("stroke-width", String(W * 0.006));
    acesa.setAttribute("stroke-dasharray", `${comp} ${comp}`); acesa.setAttribute("stroke-dashoffset", String(comp));
    svg.append(base, acesa);
    ligacoes.push({ de: n, para: f, base, acesa, comp });
  }
  // nós: círculo (avatar do mind na cor dele, ou as iniciais / foto do humano), nome e cargo embaixo, ✓ no canto
  const nos = new Map<No, { anel: HTMLDivElement; ok: HTMLDivElement; caixa: HTMLDivElement }>();
  for (const n of todos) {
    const caixa = doc.createElement("div");
    caixa.style.cssText = `position:absolute;left:${n.x * W}px;top:${n.y * H}px;transform:translate(-50%,-${raio}px);display:flex;flex-direction:column;align-items:center;width:${raio * 4}px;font-family:${SORA};color:${texto}`;
    const anel = doc.createElement("div");
    const cor = n.mind ? CORES_DOS_MINDS[semAcento(n.nome)] ?? AZUL : claro ? "#d9d4c9" : "#2a2a30";
    anel.style.cssText = `width:${raio * 2}px;height:${raio * 2}px;border-radius:99px;display:grid;place-items:center;overflow:hidden;box-shadow:0 0 0 ${W * 0.004}px ${cor};background:${n.mind ? "#0b0b10" : claro ? "#ECE7DD" : "#1d1d22"}`;
    if (n.mind) { const i = doc.createElement("img"); i.src = AVATARES[semAcento(n.nome)]; i.alt = ""; i.style.cssText = "width:100%;height:100%;object-fit:cover"; anel.appendChild(i); }
    else { anel.textContent = n.nome.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(); anel.style.font = `600 ${raio * 0.7}px ${SORA}`; anel.style.color = claro ? "#55524c" : "#cfcfd6"; }
    const nome = doc.createElement("div"); nome.textContent = n.nome; nome.style.cssText = `margin-top:${raio * 0.25}px;font:600 ${raio * 0.48}px ${SORA};white-space:nowrap`;
    const cargo = doc.createElement("div"); cargo.textContent = n.cargo; cargo.style.cssText = `font:400 ${raio * 0.36}px ${SORA};opacity:.6;white-space:nowrap`;
    const ok = doc.createElement("div"); ok.textContent = "✓";
    ok.style.cssText = `position:absolute;left:calc(50% + ${raio * 0.55}px);top:${-raio * 0.1}px;width:${raio * 0.62}px;height:${raio * 0.62}px;border-radius:99px;background:#1A8F57;color:#fff;display:grid;place-items:center;font:700 ${raio * 0.4}px ${SORA};opacity:0`;
    caixa.append(anel, nome, cargo, ok);
    mundo.appendChild(caixa);
    nos.set(n, { anel, ok, caixa });
  }
  // título fixo no alto (fora do mundo: não entra no zoom)
  let tituloEl: HTMLDivElement | null = null;
  if (String(p.titulo ?? "").trim()) {
    const t = doc.createElement("div");
    tituloEl = t;
    const destaques = new Set(String(p.destaque ?? "").split(/[\s,|]+/).map(semAcento).filter(Boolean));
    t.style.cssText = `position:absolute;left:7%;right:7%;top:6%;font:400 ${px(0.07)}/1.12 ${SORA};color:${texto};letter-spacing:-0.02em`;
    String(p.titulo).split(/\s+/).forEach((w) => { const s = doc.createElement("span"); s.textContent = w + " "; if (destaques.has(semAcento(w))) { s.style.fontWeight = "700"; s.style.color = claro ? AZUL : AZUL_CLARO; } t.appendChild(s); });
    raiz.appendChild(t);
  }
  // o caminho do pedido: nós pelo nome, e as ligações entre eles
  const porNome = new Map(todos.map((n) => [semAcento(n.nome), n]));
  const caminho = String(p.caminho ?? "").split(/\s*>\s*/).map((x) => porNome.get(semAcento(x))).filter((x): x is No => !!x);
  const ligDoCaminho = caminho.slice(1).map((f, i) => ligacoes.find((l) => l.de === caminho[i] && l.para === f)).filter((x): x is (typeof ligacoes)[number] => !!x);
  const destino = caminho[caminho.length - 1];
  // a entrega: o cartão com a imagem real e "✓ aprovado por você", saindo do nó do mind
  const img = p.midia ? ctx.midias?.[p.midia] : undefined;
  let cartao: HTMLDivElement | null = null;
  if (destino) {
    cartao = doc.createElement("div");
    cartao.style.cssText = `position:absolute;left:${destino.x * W}px;top:${destino.y * H + raio * 2.6}px;width:${W * 0.36}px;transform:translateX(-50%) scale(.6);transform-origin:50% 0;opacity:0;border-radius:${W * 0.02}px;overflow:hidden;background:${claro ? "#fff" : "#16161b"};box-shadow:0 ${W * 0.02}px ${W * 0.05}px -${W * 0.015}px rgba(0,0,0,.35)`;
    if (img?.url && img.tipo === "imagem") { const i = doc.createElement("img"); i.src = img.url; i.alt = ""; i.style.cssText = "display:block;width:100%;height:auto"; cartao.appendChild(i); }
    const selo = doc.createElement("div"); selo.textContent = String(p.entrega_texto ?? "").trim() || "✓ aprovado por você";
    selo.style.cssText = `margin:${W * 0.012}px;display:inline-block;padding:${W * 0.006}px ${W * 0.018}px;border-radius:99px;background:${AZUL};color:#fff;font:600 ${W * 0.022}px ${SORA}`;
    cartao.appendChild(selo);
    mundo.appendChild(cartao);
  }
  // a câmera: plano aberto → segue o caminho (um nó por vez) → o destino com a entrega → plano aberto
  const ini = Number(p.caminho_em) > 0 ? Number(p.caminho_em) : 1.5, ent = Number(p.entrega_em) > 0 ? Number(p.entrega_em) : ini + 2.5;
  const fimEm = Number(p.fim_em) > 0 ? Number(p.fim_em) : ent + 3;
  const Z = 2.4;
  const camEm = (n: No | null, z: number, dy = 0) => n ? { z, cx: n.x * W, cy: (n.y + dy) * H } : { z: 1, cx: W / 2, cy: H / 2 };
  return (tl: number) => {
    let cam = camEm(null, 1);
    if (caminho.length && tl >= ini) {
      const k = caminho.length - 1, passo = k ? (ent - ini) / k : 0;
      if (tl < ent && k) {
        const pos = (tl - ini) / passo, i = Math.min(k - 1, Math.floor(pos)), u = suave(pos - i);
        const a = camEm(caminho[i], Z), b = camEm(caminho[i + 1], Z), z0 = i === 0 ? suave((tl - ini) / 0.6) : 1;
        cam = { z: 1 + (Z - 1) * z0, cx: (a.cx + (b.cx - a.cx) * u) * z0 + (W / 2) * (1 - z0), cy: (a.cy + (b.cy - a.cy) * u) * z0 + (H / 2) * (1 - z0) };
      } else {
        // no destino: desce um pouco para caber a entrega
        const alvo = camEm(destino, Z * 0.72, 0.16), volta = suave((tl - fimEm) / 0.8);
        cam = { z: alvo.z + (1 - alvo.z) * volta, cx: alvo.cx + (W / 2 - alvo.cx) * volta, cy: alvo.cy + (H / 2 - alvo.cy) * volta };
      }
    }
    mundo.style.transform = `translate(${(W / 2 - cam.cx * cam.z).toFixed(1)}px,${(H / 2 - cam.cy * cam.z).toFixed(1)}px) scale(${cam.z.toFixed(4)})`;
    // o título só no plano aberto (com a câmera perto, o organograma passaria por baixo dele)
    if (tituloEl) tituloEl.style.opacity = (1 - suave((cam.z - 1.05) / 0.25)).toFixed(3);
    // o fio acende ligação por ligação, junto com a câmera; no fim, todas
    let a = `${cam.z.toFixed(2)}`;
    ligDoCaminho.forEach((l, i) => { const k = ligDoCaminho.length, passo = (ent - ini) / Math.max(1, k); const u = Math.max(0, Math.min(1, (tl - ini - i * passo) / passo)); l.acesa.setAttribute("stroke-dashoffset", String(l.comp * (1 - u))); a += Math.round(u * 10); });
    const tudo = suave((tl - fimEm - 0.4) / 0.6);
    for (const l of ligacoes) if (!ligDoCaminho.includes(l)) l.acesa.setAttribute("stroke-dashoffset", String(l.comp * (1 - tudo)));
    for (const [n, el] of nos) {
      const noCaminho = caminho.includes(n) && tl >= ini + (caminho.indexOf(n) * (ent - ini)) / Math.max(1, caminho.length - 1);
      const ok = n === destino ? suave((tl - ent - 0.4) / 0.3) : tudo;
      el.ok.style.opacity = ok.toFixed(3);
      el.anel.style.outline = noCaminho || tudo > 0.5 ? `${W * 0.004}px solid ${azul}` : "none";
      el.anel.style.outlineOffset = `${W * 0.004}px`;
    }
    if (cartao) { const u = suave((tl - ent) / 0.45) * (1 - suave((tl - fimEm) / 0.5)); cartao.style.opacity = u.toFixed(3); cartao.style.transform = `translateX(-50%) scale(${(0.6 + 0.4 * u).toFixed(3)})`; a += `c${Math.round(u * 10)}`; }
    return `og${a}${Math.round(tudo * 10)}`;
  };
}

/* ---------- janela do apresentador (29/11): você numa janela no canto, por cima da cena inteira (frase, organograma,
   tela do produto). Formas aprovadas: retângulo de cantos suaves ou cápsula (mais alta). O rosto sempre no centro da
   janela. O vídeo entra pelo motor ACIMA de tudo; aqui só a sombra suave em volta, por baixo dele. Sinais ‹ › ao lado
   foram reprovados. */
export interface JanelaDoApresentador { cx: number; cy: number; w: number; h: number; /** raio, fração do lado menor */ raio: number }
export function janelaDoApresentador(p: { forma?: string; canto?: string; largura?: number }, proporcao: number /* altura/largura do quadro */): JanelaDoApresentador {
  const capsula = /caps/i.test(String(p.forma ?? ""));
  const w = Math.max(0.15, Math.min(0.6, Number(p.largura) || 0.31));
  // altura/largura da janela em pixels: retângulo 1,35; cápsula 1,55 (storyboard: 62×84 e 62×95 num quadro de 200×356)
  const h = (w * (capsula ? 1.55 : 1.35)) / proporcao;
  const canto = String(p.canto ?? "direita").toLowerCase();
  const cx = /esq/.test(canto) ? 0.06 + w / 2 : /centr|meio/.test(canto) ? 0.5 : 1 - 0.06 - w / 2;
  // em cima, a 5% da altura (storyboard: 18 px de 356); "baixo" deixa os 14% de baixo livres (o logo e a legenda)
  const cy = /baix/.test(canto) ? 1 - 0.14 - h / 2 : 0.05 + h / 2;
  return { cx, cy, w, h, raio: capsula ? 0.5 : 0.16 };
}
export function montarSombraDaJanela(raiz: HTMLElement, p: { forma?: string; canto?: string; largura?: number }) {
  const doc = raiz.ownerDocument, { W, H } = medida(raiz);
  const j = janelaDoApresentador(p, H / W);
  const s = doc.createElement("div");
  const bw = j.w * W, bh = j.h * H;
  s.style.cssText = `position:absolute;left:${(j.cx - j.w / 2) * W}px;top:${(j.cy - j.h / 2) * H}px;width:${bw}px;height:${bh}px;border-radius:${Math.min(bw, bh) * j.raio}px;`
    + `box-shadow:0 ${W * 0.018}px ${W * 0.05}px -${W * 0.01}px rgba(0,0,0,.45),0 0 0 ${W * 0.003}px rgba(255,255,255,.12);background:#111`;
  raiz.appendChild(s);
  return () => "ja";
}
