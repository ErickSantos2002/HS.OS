/**
 * Recado pelo Guardi (spec 2026-12-08): o especialista prepara, quem pediu
 * envia pelo cartão, e o recado chega a cada pessoa pelo próprio Guardi.
 */
import { api } from "@/lib/api";

export type StatusRecado = "pendente" | "enviado" | "cancelado" | "vencido";

export interface Recado {
  id: string;
  agentId: string;
  assunto: string;
  texto: string;
  pedeResposta: boolean;
  status: StatusRecado;
  criadoEm: string | null;
  decididoEm: string | null;
  destinatarios: string[];
  enviados: { nome: string; respondeu: boolean }[];
  pulados: string[];
}

export interface RecadoRecebido {
  id: string;
  assunto: string;
  agentId: string;
  remetente: string;
  pedeResposta: boolean;
  resposta: string | null;
  respondidoEm: string | null;
}

const base = (id: string) => `/recados/${encodeURIComponent(id)}`;
const destino = (id: string) => `/recados/destinos/${encodeURIComponent(id)}`;

export const verRecado = (id: string) => api<Recado>(base(id));
export const enviarRecado = (id: string, pedeResposta: boolean) =>
  api<Recado>(`${base(id)}/enviar`, { method: "POST", body: { pede_resposta: pedeResposta } });
export const cancelarRecado = (id: string) => api<Recado>(`${base(id)}/cancelar`, { method: "POST" });
export const verRecebido = (id: string) => api<RecadoRecebido>(destino(id));
export const responderRecado = (id: string, texto: string) =>
  api<RecadoRecebido>(`${destino(id)}/responder`, { method: "POST", body: { texto } });

export const primeiroNome = (nome: string | null | undefined) => (nome || "").trim().split(/\s+/)[0] || "?";
