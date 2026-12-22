const CURTO = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

/** "2 mi" no eixo do gráfico: por extenso, "2.000.000" não cabe e sai cortado. */
export const numeroDoEixo = (n: number) => CURTO.format(n);
