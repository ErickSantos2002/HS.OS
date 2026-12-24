/* O tempo e o texto que uma animação do catálogo comporta (#2801, 2.63.1). A régua do texto é o exemplo de
   textos-das-cenas.json, que foi conferido a olho; é aviso, não recusa: quem decide é a foto do quadro. */
import PALCO from "./catalogo-palco.json";
import TEXTOS from "./textos-das-cenas.json";

const segundosDe = (chave: string) => { const d = (PALCO as Record<string, { q: number; fps: number }>)[chave]; return d ? d.q / d.fps : 0; };
const numero = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** Todos os textos, com o nome do campo onde estão ("steps.title"). */
function textosDe(v: unknown, campo = ""): [string, string][] {
  if (typeof v === "string") return [[campo, v]];
  if (Array.isArray(v)) return v.flatMap((x) => textosDe(x, campo));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => textosDe(x, campo ? `${campo}.${k}` : k));
  return [];
}

/** O que a Cora precisa saber antes de mostrar: `segundos` é a duração do efeito; `cheia`, se não há moldura. */
export function avisosDaCena(chave: string, props: unknown, segundos: number, cheia: boolean): string[] {
  const natural = segundosDe(chave);
  if (!natural) return [];
  const avisos: string[] = [], precisa = natural + (cheia ? 0 : 0.5);
  if (segundos < precisa - 0.25) avisos.push(`${chave} dura ${numero(precisa)} s e está com ${numero(segundos)} s: o fim dela fica cortado. Aumente a duração ou use uma animação mais curta`);
  let dados = props;
  if (typeof props === "string") { try { dados = JSON.parse(props); } catch { dados = null; } }
  const maior = new Map<string, number>();
  for (const [campo, t] of textosDe((TEXTOS as Record<string, unknown>)[chave])) maior.set(campo, Math.max(maior.get(campo) ?? 0, t.length));
  const longos = textosDe(dados).filter(([campo, t]) => { const m = maior.get(campo); return m !== undefined && t.length > Math.max(m * 1.5, m + 6); });
  if (longos.length) avisos.push(`${chave}: texto bem maior que o que ela comporta (${longos.map(([campo, t]) => `${campo} "${t.slice(0, 60)}", até uns ${Math.floor(Math.max(maior.get(campo)! * 1.5, maior.get(campo)! + 6))} caracteres`).join("; ")}). Encurte ou troque de animação, e confira com olhar`);
  return avisos;
}
