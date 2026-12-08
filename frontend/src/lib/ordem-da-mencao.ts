/**
 * Ordem da lista do "@" — item 3.4 do cartão 2880 (PK-27, achado 03-22).
 * "@Ma" mostrava Sigma antes de Malu: o filtro era só `includes`, na ordem
 * de chegada, e o primeiro da lista é o que o Enter escolhe. Quem COMEÇA com
 * o digitado vem antes de quem só contém; acento não conta.
 */
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filtrarMencoes<T extends { name: string }>(opcoes: T[], consulta: string): T[] {
  const q = norm(consulta);
  if (!q) return opcoes;
  const comeca: T[] = [];
  const palavra: T[] = [];
  const contem: T[] = [];
  for (const o of opcoes) {
    const n = norm(o.name);
    if (n.startsWith(q)) comeca.push(o);
    else if (n.split(/\s+/).some((p) => p.startsWith(q))) palavra.push(o);
    else if (n.includes(q)) contem.push(o);
  }
  return [...comeca, ...palavra, ...contem];
}
