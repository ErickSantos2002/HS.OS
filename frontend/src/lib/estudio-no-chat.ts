/**
 * Mensagem mandada pela conversa ao lado do editor (#2801): antes do texto, a Cora recebe onde a pessoa está: projeto,
 * ponto da agulha e o que está selecionado. É o que dá endereço ao "tira isso aqui". O balão mostra a linha como etiqueta.
 *
 * ⚠️ O começo `[dn.estudio · projeto` é contrato com `estudio-video/regras.md` ("Mensagem que vem de dentro do editor").
 */
const PADRAO = /^\[(?:dn\.estudio|Estúdio) · ([^\]\n]+)\]\n+/;

export interface OndeNoEstudio { projeto: string; nome: string; agulha: number; selecionado?: string }

const fmt = (t: number) => { const d = Math.round(Math.max(0, t) * 10); return `${Math.floor(d / 600)}:${((d % 600) / 10).toFixed(1).padStart(4, "0")}`; };

export function montarContextoDoEstudio(o: OndeNoEstudio): string {
  const partes = [`projeto ${o.projeto} ("${o.nome.replace(/[\]\r\n\u2028\u2029"]/g, " ")}")`, `agulha em ${fmt(o.agulha)} do vídeo final`];
  if (o.selecionado) partes.push(`selecionado: ${o.selecionado.replace(/[\]\r\n\u2028\u2029]/g, " ")}`);
  return `[dn.estudio · ${partes.join(" · ")}]`;
}

export function separarContextoDoEstudio(texto: string): { contexto: string; resto: string } | null {
  const m = PADRAO.exec(texto);
  return m ? { contexto: m[1], resto: texto.slice(m[0].length) } : null;
}

/** Só o que a pessoa escreveu. */
export const semContextoDoEstudio = (texto: string): string => separarContextoDoEstudio(texto)?.resto ?? texto;

/** A linha como a pessoa lê: nome do vídeo, ponto e o que estava marcado, sem os ids que são para a Cora. */
export function rotuloDoContexto(contexto: string): string {
  const m = /^projeto \S+ \("(.*?)"\) · agulha em (\d+:\d+)\.\d do vídeo final(?: · selecionado: (.*))?$/.exec(contexto);
  if (!m) return contexto;
  const s = m[3] ?? "";
  const marcado = /da cena "(.*)" \(/.exec(s)?.[1] ?? /^legenda "(.*)" \(/.exec(s)?.[1] ?? /^(tela de apoio|efeito|nota|pedaço)\b/.exec(s)?.[1];
  return [m[1].trim(), m[2], marcado].filter(Boolean).join(" · ");
}
