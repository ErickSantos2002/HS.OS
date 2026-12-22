/** Quem mudou o quê neste agente (#2886). Some enquanto não há mudança. */
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { historicoDoAgente, nomeDoCampo, valorLegivel, type MudancaDoAgente } from "@/lib/ficha-do-agente";

export default function HistoricoDoAgente({ agentId, versao }: { agentId: string; versao: number }) {
  const [mudancas, setMudancas] = useState<MudancaDoAgente[]>([]);

  useEffect(() => {
    let vivo = true;
    historicoDoAgente(agentId)
      .then((m) => { if (vivo) setMudancas(m); })
      .catch(() => { if (vivo) setMudancas([]); });
    return () => { vivo = false; };
  }, [agentId, versao]);

  if (!mudancas.length) return null;

  return (
    <Collapsible className="border-t border-border/30 pt-3">
      <CollapsibleTrigger className="group flex w-full items-center justify-between text-xs text-muted-foreground hover:text-foreground">
        Histórico de mudanças ({mudancas.length})
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-3 space-y-3">
          {mudancas.map((m) => (
            <li key={m.id} className="text-xs">
              <p className="text-muted-foreground">
                {new Date(m.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                {" · "}{m.quem ?? "Pessoa removida"}
                {m.origem === "proposta" && " · proposta do agente"}
              </p>
              <p className="mt-0.5 font-semibold text-foreground">{nomeDoCampo(m.campo)}</p>
              <p className="break-words text-muted-foreground line-through">{valorLegivel(m.campo, m.antes)}</p>
              <p className="break-words text-foreground/90">{valorLegivel(m.campo, m.depois)}</p>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
