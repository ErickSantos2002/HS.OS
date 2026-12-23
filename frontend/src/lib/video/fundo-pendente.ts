/* Fundo que falta tirar (15/10, pedido do Rodrigo: "o botão tirar o fundo está completamente escondido").
   Efeito atrás da pessoa só aparece atrás depois que o fundo do vídeo embaixo dele foi tirado. Esta conta diz,
   por efeito, se ainda falta (ou se está recortando): a prévia e a linha do tempo mostram o aviso, e o painel
   começa o recorte sozinho quando a pessoa liga "Atrás da pessoa". */
import type { LinhaDoTempo } from "./linha-do-tempo";
import type { Projeto } from "./projeto";
import { vaiAtras } from "./efeitos";

export interface RecorteParaConta { estado: string; pct?: number; faltam_trechos?: boolean }
export interface FundoPendente { efeito: string; midia: string; arquivo: string; nome: string; inicio: number; fim: number; recortando: boolean; pct?: number; erro?: string }

const sim = (v: unknown) => v === true || v === "sim";

export function fundosPendentes(projeto: Projeto, linha: LinhaDoTempo, recortes: Record<string, RecorteParaConta & { erro?: string }>): FundoPendente[] {
  const out: FundoPendente[] = [];
  const videos = new Map(projeto.midias.filter((m) => m.tipo === "video").map((m) => [m.id, m]));
  const trechos = [...linha.pedacos, ...linha.apoios];
  for (const e of linha.efeitos) {
    const atras = vaiAtras(e) || (e.receita === "video" && sim(e.parametros?.atras_da_pessoa));
    const semFundo = e.receita === "video" && sim(e.parametros?.sem_fundo);
    const midias = new Set<string>();
    if (atras) for (const t of trechos) if (videos.has(t.midia) && Math.min(e.fim, t.fim) > Math.max(e.inicio, t.inicio)) midias.add(t.midia);
    if (semFundo && typeof e.parametros?.midia === "string" && videos.has(e.parametros.midia)) midias.add(e.parametros.midia);
    for (const id of midias) {
      const m = videos.get(id)!;
      const r = recortes[m.arquivo];
      if (r?.estado === "pronto" && !r.faltam_trechos) continue;
      out.push({ efeito: e.id, midia: id, arquivo: m.arquivo, nome: m.nome ?? m.arquivo, inicio: e.inicio, fim: e.fim,
        recortando: r?.estado === "rodando" || r?.estado === "na_fila", pct: r?.pct, erro: r?.estado === "erro" ? r.erro : undefined });
    }
  }
  return out;
}
