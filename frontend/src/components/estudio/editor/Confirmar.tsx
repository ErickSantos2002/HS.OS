/* Janela de confirmação do editor (16/10, revisão de UI/UX bloco 3): no lugar do window.confirm do navegador,
   que tinha cara de outro sistema e não seguia o tema escuro. `confirmar({...})` devolve uma promessa (sim/não);
   a <JanelaDeConfirmar /> fica montada uma vez no editor (e na lista de vídeos). Sem a janela montada, cai no
   window.confirm de antes, para nunca apagar nada sem perguntar. */
import { ESCURO } from "./escuro";
import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface PedidoDeConfirmacao { titulo: string; texto?: string; acao?: string; perigo?: boolean }
type Pendente = PedidoDeConfirmacao & { responder: (sim: boolean) => void };

let abrir: ((p: Pendente) => void) | null = null;

export function confirmar(pedido: PedidoDeConfirmacao): Promise<boolean> {
  if (!abrir) return Promise.resolve(window.confirm([pedido.titulo, pedido.texto].filter(Boolean).join("\n\n")));
  return new Promise((responder) => abrir!({ ...pedido, responder }));
}

export function JanelaDeConfirmar() {
  const [pedido, setPedido] = useState<Pendente | null>(null);
  useEffect(() => {
    abrir = (p) => setPedido((atual) => { atual?.responder(false); return p; });
    return () => { abrir = null; };
  }, []);
  const fechar = (sim: boolean) => { pedido?.responder(sim); setPedido(null); };
  return (
    <AlertDialog open={!!pedido} onOpenChange={(v) => { if (!v) fechar(false); }}>
      <AlertDialogContent className={ESCURO}>
        <AlertDialogHeader>
          <AlertDialogTitle>{pedido?.titulo}</AlertDialogTitle>
          {pedido?.texto && <AlertDialogDescription>{pedido.texto}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => fechar(false)}>Cancelar</AlertDialogCancel>
          <AlertDialogAction className={pedido?.perigo ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
            onClick={(e) => { e.preventDefault(); fechar(true); }}>
            {pedido?.acao ?? "Confirmar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
