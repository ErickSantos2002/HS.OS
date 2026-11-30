/**
 * Pendências — a fila do administrador (spec 2026-11-30-fila-de-pendencias).
 *
 * Todo pedido que um agente leva ao administrador (`avisar_administrador`)
 * aparece aqui, com quem pediu, o agente, o pedido e o status. É o mesmo
 * cartão da mensagem no chat (`CartaoPedido`): responder daqui ou de lá dá no
 * mesmo — a resposta volta a quem pediu e o agente retoma.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Inbox, Loader2 } from "lucide-react";
import CartaoPedido from "@/components/chat/CartaoPedido";
import { ErroApi } from "@/lib/api";
import { listarPedidos, type StatusPedido } from "@/lib/pedidos";
import { cn } from "@/lib/utils";

const FILTROS: { rotulo: string; status: StatusPedido[] }[] = [
  { rotulo: "Abertas", status: ["aberto", "em_andamento"] },
  { rotulo: "Respondidas", status: ["respondido"] },
  { rotulo: "Resolvidas", status: ["resolvido"] },
  { rotulo: "Todas", status: [] },
];

export default function PendenciasPage() {
  const [filtro, setFiltro] = useState(0);
  const [agente, setAgente] = useState<string>("");
  const qc = useQueryClient();
  const chave = ["pedidos", filtro, agente];
  const { data, isLoading, error } = useQuery({
    queryKey: chave,
    queryFn: () => listarPedidos(FILTROS[filtro].status, agente || null),
    refetchInterval: 30_000,
  });
  const pedidos = data?.pedidos ?? [];

  return (
    <div className="flex h-full flex-col overflow-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/50 px-4 py-5 md:px-6">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-display font-semibold">
            <Inbox className="h-5 w-5 text-primary" /> Pendências
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">O que os agentes trouxeram para o administrador — responda e a resposta volta a quem pediu</p>
        </div>
      </div>

      <div className="flex-1 space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          {FILTROS.map((f, i) => (
            <button
              key={f.rotulo}
              onClick={() => setFiltro(i)}
              className={cn("rounded-full border px-3 py-1 text-xs",
                i === filtro ? "border-primary bg-primary/15 text-primary" : "border-border/40 text-muted-foreground hover:bg-secondary/50")}
            >
              {f.rotulo}
            </button>
          ))}
          <select
            aria-label="Agente"
            value={agente}
            onChange={(e) => setAgente(e.target.value)}
            className="ml-auto rounded-full border border-border/40 bg-background px-3 py-1 text-xs"
          >
            <option value="">Todos os agentes</option>
            {(data?.agentes ?? []).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>

        {isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> carregando…</p>}
        {error && <p className="text-sm text-destructive">{error instanceof ErroApi ? error.message : "Não consegui carregar as pendências."}</p>}
        {!isLoading && !error && pedidos.length === 0 && (
          <p className="py-12 text-center text-sm text-muted-foreground">Nada aqui. Quando um agente precisar de você, o pedido aparece nesta lista e no chat dele.</p>
        )}
        <div className="grid gap-3 xl:grid-cols-2">
          {pedidos.map((p) => (
            <CartaoPedido key={p.id} id={p.id} inicial={p} completo
              aoMudar={() => void qc.invalidateQueries({ queryKey: ["pedidos"] })} />
          ))}
        </div>
      </div>
    </div>
  );
}
