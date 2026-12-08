/**
 * Pesquisa do Guardi, dentro da área de digitação da conversa com o PRÓPRIO
 * Guardi (o pai precisa ser `relative`). Em aviso, uma linha com o prazo;
 * vencido, uma camada cobre a caixa de mensagem — o servidor também recusa
 * com 423. Lembretes e recados do Guardi continuam chegando.
 */
import { useState } from "react";
import { prazoLegivel, useEstadoFeedback } from "@/lib/feedback";
import { JanelaFeedback } from "./FormularioFeedback";

export function AvaliacaoGuardi({ ehGuardi }: { ehGuardi: boolean }) {
  const estado = useEstadoFeedback();
  const [aberta, setAberta] = useState(false);
  if (!ehGuardi || estado.guardi === "ok") return null;
  const janela = aberta && <JanelaFeedback pesquisa="guardi" aoFechar={() => setAberta(false)} />;
  if (estado.guardi === "bloqueado") {
    return (
      <>
        <div className="absolute inset-0 z-10 flex items-center justify-center gap-3 bg-card/95 px-4 text-sm">
          <span>Avalie o seu Guardi para voltar a conversar com ele.</span>
          <button type="button" onClick={() => setAberta(true)} className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
            Avaliar
          </button>
        </div>
        {janela}
      </>
    );
  }
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Avalie o seu Guardi até {prazoLegivel(estado.prazo)}.</span>
        <button type="button" onClick={() => setAberta(true)} className="font-medium text-primary">Responder agora</button>
      </div>
      {janela}
    </>
  );
}
