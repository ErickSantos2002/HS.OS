import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLixeiraDaWiki, useRestaurarDocumento } from "@/hooks/use-wiki-documents";

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/** Documentos excluídos da base nos últimos 30 dias (PK-39, #2888). */
export function LixeiraDaWiki({ onRestaurado }: { onRestaurado?: (spaceId: string, docId: string) => void }) {
  const [aberta, setAberta] = useState(false);
  const { data: itens = [], isLoading, isError } = useLixeiraDaWiki(aberta);
  const restaurar = useRestaurarDocumento();

  const voltar = async (id: string) => {
    const doc = await restaurar.mutateAsync(id).catch(() => null);
    if (!doc) return;
    toast.success("Documento restaurado", {
      action: onRestaurado && {
        label: "Abrir",
        onClick: () => { setAberta(false); onRestaurado(doc.space_id, doc.id); },
      },
    });
  };

  return (
    <Dialog open={aberta} onOpenChange={setAberta}>
      <DialogTrigger asChild>
        <button className="flex items-center gap-2 border-t border-sidebar-border px-4 py-3 text-left text-sm text-muted-foreground hover:text-foreground">
          <Trash2 className="h-4 w-4" /> Lixeira
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Lixeira</DialogTitle>
          <DialogDescription>Documentos excluídos ficam aqui por 30 dias.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {isLoading && <p className="py-6 text-center text-sm text-muted-foreground">Carregando...</p>}
          {isError && <p className="py-6 text-center text-sm text-destructive">Não foi possível abrir a lixeira.</p>}
          {!isLoading && !isError && itens.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">A lixeira está vazia.</p>
          )}
          {itens.map((i) => (
            <div key={i.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-foreground">{i.title || "Sem título"}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {[i.espaco, `excluído em ${dia(i.apagado_em)}${i.apagado_por ? ` por ${i.apagado_por}` : ""}`, `some em ${dia(i.some_em)}`]
                    .filter(Boolean).join(" · ")}
                </div>
              </div>
              <Button size="sm" variant="outline" className="gap-1" disabled={restaurar.isPending}
                onClick={() => void voltar(i.id)}>
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
