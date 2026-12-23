/** Os vídeos e as pastas do HS.Estúdio, ao vivo. A API só manda o que a pessoa pode ver. */
import { useEffect, useMemo } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { preparar, type Pasta, type PessoaDoEstudio, type ProjetoDoServico } from "@/lib/estudio-projetos";
import { assinarTabela } from "@/lib/realtime";

const buscar = <T,>(caminho: string) => () => api<T>(`/estudio/${caminho}`);

export function useEstudio(ligado: boolean) {
  const qc = useQueryClient();
  // o que a máquina de vídeo faz sozinha (analisar, exportar) não passa pelo banco: aí a tela pergunta
  const videos = useQuery({
    queryKey: ["estudio", "projetos"], enabled: ligado, retry: false,
    queryFn: buscar<{ projetos: ProjetoDoServico[]; guardar_dias: number | null }>("projetos"),
    refetchInterval: (q) => (q.state.data?.projetos.some((p) => p.etapa === "analisando" || p.exportando) ? 10_000 : false),
  });
  const pastas = useQuery({ queryKey: ["estudio", "pastas"], enabled: ligado, retry: false, queryFn: buscar<{ pastas: Pasta[] }>("pastas") });
  const pessoas = useQuery({ queryKey: ["estudio", "pessoas"], enabled: ligado, retry: false, queryFn: buscar<{ pessoas: PessoaDoEstudio[]; eu: string }>("pessoas") });
  useEffect(() => (ligado ? assinarTabela("estudio", () => { void qc.invalidateQueries({ queryKey: ["estudio"] }); }) : undefined), [ligado, qc]);

  const lista = useMemo(() => preparar(videos.data?.projetos ?? []), [videos.data]);
  return {
    videos: lista, guardarDias: videos.data?.guardar_dias ?? null,
    carregando: videos.isPending, fora: videos.isError && !videos.data, desatualizado: videos.isError && !!videos.data,
    pastas: pastas.data?.pastas ?? [], pessoas: pessoas.data?.pessoas ?? [], eu: pessoas.data?.eu ?? null,
    recarregar: () => qc.invalidateQueries({ queryKey: ["estudio"] }),
  };
}

type Mudanca = Partial<Pick<ProjetoDoServico, "nome" | "pasta_id" | "arquivado">>;
type MudancaDePasta = Partial<Pick<Pasta, "nome" | "cor" | "visibilidade" | "pessoas" | "pai_id">>;
interface Guardado { projetos: ProjetoDoServico[]; guardar_dias: number | null }

/** O que a tela muda. Aparece na hora; se a API recusar, volta e diz o motivo. Cada ação devolve se deu certo. */
export function useAcoesDoEstudio() {
  const qc = useQueryClient();
  return useMemo(() => {
    const fazer = async <T,>(caminho: string, method: string, body?: unknown): Promise<T | null> => {
      try { return await api<T>(`/estudio/${caminho}`, { method, body }); }
      catch (e) { toast.error(e instanceof Error ? e.message : "Não deu certo. Tente de novo."); return null; }
      finally { void qc.invalidateQueries({ queryKey: ["estudio"] }); }
    };
    const naTela = <T,>(chave: string, f: (v: T) => T) => qc.setQueryData<T>(["estudio", chave], (v) => (v ? f(v) : v));
    const video = (id: string) => `projetos/${encodeURIComponent(id)}`;
    return {
      mudarVideo(id: string, m: Mudanca) {
        naTela<Guardado>("projetos", (v) => ({ ...v, projetos: v.projetos.map((p) => (p.projeto === id ? { ...p, ...m } : p)) }));
        return fazer<object>(video(id), "PATCH", m).then(Boolean);
      },
      async apagarVideo(id: string) {
        const r = await fazer<{ lixeira_dias: number | null }>(video(id), "DELETE");
        if (r) toast.success("Vídeo na lixeira", { description: `Dá para restaurar por ${r.lixeira_dias ?? 15} dias.` });
        return !!r;
      },
      exportar: (id: string, qualidade: "alta" | "leve") => fazer<{ ja_estava: boolean }>(`${video(id)}/exportar`, "POST", { qualidade }),
      criarPasta: (p: MudancaDePasta) => fazer<Pasta>("pastas", "POST", p),
      mudarPasta(id: string, m: MudancaDePasta) {
        naTela<{ pastas: Pasta[] }>("pastas", (v) => ({ pastas: v.pastas.map((p) => (p.id === id ? { ...p, ...m } : p)) }));
        return fazer<object>(`pastas/${id}`, "PATCH", m).then(Boolean);
      },
      apagarPasta: (id: string) => fazer<object>(`pastas/${id}`, "DELETE").then(Boolean),
      restaurar: (item: string) => fazer<object>(`lixeira/${encodeURIComponent(item)}/restaurar`, "POST").then(Boolean),
      apagarDeVez: (item: string) => fazer<object>(`lixeira/${encodeURIComponent(item)}`, "DELETE").then(Boolean),
    };
  }, [qc]);
}
export type AcoesDoEstudio = ReturnType<typeof useAcoesDoEstudio>;
