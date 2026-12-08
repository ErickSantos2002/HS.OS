/**
 * Menu "/" de skills na conversa com agente — spec 2026-12-08-menu-de-skills
 * (PK-33, item 1.4 do cartão 2880). Portado do DN.OS (`comando-do-chat.ts`).
 *
 * O "/" abre o menu no começo da mensagem ou depois de um espaço, até o cursor
 * — quem escreve o pedido primeiro e lembra da skill depois também vê a lista.
 * "e/ou", "12/10" e "https://" não abrem: o "/" precisa vir depois de espaço.
 */
export interface ComandoEmAndamento {
  /** Onde está o "/". */
  inicio: number;
  /** O que filtra a lista (o que vem depois do "/", até o cursor). */
  consulta: string;
}

export function comandoEmAndamento(texto: string, cursor: number): ComandoEmAndamento | null {
  const ate = texto.slice(0, Math.max(0, cursor));
  if (ate.includes("\n")) return null;
  const m = /(^|\s)\/([\p{L}\d_.-]*)$/u.exec(ate);
  if (!m) return null;
  return { inicio: m.index + m[1].length, consulta: m[2] };
}

/** O texto sem o "/filtro" em andamento: o resto vira o pedido. */
export function textoSemOComando(texto: string, c: ComandoEmAndamento): string {
  const antes = texto.slice(0, c.inicio).trimEnd();
  const depois = texto.slice(c.inicio + 1 + c.consulta.length).trimStart();
  return [antes, depois].filter(Boolean).join(" ");
}

/**
 * A mensagem que vai ao agente. ⚠️ O ponteiro explícito é o ponto: "skill
 * publicada não é skill usada" — a `iris` enxergava a `faturamento` e respondeu
 * do jeito antigo, 48% acima (CLAUDE.md, 14/08/2026). Fica visível na bolha de
 * propósito: quem lê a conversa depois sabe que a resposta saiu da skill.
 */
export function pedidoComSkill(slug: string, texto: string): string {
  const t = texto.trim();
  return t ? `Use a skill \`${slug}\` para responder: ${t}` : `Use a skill \`${slug}\`.`;
}

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export interface SkillDoMenu {
  slug: string;
  nome: string;
  descricao: string;
  emoji?: string | null;
}

export function filtrarSkills(skills: SkillDoMenu[], consulta: string): SkillDoMenu[] {
  const f = normalizar(consulta);
  return skills.filter((s) => !f || normalizar(`${s.nome} ${s.slug} ${s.descricao}`).includes(f)).slice(0, 12);
}
