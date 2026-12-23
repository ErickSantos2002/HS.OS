/* Olhar a edição (18/11): fotos do vídeo EDITADO (imagem, cor, legenda, efeitos e cenas) em alguns segundos
   escolhidos, sem gerar vídeo. Antes, para conferir um ajuste, o agente gerava amostra ou final e esperava de 1 a
   3 minutos: em 278 turnos de vídeo, 11 de 25 horas foram espera de render. Aqui fica a parte que se confere sem
   máquina: que segundos fotografar e o que está na tela em cada um. O serviço (servico.mjs, acao olhar) tira as fotos. */
import type { LinhaDoTempo } from "./linha-do-tempo";
import type { BlocoDeLegenda } from "./legenda";
import { RECEITAS, escondeLegenda } from "./efeitos";
import { nomeDoEfeito } from "./roteiro-visual";

export const MAX_DE_FOTOS = 12;
/** O último instante que dá para fotografar: a foto precisa de 2 quadros de vídeo depois dela. */
const FOLGA_NO_FIM = 0.1;

export interface PedidoDeOlhar {
  /** segundos do vídeo final, escolhidos à mão */
  tempos?: number[];
  /** id de um efeito ou cena: fotos ao longo dele (entrada, meio, saída) */
  efeito?: string;
  /** trecho do vídeo final, com as fotos espalhadas por igual */
  de?: number;
  ate?: number;
  /** quantas fotos (1 a 12) */
  quadros?: number;
}
export interface MomentoParaOlhar { t: number; rotulo: string }

const r2 = (x: number) => Math.round(x * 100) / 100;
const rotuloDe = (t: number) => `${t.toFixed(1)}s`;

/** Os segundos a fotografar, em ordem, sem repetir e dentro do vídeo. Sem pedido nenhum: um por efeito (depois da
 *  entrada, quando o texto já está legível) mais o começo do vídeo; sem efeitos, seis espalhados. */
export function momentosParaOlhar(linha: LinhaDoTempo, pedido: PedidoDeOlhar = {}): MomentoParaOlhar[] {
  const fim = Math.max(0, linha.duracao - FOLGA_NO_FIM);
  if (!(linha.duracao > FOLGA_NO_FIM)) throw Error("o projeto ainda não tem nada na linha do tempo");
  const n = (padrao: number) => Math.max(1, Math.min(MAX_DE_FOTOS, Math.round(Number(pedido.quadros) || padrao)));
  const espalhar = (a: number, b: number, quantos: number) => Array.from({ length: quantos }, (_, i) => a + ((b - a) * (i + 0.5)) / quantos);
  let ts: number[];
  const pedidos = (pedido.tempos ?? []).map(Number).filter((t) => Number.isFinite(t) && t >= 0);
  if (pedidos.length) {
    if (pedidos.length > MAX_DE_FOTOS) throw Error(`no máximo ${MAX_DE_FOTOS} fotos por pedido (vieram ${pedidos.length})`);
    ts = pedidos;
  } else if (pedido.efeito) {
    const e = linha.efeitos.find((x) => x.id === pedido.efeito);
    if (!e) throw Error(`efeito ${pedido.efeito} não existe neste projeto (os ids vêm em ler)`);
    const dur = e.fim - e.inicio, borda = Math.min(0.15, dur / 6);
    const quantos = n(dur <= 2 ? 3 : dur <= 6 ? 4 : 6);
    // da entrada à saída, com as pontas: é nelas que a cena costuma estar meio montada
    ts = quantos === 1 ? [e.inicio + dur * 0.6] : Array.from({ length: quantos }, (_, i) => e.inicio + borda + ((dur - 2 * borda) * i) / (quantos - 1));
  } else if (Number(pedido.ate) > Number(pedido.de ?? 0)) {
    ts = espalhar(Math.max(0, Number(pedido.de) || 0), Math.min(linha.duracao, Number(pedido.ate)), n(6));
  } else {
    const efs = linha.efeitos.filter((e) => !RECEITAS[e.receita]?.inteira && e.receita !== "progresso").sort((a, b) => a.inicio - b.inicio);
    // depois da entrada (até 1,2 s), antes da saída
    const doEfeito = efs.map((e) => e.inicio + Math.min((e.fim - e.inicio) * 0.6, 1.2));
    const quantos = n(MAX_DE_FOTOS);
    if (!doEfeito.length) ts = espalhar(0, linha.duracao, Math.min(quantos, 6));
    else {
      // o começo do vídeo (o gancho) entra sempre; efeitos demais: ficam os espalhados por igual na lista
      const comeco = Math.min(0.5, fim), temComeco = doEfeito.some((t) => Math.abs(t - comeco) < 1);
      const cabe = Math.max(1, quantos - (temComeco ? 0 : 1));
      const escolhidos = doEfeito.length <= cabe ? doEfeito : Array.from({ length: cabe }, (_, i) => doEfeito[Math.round((i * (doEfeito.length - 1)) / Math.max(1, cabe - 1))]);
      ts = temComeco ? escolhidos : [comeco, ...escolhidos];
    }
  }
  const unicos = [...new Set(ts.map((t) => r2(Math.max(0, Math.min(fim, t)))))].sort((a, b) => a - b);
  return unicos.slice(0, MAX_DE_FOTOS).map((t) => ({ t, rotulo: rotuloDe(t) }));
}

export interface NaTela {
  segundo: number;
  /** efeitos e cenas na tela neste segundo (id e nome), de baixo para cima */
  efeitos: { id: string; nome: string }[];
  /** o bloco de legenda deste segundo; null = sem fala; "(escondida)" = um efeito de tela cheia esconde a legenda */
  legenda: string | null;
  /** o trecho de fala (pedaço) e, se houver, a cena de apoio por cima */
  pedaco?: string;
  apoio?: string;
}

/** O que está na tela num segundo do vídeo final, em palavras: serve para o agente ligar a foto ao item que ele
 *  precisa ajustar (o id do efeito) sem outra chamada. */
export function naTelaEm(linha: LinhaDoTempo, blocos: BlocoDeLegenda[], t: number): NaTela {
  const efs = linha.efeitos.filter((e) => t >= e.inicio && t < e.fim && !RECEITAS[e.receita]?.inteira)
    .sort((a, b) => (a.camada ?? 0) - (b.camada ?? 0));
  const bloco = blocos.find((b) => t >= b.inicio && t < b.fim);
  const texto = bloco ? bloco.palavras.map((w) => w.texto).filter(Boolean).join(" ") : null;
  const pedaco = linha.pedacos.find((x) => t >= x.inicio && t < x.fim)?.id;
  const apoio = linha.apoios.find((x) => t >= x.inicio && t < x.fim)?.id;
  return {
    segundo: t,
    efeitos: efs.map((e) => ({ id: e.id, nome: nomeDoEfeito(e) })),
    legenda: texto && escondeLegenda(linha.efeitos, t) ? "(escondida)" : texto,
    ...(pedaco ? { pedaco } : {}), ...(apoio ? { apoio } : {}),
  };
}

/** Largura de cada foto na folha: uma só sai grande (dá para ler texto pequeno); muitas saem pequenas, para a folha
 *  não pesar na conversa do agente (lição de 08/10: a folha vai inteira para o contexto). */
export function larguraDaFoto(quantas: number, deitado = false): number {
  const base = quantas <= 1 ? 540 : quantas <= 3 ? 360 : quantas <= 6 ? 270 : 230;
  return deitado ? Math.round((base * 1.6) / 2) * 2 : base;
}
