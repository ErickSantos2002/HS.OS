import { toast } from "sonner";
import type { ChannelMessage } from "@/hooks/use-channels";
import { acharCitada, type Citacao } from "@/lib/citacao";
import { irParaMensagem } from "@/lib/ir-para-mensagem";

/**
 * O clique na citação, no celular (canal e thread) — #2749, 07/12/2026.
 * A busca é a mesma do desktop (`acharCitada`: com id, é ele ou nada); a
 * rolagem trava o "colar no fim" pelo `travar`, senão o ResizeObserver da tela
 * devolve a pessoa à mensagem mais recente.
 */
export function irParaCitadaNoCelular(args: {
  caixa: HTMLElement | null;
  mensagens: ChannelMessage[];
  resposta: ChannelMessage;
  citacao: Citacao;
  /** O nome que a citação gravaria para quem escreveu `m` (`autorDaCitacao`). */
  autorDe: (m: ChannelMessage) => string;
  travar?: () => void;
}): void {
  const { caixa, mensagens, resposta, citacao, autorDe } = args;
  const alvo = acharCitada(
    mensagens.map((m) => ({ id: m.id, content: m.content, autor: autorDe(m), anexos: m.attachments })),
    resposta.id,
    citacao,
  );
  const foi = !!alvo && irParaMensagem(caixa, alvo, {
    travar: args.travar ?? (() => {}),
    soltar: () => {},
    classes: ["destaque"],
    destacarDentro: ".cel-bolha",
  });
  if (!foi) toast.info("A mensagem citada não está mais na conversa carregada.");
}
