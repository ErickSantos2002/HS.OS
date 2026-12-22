/**
 * Os CAMPOS de uma ação preparada pelo Guardi — o que o servidor executa ao
 * confirmar. Usado pelo cartão avulso e pelo de lote: os dois têm de mostrar a
 * mesma coisa, senão a pessoa aprova no lote o que não viu.
 */
import { CheckSquare, Square } from "lucide-react";
import type { CartaoDaAcao } from "@/lib/acoes";

export function CorpoDaAcao({ c }: { c: CartaoDaAcao }) {
  return (
    <>
      {c.linhas.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          {c.linhas.map(([k, val]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{k}</dt>
              <dd className="break-words text-foreground/90">{val}</dd>
            </div>
          ))}
        </dl>
      )}
      {c.texto && (
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">{c.texto.rotulo}</div>
          <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-secondary/30 p-2 text-xs text-foreground/90">{c.texto.valor}</p>
        </div>
      )}
      {c.checklists.map((cl, n) => (
        <div key={n}>
          <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">
            {cl.titulo} · {cl.itens.length} {cl.itens.length === 1 ? "item" : "itens"}
          </div>
          <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg bg-secondary/30 p-2 text-xs">
            {cl.itens.map((it, i) => (
              <li key={i} className="flex items-start gap-2">
                {it.feito ? <CheckSquare className="mt-px h-3.5 w-3.5 shrink-0 text-success" /> : <Square className="mt-px h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 break-words text-foreground/90">
                  {it.feito === false && <span className="text-muted-foreground">desmarcar: </span>}{it.texto}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
