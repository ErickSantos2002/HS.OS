/**
 * O campo `model` do PATCH do agente (PK-14). `""` na tela = "Padrão do
 * Gateway". Desfixar manda `null` (o backend apaga a chave no gateway); sem
 * mudança não manda nada — mandar sempre gravaria um modelo concreto em agente
 * que herda, só por salvar o nome.
 */
export function campoModelo(salvo: string, escolhido: string): { model?: string | null } {
  if ((salvo || "") === (escolhido || "")) return {};
  return { model: escolhido || null };
}
