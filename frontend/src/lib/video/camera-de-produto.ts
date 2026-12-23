/* Tela de produto (28/11, vídeo de produto "modelo Notion"): a gravação do produto num cartão branco sobre o creme, e
   uma câmera que vai de uma ÁREA da tela gravada para outra — move rápido, com suavização, e para. Nunca segue o
   mouse, nunca zoom lento contínuo. A área é um retângulo da gravação (x0, y0, x1, y1 em frações dela); a câmera
   mostra a área INTEIRA no formato do cartão (cresce no lado que falta, sem sair da gravação) e não passa de 5×.

   Puro: o editor (canvas), o motor (expressões do ffmpeg) e os testes usam as mesmas contas. */

export interface AreaDaCamera { em: number; x0: number; y0: number; x1: number; y1: number }
/** O que a câmera mostra num instante: centro e altura, em frações da gravação. */
export interface Enquadro { cx: number; cy: number; h: number }

/** Duração da passagem de uma área para a outra (s). */
export const PASSAGEM = 0.6;
/** Aproximação máxima: a área mostrada tem pelo menos 1/5 da altura da gravação. */
const ALTURA_MINIMA = 0.2;
const entre = (x: number, a: number, b: number) => Math.max(a, Math.min(b, Number.isFinite(x) ? x : a));
const r4 = (x: number) => Math.round(x * 10000) / 10000;

/** Áreas a partir do parâmetro: lista JSON [{em, x0, y0, x1, y1}] ou texto "0: 0 0 1 1 | 2,5: 0.1 0.2 0.6 0.5"
    (segundo do efeito : x0 y0 x1 y1). Sem nenhuma: a tela inteira. Ordenadas pelo tempo. */
export function lerAreas(v: unknown): AreaDaCamera[] {
  let lista: AreaDaCamera[] = [];
  if (Array.isArray(v)) lista = v as AreaDaCamera[];
  else if (typeof v === "string" && v.trim().startsWith("[")) { try { lista = JSON.parse(v); } catch { lista = []; } }
  else if (typeof v === "string") {
    lista = v.split(/\s*\|\s*|\n/).map((parte) => {
      const m = parte.match(/^\s*(-?[\d.,]+)\s*:\s*(.+)$/);
      const nums = (m ? m[2] : parte).trim().split(/[\s;]+/).map((x) => Number(x.replace(",", ".")));
      return { em: m ? Number(m[1].replace(",", ".")) : 0, x0: nums[0], y0: nums[1], x1: nums[2], y1: nums[3] };
    });
  }
  const boas = lista.filter((a) => a && [a.x0, a.y0, a.x1, a.y1].every((n) => Number.isFinite(Number(n))))
    .map((a) => ({ em: Math.max(0, Number(a.em) || 0), x0: entre(Math.min(+a.x0, +a.x1), 0, 1), y0: entre(Math.min(+a.y0, +a.y1), 0, 1), x1: entre(Math.max(+a.x0, +a.x1), 0, 1), y1: entre(Math.max(+a.y0, +a.y1), 0, 1) }))
    .filter((a) => a.x1 - a.x0 > 0.01 && a.y1 - a.y0 > 0.01)
    .sort((a, b) => a.em - b.em);
  return boas.length ? boas : [{ em: 0, x0: 0, y0: 0, x1: 1, y1: 1 }];
}

/** A área no formato do cartão: cresce no lado que falta (nunca corta a área), sem sair da gravação e sem passar
    do zoom máximo. `aspectoCaixa` e `aspectoMidia` = largura/altura. */
export function enquadroDaArea(a: AreaDaCamera, aspectoCaixa: number, aspectoMidia: number): Enquadro {
  // em "alturas da gravação": a largura da gravação vale aspectoMidia
  let w = (a.x1 - a.x0) * aspectoMidia, h = a.y1 - a.y0;
  if (w / h < aspectoCaixa) w = h * aspectoCaixa; else h = w / aspectoCaixa;
  h = Math.max(h, ALTURA_MINIMA); w = h * aspectoCaixa;
  // não maior que a gravação (se o cartão for de outro formato, mostra o máximo que cabe)
  const k = Math.min(1, aspectoMidia / w, 1 / h); w *= k; h *= k;
  const lx = w / aspectoMidia; // largura em frações da gravação
  const cx = entre((a.x0 + a.x1) / 2, lx / 2, 1 - lx / 2), cy = entre((a.y0 + a.y1) / 2, h / 2, 1 - h / 2);
  return { cx: r4(cx), cy: r4(cy), h: r4(h) };
}

/** Suavização da passagem: arranca e chega devagar, rápida no meio (smootherstep). */
const suave = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);

/** O que a câmera mostra no segundo `te` do efeito. */
export function cameraEm(areas: AreaDaCamera[], te: number, aspectoCaixa: number, aspectoMidia: number): Enquadro {
  const es = areas.map((a) => enquadroDaArea(a, aspectoCaixa, aspectoMidia));
  let atual = { ...es[0] };
  for (let i = 1; i < areas.length; i++) {
    const u = suave(entre((te - areas[i].em) / PASSAGEM, 0, 1));
    if (u <= 0) break;
    atual = { cx: atual.cx + (es[i].cx - atual.cx) * u, cy: atual.cy + (es[i].cy - atual.cy) * u, h: atual.h + (es[i].h - atual.h) * u };
  }
  return atual;
}

/** As mesmas contas em expressões do ffmpeg, no tempo `tempo` (expressão do segundo do efeito; no motor vem do t do
    filtro corrigido pela velocidade e pelo que a janela pulou). Devolve o filtro que transforma a gravação inteira no
    recorte bw×bh do cartão. */
export function expressoesDaCamera(areas: AreaDaCamera[], aspectoCaixa: number, aspectoMidia: number, tempo: string): { h: string; cx: string; cy: string } {
  const es = areas.map((a) => enquadroDaArea(a, aspectoCaixa, aspectoMidia));
  const passo = (campo: keyof Enquadro) => {
    let ex = `${es[0][campo]}`;
    for (let i = 1; i < es.length; i++) {
      const d = r4(es[i][campo] - es[i - 1][campo]);
      if (!d) continue;
      const u = `clip((${tempo}-${r4(areas[i].em)})/${PASSAGEM},0,1)`;
      ex += `+(${d})*(${u})*(${u})*(${u})*((${u})*((${u})*6-15)+10)`;
    }
    return ex;
  };
  return { h: passo("h"), cx: passo("cx"), cy: passo("cy") };
}
/** Filtro do ffmpeg que transforma a gravação no recorte bw×bh do cartão, com a câmera andando.
    29/11: antes era scale (tamanho variável por quadro) + crop; o crop do ffmpeg guarda o tamanho do 1º quadro e,
    quando a câmera aproximava (a imagem crescia), recortava no lugar errado (a v4 da Cora mostrava a faixa preta e
    cortava o chat). Agora nada muda de tamanho no meio:
    1. crop de tamanho fixo (o maior enquadro da tela, no formato do cartão), andando com a câmera (x/y por quadro);
    2. zoompan: aproxima dentro dele (zoom e posição por quadro) e entrega sempre bw×bh.
    `tempo` é a expressão do segundo do efeito com T no lugar do tempo do filtro (o motor manda "(T/v+atraso)"). */
export function filtroDaCamera(areas: AreaDaCamera[], aspectoCaixa: number, aspectoMidia: number, bw: number, bh: number, tempo: string): string {
  const comT = (v: string) => (tempo.includes("T") ? tempo.replace(/T/g, v) : tempo.replace(/\bt\b/g, v));
  const emCrop = expressoesDaCamera(areas, aspectoCaixa, aspectoMidia, comT("t"));
  const emZoom = expressoesDaCamera(areas, aspectoCaixa, aspectoMidia, comT("it"));
  const hmax = Math.max(...areas.map((a) => enquadroDaArea(a, aspectoCaixa, aspectoMidia).h));
  const A = r4(aspectoCaixa), M = r4(aspectoMidia);
  // 1: janela fixa hmax×(hmax·A) em alturas da gravação, centrada na câmera e presa dentro da gravação
  // (min/max nos limites: com a janela da largura inteira, o arredondamento deixava iw-ow = -2 e o clip do ffmpeg
  //  devolvia NAN, que vira 0: a câmera caía no canto esquerdo)
  const crop = `crop=w='min(iw,trunc(${hmax}*ih*${A}/2)*2)':h='min(ih,trunc(${hmax}*ih/2)*2)':x='clip((${emCrop.cx})*iw-ow/2,0,max(0,iw-ow))':y='clip((${emCrop.cy})*ih-oh/2,0,max(0,ih-oh))'`;
  // 2: dentro da janela (iw×ih do zoompan), a gravação inteira mede IH = ih/hmax de altura e IW = IH·M de largura;
  //    a janela começa em X1/Y1 (a mesma conta do crop) e a câmera mostra rw×rh = iw/zoom × ih/zoom centrado nela
  const IH = `(ih/${hmax})`, IW = `(ih/${hmax}*${M})`;
  const X1 = `clip((${emZoom.cx})*${IW}-iw/2,0,max(0,${IW}-iw))`, Y1 = `clip((${emZoom.cy})*${IH}-ih/2,0,max(0,${IH}-ih))`;
  const zoom = `zoompan=z='max(1,${hmax}/(${emZoom.h}))':x='clip((${emZoom.cx})*${IW}-(${X1})-iw/zoom/2,0,max(0,iw-iw/zoom))':y='clip((${emZoom.cy})*${IH}-(${Y1})-ih/zoom/2,0,max(0,ih-ih/zoom))':d=1:s=${bw}x${bh}:fps=30`;
  return `fps=30,${crop},${zoom}`;
}

/** Trechos da gravação dentro de uma mesma tela (corta as esperas sem reiniciar título, selo e câmera):
    "de dur vel | de dur vel" — segundo da gravação onde começa, quanto dura no vídeo e a velocidade (0,2–6).
    Vazio = um trecho só, do inicio_midia na velocidade da tela. */
export interface TrechoDaGravacao { de: number; dur: number; vel: number }
export function lerTrechos(v: unknown): TrechoDaGravacao[] {
  const lista = Array.isArray(v) ? (v as TrechoDaGravacao[]) : String(v ?? "").split(/\s*\|\s*|\n/).map((parte) => {
    const n = parte.trim().split(/[\s;]+/).map((x) => Number(x.replace(",", ".").replace(/x$/i, "")));
    return { de: n[0], dur: n[1], vel: n[2] };
  });
  return lista.filter((t) => t && Number.isFinite(+t.de) && +t.dur > 0.05)
    .map((t) => ({ de: Math.max(0, +t.de), dur: +t.dur, vel: +t.vel > 0.2 && +t.vel <= 6 ? +t.vel : 1 }));
}

/* ---------- o cartão: onde ele fica no quadro (o mesmo para a camada, o editor e o motor) */
export interface CartaoDoProduto { cx: number; cy: number; w: number; h: number; /** fração da largura do quadro */ raio: number }
/** Formato do cartão: "16:9", "4:3", "1:1", "3:4", "9:16" ou um número (largura/altura); vazio = o da gravação. */
export function aspectoDoCartao(formato: unknown, aspectoMidia: number): number {
  const s = String(formato ?? "").trim();
  const m = s.match(/^(\d+(?:[.,]\d+)?)\s*[:x/]\s*(\d+(?:[.,]\d+)?)$/);
  if (m) return Number(m[1].replace(",", ".")) / Number(m[2].replace(",", "."));
  const n = Number(s.replace(",", "."));
  return n > 0.2 && n < 5 ? n : aspectoMidia > 0 ? aspectoMidia : 16 / 9;
}
/** Formato do cartão de uma tela (29/11): "auto" = o formato da área principal da câmera (a 2ª área quando a 1ª é só o
    contexto, bem maior que ela; senão a 1ª), entre 0,5 e 2,4. Assim a câmera aproxima o quanto a área pede e a área cabe
    inteira, sem a câmera precisar abrir para os lados e pegar texto pela metade. Outro valor: `aspectoDoCartao`. */
export function aspectoDoCartaoDaTela(formato: unknown, areas: unknown, aspectoMidia: number): number {
  if (String(formato ?? "").trim().toLowerCase() !== "auto") return aspectoDoCartao(formato, aspectoMidia);
  const lista = lerAreas(areas);
  // a 1ª é o contexto quando é bem maior que a 2ª (a tela inteira, ou ela sem a faixa preta da captura)
  const tamanho = (a: AreaDaCamera) => (a.x1 - a.x0) * (a.y1 - a.y0);
  const a = lista.length > 1 && tamanho(lista[0]) > tamanho(lista[1]) * 1.3 ? lista[1] : lista[0];
  const k = ((a.x1 - a.x0) * (aspectoMidia > 0 ? aspectoMidia : 16 / 9)) / (a.y1 - a.y0);
  return Math.round(entre(k, 0.5, 2.4) * 1000) / 1000;
}

/** O cartão no quadro (frações): abaixo do título, o maior que couber no formato pedido. `proporcao` = altura/largura
    do vídeo final. */
export function cartaoNoQuadro(aspectoCaixa: number, proporcao: number, opcoes: { comTitulo?: boolean } = {}): CartaoDoProduto {
  const topo = opcoes.comTitulo === false ? 0.08 : 0.17, base = 0.07; // faixa do título em cima, folga embaixo
  const maxW = 0.86, maxH = 1 - topo - base;
  // em frações do quadro: largura w e altura h com w/h (em pixels) = aspectoCaixa → h = w / (aspectoCaixa * proporcao)
  let w = maxW, h = w / (aspectoCaixa * proporcao);
  if (h > maxH) { h = maxH; w = h * aspectoCaixa * proporcao; }
  return { cx: 0.5, cy: r4(topo + maxH / 2), w: r4(w), h: r4(h), raio: 22 / 1920 }; // raio em fração da largura (22 px num 1920)
}
