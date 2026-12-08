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

/**
 * As cinco afirmações de cada pesquisa, de 1 (discordo totalmente) a 5
 * (concordo totalmente). ⚠️ A ORDEM é o contrato com o banco: `feedbacks.notas`
 * guarda só os números, na posição de cada frase. Trocar a ordem ou o sentido
 * de uma frase no meio da rodada mistura respostas — mude só entre rodadas.
 */
export const PERGUNTAS: Record<Pesquisa, string[]> = {
  hsos: [
    "É fácil encontrar o que eu preciso.",
    "As respostas dos agentes vêm certas (números, informações).",
    "O sistema responde rápido o suficiente.",
    "Funciona sem travar nem dar erro.",
    "Me economiza tempo no trabalho.",
  ],
  guardi: [
    "Entende o que eu peço.",
    "Os lembretes e avisos chegam na hora certa.",
    "O que ele traz dos sistemas (TaskHS, agenda etc.) está correto.",
    "Responde rápido.",
    "Me economiza tempo no trabalho.",
  ],
};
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
  return async (pesquisa: Pesquisa, notas: number[], comentario: string) => {
    try {
      const novo = await api<EstadoFeedback>("/feedback", { method: "POST", body: { pesquisa, notas, comentario } });
      qc.setQueryData(CHAVE, novo);
    } catch (e) {
      // 409 ("já respondeu" em outro aparelho, ou rodada fechada): o estado em
      // cache está velho, e a janela do bloqueio não tem fechar. Relê.
      void qc.invalidateQueries({ queryKey: CHAVE });
      throw e;
    }
  };
}

/**
 * "sexta-feira, 11/12, às 8h". A hora é obrigatória: o bloqueio entra de
 * MANHÃ, e "até sexta-feira" sozinho fazia parecer que valia o dia inteiro.
 */
export function prazoLegivel(prazo: string | null): string {
  if (!prazo) return "";
  const d = new Date(prazo);
  const dia = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
  const h = d.getHours();
  const m = d.getMinutes();
  return `${dia}, às ${h}h${m ? String(m).padStart(2, "0") : ""}`;
}
