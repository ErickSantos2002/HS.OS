// Tipos compartilhados de agente, mensagem e mídia. Os dados de exemplo (com
// e-mails @dnia.ai da instância original) saíram no rebrand de 09/12/2026.

export interface Agent {
  id: string;
  name: string;
  status: "online" | "offline" | "processing";
  model: string;
  channels: string[];
  systemPrompt: string;
  tokensUsed: number;
  sessions: number;
  lastActive: string;
}

export interface MediaAttachment {
  /** `email_aprovacao`: cartão do e-mail que o bot pessoal preparou (`id` = pendente). */
  /** `lembrete`: recado do Guardi na hora de um lembrete (`id` = lembrete, `name` = título). */
  /** `varredura_pedida`: linha "a Nina pediu um resumo" (16/11/2026). */
  /** `pedido_agente`: cartão do pedido com volta (`id` = pedido, spec 2026-11-30). */
  type: "image" | "audio" | "file" | "email_aprovacao" | "acao_aprovacao" | "lembrete"
    | "varredura_pedida" | "pedido_agente" | "recado_aprovacao" | "recado" | "plano_envio"
    | "conversa_agentes";
  mimeType: string;
  base64: string; // data URI or public URL for files
  name?: string;
  size?: number; // bytes
  url?: string; // public URL from storage
  id?: string; // anexo privado (bucket anexos) — URL resolvida por id
  extractedText?: string; // extracted text content for documents
  /** `acao_aprovacao` em par (26/11/2026): rótulo do botão desta ação e a alternativa. */
  rotulo?: string;
  par?: { id: string; rotulo?: string };
  /** `conversa_agentes` (#2997): o que o agente perguntou a outro para responder. */
  para?: string;
  pergunta?: string;
  resposta?: string | null;
  /** `acao_aprovacao` em lote (PK-51): posto por `agruparAcoes`, nunca vem do servidor. */
  lote?: string[];
}

export interface ChatMessage {
  id: string;
  agentId: string;
  role: "user" | "agent";
  content: string;
  timestamp: string;
  channel: string;
  media?: MediaAttachment[];
  isError?: boolean;
  /** Visto da pergunta vindo do servidor (spec 2026-10-14). */
  recibo?: "enviada" | "entregue" | "lida" | "falhou";
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: "admin" | "operator";
  assignedAgents: string[];
}

export interface AgentFile {
  id: string;
  agentId: string;
  name: string;
  size: number;
  uploadedAt: string;
}
