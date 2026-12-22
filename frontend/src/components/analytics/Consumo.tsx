/*
 * Aba Consumo do Analytics (PK-42, #2833): quem está por trás do gasto, contra o
 * período anterior de mesmo tamanho, e o teto do mês.
 */
import { useEffect, useMemo, useState } from "react";
import { ChartBlock } from "@/components/chat/ChartBlock";
import TetoDeConsumo from "@/components/analytics/TetoDeConsumo";
import { api } from "@/lib/api";
import { emReais, useCotacao } from "@/lib/custo";
import { normalizarGrafico } from "@/lib/graficos";
import { cn } from "@/lib/utils";

interface Linha { nome: string; custo: number; antes: number; tokens: number }
interface Relatorio {
  total: { custo: number; antes: number; tokens: number; sem_preco: number };
  setores: Linha[]; pessoas: Linha[]; tipos: Linha[]; agentes: Linha[];
  cresceram: (Linha & { cresceu: number })[];
  dias: { dia: string; setores: Record<string, number> }[];
  mes: number;
}

const CARTAO = "rounded-2xl border border-white/10 bg-background/60 backdrop-blur-2xl p-5 shadow-2xl";

/** "+50%", "novo" quando não havia gasto antes, "" quando não mudou. */
export function variacao(custo: number, antes: number): string {
  if (antes <= 0) return custo > 0 ? "novo" : "";
  const p = Math.round((100 * (custo - antes)) / antes);
  return p === 0 ? "" : `${p > 0 ? "+" : ""}${p}%`;
}

function Tabela({ titulo, linhas, total, reais }: { titulo: string; linhas: Linha[]; total: number; reais: (n: number) => string }) {
  return (
    <div className={CARTAO}>
      <h3 className="mb-3 font-display text-sm font-semibold text-foreground">{titulo}</h3>
      <div className="max-h-96 space-y-2 overflow-y-auto">
        {linhas.map((l) => (
          <div key={l.nome} className="flex items-center gap-3 text-sm">
            <span className="w-40 truncate text-foreground" title={l.nome}>{l.nome}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/40">
              <div className="h-full rounded-full bg-primary" style={{ width: `${total ? (100 * l.custo) / total : 0}%` }} />
            </div>
            <span className="w-20 text-right text-xs tabular-nums text-foreground">{reais(l.custo)}</span>
            <span className="w-14 text-right text-xs tabular-nums text-muted-foreground" title={`Antes: ${reais(l.antes)}`}>{variacao(l.custo, l.antes)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Consumo({ desde, ate }: { desde: string; ate: string }) {
  const cotacao = useCotacao();
  const reais = (usd: number) => emReais(usd, cotacao);
  const [r, setR] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setR(null);
    setErro(null);
    api<Relatorio>(`/analytics/consumo?desde=${encodeURIComponent(desde)}&ate=${encodeURIComponent(ate)}`)
      .then((x) => { if (vivo) setR(x); })
      .catch((e) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [desde, ate]);

  const grafico = useMemo(() => {
    if (!r?.dias.length) return null;
    const setores = r.setores.filter((s) => s.custo > 0).map((s) => s.nome);
    return normalizarGrafico(JSON.stringify({
      tipo: "empilhada", titulo: "Gasto por dia e setor", prefixo: "R$", eixo: "dia",
      dados: r.dias.map((d) => ({
        dia: d.dia.split("-").reverse().slice(0, 2).join("/"),
        ...Object.fromEntries(setores.map((s) => [s, Math.round((d.setores[s] ?? 0) * cotacao * 100) / 100])),
      })),
      series: setores.map((s) => ({ chave: s, nome: s })),
    }));
  }, [r, cotacao]);

  if (erro) return <p className="py-10 text-center text-sm text-destructive">Não foi possível carregar o consumo: {erro}</p>;
  if (!r) return <p className="py-10 text-center text-sm text-muted-foreground">Carregando…</p>;

  const mudou = variacao(r.total.custo, r.total.antes);
  return (
    <div className="space-y-6">
      <TetoDeConsumo gastoDoMes={r.mes * cotacao} />
      <p className="text-sm text-muted-foreground">
        No período: <strong className="text-foreground">{reais(r.total.custo)}</strong>
        {mudou && <> ({mudou === "novo" ? "sem gasto no período anterior" : `${mudou} contra o período anterior`})</>}.
        {r.total.sem_preco > 0 && <> {r.total.sem_preco.toLocaleString("pt-BR")} tokens são de modelo sem preço cadastrado e ficaram de fora.</>}
      </p>
      {r.total.custo === 0 && r.total.antes === 0 ? null : (
        <>
          {r.cresceram.length > 0 && (
            <div className={CARTAO}>
              <h3 className="mb-3 font-display text-sm font-semibold text-foreground">Quem mais cresceu</h3>
              <ul className="space-y-1.5 text-sm">
                {r.cresceram.map((c) => (
                  <li key={c.nome} className="flex justify-between gap-3">
                    <span className="truncate text-foreground">{c.nome}</span>
                    <span className={cn("shrink-0 tabular-nums text-muted-foreground")}>+{reais(c.cresceu).replace(/^< /, "")} · de {reais(c.antes)} para {reais(c.custo)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {grafico && <ChartBlock grafico={grafico} />}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Tabela titulo="Por setor" linhas={r.setores} total={r.total.custo} reais={reais} />
            <Tabela titulo="Por pessoa" linhas={r.pessoas} total={r.total.custo} reais={reais} />
            <Tabela titulo="Por tipo de uso" linhas={r.tipos} total={r.total.custo} reais={reais} />
            <Tabela titulo="Por agente" linhas={r.agentes} total={r.total.custo} reais={reais} />
          </div>
        </>
      )}
    </div>
  );
}
