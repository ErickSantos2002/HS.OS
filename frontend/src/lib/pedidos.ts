/**
 * Pedido com volta (spec 2026-11-30): o alerta de um agente ao administrador
 * vira pedido, e a resposta volta à conversa de quem pediu.
 */
import { api } from "@/lib/api";

export interface Pedido {
  id: string;
  agentId: string;
  assunto: string;
  status: "aberto" | "respondido" | "resolvido";
  solicitante: { id: string; nome: string | null } | null;
  fechadoPor: string | null;
  fechadoEm: string | null;
  resposta: string | null;
  retomada: string | null;
}

const base = (id: string) => `/pedidos/${encodeURIComponent(id)}`;

export const verPedido = (id: string) => api<Pedido>(base(id));
export const responderPedido = (id: string, texto: string) =>
  api<Pedido>(`${base(id)}/responder`, { method: "POST", body: { texto } });
export const resolverPedido = (id: string) =>
  api<Pedido>(`${base(id)}/resolver`, { method: "POST" });

/** Primeiro nome de quem pediu, para o botão dizer a QUEM a resposta vai. */
export function primeiroNome(nome: string | null | undefined): string {
  return (nome ?? "").trim().split(/\s+/)[0] || "quem pediu";
}
