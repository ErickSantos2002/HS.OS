import { Clapperboard } from "lucide-react";
import { rotuloDoContexto } from "@/lib/estudio-no-chat";

/** De onde no editor de vídeo a mensagem saiu. */
export function EtiquetaDoEstudio({ contexto }: { contexto: string }) {
  return (
    <span title={contexto} className="mb-1 flex max-w-full items-center gap-1 text-xs text-muted-foreground">
      <Clapperboard size={12} className="shrink-0" aria-hidden /><span className="truncate">{rotuloDoContexto(contexto)}</span>
    </span>
  );
}
