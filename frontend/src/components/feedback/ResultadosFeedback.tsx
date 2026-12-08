/** Aba "Feedback" das Configurações (só admin): médias, respostas e pendentes. */
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PERGUNTAS, type Pesquisa } from "@/lib/feedback";

interface Resultados {
  rodada: string | null;
  medias: Record<Pesquisa, { media: number | null; n: number; por_pergunta: (number | null)[] }>;
  respostas: { pesquisa: Pesquisa; notas: number[]; comentario: string; criado_em: string; nome: string }[];
  pendentes: { nome: string; faltam: Pesquisa[] }[];
}
const NOME: Record<Pesquisa, string> = { hsos: "HS.OS", guardi: "Guardi" };

export function ResultadosFeedback() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["feedback-resultados"],
    queryFn: () => api<Resultados>("/feedback/resultados"),
  });
  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (!data?.rodada) return <p className="text-sm text-muted-foreground">Nenhuma pesquisa aberta.</p>;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {(["hsos", "guardi"] as Pesquisa[]).map((p) => (
          <div key={p} className="rounded-lg border border-border p-4">
            <p className="text-xs text-muted-foreground">{NOME[p]}</p>
            <p className="text-2xl font-semibold">{data.medias[p]?.media ?? "—"}</p>
            <p className="text-xs text-muted-foreground">média geral (1 a 5) · {data.medias[p]?.n ?? 0} respostas</p>
            <ul className="mt-3 space-y-1">
              {PERGUNTAS[p].map((texto, i) => (
                <li key={i} className="flex justify-between gap-3 text-xs">
                  <span className="text-muted-foreground">{texto}</span>
                  <span className="font-semibold tabular-nums">{data.medias[p]?.por_pergunta?.[i] ?? "—"}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {data.pendentes.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Ainda não responderam ({data.pendentes.length})</h3>
          <ul className="space-y-1 text-sm">
            {data.pendentes.map((p, i) => (
              <li key={i}>{p.nome} <span className="text-xs text-muted-foreground">— {p.faltam.map((f) => NOME[f]).join(" e ")}</span></li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3 className="mb-2 text-sm font-semibold">Respostas</h3>
        <ul className="space-y-3">
          {data.respostas.map((r, i) => (
            <li key={i} className="rounded-lg border border-border p-3 text-sm">
              <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                <span>{r.nome} · {NOME[r.pesquisa]}</span>
                <span>{new Date(r.criado_em).toLocaleString("pt-BR")}</span>
              </div>
              <p className="mb-1 text-xs text-muted-foreground tabular-nums">
                Notas: {r.notas.map((n, j) => `${j + 1}) ${n}`).join("  ")}
              </p>
              <p>{r.comentario}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
