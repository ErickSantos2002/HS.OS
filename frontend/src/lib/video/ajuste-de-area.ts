/* Ajuste automático da área da câmera (29/11, vídeo de produto). Nas quatro versões do vídeo do dn.atendimento a Cora
   escolheu as áreas no olho e a borda caía em cima de texto ("Oi! Sou a Carla, da Agência Lu…") ou pegava a faixa preta
   da gravação. Aqui o dn.estudio olha os pixels de um quadro da gravação (em cinza) e:
   - tira da área as faixas pretas de fora da gravação (bordas da captura);
   - empurra cada borda PARA FORA até cair numa faixa vazia (sem traço de texto), nunca para dentro, e até um limite;
   - diz o que não conseguiu (tela cheia demais, sem margem por perto).
   Também mede, no vídeo gerado, se sobrou traço encostando na borda do cartão (aviso da conferência).
   Puro: recebe a imagem (largura, altura, pixels de 0 a 255) e devolve frações; o serviço tira o quadro com o ffmpeg. */

export interface ImagemCinza { w: number; h: number; px: Uint8Array }
export interface Retangulo { x0: number; y0: number; x1: number; y1: number }

/** Diferença entre vizinhos que conta como traço (letra, ícone, linha). Fundo liso e degradê suave não contam. */
const TRACO = 34;
/** Largura da faixa vazia que serve de borda, em pixels da imagem analisada (960 de largura): entre letras há 1–3 px,
    entre palavras 3–6; margem de interface tem 8 ou mais. */
const FAIXA = 7;
const entre = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

function tracoEm(img: ImagemCinza, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= img.w - 1 || y >= img.h - 1) return false;
  const i = y * img.w + x, p = img.px[i];
  return Math.abs(p - img.px[i + 1]) + Math.abs(p - img.px[i + img.w]) > TRACO;
}
/** A coluna x está sem traço entre as linhas y0 e y1? (tolera 1 ponto de ruído: uma linha de texto fina numa área alta
    é pouca coisa em proporção, mas cortada no vídeo é palavra pela metade) */
function colunaVazia(img: ImagemCinza, x: number, y0: number, y1: number): boolean {
  let n = 0; const lim = 1;
  for (let y = y0; y <= y1; y++) if (tracoEm(img, x, y) && ++n > lim) return false;
  return true;
}
function linhaVazia(img: ImagemCinza, y: number, x0: number, x1: number): boolean {
  let n = 0; const lim = 1;
  for (let x = x0; x <= x1; x++) if (tracoEm(img, x, y) && ++n > lim) return false;
  return true;
}

/** Linha divisória (borda de painel, menu lateral, cabeçalho): traço em quase todo o trecho. É uma boa borda. */
function colunaDivisoria(img: ImagemCinza, x: number, y0: number, y1: number): boolean {
  let n = 0; for (let y = y0; y <= y1; y++) if (tracoEm(img, x, y) || tracoEm(img, x - 1, y)) n++;
  return n >= (y1 - y0 + 1) * 0.85;
}
function linhaDivisoria(img: ImagemCinza, y: number, x0: number, x1: number): boolean {
  let n = 0; for (let x = x0; x <= x1; x++) if (tracoEm(img, x, y) || tracoEm(img, x, y - 1)) n++;
  return n >= (x1 - x0 + 1) * 0.85;
}

/** O que é gravação de verdade: sem as faixas quase pretas e lisas das bordas (captura de janela com sobra). */
export function conteudoUtil(img: ImagemCinza): Retangulo {
  const escura = (vals: () => Iterable<number>) => { let n = 0, e = 0; for (const v of vals()) { n++; if (v < 18) e++; } return e / Math.max(1, n) > 0.97; };
  const col = (x: number) => function* () { for (let y = 0; y < img.h; y += 2) yield img.px[y * img.w + x]; };
  const lin = (y: number) => function* () { for (let x = 0; x < img.w; x += 2) yield img.px[y * img.w + x]; };
  let x0 = 0, x1 = img.w - 1, y0 = 0, y1 = img.h - 1;
  while (x0 < x1 && escura(col(x0))) x0++;
  while (x1 > x0 && escura(col(x1))) x1--;
  while (y0 < y1 && escura(lin(y0))) y0++;
  while (y1 > y0 && escura(lin(y1))) y1--;
  return { x0: x0 / img.w, y0: y0 / img.h, x1: (x1 + 1) / img.w, y1: (y1 + 1) / img.h };
}

export interface AjusteDaArea { area: Retangulo; mudou: boolean; avisos: string[] }

/** Empurra as bordas da área para a faixa vazia mais próxima, para fora. `folga` = quanto cada borda pode andar
    (fração da gravação). Nunca encolhe, a não ser para sair da faixa preta. */
export function ajustarArea(img: ImagemCinza, area: Retangulo, folga = 0.25): AjusteDaArea {
  const util = conteudoUtil(img);
  const avisos: string[] = [];
  // em pixels, já dentro da parte útil
  let x0 = Math.round(entre(area.x0, util.x0, util.x1) * img.w), x1 = Math.round(entre(area.x1, util.x0, util.x1) * img.w) - 1;
  let y0 = Math.round(entre(area.y0, util.y0, util.y1) * img.h), y1 = Math.round(entre(area.y1, util.y0, util.y1) * img.h) - 1;
  const ux0 = Math.round(util.x0 * img.w), ux1 = Math.round(util.x1 * img.w) - 1, uy0 = Math.round(util.y0 * img.h), uy1 = Math.round(util.y1 * img.h) - 1;
  const tiraPreto = area.x0 < util.x0 - 0.005 || area.x1 > util.x1 + 0.005 || area.y0 < util.y0 - 0.005 || area.y1 > util.y1 + 0.005;
  // a tela inteira (o contexto do começo) não se ajusta: só sai a faixa preta, se houver
  if (area.x1 - area.x0 > 0.95 && area.y1 - area.y0 > 0.95) {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const nova = tiraPreto ? { x0: r3(Math.max(area.x0, util.x0)), y0: r3(Math.max(area.y0, util.y0)), x1: r3(Math.min(area.x1, util.x1)), y1: r3(Math.min(area.y1, util.y1)) } : area;
    return { area: nova, mudou: tiraPreto, avisos: tiraPreto ? ["a área pegava a faixa preta de fora da gravação; ficou só a parte com imagem"] : [] };
  }
  const maxX = Math.round(folga * img.w), maxY = Math.round(folga * img.h);
  const meia = Math.floor(FAIXA / 2);
  // a borda serve quando ela e a faixa em volta estão vazias (ou ela encosta no fim da parte útil)
  const bordaX = (x: number) => { for (let k = x - meia; k <= x + meia; k++) if (k >= ux0 && k <= ux1 && !colunaVazia(img, k, y0, y1) && !colunaDivisoria(img, k, y0, y1)) return false; return true; };
  const bordaY = (y: number) => { for (let k = y - meia; k <= y + meia; k++) if (k >= uy0 && k <= uy1 && !linhaVazia(img, k, x0, x1) && !linhaDivisoria(img, k, x0, x1)) return false; return true; };
  const andar = (ini: number, passo: -1 | 1, lim: number, ok: (v: number) => boolean, fim: number) => {
    for (let v = ini, n = 0; n <= lim; v += passo, n++) { if (ok(v)) return v; if (v === fim) return v; }
    return null;
  };
  const nomes = { e: "esquerda", d: "direita", c: "de cima", b: "de baixo" };
  const orig = { x0, x1, y0, y1 };
  for (let volta = 0; volta < 2; volta++) {
    // começa um pouco para dentro (meia faixa, ~0,3%): a borda a 2 px de uma margem vazia não precisa abrir a área inteira
    const e = andar(volta ? x0 : Math.min(orig.x0 + meia, x1), -1, maxX + meia, bordaX, ux0), d = andar(volta ? x1 : Math.max(orig.x1 - meia, x0), 1, maxX + meia, bordaX, ux1);
    if (e === null) { if (volta) avisos.push(`a borda ${nomes.e} está em cima de texto e não há margem vazia a até ${Math.round(folga * 100)}%`); } else x0 = e;
    if (d === null) { if (volta) avisos.push(`a borda ${nomes.d} está em cima de texto e não há margem vazia a até ${Math.round(folga * 100)}%`); } else x1 = d;
    const c = andar(volta ? y0 : Math.min(orig.y0 + meia, y1), -1, maxY + meia, bordaY, uy0), b = andar(volta ? y1 : Math.max(orig.y1 - meia, y0), 1, maxY + meia, bordaY, uy1);
    if (c === null) { if (volta) avisos.push(`a borda ${nomes.c} está em cima de texto e não há margem vazia a até ${Math.round(folga * 100)}%`); } else y0 = c;
    if (b === null) { if (volta) avisos.push(`a borda ${nomes.b} está em cima de texto e não há margem vazia a até ${Math.round(folga * 100)}%`); } else y1 = b;
  }
  // o recuo fino para dentro só fica se a borda original estava em cima de traço; senão volta para onde ela pediu
  if (x0 > orig.x0 && colunaVazia(img, orig.x0, y0, y1)) x0 = orig.x0;
  if (x1 < orig.x1 && colunaVazia(img, orig.x1, y0, y1)) x1 = orig.x1;
  if (y0 > orig.y0 && linhaVazia(img, orig.y0, x0, x1)) y0 = orig.y0;
  if (y1 < orig.y1 && linhaVazia(img, orig.y1, x0, x1)) y1 = orig.y1;
  if (tiraPreto) avisos.unshift("a área pegava a faixa preta de fora da gravação; ficou só a parte com imagem");
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const nova = { x0: r3(x0 / img.w), y0: r3(y0 / img.h), x1: r3((x1 + 1) / img.w), y1: r3((y1 + 1) / img.h) };
  // mudou = alguma borda andou para fora (o recuo de até meia faixa para dentro é acerto fino, não conta)
  const mudou = tiraPreto || x0 < orig.x0 - 1 || x1 > orig.x1 + 1 || y0 < orig.y0 - 1 || y1 > orig.y1 + 1;
  if (!mudou) return { area, mudou: false, avisos };
  return { area: nova, mudou, avisos };
}

/** No quadro do vídeo gerado: quais bordas do cartão (retângulo em pixels) têm traço encostando por dentro
    (texto cortado). Olha uma faixa de 2 a 5 px para dentro, fora o cantinho arredondado. */
export function bordasComTexto(img: ImagemCinza, r: Retangulo): ("esquerda" | "direita" | "cima" | "baixo")[] {
  const x0 = Math.round(r.x0), x1 = Math.round(r.x1), y0 = Math.round(r.y0), y1 = Math.round(r.y1);
  const canto = Math.round((x1 - x0) * 0.04);
  const fracao = (pontos: [number, number][]) => { let n = 0; for (const [x, y] of pontos) if (tracoEm(img, x, y)) n++; return n / Math.max(1, pontos.length); };
  const coluna = (x: number) => Array.from({ length: Math.max(0, y1 - y0 - 2 * canto) }, (_, i): [number, number] => [x, y0 + canto + i]);
  const linha = (y: number) => Array.from({ length: Math.max(0, x1 - x0 - 2 * canto) }, (_, i): [number, number] => [x0 + canto + i, y]);
  const faixa = (f: (d: number) => [number, number][]) => Math.max(...[2, 3, 4, 5].map((d) => fracao(f(d))));
  const out: ("esquerda" | "direita" | "cima" | "baixo")[] = [];
  // traço em mais de 4% da borda = letras cortadas (uma linha divisória vertical daria ~100%: também é corte de painel)
  if (faixa((d) => coluna(x0 + d)) > 0.04) out.push("esquerda");
  if (faixa((d) => coluna(x1 - d)) > 0.04) out.push("direita");
  if (faixa((d) => linha(y0 + d)) > 0.04) out.push("cima");
  if (faixa((d) => linha(y1 - d)) > 0.04) out.push("baixo");
  return out;
}
