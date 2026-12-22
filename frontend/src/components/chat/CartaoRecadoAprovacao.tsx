/**
 * Cartão do recado que um especialista preparou (spec 2026-12-08-recado-pelo-guardi),
 * na conversa de quem pediu (`media[{type: "recado_aprovacao", id}]`).
 *
 * ⚠️ É a única porta de saída: nada chega aos colaboradores sem este clique.
 * Por isso o cartão mostra PARA QUEM e o TEXTO EXATO, e o "Pedir resposta" que
 * vai é o da tela, não o que o agente marcou. O status é atualizado no estado
 * local: o reconcile do chat só percebe mensagem nova.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { ErroApi } from "@/lib/api";
import { cancelarRecado, enviarRecado, verRecado, type Recado } from "@/lib/recados";

const ROTULO: Record<string, string> = {
  pendente: "Aguardando você", enviado: "Enviado", cancelado: "Cancelado", vencido: "Venceu (24 h)",
};

export default function CartaoRecadoAprovacao({ id }: { id: string }) {
  const [r, setR] = useState<Recado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pede, setPede] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try { const novo = await verRecado(id); setR(novo); setPede(novo.pedeResposta); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Não consegui abrir o recado."); }
  }, [id]);
  useEffect(() => { void carregar(); }, [carregar]);

  const agir = async (f: () => Promise<Recado>) => {
    setOcupado(true);
    try { setR(await f()); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Falhou."); await carregar(); }
    finally { setOcupado(false); }
  };

  if (!r && !erro) return <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> abrindo o recado…</div>;
  const pendente = r?.status === "pendente";

  return (
    <div className="mt-2 w-full max-w-xl overflow-hidden rounded-xl border border-primary/30 bg-card/80 text-sm">
      <div className="flex items-center justify-between gap-2 border-b border-border/30 bg-secondary/20 px-3 py-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Send className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate">Recado pelo Guardi{r ? ` — ${r.assunto}` : ""}</span>
        </span>
        {r && <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">{ROTULO[r.status] ?? r.status}</span>}
      </div>
      <div className="space-y-2 p-3">
        {erro && <p className="text-xs text-destructive">{erro}</p>}
        {r && (
          <>
            <p className="text-xs text-muted-foreground">Para: <span className="text-foreground">{r.destinatarios.join(", ")}</span></p>
            <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-secondary/30 p-2 text-xs text-foreground/90">{r.texto}</p>
            {pendente && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={pede} onChange={(e) => setPede(e.target.checked)} />
                Pedir resposta — chega com o botão "Responder" e a resposta volta para cá
              </label>
            )}
            {r.status === "enviado" && (
              <>
                <p className="text-xs text-muted-foreground">
                  Chegou a {r.enviados.map((d) => d.nome + (d.respondeu ? " (respondeu)" : "")).join(", ") || "ninguém"}
                  {r.pedeResposta ? " · pediu resposta" : ""}
                </p>
                {r.pulados.length > 0 && (
                  <p className="text-xs text-warning-texto">Não chegou a {r.pulados.join(", ")} — sem Guardi ou sem acesso ativo.</p>
                )}
              </>
            )}
          </>
        )}
      </div>
      {pendente && (
        <div className="flex justify-end gap-2 border-t border-border/30 px-3 py-2">
          <button disabled={ocupado} onClick={() => void agir(() => cancelarRecado(id))} className="rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">Cancelar</button>
          <button disabled={ocupado} onClick={() => void agir(() => enviarRecado(id, pede))} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
            {ocupado && <Loader2 className="h-3 w-3 animate-spin" />} Enviar
          </button>
        </div>
      )}
    </div>
  );
}
