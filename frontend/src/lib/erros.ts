/**
 * Aba Erros do Analytics (item 4.7 do cartão 2880, 09/12/2026).
 *
 * Lê `GET /analytics/erros` — o que terminou em erro para alguém no período,
 * gravado em `erros_de_pedido` pelo backend (ver `backend/app/erros_de_pedido.py`).
 * Aqui fica a parte sem React: tipos, nomes dos recursos, filtro e taxa —
 * testável sem montar a tela.
 */
import { api } from "@/lib/api";

export type GrupoDeErro = {
  motivo: string;
  rotulo: string;
  agente: string | null;
  nome: string | null;
  recurso: string;
  vezes: number;
  pessoas: number;
  ultima: string;
};

export type ErroDaLista = {
  id: string;
  quando: string;
  agente: string | null;
  nome: string | null;
  recurso: string;
  motivo: string;
  rotulo: string;
  detalhe: string | null;
  referencia: string | null;
  pessoa: string | null;
};

export type RelatorioDeErros = {
  resumo: { erros: number; pedidos: number; pessoas: number };
  anterior: { erros: number; pedidos: number };
  grupos: GrupoDeErro[];
  lista: ErroDaLista[];
};

export type FiltrosDeErro = { agente?: string | null; recurso?: string | null };

export const RECURSOS: { chave: string; nome: string }[] = [
  { chave: "chat", nome: "Conversa" },
  { chave: "canal", nome: "Canal" },
  { chave: "varredura", nome: "Varredura" },
  { chave: "briefing", nome: "Briefing" },
  { chave: "acao", nome: "Ação aprovada" },
  { chave: "servidor", nome: "Servidor" },
];

export function nomeDoRecurso(chave: string): string {
  return RECURSOS.find((r) => r.chave === chave)?.nome ?? chave;
}

export function buscarErros(desde: string, ate: string): Promise<RelatorioDeErros> {
  return api<RelatorioDeErros>(
    `/analytics/erros?desde=${encodeURIComponent(desde)}&ate=${encodeURIComponent(ate)}`,
  );
}

/** Erros por mensagem a agente, em %. `null` sem pedidos (não dá para dividir). */
export function taxaDeErro(erros: number, pedidos: number): number | null {
  return pedidos > 0 ? (100 * erros) / pedidos : null;
}

export function taxaCurta(taxa: number | null): string {
  if (taxa == null) return "—";
  return `${taxa.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

export function filtrarErros(r: RelatorioDeErros, f: FiltrosDeErro) {
  const passa = (x: { agente: string | null; recurso: string }) =>
    (!f.agente || x.agente === f.agente) && (!f.recurso || x.recurso === f.recurso);
  return { grupos: r.grupos.filter(passa), lista: r.lista.filter(passa) };
}

/** Agentes que aparecem nos erros, com quantas vezes — para o filtro. */
export function agentesComErro(r: RelatorioDeErros): { id: string; nome: string; vezes: number }[] {
  const conta = new Map<string, { id: string; nome: string; vezes: number }>();
  for (const g of r.grupos) {
    if (!g.agente) continue;
    const atual = conta.get(g.agente) ?? { id: g.agente, nome: g.nome ?? g.agente, vezes: 0 };
    atual.vezes += g.vezes;
    conta.set(g.agente, atual);
  }
  return [...conta.values()].sort((a, b) => b.vezes - a.vezes);
}

/** "09/12 14:05" — o ano só quando não é o corrente. */
export function quandoCurto(iso: string, agora = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  const ano = d.getFullYear() !== agora.getFullYear() ? `/${d.getFullYear()}` : "";
  return `${dd}/${mm}${ano} ${hh}:${mi}`;
}
