/* Andamento da exportação (14/10): depois do "Exportar", a pessoa vê a fila, a etapa, o % e quanto falta, para não
   pedir de novo achando que travou. "Continuar editando" fecha a janela (o selo no topo segue
   mostrando); quando fica pronto: o vídeo, a capa e o Baixar. */
import { useEffect, useState } from "react";
import { Check, Clock, Download, ExternalLink, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { descreverFase, esquecerExportacao, estimarRestante, falarTempo, useExportacao } from "@/lib/video/vigia-de-exportacoes";
import { baixarDoEstudio } from "@/lib/video/aviso-de-exportacoes";
import { ESCURO } from "./escuro";

function useAgora(ativo: boolean) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    if (!ativo) return;
    const id = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ativo]);
  return agora;
}

const relogio = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function JanelaDeAndamento({ projeto, aberta, aoFechar }: { projeto: string; aberta: boolean; aoFechar: () => void }) {
  const e = useExportacao(projeto);
  const ativa = !!e && (e.fase === "fila" || e.fase === "gerando");
  const agora = useAgora(aberta && ativa);
  if (!e) return null;

  const restante = estimarRestante(e, agora);
  const pct = e.fase === "pronto" ? 100 : e.fase === "gerando" ? Math.max(2, e.pct ?? 0) : 0;
  const fechar = () => { if (e.fase === "pronto" || e.fase === "erro") esquecerExportacao(projeto); aoFechar(); };

  return (
    <Dialog open={aberta} onOpenChange={(v) => { if (!v) fechar(); }}>
      <DialogContent className={`${ESCURO} max-w-md`}>
        <DialogHeader>
          <DialogTitle>{e.fase === "pronto" ? "Vídeo pronto" : e.fase === "erro" ? "A exportação não deu certo" : "Exportando o vídeo"}</DialogTitle>
          <DialogDescription className="truncate">{e.nome}</DialogDescription>
        </DialogHeader>

        {ativa && (
          <div className="space-y-3" role="status" aria-live="polite">
            <div className="flex items-center gap-2 text-sm font-medium">
              {e.fase === "fila" ? <Clock className="h-4 w-4 text-muted-foreground" /> : <Loader2 className="h-4 w-4 animate-spin text-primary" />}
              {descreverFase(e)}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className={`h-full rounded-full bg-primary transition-[width] duration-700 ${e.fase === "fila" ? "w-full animate-pulse opacity-30" : ""}`}
                style={e.fase === "gerando" ? { width: `${pct}%` } : undefined} />
            </div>
            <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
              <span>{e.fase === "gerando" ? `${e.pct ?? 0}%` : "esperando a vez"}</span>
              <span>{relogio(agora - e.desde)} desde o pedido{restante !== null ? ` · faltam ${falarTempo(restante)}` : ""}</span>
            </div>
            <p className="text-xs text-muted-foreground">Pode continuar editando ou sair desta tela: o vídeo segue sendo gerado e o HS.OS avisa quando ficar pronto. Não precisa pedir de novo.</p>
          </div>
        )}

        {e.fase === "pronto" && (
          <div className="space-y-3">
            {/* 16/10: o próprio vídeo para conferir antes de baixar (antes, só a capa) */}
            {e.url
              ? <video src={e.url} poster={e.capa ?? undefined} controls playsInline preload="metadata" className="mx-auto max-h-72 w-auto max-w-full rounded-lg border border-border bg-black" />
              : e.capa && <img src={e.capa} alt="" className="mx-auto max-h-56 rounded-lg border border-border object-contain" />}
          </div>
        )}

        {e.fase === "erro" && <p className="flex items-start gap-2 text-sm text-destructive"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {e.erro ?? "A máquina de vídeo não conseguiu gerar este vídeo."}</p>}

        <DialogFooter className="gap-2 sm:flex-wrap sm:space-x-0">
          {ativa && <Button variant="outline" onClick={aoFechar}>Continuar editando</Button>}
          {e.fase === "pronto" && <>
            <Button variant="outline" onClick={fechar}>Fechar</Button>
            <Button variant="outline" asChild><a href={e.url} target="_blank" rel="noreferrer" className="gap-1.5"><ExternalLink className="h-4 w-4" /> Abrir em outra aba</a></Button>
            {e.capa && <Button variant="outline" asChild><a href={e.capa} target="_blank" rel="noreferrer">Abrir a capa</a></Button>}
            <Button onClick={() => e.url && baixarDoEstudio(e.url, e.nome)} className="gap-1.5"><Download className="h-4 w-4" /> Baixar vídeo</Button>
          </>}
          {e.fase === "erro" && <Button variant="outline" onClick={fechar}>Fechar</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Selo no topo do editor enquanto exporta (a janela fechada): "Exportando 42%"; clicar reabre a janela. */
export function SeloDeExportacao({ projeto, aoAbrir }: { projeto: string; aoAbrir: () => void }) {
  const e = useExportacao(projeto);
  if (!e) return null;
  const texto = e.fase === "pronto" ? "Vídeo pronto" : e.fase === "erro" ? "Exportação falhou" : e.fase === "fila" ? "Na fila…" : `Exportando ${e.pct ?? 0}%`;
  return (
    <button type="button" onClick={aoAbrir}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium ${e.fase === "pronto" ? "border-success/40 bg-success/15 text-success" : e.fase === "erro" ? "border-destructive/40 bg-destructive/15 text-destructive" : "border-primary/40 bg-primary/15 text-primary"}`}>
      {e.fase === "pronto" ? <Check size={13} /> : e.fase === "erro" ? <TriangleAlert size={13} /> : <Loader2 size={13} className="animate-spin" />} {texto}
    </button>
  );
}
