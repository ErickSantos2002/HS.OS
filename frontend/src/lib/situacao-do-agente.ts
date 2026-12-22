/**
 * O que o agente está fazendo, para a tela de Agentes (#2981).
 *
 * ⚠️ `status` sozinho não responde isso: "active" quer dizer que o agente
 * existe no gateway. Quem está atendendo alguém vem em `trabalhandoDesde`.
 */
import type { GatewayAgent } from "@/hooks/use-agents";

export type Situacao = "trabalhando" | "parado" | "fora";

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  trabalhando: "Trabalhando",
  parado: "Parado",
  fora: "Fora do ar",
};

type Base = Pick<GatewayAgent, "status" | "lastActive" | "trabalhandoDesde">;

export function situacaoDe(agente: Base): Situacao {
  if (agente.status === "inactive") return "fora";
  return agente.trabalhandoDesde ? "trabalhando" : "parado";
}

/** "há 3 min", "há 2 dias"; `null` quando não há data. */
export function haQuantoTempo(iso: string | null | undefined, agora = Date.now()): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return null;
  const min = Math.floor((agora - t) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

export function textoDaSituacao(agente: Base, agora = Date.now()): string {
  if (situacaoDe(agente) === "trabalhando") {
    return `Trabalhando ${haQuantoTempo(agente.trabalhandoDesde, agora) ?? "agora"}`;
  }
  const ha = haQuantoTempo(agente.lastActive, agora);
  return ha ? `Última atividade ${ha}` : "Sem atividade registrada";
}

const ORDEM: Record<Situacao, number> = { trabalhando: 0, parado: 1, fora: 2 };

/** Quem trabalha primeiro; os demais, da atividade mais recente à mais antiga. */
export function ordenarPorSituacao<T extends Base>(agentes: T[]): T[] {
  const visto = (a: T) => Date.parse(a.lastActive) || 0;
  return [...agentes].sort((a, b) =>
    ORDEM[situacaoDe(a)] - ORDEM[situacaoDe(b)] || visto(b) - visto(a));
}
