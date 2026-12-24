/* Quem fez um passo no vídeo (02/10): agente ("cora"), pessoa ("rodrigo") ou
   um app conectado em nome de alguém ("claude (rodrigo)", ver vps/estudio-video/oauth.mjs). */
/** "claude (rodrigo)" → { app: "claude", pessoa: "rodrigo" }; outro autor → null. */
export function autorDeConector(autor: string): { app: string; pessoa: string } | null {
  const m = /^(claude|conector) \((.+)\)$/.exec(autor);
  return m ? { app: m[1], pessoa: m[2] } : null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Nome para mostrar: "Claude (Rodrigo)", "Cora", "Rodrigo". */
export function nomeDoAutor(autor: string): string {
  const c = autorDeConector(autor);
  return c ? `${cap(c.app)} (${cap(c.pessoa)})` : cap(autor);
}

