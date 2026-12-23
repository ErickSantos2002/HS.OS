/**
 * Link novo de um projeto do HS.Estúdio. Os assinados valem 7 dias e o cartão
 * fica na conversa para sempre; a API confere quem pode ver antes de pedir outro.
 * Um pedido por projeto serve todos os cartões dele por 5 minutos.
 */
import { api, ErroApi } from "@/lib/api";

export type ProblemaDoLink = "sem_acesso" | "sumiu" | "fora";
export type LinkNovo = { base: string } | { problema: ProblemaDoLink };

const VALE = 5 * 60_000;
const guardados = new Map<string, { quando: number; pedido: Promise<LinkNovo> }>();

export function esquecerLinks() { guardados.clear(); }

export function linkNovoDe(projeto: string): Promise<LinkNovo> {
  const g = guardados.get(projeto);
  if (g && Date.now() - g.quando < VALE) return g.pedido;
  const pedido = api<{ url: string }>(`/estudio/projetos/${encodeURIComponent(projeto)}/link`).then(
    (r): LinkNovo => ({ base: r.url }),
    (e): LinkNovo => {
      guardados.delete(projeto); // só o que deu certo fica guardado
      const status = e instanceof ErroApi ? e.status : 0;
      return { problema: status === 403 ? "sem_acesso" : status === 404 ? "sumiu" : "fora" };
    });
  guardados.set(projeto, { quando: Date.now(), pedido });
  return pedido;
}
