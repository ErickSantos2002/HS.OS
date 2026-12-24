/**
 * As ações de uma mensagem — fonte ÚNICA para a seta do desktop
 * (`MenuDaMensagem`) e para a folha de "segurar" do celular.
 *
 * Saíram de dentro do `ChatPage` e do `MessageBubble` (03/11/2026, app do
 * celular) para não existir uma segunda lista: quem pode editar ou apagar,
 * "Apagar para mim" em qualquer mensagem, nada em mensagem otimista ou
 * apagada. Mudou uma regra, muda aqui, e os dois lados acompanham.
 *
 * ⚠️ "Marcar como não lida" SAIU daqui em 18/11/2026: virou ação da CONVERSA,
 * na lista (`lib/conversas-marcadas-store.ts`). A versão por mensagem criava uma
 * notificação, e o re-sweep de 2 s da conversa aberta a apagava na hora.
 */
import { semContextoDoEstudio } from "@/lib/estudio-no-chat";
import { Copy, EyeOff, Forward, Info, Pencil, Reply, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { AcaoDaMensagem } from "@/components/chat/MenuDaMensagem";
import { copyToClipboard } from "@/lib/clipboard";
import { abrirEncaminhar } from "@/lib/encaminhar";
import type { ChatMessage } from "@/lib/mock-data";
import type { ChannelMessage } from "@/hooks/use-channels";

function copiar(texto: string) {
  void copyToClipboard(texto).then((ok) => (ok ? toast.success("Mensagem copiada") : toast.error("Não consegui copiar")));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Uma linha da mensagem para o topo do seletor de encaminhar. */
function previa(texto: string | null | undefined): string {
  const t = semContextoDoEstudio(texto ?? "").replace(/\s+/g, " ").trim();
  return t.length > 120 ? `${t.slice(0, 120)}…` : t || "📎 Anexo";
}

/** Conversa com agente. O segundo argumento (agente) ficou sem uso quando o
 *  "Marcar como não lida" saiu; mantido para não mexer nos chamadores. */
export function acoesDaMensagemDoAgente(msg: ChatMessage, _effectiveAgentId?: string): AcaoDaMensagem[] {
  if (msg.id.startsWith("optimistic-") || msg.isError) return [];
  return [
    ...(msg.content ? [{ rotulo: "Copiar", icone: Copy, aoEscolher: () => copiar(semContextoDoEstudio(msg.content)) }] : []),
    // Só a que já tem linha no banco: o servidor lê a origem pelo id
    // (spec 2026-11-27). Bolha local sem uuid não teria o que ler.
    ...(UUID.test(msg.id) && (msg.content || msg.media?.length) ? [{
      rotulo: "Encaminhar", icone: Forward,
      aoEscolher: () => abrirEncaminhar({ tipo: "agente", id: msg.id, previa: previa(msg.content) }),
    }] : []),
  ];
}

export interface ContextoDaMensagemDoCanal {
  souAutor: boolean;
  /** Responder citando — substituiu o "Responder em thread" em 10/11/2026. */
  aoResponder?: () => void;
  aoEditar: () => void;
  aoApagar: () => void;
  aoDados?: () => void;
  /** "Apagar para mim": some só para quem está vendo (30/10/2026). */
  aoApagarParaMim?: () => void;
  /** Depois de responder, dados, editar, apagar e apagar-para-mim — o desktop
   *  usa para fechar o menu de toque antigo. */
  depois?: () => void;
}

/** Canal, DM e thread. */
export function acoesDaMensagemDoCanal(
  msg: Pick<ChannelMessage, "id" | "content" | "deleted_at">,
  ctx: ContextoDaMensagemDoCanal,
): AcaoDaMensagem[] {
  if (msg.id.startsWith("optimistic-") || msg.deleted_at) return [];
  const e = (fn: () => void) => () => { fn(); ctx.depois?.(); };
  return [
    // Sem `aoResponder` (canal em que a pessoa não escreve), sem a opção.
    ...(ctx.aoResponder ? [{ rotulo: "Responder", icone: Reply, aoEscolher: e(ctx.aoResponder) }] : []),
    ...(msg.content ? [{ rotulo: "Copiar", icone: Copy, aoEscolher: () => copiar(msg.content) }] : []),
    { rotulo: "Encaminhar", icone: Forward, aoEscolher: e(() => abrirEncaminhar({ tipo: "canal", id: msg.id, previa: previa(msg.content) })) },
    ...(ctx.souAutor ? [
      ...(ctx.aoDados ? [{ rotulo: "Dados da mensagem", icone: Info, aoEscolher: e(ctx.aoDados) }] : []),
      { rotulo: "Editar", icone: Pencil, aoEscolher: e(ctx.aoEditar) },
      { rotulo: "Apagar", icone: Trash2, perigo: true, aoEscolher: e(ctx.aoApagar) },
    ] : []),
    // Em qualquer mensagem, inclusive a minha — como no WhatsApp. O autor não
    // fica sabendo; o "Apagar" de cima é que some para todos.
    ...(ctx.aoApagarParaMim ? [{ rotulo: "Apagar para mim", icone: EyeOff, aoEscolher: e(ctx.aoApagarParaMim) }] : []),
  ];
}

/** Resposta dentro de uma thread: o autor edita e apaga. Era o array do
 *  `ThreadMessageCard`; o celular soma o "Copiar" (`acoesDoToque`). */
export function acoesDaRespostaNaThread(
  ctx: {
    souAutor: boolean; aoEditar?: () => void; aoApagar?: () => void;
    /** A resposta em si — com ela, "Encaminhar" (revisão de 27/11/2026). */
    mensagem?: Pick<ChannelMessage, "id" | "content">;
  },
): AcaoDaMensagem[] {
  const m = ctx.mensagem;
  if (m?.id.startsWith("optimistic-")) return [];
  return [
    ...(m ? [{ rotulo: "Encaminhar", icone: Forward, aoEscolher: () => abrirEncaminhar({ tipo: "canal", id: m.id, previa: previa(m.content) }) }] : []),
    ...(ctx.souAutor && ctx.aoEditar ? [{ rotulo: "Editar", icone: Pencil, aoEscolher: ctx.aoEditar }] : []),
    ...(ctx.souAutor && ctx.aoApagar ? [{ rotulo: "Apagar", icone: Trash2, perigo: true, aoEscolher: ctx.aoApagar }] : []),
  ];
}
