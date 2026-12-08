/** Os botões de uma pergunta do agente (ver `lib/opcoes-do-agente.ts`). */
import { useState } from "react";
import { Check } from "lucide-react";

import { responderOpcao, type OpcoesDoAgente as Opcoes } from "@/lib/opcoes-do-agente";

export function OpcoesDoAgente({ pergunta, opcoes }: Opcoes) {
  // Escolhida fica marcada e as outras se apagam: tocar de novo mandaria a
  // resposta duas vezes. Recarregar a tela libera — a conversa já mostra o que foi dito.
  const [escolhida, setEscolhida] = useState<string | null>(null);
  return (
    <div className="my-2 space-y-2">
      {pergunta && <p className="text-sm text-foreground">{pergunta}</p>}
      <div className="flex flex-wrap gap-2">
        {opcoes.map((o) => (
          <button
            key={o}
            type="button"
            disabled={!!escolhida}
            onClick={() => { setEscolhida(o); responderOpcao(o); }}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
              escolhida === o
                ? "border-primary bg-primary/15 text-primary"
                : escolhida
                  ? "border-border/40 text-muted-foreground opacity-50"
                  : "border-primary/40 text-foreground hover:bg-primary/10"
            }`}
          >
            {escolhida === o && <Check className="h-3.5 w-3.5" />}
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
