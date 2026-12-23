/* Editar o texto do efeito no próprio vídeo (10/10): dois cliques no texto da prévia abrem uma caixa ali mesmo.
   O efeito é desenhado em DOM (ou numa cena em iframe), sem dizer qual campo virou qual elemento: aqui se descobre
   o campo comparando o texto do elemento clicado (e dos que estão em volta dele, de dentro para fora) com o valor
   de cada campo de texto. Letra por letra, palavra por palavra ou em maiúsculas, o texto normalizado é o mesmo. */

export interface CampoDeTexto { chave: string; tipo: "texto" | "lista"; valor: string | string[] }

export const normalizarTexto = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** textos: do elemento clicado para fora (o próprio, o pai, o avô…). Devolve a chave do campo ou null. */
export function campoDoTextoClicado(campos: CampoDeTexto[], textos: string[]): string | null {
  const valores = campos.flatMap((c) => (Array.isArray(c.valor) ? c.valor : [c.valor])
    .map((v) => ({ chave: c.chave, n: normalizarTexto(String(v ?? "")) }))
    .filter((x) => x.n && x.n !== "-"));
  const ns = textos.map(normalizarTexto).filter(Boolean);
  // 1) o primeiro elemento (de dentro para fora) cujo texto é exatamente o de um campo
  for (const t of ns) { const igual = valores.find((v) => v.n === t); if (igual) return igual.chave; }
  // 2) o clicado é pedaço de um campo só (uma palavra do título, com o resto em outro elemento)
  const t = ns[0];
  if (t) {
    const contem = [...new Set(valores.filter((v) => v.n.includes(t)).map((v) => v.chave))];
    if (contem.length === 1) return contem[0];
  }
  return null;
}

/** Cena animada (iframe): a parte clicada com o mesmo nome de um campo de texto; senão o único campo de texto. */
export function campoDaParteDaCena(campos: { chave: string; tipo: string }[], parte: string | null): string | null {
  const textos = campos.filter((c) => c.tipo === "texto");
  if (parte) { const c = textos.find((x) => x.chave === parte); if (c) return c.chave; }
  return textos.length === 1 ? textos[0].chave : null;
}
