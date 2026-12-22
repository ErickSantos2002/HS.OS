/**
 * Cartão de lote (PK-51, #2832): as ações que o Guardi preparou no mesmo pedido,
 * com uma confirmação só. Cada ação segue sendo uma linha própria no servidor,
 * com a sua permissão e o seu resultado; aqui a pessoa escolhe quais vão.
 *
 * ⚠️ Os campos de TODAS ficam à vista antes do "Confirmar" (mesmo corpo do cartão
 * avulso): esconder atrás de um "ver mais" faria aprovar o que não foi lido.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ListTodo, Loader2 } from "lucide-react";
import { CorpoDaAcao } from "@/components/chat/CorpoDaAcao";
import { LinhaDecidida, decididoAoAbrir } from "@/components/chat/LinhaDecidida";
import { ErroApi } from "@/lib/api";
import { cartaoDaAcao, decidirLote, EVENTO_ACOES_CANCELADAS, nomeDoSistema, resumoDoLote, rotuloAcao, verLote, type Acao } from "@/lib/acoes";

const COR: Record<string, string> = {
  feita: "bg-success/15 text-success",
  pendente: "bg-primary/15 text-primary",
  erro: "bg-destructive/15 text-destructive",
};
const cor = (st: string) => COR[st] ?? "bg-secondary text-muted-foreground";

export default function CartaoLote({ ids }: { ids: string[] }) {
  const [itens, setItens] = useState<Acao[] | null>(null);
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aberto, setAberto] = useState(false);
  const jaDecidido = useRef<boolean | null>(null);

  const chave = ids.join(",");
  const carregar = useCallback(async () => {
    try { setItens((await verLote(chave.split(","))).itens); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Não consegui abrir as ações."); }
  }, [chave]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => {
    const ouvir = (e: Event) => {
      if ((e as CustomEvent<string[]>).detail.some((i) => chave.split(",").includes(i))) void carregar();
    };
    window.addEventListener(EVENTO_ACOES_CANCELADAS, ouvir);
    return () => window.removeEventListener(EVENTO_ACOES_CANCELADAS, ouvir);
  }, [chave, carregar]);

  if (!itens) {
    return erro
      ? <p className="mt-2 text-xs text-destructive">{erro}</p>
      : <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> abrindo…</div>;
  }

  const pendentes = itens.filter((i) => i.status === "pendente").map((i) => i.id);
  const marcadas = pendentes.filter((i) => !fora.has(i));
  const sistemas = [...new Set(itens.map((i) => nomeDoSistema(i.sistema)))];

  const decidir = async (confirmar: string[]) => {
    setOcupado(true); setErro(null);
    try {
      const r = await decidirLote(confirmar, pendentes.filter((i) => !confirmar.includes(i)));
      const novas = new Map(r.itens.map((i) => [i.id, i]));
      setItens(itens.map((i) => novas.get(i.id) ?? i));
    }
    catch (e) {
      // Queda no meio: parte pode já ter sido feita. A situação real vem do servidor.
      await carregar();
      setErro(e instanceof ErroApi ? e.message : "A conexão caiu; confira abaixo o que já foi feito.");
    }
    finally { setOcupado(false); }
  };

  const selo = pendentes.length === itens.length ? rotuloAcao("pendente") : resumoDoLote(itens);
  const corSelo = cor(pendentes.length ? "pendente" : itens.some((i) => i.status === "erro") ? "erro"
    : itens.some((i) => i.status === "feita") ? "feita" : "cancelada");

  if (decididoAoAbrir(jaDecidido, !pendentes.length && !itens.some((i) => i.status === "erro")) && !aberto) {
    return (
      <LinhaDecidida icone={<ListTodo className="h-3.5 w-3.5" />} texto={`${sistemas.join(" e ")} · ${itens.length} ações`}
        selo={selo} corSelo={corSelo} aoAbrir={() => setAberto(true)} />
    );
  }

  return (
    <div className="mt-2 w-full max-w-xl overflow-hidden rounded-xl border border-primary/30 bg-card/80 text-sm">
      <div className="flex items-center justify-between gap-2 border-b border-border/30 bg-secondary/20 px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <ListTodo className="h-3.5 w-3.5 shrink-0 text-primary" /> {sistemas.join(" e ")} · {itens.length} ações
        </span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] ${corSelo}`}>{selo}</span>
      </div>
      {erro && <p className="px-3 pt-3 text-xs text-destructive">{erro}</p>}
      <ul className="max-h-[28rem] divide-y divide-border/30 overflow-y-auto">
        {itens.map((a) => {
          const c = cartaoDaAcao(a.acao, a.payload);
          const pendente = a.status === "pendente";
          const titulo = [sistemas.length > 1 && nomeDoSistema(a.sistema), c.verbo].filter(Boolean).join(" · ");
          return (
            <li key={a.id} className={`flex gap-3 p-3 ${pendente && fora.has(a.id) ? "opacity-50" : ""}`}>
              {pendente && (
                <input type="checkbox" aria-label={`${titulo}: ${c.titulo}`} checked={!fora.has(a.id)} disabled={ocupado}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                  onChange={() => setFora((f) => { const n = new Set(f); if (!n.delete(a.id)) n.add(a.id); return n; })} />
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] text-muted-foreground">{titulo}</p>
                    {c.titulo && <p className="break-words font-medium leading-snug text-foreground">{c.titulo}</p>}
                  </div>
                  {!pendente && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${cor(a.status)}`}>{rotuloAcao(a.status)}</span>}
                </div>
                <CorpoDaAcao c={c} />
                {a.resultado && <p className="text-xs text-muted-foreground">{a.resultado}</p>}
                {a.status === "erro" && a.erro && <p className="text-xs text-destructive">{a.erro}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {pendentes.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/30 px-3 py-2">
          {marcadas.length < pendentes.length && marcadas.length > 0 && (
            <span className="mr-auto text-[11px] text-muted-foreground">As desmarcadas serão canceladas.</span>
          )}
          <button disabled={ocupado} onClick={() => void decidir([])} className="rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">Cancelar tudo</button>
          <button disabled={ocupado || !marcadas.length} onClick={() => void decidir(marcadas)} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
            {ocupado && <Loader2 className="h-3 w-3 animate-spin" />} Confirmar {marcadas.length}
          </button>
        </div>
      )}
    </div>
  );
}
