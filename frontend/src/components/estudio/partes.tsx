import type { ReactNode } from "react";
import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Cabecalho({ titulo, legenda, fim }: { titulo: string; legenda?: string; fim?: string }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-base font-semibold">{titulo}</h2>
      {legenda && <span className="hidden text-sm text-muted-foreground md:inline">{legenda}</span>}
      {fim && <span className="ml-auto text-sm text-muted-foreground">{fim}</span>}
    </div>
  );
}

/** Tela sem vídeos para mostrar: vazia, sem resultado ou com o Estúdio fora do ar. */
export function Aviso({ icone = <CloudOff size={34} />, titulo, texto, botao, aoClicar }: { icone?: ReactNode; titulo: string; texto?: string; botao?: ReactNode; aoClicar?: () => void }) {
  return (
    <div role="status" className="flex flex-col items-center gap-2 px-5 py-16 text-center text-muted-foreground">
      {icone}<b className="text-base font-semibold text-foreground">{titulo}</b>
      {texto && <p className="max-w-sm text-sm">{texto}</p>}
      {botao && <Button className="mt-1 gap-1.5" onClick={aoClicar}>{botao}</Button>}
    </div>
  );
}
