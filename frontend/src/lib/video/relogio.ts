/* Relógio da prévia (06/10): o tempo tocando, a cada quadro, sem passar pelo estado da página. Antes o player
   avisava a página 60 vezes por segundo e a página inteira (linha do tempo com cada palavra, painel de ajustes)
   se redesenhava a cada quadro: a prévia engasgava.
   06/12 (auditoria, prévia firme): tocando, a página não recebe mais o tempo nenhuma vez — só ao pausar e no fim.
   Antes ainda eram 5×/s, e cada aviso redesenhava a página, a linha do tempo e o painel no meio da reprodução.
   Quem precisa do tempo tocando escuta aqui (a agulha, o aviso do fundo) ou pergunta na hora (`agora`: corte,
   efeito novo, capa, pedido ao mind). */
type Ouvinte = (t: number) => void;
const ouvintes = new Set<Ouvinte>();
const ouvintesDoPlay = new Set<(tocando: boolean) => void>();
let ultimo = 0;
let ativo = false;

export const relogioDaPrevia = {
  avisar(t: number) { ultimo = t; ouvintes.forEach((f) => f(t)); },
  ouvir(f: Ouvinte) { ouvintes.add(f); return () => { ouvintes.delete(f); }; },
  /** O player liga ao começar a tocar e desliga ao parar. */
  tocar(sim: boolean) { if (ativo === sim) return; ativo = sim; ouvintesDoPlay.forEach((f) => f(sim)); },
  get tocando() { return ativo; },
  /** Avisa quando a prévia começa ou para de tocar. */
  ouvirPlay(f: (tocando: boolean) => void) { ouvintesDoPlay.add(f); return () => { ouvintesDoPlay.delete(f); }; },
  /** Tocando, o tempo do último quadro; parado, o tempo que a página mostra (`parado`). */
  agora(parado: number) { return ativo ? ultimo : parado; },
};

/** Laço das amostras do catálogo (06/12): anima só com a amostra na tela e a prévia parada. Tocando, as dezenas
    de miniaturas animadas disputavam cada quadro com o vídeo. Devolve a função que desliga. */
export function lacoDeAmostra(el: Element, quadro: (agora: number) => void): () => void {
  let id = 0, visivel = typeof IntersectionObserver === "undefined", rodando = false;
  const passo = (agora: number) => { if (!rodando) return; quadro(agora); id = requestAnimationFrame(passo); };
  const conferir = () => {
    const deve = visivel && !ativo;
    if (deve && !rodando) { rodando = true; id = requestAnimationFrame(passo); }
    if (!deve && rodando) { rodando = false; cancelAnimationFrame(id); }
  };
  const olhar = typeof IntersectionObserver === "undefined" ? null
    : new IntersectionObserver(([e]) => { visivel = e.isIntersecting; conferir(); });
  olhar?.observe(el);
  const sair = relogioDaPrevia.ouvirPlay(conferir);
  conferir();
  return () => { olhar?.disconnect(); sair(); rodando = false; cancelAnimationFrame(id); };
}
