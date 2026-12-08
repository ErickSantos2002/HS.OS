/**
 * O que o agente está fazendo agora — PK-21, item 2.4 do cartão 2880.
 *
 * O backend lê o `chat.history` do turno (`GET /conversations/{id}/andamento`)
 * e devolve as ferramentas chamadas. Aqui elas viram itens da faixa
 * (`StreamingActivityIndicator`), no lugar da encenação por cronômetro que
 * dizia "Buscando na web" aos 2,5 s mesmo em agente sem busca.
 */
import { useEffect, useState } from "react";

import { CHAT_ACTIVITY_EVENT, type ActivityItem, type ChatActivityDetail } from "@/components/chat/StreamingActivityIndicator";

export interface AcaoDoAgente {
  id: string;
  rotulo: string;
  ferramenta: string;
  inicio_ms: number | null;
  fim_ms: number | null;
  erro: boolean;
}

function tipo(a: AcaoDoAgente): ActivityItem["type"] {
  if (a.ferramenta === "web_search" || a.ferramenta === "web_fetch") return "search";
  if (a.ferramenta === "read") return "read_file";
  if (a.rotulo.startsWith("perguntando a")) return "calling";
  if (a.ferramenta === "exec") return "executing";
  return "tool_use";
}

export function acaoParaAtividade(a: AcaoDoAgente): ActivityItem {
  const texto = a.rotulo.charAt(0).toUpperCase() + a.rotulo.slice(1);
  return {
    id: `acao-${a.id}`,
    type: tipo(a),
    description: a.erro ? `${texto} (falhou)` : texto,
    status: a.fim_ms ? "done" : "running",
    timestamp: a.inicio_ms ?? Date.now(),
  };
}

/**
 * Ações iguais em sequência viram um item só, com a contagem: o Midas faz
 * cinco consultas seguidas ao DataCore e cinco chips iguais não dizem nada.
 */
export function agruparAtividades(itens: ActivityItem[]): (ActivityItem & { vezes: number })[] {
  const saida: (ActivityItem & { vezes: number })[] = [];
  for (const it of itens) {
    const ultimo = saida.at(-1);
    if (ultimo && ultimo.description === it.description && ultimo.id.startsWith("acao-") && it.id.startsWith("acao-")) {
      ultimo.vezes += 1;
      ultimo.status = it.status === "running" ? "running" : ultimo.status;
      ultimo.timestamp = it.timestamp;
    } else {
      saida.push({ ...it, vezes: 1 });
    }
  }
  return saida;
}

/** A última ação real do agente, para a bolha "pensando" do celular. */
export function useUltimaAcao(agentId: string, trabalhando: boolean): string | null {
  const [ultima, setUltima] = useState<string | null>(null);
  useEffect(() => {
    setUltima(null);
    if (!trabalhando) return;
    const ouvir = (e: Event) => {
      const d = (e as CustomEvent<ChatActivityDetail>).detail;
      if (d.agentId === agentId && d.activity.id.startsWith("acao-")) setUltima(d.activity.description);
    };
    window.addEventListener(CHAT_ACTIVITY_EVENT, ouvir);
    return () => window.removeEventListener(CHAT_ACTIVITY_EVENT, ouvir);
  }, [agentId, trabalhando]);
  return ultima;
}
