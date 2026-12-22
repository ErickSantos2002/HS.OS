/**
 * O baú do Guardi (#2828): placa, medida, número de série. Diferente da
 * memória, ele só lê isto quando a pessoa pergunta.
 */
import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apagarNota, verNotas, type Notas } from "@/lib/acoes";

const COM_BUSCA = 5;

export default function BauDeAnotacoes() {
  const [dados, setDados] = useState<Notas | null>(null);
  const [termo, setTermo] = useState("");
  const [apagando, setApagando] = useState<number | null>(null);
  const pedido = useRef(0);

  useEffect(() => {
    const meu = ++pedido.current;
    // Resposta de uma procura anterior não pode cobrir a atual.
    const t = setTimeout(() => {
      verNotas(termo).then((r) => { if (meu === pedido.current) setDados(r); }).catch(() => undefined);
    }, termo ? 250 : 0);
    return () => clearTimeout(t);
  }, [termo]);

  if (!dados?.ativo) return null;

  const apagar = async (id: number) => {
    setApagando(id);
    try {
      const { total } = await apagarNota(id);
      setDados((d) => d && { ...d, total, notas: d.notas.filter((n) => n.id !== id) });
    } catch {
      toast.error("Não consegui apagar.");
    } finally {
      setApagando(null);
    }
  };

  return (
    <div className="rounded-xl border border-border/30 bg-secondary/20 px-4 py-3">
      <h3 className="text-sm font-display font-semibold text-foreground">
        Baú de anotações{dados.total > 0 && <span className="font-normal text-muted-foreground"> · {dados.total}</span>}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        O que você mandou o Guardi anotar para achar depois. Ele procura aqui quando você pergunta. Senha, não: use o FortiPAM.
      </p>
      {dados.total > COM_BUSCA && (
        <input type="search" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Procurar"
          aria-label="Procurar no baú"
          className="mt-2 w-full rounded-lg border border-border/40 bg-background px-2 py-1.5 text-xs" />
      )}
      {dados.total === 0 ? (
        <p className="mt-2 text-xs italic text-muted-foreground">Nada ainda. Diga ao Guardi: "anota a placa do carro: ABC1D23".</p>
      ) : dados.notas.length === 0 ? (
        <p className="mt-2 text-xs italic text-muted-foreground">Nenhuma anotação com isso.</p>
      ) : (
        <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
          {dados.notas.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-2 text-xs text-foreground/90">
              <span className="min-w-0 break-words">
                <span className="text-muted-foreground">{new Date(n.criado_em).toLocaleDateString("pt-BR")} </span>
                <span>{n.texto}</span>
              </span>
              <button disabled={apagando === n.id} onClick={() => void apagar(n.id)} aria-label="Apagar anotação"
                className="shrink-0 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
