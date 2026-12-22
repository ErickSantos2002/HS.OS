/**
 * Custo de IA em reais. O banco guarda dólar (preço em `backend/app/precos.py`);
 * a tela converte pela cotação de Configurações → Servidor.
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const CHAVE_COTACAO = "cotacao_dolar";
export const COTACAO_PADRAO = 5.8;

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** O valor como cotação, ou null. O teto pega "542" digitado sem a vírgula. */
export function lerCotacao(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n >= 1 && n <= 20 ? n : null;
}

export function emReais(usd: number, cotacao: number): string {
  const v = usd * cotacao;
  // Uma resposta custa frações de centavo: "R$ 0,00" diria que foi de graça.
  if (v > 0 && v < 0.01) return `< ${BRL.format(0.01)}`;
  return BRL.format(v);
}

export function useCotacao(): number {
  const { data } = useQuery({
    queryKey: [CHAVE_COTACAO],
    queryFn: async () => (await api<{ value: unknown }>(`/configuracoes/${CHAVE_COTACAO}`)).value ?? null,
    staleTime: 5 * 60_000,
  });
  return lerCotacao(data) ?? COTACAO_PADRAO;
}
