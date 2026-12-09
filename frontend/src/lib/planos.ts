/**
 * Plano de envio da Nina (spec 2026-12-09): ela prepara, a pedido do Nicholson,
 * recados pelo Guardi, e-mails da caixa dele e ações em canal — num cartão só.
 * Nada sai sem o "Enviar tudo".
 */
import { api } from "@/lib/api";

export type StatusPlano = "pendente" | "enviado" | "cancelado" | "vencido";
export type TipoItem = "recado" | "email" | "canal_criar" | "canal_escrever";
export type StatusItem = "pendente" | "enviado" | "pulado" | "erro";

export interface Endereco { nome: string | null; email: string; fora_do_cadastro: boolean }
export interface PessoaRef { id: string; nome: string }

export interface ItemPlano {
  id: string;
  ordem: number;
  tipo: TipoItem;
  // Forma por tipo, como o backend resolveu (`app/planos.py`, `resolver`).
  dados: {
    destinatarios?: PessoaRef[];
    pede_resposta?: boolean;
    de?: string | null;
    para?: Endereco[];
    cc?: Endereco[];
    assunto?: string;
    corpo?: string;
    texto?: string;
    nome?: string;
    descricao?: string | null;
    membros?: PessoaRef[];
    primeira_mensagem?: string | null;
    canal?: { id: string; nome: string } | null;
  };
  marcado: boolean;
  status: StatusItem;
  erro: string | null;
}

export interface Plano {
  id: string;
  agentId: string;
  titulo: string;
  status: StatusPlano;
  criadoEm: string | null;
  decididoEm: string | null;
  itens: ItemPlano[];
}

const base = (id: string) => `/planos/${encodeURIComponent(id)}`;

export const verPlano = (id: string) => api<Plano>(base(id));
export const enviarPlano = (id: string, itens: string[]) =>
  api<Plano>(`${base(id)}/enviar`, { method: "POST", body: { itens } });
export const cancelarPlano = (id: string) => api<Plano>(`${base(id)}/cancelar`, { method: "POST" });
