/* Legendas (28/11): junta as palavras da fala em "páginas" de legenda. Mesmos nomes que as animações de legenda do
   Remocn chamam (createTikTokStyleCaptions, tipos Caption e TikTokPage). Escrito do zero a partir de como o Remocn usa
   e do que os testes dele esperam, sem olhar o código do Remotion.

   Regras de quebra de página, nesta ordem: a palavra anterior pediu quebra (pageBreakAfter: true, que o Remocn marca
   no fim de frase e na troca de quem fala); o silêncio desde a palavra anterior chegou a breakOnSilenceAfterMilliseconds;
   ou a palavra começa mais de combineTokensWithinMilliseconds depois do começo da página. */

export type Caption = {
  text: string;
  startMs: number;
  endMs: number;
  timestampMs: number | null;
  confidence: number | null;
  pageBreakAfter?: boolean;
};
export type TikTokToken = { text: string; fromMs: number; toMs: number };
export type TikTokPage = { text: string; startMs: number; durationMs: number; tokens: TikTokToken[] };

export function createTikTokStyleCaptions(o: {
  captions: Caption[];
  combineTokensWithinMilliseconds: number;
  breakOnSilenceAfterMilliseconds?: number;
}): { pages: TikTokPage[] } {
  const pages: TikTokPage[] = [];
  let atual: TikTokPage | null = null;
  let anterior: Caption | null = null;
  const fechar = () => {
    if (!atual) return;
    atual.text = atual.text.replace(/^\s+/, "").replace(/\s+$/, "");
    const ultimo = atual.tokens[atual.tokens.length - 1];
    atual.durationMs = ultimo ? ultimo.toMs - atual.startMs : 0;
    pages.push(atual);
    atual = null;
  };
  for (const c of o.captions) {
    const quebra = !atual || !anterior
      || anterior.pageBreakAfter === true
      || (o.breakOnSilenceAfterMilliseconds !== undefined && c.startMs - anterior.endMs >= o.breakOnSilenceAfterMilliseconds)
      || c.startMs - (atual as TikTokPage).startMs > o.combineTokensWithinMilliseconds;
    if (quebra) {
      fechar();
      atual = { text: "", startMs: c.startMs, durationMs: 0, tokens: [] };
    }
    const p = atual as TikTokPage;
    p.text += c.text;
    p.tokens.push({ text: c.text, fromMs: c.startMs, toMs: c.endMs });
    anterior = c;
  }
  fechar();
  return { pages };
}
