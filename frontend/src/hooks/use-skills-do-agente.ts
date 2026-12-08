/**
 * As skills que o agente ENXERGA, para o menu "/" (spec 2026-12-08-menu-de-skills).
 *
 * Fonte: `GET /skills?agent_id=`, que pergunta ao gateway (`skills.status`,
 * campo `modelVisible`). Ficam só as nossas — `repositorio` (publicadas por
 * `scripts/publicar-skills.sh`) e `plataforma` (criadas na tela). As ~50
 * embutidas do OpenClaw (clima, canvas…) só poluiriam a lista.
 */
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { SkillDoMenu } from "@/lib/comando-do-chat";

interface SkillDaApi {
  slug?: string;
  name: string;
  description?: string | null;
  emoji?: string | null;
  origem?: string;
  agent_skills?: { agent_id: string }[];
}

const NOSSAS = new Set(["repositorio", "plataforma"]);

export function soAsDoAgente(lista: SkillDaApi[], agentId: string): SkillDoMenu[] {
  return lista
    .filter((s) => NOSSAS.has(s.origem ?? "") && (s.origem === "plataforma" || (s.agent_skills ?? []).some((a) => a.agent_id === agentId)))
    .map((s) => ({ slug: s.slug || s.name, nome: s.name, descricao: s.description ?? "", emoji: s.emoji }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

export function useSkillsDoAgente(agentId: string | null | undefined) {
  const { data } = useQuery({
    queryKey: ["skills-do-agente", agentId],
    queryFn: async () => soAsDoAgente(await api<SkillDaApi[]>(`/skills?agent_id=${encodeURIComponent(agentId!)}`), agentId!),
    enabled: !!agentId,
    staleTime: 10 * 60_000,
    retry: false,
  });
  return data ?? [];
}
