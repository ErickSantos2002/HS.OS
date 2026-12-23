/* Plano de render (02/10): traduz o projeto no que o motor executa, pedaço por
   pedaço. Render por pedaços = cada trecho de imagem é cortado sozinho (pouca
   memória, dá para refazer só o trecho corrigido) e o som segue os pedaços da
   fala, mesmo quando uma cena de apoio cobre a imagem.

   Puro: só calcula. Quem roda o FFmpeg é o motor (vps/estudio-video). */
import { linhaDoTempo, estiloDoPedaco, midiaEm, type LinhaDoTempo } from "./linha-do-tempo";
import type { Enquadramento, Projeto } from "./projeto";
import { presetEfetivo, type Preset } from "./presets";
import { TRANSICOES } from "./transicoes";

export type Modo = "previa" | "amostra" | "final";

export interface TrechoDeImagem {
  midia: string; arquivo: string; de: number; duracao: number;
  inicio: number;                       // no vídeo final
  zoom_inicio: number; zoom_fim: number; foco_x: number; foco_y: number;
  origem: { tipo: "pedaco" | "apoio"; id: string };
  imagem: Preset["imagem"];
  entrada?: { tipo: string; xfade: string; duracao: number; expr?: string };  // transição na entrada deste trecho (vinda do trecho anterior)
  velocidade?: number;                  // fala acelerada (05/10): lê duracao × velocidade da mídia a partir de `de`
}
// `duracao` é sempre no vídeo final; com velocidade, o motor lê duracao × velocidade da mídia (atempo mantém a voz)
export interface TrechoDeSom { midia: string; arquivo: string; de: number; duracao: number; inicio: number; volume: number; velocidade?: number }

export interface PlanoDeRender {
  modo: Modo;
  largura: number; altura: number; fps: number;
  de: number; ate: number; duracao: number;  // janela do vídeo final que será gerada
  imagem: TrechoDeImagem[];
  som: TrechoDeSom[];
  preset: Preset;                            // estilo do vídeo inteiro (legenda, áudio)
  linha: LinhaDoTempo;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const MENOR = 1 / 30;  // trechos menores que 1 quadro são descartados

/** Zoom num instante de um enquadramento que vai de zoom a zoom_fim ao longo de `dur`. */
function zoomEm(e: Enquadramento, dur: number, desde: number) {
  const fim = e.zoom_fim ?? e.zoom;
  return e.zoom + (fim - e.zoom) * Math.max(0, Math.min(1, desde / dur));
}

export function planoDeRender(p: Projeto, modo: Modo, janela?: { de: number; ate: number }): PlanoDeRender {
  const linha = linhaDoTempo(p);
  const de = Math.max(0, janela?.de ?? 0);
  const ate = Math.min(linha.duracao, janela?.ate ?? linha.duracao);
  if (ate - de < MENOR) throw Error("A janela pedida não tem duração.");
  const arquivo = new Map(p.midias.map((m) => [m.id, m.arquivo]));
  const escala = modo === "previa" ? 0.5 : 1;
  const largura = Math.round((p.saida.largura * escala) / 2) * 2;
  const altura = Math.round((p.saida.altura * escala) / 2) * 2;

  // 1. imagem: cada pedaço, recortado onde um apoio cobre
  const imagem: TrechoDeImagem[] = [];
  const corta = (t: Omit<TrechoDeImagem, "duracao" | "inicio" | "de" | "zoom_inicio" | "zoom_fim">, deMidia: number, inicio: number, fim: number,
    e: Enquadramento, durTotal: number, desdeOInicio: number) => {
    const a = Math.max(inicio, de), b = Math.min(fim, ate);
    if (b - a < MENOR) return;
    const pulo = a - inicio;
    imagem.push({ ...t, de: r3(deMidia + pulo * (t.velocidade ?? 1)), duracao: r3(b - a), inicio: r3(a - de),
      zoom_inicio: r3(zoomEm(e, durTotal, desdeOInicio + pulo)), zoom_fim: r3(zoomEm(e, durTotal, desdeOInicio + pulo + (b - a))) });
  };
  for (const x of linha.pedacos) {
    const estilo = presetEfetivo(estiloDoPedaco(p, x.id).preset, estiloDoPedaco(p, x.id).propriedades);
    const durPedaco = x.fim - x.inicio;
    const cobrem = linha.apoios.filter((a) => a.inicio < x.fim && a.fim > x.inicio);
    let cursor = x.inicio;
    const doPedaco = (ini: number, fim: number) =>
      corta({ midia: x.midia, arquivo: arquivo.get(x.midia)!, foco_x: x.enquadramento.foco_x, foco_y: x.enquadramento.foco_y,
        origem: { tipo: "pedaco", id: x.id }, imagem: estilo.imagem, ...(x.velocidade ? { velocidade: x.velocidade } : {}) }, midiaEm(x, ini), ini, fim, x.enquadramento, durPedaco, ini - x.inicio);
    for (const a of cobrem) {
      const ini = Math.max(a.inicio, x.inicio), fim = Math.min(a.fim, x.fim);
      if (ini > cursor) doPedaco(cursor, ini);
      const durApoio = a.fim - a.inicio;
      corta({ midia: a.midia, arquivo: arquivo.get(a.midia)!, foco_x: a.enquadramento.foco_x, foco_y: a.enquadramento.foco_y,
        origem: { tipo: "apoio", id: a.id }, imagem: estilo.imagem }, a.de + (ini - a.inicio), ini, fim, a.enquadramento, durApoio, ini - a.inicio);
      cursor = Math.max(cursor, fim);
    }
    if (cursor < x.fim) doPedaco(cursor, x.fim);
  }

  // transições: só no primeiro trecho de um pedaço que começa exatamente no corte (não no começo da janela)
  for (const [i, t] of imagem.entries()) {
    if (i === 0 || t.origem.tipo !== "pedaco") continue;
    const x = linha.pedacos.find((k) => k.id === t.origem.id);
    const tipo = x?.transicao ? TRANSICOES[x.transicao.tipo] : undefined;
    if (!x || !tipo?.xfade || Math.abs(t.inicio + de - x.inicio) > 0.002) continue;
    // a passagem não pode passar da metade de nenhum dos dois trechos
    const d = Math.min(x.transicao!.duracao, imagem[i - 1].duracao, t.duracao);
    if (d >= 0.1) t.entrada = { tipo: tipo.id, xfade: tipo.xfade, duracao: r3(d), ...(tipo.expr ? { expr: tipo.expr } : {}) };
  }

  // 2. som: os pedaços da fala, sempre (o apoio não tem som)
  const som: TrechoDeSom[] = [];
  for (const x of linha.pedacos) {
    const a = Math.max(x.inicio, de), b = Math.min(x.fim, ate);
    if (b - a < MENOR) continue;
    const vol = p.conteudo.pedacos.find((k) => k.id === x.id)?.volume ?? 1;
    som.push({ midia: x.midia, arquivo: arquivo.get(x.midia)!, de: r3(midiaEm(x, a)), duracao: r3(b - a), inicio: r3(a - de), volume: vol, ...(x.velocidade ? { velocidade: x.velocidade } : {}) });
  }

  const geral = estiloDoPedaco(p, linha.pedacos[0]?.id ?? "");
  return { modo, largura, altura, fps: p.saida.fps, de: r3(de), ate: r3(ate), duracao: r3(ate - de), imagem, som,
    preset: presetEfetivo(geral.preset, geral.propriedades), linha };
}
