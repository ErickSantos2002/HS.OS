/*
 * Aba Erros do Analytics (item 4.7 do cartão 2880, 09/12/2026). Referência
 * visual: a aba do DN.OS 1.1.0 (`components/analytics/Erros.tsx`).
 *
 * Mostra só o que CHEGOU a alguém: pedido que terminou em erro, falha do
 * provedor, agente que não respondeu no canal, briefing que não saiu, ação
 * aprovada que falhou, 500 do servidor. O que o servidor recuperou sozinho
 * (o coletor tentando de novo) não aparece. O texto da conversa nunca aparece.
 *
 * O recorte (agente, recurso) fica no endereço em e_agente / e_recurso.
 */
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bug, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  RECURSOS, agentesComErro, buscarErros, filtrarErros, nomeDoRecurso, quandoCurto,
  taxaCurta, taxaDeErro, type FiltrosDeErro, type RelatorioDeErros,
} from "@/lib/erros";

const CARTAO = "rounded-2xl border border-white/10 bg-background/60 backdrop-blur-2xl p-5 shadow-2xl";
const TH = "px-2 py-1.5 text-left font-normal";
const SELECT =
  "h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring";

function Kpis({ r }: { r: RelatorioDeErros }) {
  const taxa = taxaDeErro(r.resumo.erros, r.resumo.pedidos);
  const taxaAnt = taxaDeErro(r.anterior.erros, r.anterior.pedidos);
  const itens = [
    {
      rotulo: "Erros no período",
      valor: String(r.resumo.erros),
      extra: (
        <span className={r.resumo.erros > r.anterior.erros ? "text-amber-500" : "text-muted-foreground"}>
          período anterior: {r.anterior.erros}
        </span>
      ),
    },
    {
      rotulo: "Das mensagens",
      valor: taxaCurta(taxa),
      extra: (
        <span className="text-muted-foreground">
          de {r.resumo.pedidos} mensagens a agentes{taxaAnt != null ? ` · antes ${taxaCurta(taxaAnt)}` : ""}
        </span>
      ),
    },
    {
      rotulo: "Pessoas afetadas",
      valor: String(r.resumo.pessoas),
      extra: <span className="text-muted-foreground">viram pelo menos um erro</span>,
    },
  ];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {itens.map((i) => (
        <div key={i.rotulo} className={cn(CARTAO, "grid gap-0.5 py-4")}>
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{i.rotulo}</span>
          <span className="font-display text-2xl font-bold tabular-nums text-foreground">{i.valor}</span>
          <span className="text-[11px]">{i.extra}</span>
        </div>
      ))}
    </div>
  );
}

export default function Erros({ desde, ate }: { desde: string; ate: string }) {
  const [params, setParams] = useSearchParams();
  const f: FiltrosDeErro = { agente: params.get("e_agente"), recurso: params.get("e_recurso") };
  const mudar = (n: FiltrosDeErro) => {
    const p = new URLSearchParams(params);
    for (const [chave, valor] of [["e_agente", n.agente], ["e_recurso", n.recurso]] as const) {
      if (valor) p.set(chave, valor);
      else p.delete(chave);
    }
    setParams(p, { replace: true });
  };

  const [r, setR] = useState<RelatorioDeErros | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    buscarErros(desde, ate)
      .then((x) => { if (vivo) { setR(x); setErro(null); } })
      .catch((e) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [desde, ate]);

  const agentes = useMemo(() => (r ? agentesComErro(r) : []), [r]);
  const visto = useMemo(
    () => (r ? filtrarErros(r, f) : { grupos: [], lista: [] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [r, f.agente, f.recurso],
  );
  const recursosVistos = useMemo(
    () => RECURSOS.filter((x) => r?.grupos.some((g) => g.recurso === x.chave)),
    [r],
  );

  return (
    <section aria-labelledby="erros-titulo" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="erros-titulo" className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
            <Bug className="h-5 w-5 text-primary" />
            Erros
          </h2>
          <p className="text-xs text-muted-foreground max-w-2xl">
            O que terminou em erro para alguém: com qual agente, em qual recurso e quando. O que o
            servidor recuperou sozinho não aparece, e o texto das conversas nunca é mostrado.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Agente" className={SELECT} value={f.agente ?? ""}
            onChange={(e) => mudar({ ...f, agente: e.target.value || null })}>
            <option value="">Todos os agentes</option>
            {agentes.map((a) => <option key={a.id} value={a.id}>{a.nome} ({a.vezes})</option>)}
            {f.agente && !agentes.some((a) => a.id === f.agente) && <option value={f.agente}>{f.agente}</option>}
          </select>
          <select aria-label="Recurso" className={SELECT} value={f.recurso ?? ""}
            onChange={(e) => mudar({ ...f, recurso: e.target.value || null })}>
            <option value="">Todos os recursos</option>
            {recursosVistos.map((x) => <option key={x.chave} value={x.chave}>{x.nome}</option>)}
            {f.recurso && !recursosVistos.some((x) => x.chave === f.recurso) && (
              <option value={f.recurso}>{nomeDoRecurso(f.recurso)}</option>
            )}
          </select>
          {(f.agente || f.recurso) && (
            <button type="button" onClick={() => mudar({})}
              className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
              <X className="h-3 w-3" />Limpar
            </button>
          )}
        </div>
      </div>

      {erro ? (
        <div role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-foreground">
          Não consegui listar os erros: {erro}
        </div>
      ) : !r ? (
        <div className={cn(CARTAO, "text-center text-sm text-muted-foreground")}>Carregando os erros…</div>
      ) : (
        <div className={cn("space-y-4 transition-opacity", carregando && "opacity-60")} aria-busy={carregando}>
          <Kpis r={r} />

          {r.resumo.erros === 0 ? (
            <div className={cn(CARTAO, "p-8 text-center")}>
              <CheckCircle2 className="mx-auto mb-3 h-8 w-8 text-emerald-500" />
              <p className="text-sm font-medium text-foreground">Nenhum erro neste período</p>
              <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                Nenhum pedido, canal, varredura, briefing ou ação terminou em erro para alguém.
              </p>
            </div>
          ) : visto.lista.length === 0 && visto.grupos.length === 0 ? (
            <div className={cn(CARTAO, "text-center text-sm text-muted-foreground")}>Nenhum erro neste recorte.</div>
          ) : (
            <>
              <div className={CARTAO}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 id="erros-grupos" className="font-display text-sm font-semibold text-foreground">O que mais se repete</h3>
                  <span className="text-[11px] text-muted-foreground">mesmo motivo, mesmo agente e mesmo recurso viram uma linha</span>
                </div>
                <div className="overflow-x-auto">
                  <table aria-labelledby="erros-grupos" className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className={TH}>O que aconteceu</th>
                        <th className={TH}>Agente</th>
                        <th className={TH}>Recurso</th>
                        <th className="px-2 py-1.5 text-right font-normal">Vezes</th>
                        <th className="px-2 py-1.5 text-right font-normal">Pessoas</th>
                        <th className="px-2 py-1.5 text-right font-normal">Última vez</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visto.grupos.slice(0, 15).map((g) => (
                        <tr key={`${g.motivo}|${g.agente}|${g.recurso}`} className="border-b border-border/50 last:border-0">
                          <td className="px-2 py-1.5 text-foreground">{g.rotulo}</td>
                          <td className="px-2 py-1.5 text-foreground">{g.nome ?? g.agente ?? "—"}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">{nomeDoRecurso(g.recurso)}</td>
                          <td className="px-2 py-1.5 text-right font-medium tabular-nums text-foreground">{g.vezes}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">{g.pessoas}</td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-muted-foreground">{quandoCurto(g.ultima)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {visto.grupos.length > 15 && (
                  <p className="mt-2 text-[11px] text-muted-foreground">Mais {visto.grupos.length - 15} grupos com menos repetições.</p>
                )}
              </div>

              <div className={CARTAO}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 id="erros-lista" className="font-display text-sm font-semibold text-foreground">Cada erro</h3>
                  <span className="text-[11px] text-muted-foreground">
                    {visto.lista.length} {visto.lista.length === 1 ? "erro" : "erros"}, do mais recente para o mais antigo
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table aria-labelledby="erros-lista" className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className={TH}>Quando</th>
                        <th className={TH}>Agente</th>
                        <th className={TH}>Recurso</th>
                        <th className={TH}>O que aconteceu</th>
                        <th className={TH}>Com quem</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visto.lista.map((e) => (
                        <tr key={e.id} className="border-b border-border/50 last:border-0 align-top">
                          <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground">{quandoCurto(e.quando)}</td>
                          <td className="px-2 py-1.5 text-foreground">{e.nome ?? e.agente ?? "—"}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">{nomeDoRecurso(e.recurso)}</td>
                          <td className="px-2 py-1.5 text-foreground">
                            {e.rotulo}
                            {(e.detalhe || e.referencia) && (
                              <span className="block max-w-md break-words font-mono text-[10px] text-muted-foreground">
                                {e.detalhe}{e.referencia ? ` · ref ${e.referencia}` : ""}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">{e.pessoa ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {r.lista.length >= 200 && (
                  <p className="mt-2 text-[11px] text-muted-foreground">Mostrando os 200 mais recentes. Diminua o período para ver os outros.</p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
