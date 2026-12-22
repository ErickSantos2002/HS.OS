/** Proposta e histórico da ficha do agente (#2886). Só administrador. */
import { api } from "@/lib/api";

export interface Proposta {
  responsabilidades: string[];
  quando_chamar: string | null;
  quando_nao_chamar: string | null;
}

export interface MudancaDoAgente {
  id: string;
  quando: string;
  origem: "pessoa" | "proposta";
  campo: string;
  antes: unknown;
  depois: unknown;
  quem: string | null;
}

/** O servidor segura cada pergunta por até 20 s: isto dá uns 3 minutos. */
const TENTATIVAS = 9;

/** Pede ao agente e espera. `null` quando ele não devolveu uma proposta. */
export async function pedirProposta(agentId: string, sinal?: AbortSignal): Promise<Proposta | null> {
  const base = `/agents/${encodeURIComponent(agentId)}/ficha/proposta`;
  const { pedido } = await api<{ pedido: string }>(base, { method: "POST" });
  for (let i = 0; i < TENTATIVAS && !sinal?.aborted; i++) {
    const r = await api<{ status: string; proposta?: Proposta }>(`${base}/${pedido}`);
    if (r.status !== "executando") return r.proposta ?? null;
  }
  return null;
}

export const historicoDoAgente = (agentId: string) =>
  api<MudancaDoAgente[]>(`/agents/${encodeURIComponent(agentId)}/ficha/historico`);

const CAMPOS: Record<string, string> = {
  name: "Nome", description: "Descrição", specialty: "Especialidade", department: "Setor", role: "Cargo",
  model: "Modelo", status: "Situação", responsabilidades: "Responsabilidades", quando_chamar: "Quando chamar",
  quando_nao_chamar: "Quando não chamar", access_type: "Quem acessa", allowed_user_ids: "Pessoas com acesso",
  leader_id: "Líder", is_leader: "É líder",
};
const VALORES: Record<string, string> = {
  all: "todos", admins_only: "só administradores", specific_users: "pessoas escolhidas",
  active: "ativo", inactive: "inativo", configuring: "configurando",
};

export const nomeDoCampo = (campo: string) => CAMPOS[campo] ?? campo;

/** O valor em linguagem de gente. Id de pessoa não diz nada: vira contagem. */
export function valorLegivel(campo: string, v: unknown): string {
  if (campo === "allowed_user_ids") {
    const n = Array.isArray(v) ? v.length : 0;
    return n === 0 ? "ninguém" : n === 1 ? "1 pessoa" : `${n} pessoas`;
  }
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "vazio";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (Array.isArray(v)) return v.join("; ");
  return VALORES[String(v)] ?? String(v);
}
