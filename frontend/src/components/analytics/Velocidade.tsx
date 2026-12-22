/*
 * Aba Velocidade do Analytics (PK-22, #2811). Só conversa com pessoa: rotina
 * agendada não entra, porque ninguém ficou esperando por ela.
 */
import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Fases { modelo: number; ferramentas: number; preparo: number }
interface Medida { respostas: number; mediana_ms: number | null; p90_ms: number | null; fases: Fases | null }
interface Linha extends Medida { chave: string; nome: string; tokens_lidos: number | null; tokens_escritos: number | null }
interface Relatorio { ativo: boolean; geral: Medida; agentes: Linha[]; modelos: Linha[] }

const CARTAO = "rounded-2xl border border-white/10 bg-background/60 backdrop-blur-2xl p-5 shadow-2xl";
const TH = "px-2 py-1.5 text-right font-normal first:text-left";
const TD = "px-2 py-1.5 text-right tabular-nums first:text-left";

export function segundos(ms: number | null): string {
  if (ms == null) return "—";
  const s = ms / 1000;
  if (s < 10) return `${s.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
  if (s < 60) return `${Math.round(s)} s`;
  const t = Math.round(s);
  return `${Math.floor(t / 60)} min ${t % 60} s`;
}
const mil = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR"));
const fases = (f: Fases | null) =>
  f ? `modelo ${f.modelo}% · ferramentas ${f.ferramentas}% · preparo ${f.preparo}%` : "—";

function Tabela({ titulo, coluna, linhas }: { titulo: string; coluna: string; linhas: Linha[] }) {
  return (
    <div className={CARTAO}>
      <h3 className="mb-2 font-display text-sm font-semibold text-foreground">{titulo}</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className={TH}>{coluna}</th><th className={TH}>Respostas</th><th className={TH}>Metade em até</th>
              <th className={TH}>10% passam de</th><th className={TH}>Onde foi o tempo</th>
              <th className={TH}>Tokens lidos</th><th className={TH}>Tokens escritos</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.chave} className="border-t border-border/30 text-foreground">
                <td className={TD}>{l.nome}</td><td className={TD}>{l.respostas}</td>
                <td className={TD}>{segundos(l.mediana_ms)}</td><td className={TD}>{segundos(l.p90_ms)}</td>
                <td className={cn(TD, "whitespace-nowrap text-muted-foreground")}>{fases(l.fases)}</td>
                <td className={TD}>{mil(l.tokens_lidos)}</td><td className={TD}>{mil(l.tokens_escritos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Velocidade({ desde, ate }: { desde: string; ate: string }) {
  const [r, setR] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setR(null);
    setErro(null);
    api<Relatorio>(`/analytics/velocidade?desde=${encodeURIComponent(desde)}&ate=${encodeURIComponent(ate)}`)
      .then((x) => { if (vivo) setR(x); })
      .catch((e) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [desde, ate]);

  const aviso = erro ?? (!r ? "Carregando..."
    : !r.ativo ? "A medição ainda não foi ativada no servidor."
    : r.geral.respostas === 0 ? "Nenhuma resposta medida neste período. A medição começou em 22/12/2026." : null);

  return (
    <section aria-labelledby="velocidade-titulo" className="space-y-4">
      <div>
        <h2 id="velocidade-titulo" className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
          <Gauge className="h-5 w-5 text-primary" /> Velocidade
        </h2>
        <p className="max-w-2xl text-xs text-muted-foreground">
          Da pergunta ao fim da resposta, nas conversas com pessoas. "Modelo" é a IA pensando e escrevendo,
          "ferramentas" é a consulta aos sistemas e "preparo" é o que vem antes. Tokens são a média por resposta.
        </p>
      </div>
      {aviso ? <p className={cn(CARTAO, "text-sm text-muted-foreground")}>{aviso}</p> : r && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              ["Metade das respostas em até", segundos(r.geral.mediana_ms), `${mil(r.geral.respostas)} respostas`],
              ["As 10% mais lentas passam de", segundos(r.geral.p90_ms), "da pergunta ao fim"],
              ["Tempo no modelo", r.geral.fases ? `${r.geral.fases.modelo}%` : "—",
                r.geral.fases ? `ferramentas ${r.geral.fases.ferramentas}% · preparo ${r.geral.fases.preparo}%` : ""],
            ].map(([rotulo, valor, extra]) => (
              <div key={rotulo} className={cn(CARTAO, "grid gap-0.5 py-4")}>
                <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{rotulo}</span>
                <span className="font-display text-2xl font-bold tabular-nums text-foreground">{valor}</span>
                <span className="text-[11px] text-muted-foreground">{extra}</span>
              </div>
            ))}
          </div>
          <Tabela titulo="Por agente" coluna="Agente" linhas={r.agentes} />
          <Tabela titulo="Por modelo" coluna="Modelo" linhas={r.modelos} />
        </>
      )}
    </section>
  );
}
