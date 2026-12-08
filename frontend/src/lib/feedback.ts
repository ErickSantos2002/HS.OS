/**
 * Feedback obrigatório (spec 2026-12-08-feedback-obrigatorio). Quem decide o
 * estado (ok | aviso | bloqueado) é o servidor; a tela só desenha.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type Pesquisa = "hsos" | "guardi";
export type Situacao = "ok" | "aviso" | "bloqueado";
export interface EstadoFeedback { hsos: Situacao; guardi: Situacao; prazo: string | null }

export const MIN_COMENTARIO = 20;
const CHAVE = ["feedback-estado"];

export function comentarioValido(c: string): boolean {
  return c.trim().length >= MIN_COMENTARIO;
}

export function useEstadoFeedback() {
  const { data } = useQuery({
    queryKey: CHAVE,
    queryFn: () => api<EstadoFeedback>("/feedback/estado"),
    staleTime: 5 * 60_000,
    refetchInterval: 30 * 60_000,
  });
  return data ?? { hsos: "ok", guardi: "ok", prazo: null };
}

export function useResponderFeedback() {
  const qc = useQueryClient();
  return async (pesquisa: Pesquisa, nota: number, comentario: string) => {
    try {
      const novo = await api<EstadoFeedback>("/feedback", { method: "POST", body: { pesquisa, nota, comentario } });
      qc.setQueryData(CHAVE, novo);
    } catch (e) {
      // 409 ("já respondeu" em outro aparelho, ou rodada fechada): o estado em
      // cache está velho, e a janela do bloqueio não tem fechar. Relê.
      void qc.invalidateQueries({ queryKey: CHAVE });
      throw e;
    }
  };
}

export function prazoLegivel(prazo: string | null): string {
  if (!prazo) return "";
  return new Date(prazo).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
}
