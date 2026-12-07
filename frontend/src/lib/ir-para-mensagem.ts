/**
 * Rolar até uma mensagem da conversa sem que a própria tela a desfaça.
 *
 * ⚠️ Rolar não basta. Desktop e celular "colam no fim": um ResizeObserver
 * devolve a tela ao fim da conversa sempre que algo muda de tamanho, enquanto a
 * pessoa está perto do fim. Clicar numa citação estando no fim e rolar suave
 * até ela deixava a cola ligada, e a primeira imagem que carregava no caminho
 * puxava a tela de volta — a pessoa via "a mais recente" no lugar da citada.
 * Foi o cartão #2749 (07/12/2026): três consertos na BUSCA da citada, nenhum
 * resolveu, porque a busca já acertava.
 *
 * Por isso quem chama entrega `travar` (desliga a cola) e `soltar` (devolve o
 * controle ao scroll da pessoa), e aqui se reafirma a posição depois dos
 * reflows — o mesmo que o link `?message=` do `ChannelChat` já fazia.
 */

export interface OpcoesDeIrParaMensagem {
  /** Desliga o "colar no fim". Chamada antes de rolar. */
  travar: () => void;
  /** Chamada quando a posição assentou. */
  soltar: () => void;
  /** Classes de destaque postas no alvo enquanto dura. */
  classes?: string[];
  /** Seletor, dentro do alvo, de quem recebe o destaque (a bolha, no celular). */
  destacarDentro?: string;
}

/** Reafirmações secas depois da rolagem suave: imagem e anexo resolvem tarde. */
const REAFIRMAR_MS = [350, 900];
const DURACAO_MS = 2000;

export function irParaMensagem(
  caixa: HTMLElement | null | undefined,
  id: string,
  opcoes: OpcoesDeIrParaMensagem,
): boolean {
  const seletor = `[data-message-id="${CSS.escape(id)}"]`;
  const el = caixa?.querySelector<HTMLElement>(seletor);
  if (!el) return false;

  opcoes.travar();
  el.scrollIntoView({ behavior: "smooth", block: "center" });

  const destacado = (opcoes.destacarDentro && el.querySelector<HTMLElement>(opcoes.destacarDentro)) || el;
  const classes = opcoes.classes ?? [];
  if (classes.length) destacado.classList.add(...classes);

  const reafirmar = REAFIRMAR_MS.map((ms) =>
    window.setTimeout(() => el.scrollIntoView({ behavior: "auto", block: "center" }), ms),
  );
  window.setTimeout(() => {
    reafirmar.forEach((t) => window.clearTimeout(t));
    if (classes.length) destacado.classList.remove(...classes);
    opcoes.soltar();
  }, DURACAO_MS);
  return true;
}
