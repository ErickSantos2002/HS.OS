/**
 * Pedido com volta e fila de pendências do administrador (specs 2026-11-30):
 * o alerta de um agente vira pedido, e a resposta volta à conversa de quem pediu.
 */
import { api } from "@/lib/api";

export type StatusPedido = "aberto" | "em_andamento" | "respondido" | "resolvido";

export interface Pedido {
  id: string;
  agentId: string;
  assunto: string;
  detalhe: string;
  gravidade: "informativo" | "atencao" | "urgente" | string;
  status: StatusPedido;
  criadoEm: string | null;
  solicitante: { id: string; nome: string | null } | null;
  emAndamentoPor: string | null;
  emAndamentoEm: string | null;
  fechadoPor: string | null;
  fechadoEm: string | null;
  resposta: string | null;
  motivo: string | null;
  retomada: string | null;
}

const base = (id: string) => `/pedidos/${encodeURIComponent(id)}`;

export const verPedido = (id: string) => api<Pedido>(base(id));
export const pegarPedido = (id: string) => api<Pedido>(`${base(id)}/andamento`, { method: "POST" });
export const responderPedido = (id: string, texto: string) =>
  api<Pedido>(`${base(id)}/responder`, { method: "POST", body: { texto } });
export const resolverPedido = (id: string, motivo: string) =>
  api<Pedido>(`${base(id)}/resolver`, { method: "POST", body: { motivo } });

export function listarPedidos(status: StatusPedido[], agente: string | null) {
  const q = new URLSearchParams();
  status.forEach((s) => q.append("status", s));
  if (agente) q.set("agente", agente);
  const qs = q.toString();
  return api<{ pedidos: Pedido[]; agentes: string[] }>(`/pedidos${qs ? `?${qs}` : ""}`);
}

export const vivo = (s: StatusPedido | undefined) => s === "aberto" || s === "em_andamento";

export const ROTULO_STATUS: Record<StatusPedido, string> = {
  aberto: "Aberto",
  em_andamento: "Em andamento",
  respondido: "Respondido",
  resolvido: "Resolvido",
};

/** Primeiro nome de quem pediu, para o botão dizer a QUEM a resposta vai. */
export function primeiroNome(nome: string | null | undefined): string {
  return (nome ?? "").trim().split(/\s+/)[0] || "quem pediu";
}
