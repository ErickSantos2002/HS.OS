/**
 * Página publicada em blocos (PK-25, #2816): o servidor guarda
 * `{"hsos_pagina":1,"blocos":[...]}` no lugar do HTML (`app/pagina_em_blocos.py`).
 */
import { normalizarBloco, tipoDeBloco, type BlocoNormalizado } from "@/lib/blocos";
import { normalizarGrafico, type GraficoNormalizado } from "@/lib/graficos";

export type BlocoDaPagina =
  | { classe: "texto"; titulo?: string; texto: string }
  | { classe: "tabela"; titulo?: string; colunas: string[]; linhas: unknown[][] }
  | { classe: "bloco"; bloco: BlocoNormalizado }
  | { classe: "grafico"; grafico: GraficoNormalizado }
  | { classe: "ilegivel"; tipo: string };

/** `null` quando o conteúdo é HTML, que segue no iframe. */
export function lerPaginaEmBlocos(conteudo: string): BlocoDaPagina[] | null {
  if (!conteudo.startsWith('{"hsos_pagina"')) return null;
  let blocos: unknown;
  try { blocos = JSON.parse(conteudo).blocos; } catch { return null; }
  return Array.isArray(blocos) ? blocos.map(ler) : null;
}

function ler(b: Record<string, unknown>): BlocoDaPagina {
  const tipo = String(b?.tipo ?? "");
  const titulo = typeof b?.titulo === "string" ? b.titulo : undefined;
  if (tipo === "texto") return { classe: "texto", titulo, texto: String(b.texto ?? "") };
  if (tipo === "tabela" && Array.isArray(b.colunas) && Array.isArray(b.linhas)) {
    return { classe: "tabela", titulo, colunas: b.colunas.map(String), linhas: b.linhas.filter(Array.isArray) };
  }
  const bruto = JSON.stringify(b);
  if (tipoDeBloco(tipo)) {
    const bloco = normalizarBloco(bruto);
    if (bloco) return { classe: "bloco", bloco };
  } else {
    const grafico = normalizarGrafico(bruto);
    if (grafico) return { classe: "grafico", grafico };
  }
  return { classe: "ilegivel", tipo };
}

/** Célula: número sai em pt-BR; texto numérico ("R$ 1.200,00") só alinha. */
export function celula(v: unknown): { texto: string; numerica: boolean } {
  if (typeof v === "number") return { texto: v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }), numerica: true };
  const texto = v === null || v === undefined ? "" : String(v);
  return { texto, numerica: /\d/.test(texto) && /^[-+\sR$%\d.,]+$/.test(texto) };
}
