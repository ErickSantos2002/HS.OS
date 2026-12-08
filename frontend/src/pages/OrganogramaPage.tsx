import { useQuery } from "@tanstack/react-query";
import { Loader2, Network } from "lucide-react";
import { api } from "@/lib/api";
import Organograma, { type DadosDoOrganograma } from "@/components/organograma/Organograma";

export default function OrganogramaPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["organograma"],
    queryFn: () => api<DadosDoOrganograma>("/times/organograma"),
    staleTime: 5 * 60_000,
  });
  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-primary/15 flex items-center justify-center"><Network className="h-5 w-5 text-primary" /></div>
        <div>
          <h1 className="text-lg font-display font-bold text-foreground">Organograma</h1>
          <p className="text-xs text-muted-foreground">Quem está em cada setor, com o seu Guardi</p>
        </div>
      </div>
      {isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
      {error && <p className="text-sm text-destructive">Não consegui carregar o organograma.</p>}
      {data && <Organograma dados={data} />}
    </div>
  );
}
