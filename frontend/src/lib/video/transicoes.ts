/* Transições entre trechos (03/10, M3 — as 7 escolhidas no catálogo). A
   transição fica no pedaço que ENTRA (pedaco.transicao). O motor faz a passagem
   com o xfade do ffmpeg, centrada no corte: metade antes, metade depois, sem
   mudar a duração do vídeo (os trechos ganham um pouco de imagem de sobra de
   cada lado). A prévia do editor imita a mesma passagem no canvas. */

export interface TipoDeTransicao { id: string; nome: string; descricao: string; xfade: string | null; duracao: number;
  /** transição "de efeito" (04/10): expressão do xfade custom (P vai de 1 a 0; a0/b0 leem um ponto de cada imagem) */
  expr?: string; deEfeito?: boolean;
  /** recurso da linha Pro (AAAA-MM-DD de quando chegou): selo "✦ Pro", como nos efeitos */
  proDesde?: string }

// ---------- expressões do xfade custom (04/10): o motor desenha cada ponto da passagem lendo as duas imagens
// em qualquer lugar (a0(x,y) / b0(x,y), por plano). Bordas espelhadas, como no CapCut, para o zoom e o giro.
const ESP = (v: string, L: string) => `(${L}-1-abs(${L}-1-abs(${v})))`;
// o ponto é calculado uma vez e guardado (st/ld): a expressão roda para cada pixel de cada quadro da passagem
const LER = (f: "a" | "b", x: string, y: string) =>
  `(st(0,clip(${ESP(x, "W")},0,W-1));st(1,clip(${ESP(y, "H")},0,H-1));if(eq(PLANE,0),${f}0(ld(0),ld(1)),if(eq(PLANE,1),${f}1(ld(0),ld(1)),${f}2(ld(0),ld(1)))))`;
const Q = "(1-P)", ONDA = `sin(${Q}*PI)`;
const media = (partes: string[]) => `((${partes.join("+")})/${partes.length})`;
const zoomEm = (f: "a" | "b", esc: string) => LER(f, `W/2+(X-W/2)/(${esc})`, `H/2+(Y-H/2)/(${esc})`);
const giroEm = (f: "a" | "b", ang: string, esc: string) =>
  `(st(2,cos(${ang}));st(3,sin(${ang}));st(4,${esc});${LER(f, `W/2+((X-W/2)*ld(2)+(Y-H/2)*ld(3))/ld(4)`, `H/2+(-(X-W/2)*ld(3)+(Y-H/2)*ld(2))/ld(4)`)})`;
const metade = (a: string, b: string) => `if(lt(${Q},0.5),${a},${b})`;
const EXPR = {
  puxar: metade(media([0, 1].map((i) => zoomEm("a", `(1+1.6*${Q})*(1+0.07*${ONDA}*${i})`))), media([0, 1].map((i) => zoomEm("b", `(1+1.6*P)*(1+0.07*${ONDA}*${i})`)))),
  afastar: metade(media([0, 1].map((i) => zoomEm("a", `(1-${Q})*(1-0.06*${ONDA}*${i})`))), media([0, 1].map((i) => zoomEm("b", `(1-P)*(1-0.06*${ONDA}*${i})`)))),
  giro: metade(giroEm("a", `(${Q}*PI)`, `(1+0.6*${ONDA})`), giroEm("b", `(-P*PI)`, `(1+0.6*${ONDA})`)),
  tremida: (() => { const x = `W/2+(X-W/2)/1.06+W*0.05*sin(${Q}*55)*${ONDA}`, y = `H/2+(Y-H/2)/1.06+H*0.03*cos(${Q}*41)*${ONDA}`; return metade(LER("a", x, y), LER("b", x, y)); })(),
  glitch: (() => {
    const d = `W*0.12*${ONDA}*(mod(floor(Y/(H/16))*7+floor(${Q}*14),5)-2)/2`, x = `X+${d}+if(gt(PLANE,0),W*0.04*${ONDA},0)`;
    return metade(LER("a", x, "Y"), LER("b", x, "Y"));
  })(),
  luz: (() => {
    const g = `${ONDA}*exp(-pow(X/W*0.8+Y/H*0.4-(${Q}*1.8-0.2),2)/0.035)`, base = "(A*P+B*(1-P))";
    return `if(eq(PLANE,0),clip(${base}+235*${g},0,255),if(eq(PLANE,1),clip(${base}-35*${g},0,255),clip(${base}+45*${g},0,255)))`;
  })(),
  esticar: metade(LER("a", `W/2+(X-W/2)/(1+7*${Q}*${Q})`, "Y"), LER("b", `W/2+(X-W/2)/(1+7*P*P)`, "Y")),
  // mergulho (15/10): zoom num ponto do peito (x 50%, y 68%) que escurece; a próxima sai do mesmo ponto
  mergulho: metade(LER("a", `W*0.5+(X-W*0.5)/(1+5*${Q}*${Q})`, `H*0.68+(Y-H*0.68)/(1+5*${Q}*${Q})`), LER("b", `W*0.5+(X-W*0.5)/(1+2.5*P*P)`, `H*0.68+(Y-H*0.68)/(1+2.5*P*P)`)),
  varrida: metade(media([0, 1].map((j) => LER("a", `X+${Q}*2*W*0.7+${j}*W*0.06*${ONDA}`, "Y"))), media([0, 1].map((j) => LER("b", `X-P*2*W*0.7-${j}*W*0.06*${ONDA}`, "Y")))),
};

export const TRANSICOES: Record<string, TipoDeTransicao> = {
  corte: { id: "corte", nome: "Corte seco", descricao: "Troca direta. O padrão de quase todo Reels.", xfade: null, duracao: 0 },
  esmaecer: { id: "esmaecer", nome: "Esmaecer", descricao: "Uma imagem some enquanto a outra aparece. Calmo.", xfade: "fade", duracao: 0.4 },
  zoom: { id: "zoom", nome: "Zoom", descricao: "A imagem avança e a próxima já chega em movimento.", xfade: "zoomin", duracao: 0.35 },
  deslizar: { id: "deslizar", nome: "Deslizar", descricao: "A próxima imagem empurra a anterior para o lado.", xfade: "slideleft", duracao: 0.35 },
  chicote: { id: "chicote", nome: "Chicote", descricao: "Passagem rápida com borrão de lado, como virar a câmera.", xfade: "hblur", duracao: 0.3 },
  flash: { id: "flash", nome: "Flash branco", descricao: "Clarão curto entre as duas imagens. Marca virada.", xfade: "fadewhite", duracao: 0.3 },
  falha: { id: "falha", nome: "Falha digital", descricao: "A imagem se quebra em blocos por um instante. Tom de tecnologia.", xfade: "pixelize", duracao: 0.3 },
  // 9 novas (04/10, aba Transições)
  cortina: { id: "cortina", nome: "Cortina", descricao: "A próxima imagem entra da direita, como uma cortina passando.", xfade: "wipeleft", duracao: 0.4 },
  subir: { id: "subir", nome: "Subir", descricao: "A próxima imagem empurra a anterior para cima, como rolar o feed.", xfade: "slideup", duracao: 0.35 },
  circulo: { id: "circulo", nome: "Círculo", descricao: "A próxima imagem abre num círculo a partir do centro.", xfade: "circleopen", duracao: 0.45 },
  preto: { id: "preto", nome: "Escurecer", descricao: "Escurece até o preto e volta já na próxima. Bom para mudar de assunto.", xfade: "fadeblack", duracao: 0.5 },
  relogio: { id: "relogio", nome: "Relógio", descricao: "A próxima imagem entra girando, como o ponteiro de um relógio.", xfade: "radial", duracao: 0.45 },
  diagonal: { id: "diagonal", nome: "Diagonal", descricao: "A próxima imagem cobre a anterior na diagonal, a partir do canto.", xfade: "diagtl", duracao: 0.4 },
  dissolver: { id: "dissolver", nome: "Dissolver", descricao: "Pontinhos vão trocando uma imagem pela outra.", xfade: "dissolve", duracao: 0.45 },
  esmagar: { id: "esmagar", nome: "Esmagar", descricao: "A imagem é espremida de lado e a próxima aparece por trás.", xfade: "squeezeh", duracao: 0.35 },
  fatias: { id: "fatias", nome: "Fatias", descricao: "A próxima imagem entra em faixas horizontais, uma depois da outra.", xfade: "hlslice", duracao: 0.4 },
  // de efeito (04/10, como as do CapCut): zoom, giro, tremida, glitch, luz…
  puxar: { id: "puxar", nome: "Puxar para dentro", descricao: "A imagem avança num zoom com borrão e a próxima chega do mesmo movimento.", xfade: "custom", expr: EXPR.puxar, duracao: 0.4, deEfeito: true },
  afastar: { id: "afastar", nome: "Afastar", descricao: "A imagem recua num zoom para fora (bordas espelhadas) e a próxima volta ao tamanho.", xfade: "custom", expr: EXPR.afastar, duracao: 0.45, deEfeito: true },
  giro: { id: "giro", nome: "Giro", descricao: "A imagem gira com borrão e a próxima entra completando a volta.", xfade: "custom", expr: EXPR.giro, duracao: 0.45, deEfeito: true },
  tremida: { id: "tremida", nome: "Tremida", descricao: "A tela sacode forte na troca, como uma batida.", xfade: "custom", expr: EXPR.tremida, duracao: 0.35, deEfeito: true },
  glitch: { id: "glitch", nome: "Glitch RGB", descricao: "Faixas deslocadas e cor separada por um instante.", xfade: "custom", expr: EXPR.glitch, duracao: 0.35, deEfeito: true },
  luz: { id: "luz", nome: "Vazamento de luz", descricao: "Uma luz quente atravessa a tela enquanto as imagens se misturam.", xfade: "custom", expr: EXPR.luz, duracao: 0.6, deEfeito: true },
  esticar: { id: "esticar", nome: "Esticar", descricao: "A imagem estica de lado até virar borrão e a próxima volta ao normal.", xfade: "custom", expr: EXPR.esticar, duracao: 0.35, deEfeito: true },
  mergulho: { id: "mergulho", proDesde: "2026-10-15", nome: "Mergulho na pessoa", descricao: "A câmera mergulha no peito de quem fala, escurece, e a próxima cena sai do mesmo mergulho. Para virar de assunto com impacto.", xfade: "custom", expr: EXPR.mergulho, duracao: 0.5, deEfeito: true },
  varrida: { id: "varrida", nome: "Varrida com borrão", descricao: "Movimento rápido de lado com borrão de velocidade, como virar a câmera.", xfade: "custom", expr: EXPR.varrida, duracao: 0.35, deEfeito: true },
};

export const ORDEM_DAS_TRANSICOES = ["corte", "esmaecer", "zoom", "deslizar", "chicote", "flash", "falha",
  "cortina", "subir", "circulo", "preto", "relogio", "diagonal", "dissolver", "esmagar", "fatias",
  "puxar", "afastar", "giro", "tremida", "glitch", "luz", "esticar", "varrida", "mergulho"];

// sementes fixas do "dissolver" (a mesma posição de pontinhos em toda passagem)
const PONTOS = Array.from({ length: 2048 }, (_, i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); });

/** Mistura o quadro que sai (de) com o que entra (para), em p de 0 a 1 — a prévia do editor e a amostra da aba
    Transições (o motor faz a mesma passagem com o xfade do ffmpeg). */
export function comporPassagem(ctx: CanvasRenderingContext2D, tipo: string, p: number, de: CanvasImageSource, para: CanvasImageSource, W: number, H: number) {
  const k = Math.sin(p * Math.PI);
  const cortar = (forma: () => void) => { ctx.save(); ctx.beginPath(); forma(); ctx.clip(); ctx.drawImage(para, 0, 0, W, H); ctx.restore(); };
  ctx.save();
  ctx.filter = "none"; ctx.globalAlpha = 1;
  switch (tipo) {
    case "deslizar": ctx.drawImage(de, -p * W, 0, W, H); ctx.drawImage(para, (1 - p) * W, 0, W, H); break;
    case "zoom": {
      ctx.drawImage(para, 0, 0, W, H);
      const z = 1 + 0.5 * p; ctx.globalAlpha = 1 - p;
      ctx.drawImage(de, (W - W * z) / 2, (H - H * z) / 2, W * z, H * z); break;
    }
    case "chicote":
      ctx.filter = `blur(${(k * 18).toFixed(1)}px)`;
      ctx.drawImage(de, -p * W * 0.3, 0, W, H); ctx.globalAlpha = p; ctx.drawImage(para, (1 - p) * W * 0.3, 0, W, H); break;
    case "flash":
      ctx.drawImage(p < 0.5 ? de : para, 0, 0, W, H);
      ctx.globalAlpha = p < 0.5 ? p * 2 : (1 - p) * 2; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); break;
    case "preto":
      ctx.drawImage(p < 0.5 ? de : para, 0, 0, W, H);
      ctx.globalAlpha = p < 0.5 ? p * 2 : (1 - p) * 2; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); break;
    case "falha": {
      const bloco = Math.max(1, Math.round(1 + 40 * k)), mini = document.createElement("canvas");
      mini.width = Math.max(1, Math.round(W / bloco)); mini.height = Math.max(1, Math.round(H / bloco));
      mini.getContext("2d")!.drawImage(p < 0.5 ? de : para, 0, 0, mini.width, mini.height);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(mini, 0, 0, W, H); break;
    }
    case "cortina": ctx.drawImage(de, 0, 0, W, H); cortar(() => ctx.rect(W * (1 - p), 0, W * p, H)); break;
    case "subir": ctx.drawImage(de, 0, -p * H, W, H); ctx.drawImage(para, 0, (1 - p) * H, W, H); break;
    case "circulo": ctx.drawImage(de, 0, 0, W, H); cortar(() => ctx.arc(W / 2, H / 2, (p * Math.hypot(W, H)) / 2, 0, Math.PI * 2)); break;
    case "relogio": ctx.drawImage(de, 0, 0, W, H); cortar(() => { ctx.moveTo(W / 2, H / 2); ctx.arc(W / 2, H / 2, Math.hypot(W, H), -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.closePath(); }); break;
    case "diagonal": { const d = p * (W + H); ctx.drawImage(de, 0, 0, W, H); cortar(() => { ctx.moveTo(0, 0); ctx.lineTo(d, 0); ctx.lineTo(0, d); ctx.closePath(); }); break; }
    case "dissolver": {
      ctx.drawImage(de, 0, 0, W, H);
      const lado = Math.max(4, Math.round(Math.min(W, H) / 24)), cols = Math.ceil(W / lado), linhas = Math.ceil(H / lado);
      cortar(() => { for (let y = 0; y < linhas; y++) for (let x = 0; x < cols; x++) if (PONTOS[(y * cols + x) % PONTOS.length] < p) ctx.rect(x * lado, y * lado, lado, lado); });
      break;
    }
    case "esmagar": { ctx.drawImage(para, 0, 0, W, H); const w = W * (1 - p); ctx.drawImage(de, (W - w) / 2, 0, w, H); break; }
    case "fatias": {
      ctx.drawImage(de, 0, 0, W, H);
      const n = 8, h = H / n;
      cortar(() => { for (let i = 0; i < n; i++) { const q = Math.max(0, Math.min(1, p * 1.7 - i * 0.09)); ctx.rect(0, i * h, W * q, h + 1); } });
      break;
    }
    // de efeito (04/10): a mesma ideia das expressões do motor, desenhada no canvas
    case "puxar": case "afastar": {
      const fora = tipo === "afastar", primeira = p < 0.5, img = primeira ? de : para;
      const esc = fora ? (primeira ? 1 - p : p) : primeira ? 1 + 1.6 * p : 1 + 1.6 * (1 - p);
      ctx.filter = `blur(${(k * (fora ? 5 : 8) * (W / 300)).toFixed(1)}px)`;
      if (fora) { ctx.drawImage(img, 0, 0, W, H); ctx.filter = `blur(${(k * 5 * (W / 300)).toFixed(1)}px)`; }
      ctx.drawImage(img, (W - W * esc) / 2, (H - H * esc) / 2, W * esc, H * esc); break;
    }
    case "mergulho": {
      // zoom num ponto do peito que escurece; a próxima sai do mesmo ponto
      const primeira = p < 0.5, u = primeira ? p * 2 : (1 - p) * 2, esc = primeira ? 1 + 5 * u * u : 1 + 2.5 * u * u;
      const px = W * 0.5, py = H * 0.68;
      ctx.filter = `blur(${(u * 6 * (W / 300)).toFixed(1)}px)`;
      ctx.drawImage(primeira ? de : para, px - px * esc, py - py * esc, W * esc, H * esc);
      ctx.filter = "none"; ctx.globalAlpha = 0.55 * u; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); break;
    }
    case "giro": {
      const primeira = p < 0.5, ang = primeira ? p * Math.PI : -(1 - p) * Math.PI, esc = 1 + 0.6 * k;
      ctx.filter = `blur(${(k * 4 * (W / 300)).toFixed(1)}px)`;
      ctx.translate(W / 2, H / 2); ctx.rotate(ang); ctx.scale(esc, esc); ctx.drawImage(primeira ? de : para, -W / 2, -H / 2, W, H); break;
    }
    case "tremida": {
      const ox = W * 0.05 * Math.sin(p * 55) * k, oy = H * 0.03 * Math.cos(p * 41) * k;
      ctx.drawImage(p < 0.5 ? de : para, -W * 0.03 + ox, -H * 0.03 + oy, W * 1.06, H * 1.06); break;
    }
    case "glitch": {
      const img = p < 0.5 ? de : para, n = 16, h = H / n;
      for (let i = 0; i < n; i++) {
        const d = W * 0.12 * k * (((i * 7 + Math.floor(p * 14)) % 5) - 2) / 2;
        ctx.drawImage(img, 0, (i * h * (img as HTMLCanvasElement).height) / H || i * h, (img as HTMLCanvasElement).width || W, ((img as HTMLCanvasElement).height || H) / n, d, i * h, W, h + 1);
      }
      ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = 0.35 * k; ctx.fillStyle = "#ff2bd6"; ctx.fillRect(W * 0.04 * k, 0, W, H);
      ctx.fillStyle = "#2bf3ff"; ctx.fillRect(-W * 0.04 * k, 0, W, H); break;
    }
    case "luz": {
      ctx.drawImage(de, 0, 0, W, H); ctx.globalAlpha = p; ctx.drawImage(para, 0, 0, W, H);
      ctx.globalAlpha = k; ctx.globalCompositeOperation = "screen";
      const cx = (p * 1.8 - 0.2) * W, g = ctx.createLinearGradient(cx - W * 0.5, 0, cx + W * 0.5, H * 0.4);
      g.addColorStop(0, "rgba(255,160,60,0)"); g.addColorStop(0.5, "rgba(255,190,110,0.95)"); g.addColorStop(1, "rgba(255,120,60,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); break;
    }
    case "esticar": {
      const primeira = p < 0.5, e = 1 + 7 * (primeira ? p * p : (1 - p) * (1 - p));
      ctx.drawImage(primeira ? de : para, (W - W * e) / 2, 0, W * e, H); break;
    }
    case "varrida": {
      const primeira = p < 0.5, dx = primeira ? -p * 2 * W * 0.7 : (1 - p) * 2 * W * 0.7;
      ctx.filter = `blur(${(k * 10 * (W / 300)).toFixed(1)}px)`;
      const img = primeira ? de : para; ctx.drawImage(img, dx, 0, W, H); ctx.drawImage(img, dx + (dx < 0 ? W : -W), 0, W, H); break;
    }
    default: ctx.drawImage(de, 0, 0, W, H); ctx.globalAlpha = p; ctx.drawImage(para, 0, 0, W, H); // esmaecer
  }
  ctx.restore();
}
