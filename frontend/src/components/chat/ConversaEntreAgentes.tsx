/**
 * "Nina → Midas" (#2997): o que um agente perguntou ao outro para responder.
 * Fechado por padrão, para quem quiser conferir de onde veio o número.
 */
import { ArrowRight, ChevronDown } from "lucide-react";
import { MarkdownMessageContent } from "@/components/chat/MessageContent";

interface Props { de?: string; para?: string; pergunta?: string; resposta?: string | null }

export default function ConversaEntreAgentes({ de, para = "outro agente", pergunta, resposta }: Props) {
  return (
    <details className="group mt-2 max-w-full rounded-lg border border-border/60 bg-secondary/30 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        {de ? <>{de} <ArrowRight className="h-3 w-3" aria-label="perguntou a" /> {para}</> : <>Perguntou a {para}</>}
        {!resposta && <span>· sem resposta na hora</span>}
        <ChevronDown className="ml-auto h-3.5 w-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="max-h-96 space-y-2 overflow-y-auto border-t border-border/60 px-3 py-2">
        <div>
          <p className="font-medium text-foreground">Pergunta</p>
          <p className="whitespace-pre-wrap break-words text-muted-foreground">{pergunta}</p>
        </div>
        <div>
          <p className="font-medium text-foreground">Resposta de {para}</p>
          {resposta ? <MarkdownMessageContent text={resposta} className="text-xs" />
            : <p className="text-muted-foreground">{para} não respondeu a tempo nesta consulta.</p>}
        </div>
      </div>
    </details>
  );
}
