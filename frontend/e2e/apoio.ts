/**
 * API falsa dos E2E. Tudo que a tela pede em `/api/**` é respondido aqui —
 * nada sai para a rede, e um teste não depende de backend, banco ou gateway.
 *
 * Padrão: GET sem resposta própria devolve `[]` (a maioria das listas), o
 * resto `{}`. Rota que a tela precisa com forma certa entra em `respostas`.
 * Uma chamada não prevista que quebre a tela aparece como erro do teste, não
 * como timeout mudo: `chamadas` guarda o que foi pedido.
 */
import type { Page, Route } from "@playwright/test";
import { CHANGELOG } from "../src/data/changelog";

export const ADMIN = { id: "00000000-0000-4000-8000-000000000001", email: "admin@hs.test", nome: "Ada Admin", papel: "administrador" };
export const COLAB = { id: "00000000-0000-4000-8000-000000000002", email: "colab@hs.test", nome: "Caio Colab", papel: "colaborador" };

type Pessoa = typeof ADMIN;
type Resposta = unknown | ((route: Route, url: URL) => unknown);

/** JWT sem assinatura válida — a tela só lê `sub` e `exp`; quem valida é o servidor (falso aqui). */
export function tokenFalso(sub: string): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })}.x`;
}

/**
 * O que TODA tela autenticada pede ao abrir, com a forma que o código espera.
 * O `[]`/`{}` padrão derruba a aplicação inteira nestas (o ErrorBoundary mostra
 * "Algo deu errado"): branding sem cor, `/agents` sem `{agents}`, etc.
 */
const GLOBAIS: Record<string, Resposta> = {
  "GET /branding": {
    company_name: "Health & Safety", primary_color: "210 80% 50%", logo: "", logo_light: "",
    logo_dark: "", mark_light: "", mark_dark: "", favicon_url: "", pwa_icon_url: "",
  },
  "GET /agents": { agents: [] },
  "GET /agenda/lembretes/pendentes": { pendentes: [] },
  "GET /feedback/estado": { hsos: "ok", guardi: "ok", prazo: null },
  "GET /storage/listar/agent-files/avatars": { arquivos: [] },
};

export async function apiFalsa(page: Page, respostas: Record<string, Resposta> = {}) {
  respostas = { ...GLOBAIS, ...respostas };
  const chamadas: string[] = [];
  // O tempo real (/api/ws) não passa pelo page.route; sem isto o proxy do Vite
  // tenta a 8002 de verdade. Aceita e fica calado.
  await page.routeWebSocket(/\/ws(\?|$)/, () => {});
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const caminho = url.pathname.replace(/^\/api/, "");
    const chave = `${route.request().method()} ${caminho}`;
    chamadas.push(chave);
    const achada = respostas[chave] ?? respostas[caminho];
    if (achada !== undefined) {
      const corpo = typeof achada === "function" ? await (achada as (r: Route, u: URL) => unknown)(route, url) : achada;
      if (corpo === "_tratada") return;
      return route.fulfill({ json: corpo });
    }
    return route.fulfill({ json: route.request().method() === "GET" ? [] : {} });
  });
  return chamadas;
}

/** Entra já logado: token no localStorage antes do primeiro script da página. */
export async function logado(page: Page, quem: Pessoa, respostas: Record<string, Resposta> = {}) {
  // Versão marcada como vista: senão o "O que há de novo?" abre sozinho, cobre a
  // tela e esconde tudo atrás dele (aria-hidden) — os seletores somem.
  await page.addInitScript(([t, v]) => {
    localStorage.setItem("hsos.token", t);
    localStorage.setItem("hsos-novidades-vista", v);
  }, [tokenFalso(quem.id), CHANGELOG[0].version]);
  return apiFalsa(page, {
    "GET /auth/me": { id: quem.id, email: quem.email, nome: quem.nome, papel: quem.papel, avatar_url: null },
    "GET /auth/status": { precisa_bootstrap: false },
    "GET /profiles/me": { id: quem.id, email: quem.email, full_name: quem.nome, departamento: null, status: "active" },
    ...respostas,
  });
}
