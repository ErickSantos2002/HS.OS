/** Quem usa o HS.Estúdio: `null` até a API responder. Esconder não protege; quem fecha a porta é a API. */
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface AcessoAoEstudio { pode: boolean; admin: boolean; instalado: boolean }

export function useAcessoAoEstudio(perguntar = true): AcessoAoEstudio | null {
  const { data } = useQuery({
    queryKey: ["estudio-acesso"],
    queryFn: () => api<AcessoAoEstudio>("/estudio/acesso"),
    enabled: perguntar,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return data ?? null;
}
