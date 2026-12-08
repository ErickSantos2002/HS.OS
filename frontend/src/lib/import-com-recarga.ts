/* Pedaço do app carregado sob demanda (portado do DN.OS, 09/10): logo depois de
   um deploy, o navegador pode pedir um arquivo da versão anterior, que já não
   existe. Na primeira falha a página recarrega uma vez (pegando a versão nova);
   se falhar de novo, o erro segue. */
const CHAVE = "hsos:recarregou-por-modulo";

export function importComRecarga<T>(carregar: () => Promise<T>): () => Promise<T> {
  return () =>
    carregar().then(
      (m) => { try { sessionStorage.removeItem(CHAVE); } catch { /* sem storage */ } return m; },
      (erro) => {
        let ja = false;
        try { ja = sessionStorage.getItem(CHAVE) === "1"; sessionStorage.setItem(CHAVE, "1"); } catch { /* sem storage */ }
        if (!ja && /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i.test(String((erro as Error)?.message ?? erro))) {
          window.location.reload();
          return new Promise<T>(() => {});
        }
        throw erro;
      },
    );
}
