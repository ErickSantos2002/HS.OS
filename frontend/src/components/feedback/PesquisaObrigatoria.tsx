/**
 * Pesquisa do HS.OS, montada na `CascaDoApp` (desktop e celular). Em aviso,
 * uma faixa com o prazo; vencido, a janela sem fechar cobre o sistema.
 */
import { useState } from "react";
import { prazoLegivel, useEstadoFeedback } from "@/lib/feedback";
import { JanelaFeedback } from "./FormularioFeedback";

export function PesquisaObrigatoria() {
  const estado = useEstadoFeedback();
  const [aberta, setAberta] = useState(false);
  if (estado.hsos === "bloqueado") {
    return (
      <JanelaFeedback
        pesquisa="hsos"
        aviso="O prazo da avaliação passou. Responda para voltar a usar o HS.OS — leva um minuto."
      />
    );
  }
  if (estado.hsos !== "aviso") return null;
  return (
    <>
      <div className="fixed top-3 left-1/2 z-[90] max-w-[92vw] flex -translate-x-1/2 items-center gap-3 rounded-full border border-border bg-card px-4 py-2 text-xs shadow-lg">
        {/* No celular a frase longa virava uma pílula de 4 linhas sobre o título da tela. */}
        <span>
          Avalie o HS.OS até {prazoLegivel(estado.prazo)}
          <span className="hidden sm:inline"> — depois o sistema trava até responder</span>.
        </span>
        <button type="button" onClick={() => setAberta(true)} className="font-medium text-primary">Responder agora</button>
      </div>
      {aberta && <JanelaFeedback pesquisa="hsos" aoFechar={() => setAberta(false)} />}
    </>
  );
}
