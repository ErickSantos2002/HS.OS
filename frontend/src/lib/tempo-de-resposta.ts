/**
 * "em 36 s" ao lado da hora da resposta do agente — item 2.5 do cartão 2880
 * (parte de tela do PK-22, cartão 2811).
 *
 * Medido entre a pergunta e a primeira bolha da resposta, com os horários que
 * já estão gravados — sem coluna nova. Só quando a bolha anterior é da pessoa:
 * resposta em várias bolhas mostra o tempo só na primeira, e mensagem do agente
 * que não responde a nada (briefing, lembrete) não ganha número inventado.
 */
import type { ChatMessage } from "@/lib/mock-data";

const TETO_MS = 60 * 60_000;

export function formatarDuracao(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `em ${Math.max(1, s)} s`;
  const min = Math.floor(s / 60);
  const resto = s % 60;
  return min < 10 && resto ? `em ${min} min ${resto} s` : `em ${min} min`;
}

export function tempoDeResposta(mensagens: ChatMessage[], i: number): string | null {
  const m = mensagens[i];
  const ant = mensagens[i - 1];
  if (!m || m.role !== "agent" || m.isError || !ant || ant.role !== "user") return null;
  const ms = new Date(m.timestamp).getTime() - new Date(ant.timestamp).getTime();
  if (!Number.isFinite(ms) || ms <= 0 || ms > TETO_MS) return null;
  return formatarDuracao(ms);
}
