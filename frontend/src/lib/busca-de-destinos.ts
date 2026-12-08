/*
 * Busca do "Encaminhar" (item 1.7 do cartão 2880, 08/12/2026).
 *
 * Antes era "o nome contém o texto": "edu luna" não achava "Eduardo Silva de
 * Luna Filho", "comercial" não achava ninguém do setor, e a ordem era a
 * alfabética — quem começava com o digitado podia estar no meio da lista.
 * Agora: cada palavra digitada tem que começar alguma palavra do nome (ou do
 * departamento), em qualquer ordem, sem acento; e a nota decide a ordem.
 */
export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const palavras = (s: string) => semAcento(s).split(/[\s\-_.()]+/).filter(Boolean);

/**
 * Nota de um destino para a busca; `null` = não aparece. Menor é melhor:
 * 0 o nome começa com o digitado · 1 todas as palavras começam palavras do
 * nome · 2 o nome contém o digitado · 3 achou pelo departamento.
 */
export function notaDaBusca(nome: string, consulta: string, extra?: string | null): number | null {
  const q = semAcento(consulta.trim());
  if (!q) return 0;
  const n = semAcento(nome);
  if (n.startsWith(q)) return 0;
  const termos = palavras(q);
  const doNome = palavras(nome);
  const cobre = (lista: string[]) => termos.every((t) => lista.some((p) => p.startsWith(t)));
  if (cobre(doNome)) return 1;
  if (n.includes(q)) return 2;
  if (extra && cobre([...doNome, ...palavras(extra)])) return 3;
  return null;
}

/** Filtra e ordena pela nota; empate mantém a ordem de chegada. */
export function buscar<T>(itens: T[], consulta: string, nome: (i: T) => string, extra?: (i: T) => string | null | undefined): T[] {
  return itens
    .map((item, i) => ({ item, i, nota: notaDaBusca(nome(item), consulta, extra?.(item)) }))
    .filter((x) => x.nota !== null)
    .sort((a, b) => (a.nota! - b.nota!) || (a.i - b.i))
    .map((x) => x.item);
}
