/* Letras das animações do catálogo (28/11): cada família que o Remocn pede ao Google Fonts sai numa letra que o
   dn.estudio já tem (Inter, Space Mono ou DM Serif Display); a camada de marca troca pela letra do kit quando a
   animação aceita escolher a letra. */
export function fonteDaCena(familia: string) {
  return { fontFamily: familia, fonts: {}, unicodeRanges: {}, waitUntilDone: () => Promise.resolve() };
}
