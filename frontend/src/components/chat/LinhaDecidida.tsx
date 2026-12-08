/**
 * Cartão já decidido vira uma linha — item 2.8 do cartão 2880 (no DN.OS, o
 * "Precisa de você" compacto de 21/11). Uma conversa com o Guardi acumula
 * dezenas de cartões de ação confirmados, cada um com campos e botões que não
 * servem mais; a linha diz o que foi e abre o cartão inteiro ao tocar.
 *
 * Só compacta o que JÁ chegou decidido ao abrir a conversa: o que a pessoa
 * acabou de confirmar fica aberto, com o resultado à vista.
 */
import { ChevronRight } from "lucide-react";

export function LinhaDecidida({ icone, texto, selo, corSelo, aoAbrir }: {
  icone: React.ReactNode;
  texto: string;
  selo: string;
  corSelo: string;
  aoAbrir: () => void;
}) {
  return (
    <button
      type="button"
      onClick={aoAbrir}
      title="Ver o cartão inteiro"
      className="mt-2 flex w-full max-w-xl items-center gap-2 rounded-lg border border-border/40 bg-card/50 px-3 py-1.5 text-left text-xs transition-colors hover:border-primary/40"
    >
      <span className="shrink-0 text-primary">{icone}</span>
      <span className="min-w-0 flex-1 truncate text-foreground/80">{texto}</span>
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${corSelo}`}>{selo}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
}

/** Fica `true` só se o primeiro estado carregado já era final. */
export function decididoAoAbrir(ref: { current: boolean | null }, final: boolean | null): boolean {
  if (ref.current === null && final !== null) ref.current = final;
  return ref.current === true;
}
