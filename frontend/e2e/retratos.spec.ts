/**
 * Retratos das telas para comparar o visual antes e depois de uma troca de
 * tema (Fase 0 do Design System da H&S, 09/12/2026). Só roda com
 * RETRATOS_DIR — fica fora do `npm run test:e2e`.
 *
 *   RETRATOS_DIR=~/projetos/hsos-visual/trabalho/antes npx playwright test e2e/retratos.spec.ts
 */
import { expect, test } from "@playwright/test";
import { ADMIN, apiFalsa, logado } from "./apoio";

const DIR = process.env.RETRATOS_DIR;
// O padrão da API falsa é `[]`, e a tela de perfil espera objeto ou erro: sem
// isto o retrato de Configurações era só o "Algo deu errado".
const MEDIDA = { respostas: 128, mediana_ms: 22_400, p90_ms: 58_000, fases: { modelo: 62, ferramentas: 27, preparo: 11 } };
const RESPOSTAS = {
  "GET /agents": { agents: [
    { id: "midas", name: "Midas", status: "online", model: "m" }, { id: "nina", name: "Nina", status: "online", model: "m" },
  ].map((a) => ({ channels: [], channelConfigs: [], tools: [], systemPrompt: "", tokensUsed: 0, sessions: 0, lastActive: "", lastChannel: "", ...a })) },
  "GET /bots/meu": { agent_id: "ana-bot", nome: "Guardi da Ana", prefixo: "Guardi", sufixo: "da Ana", avatar_url: null },
  "GET /bots/meu/combinado": { chamar_de: "Ana", carteira: "", estilo: "", resumo_hora: "07:30", silencio_de: "19:00", silencio_ate: "07:00" },
  "GET /analytics/velocidade": { ativo: true, geral: MEDIDA, modelos: [{ ...MEDIDA, chave: "m", nome: "deepseek-chat", tokens_lidos: 35200, tokens_escritos: 451 }],
    agentes: [{ ...MEDIDA, chave: "midas", nome: "Midas", tokens_lidos: 35200, tokens_escritos: 451 }] },
  "GET /conversations/midas": { has_more: false, messages: [
    { id: "00000000-0000-4000-8000-000000000001", agent_id: "midas", role: "user", content: "Quanto entrou ontem?", media: null, created_at: "2026-12-22T12:00:00.000Z" },
    { id: "00000000-0000-4000-8000-000000000002", agent_id: "midas", role: "agent", content: "Entraram **R$ 12.300** em 4 recebimentos.\n\n| Cliente | Valor |\n|---|---|\n| Acme | R$ 8.000 |\n| Beta | R$ 4.300 |", media: null, created_at: "2026-12-22T12:00:21.000Z" },
  ] },
};
const TELAS = [
  { rotulo: "chat", rota: "/chat?agent=midas" },
  { rotulo: "velocidade", rota: "/analytics?aba=velocidade" },
  { rotulo: "agentes", rota: "/agents" },
  { rotulo: "wiki", rota: "/base-de-conhecimento" },
  { rotulo: "configuracoes", rota: "/settings?tab=profile" },
];

for (const tema of ["light", "dark"] as const) {
  for (const t of TELAS) {
    test(`retrato ${t.rotulo} ${tema}`, async ({ page }) => {
      test.skip(!DIR, "sem RETRATOS_DIR");
      await page.addInitScript((v) => {
        localStorage.setItem("hsos-theme", v);
        for (const k of ["hsos:notifBannerDismissedAt","hsos:notifBannerIosDismissedAt","hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
      }, tema);
      await logado(page, ADMIN, RESPOSTAS);
      await page.goto(t.rota);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${DIR}/${t.rotulo}-${tema}.png` });
    });
  }
  test(`retrato login ${tema}`, async ({ page }) => {
    test.skip(!DIR, "sem RETRATOS_DIR");
    await page.addInitScript((v) => localStorage.setItem("hsos-theme", v), tema);
    await apiFalsa(page, { "GET /auth/status": { precisa_bootstrap: false } });
    await page.goto("/login");
    await expect(page.getByRole("button", { name: /entrar/i }).first()).toBeVisible();
    await page.screenshot({ path: `${DIR}/login-${tema}.png` });
  });
  test(`retrato celular ${tema}`, async ({ page }) => {
    test.skip(!DIR, "sem RETRATOS_DIR");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((v) => {
      localStorage.setItem("hsos-theme", v);
      for (const k of ["hsos:notifBannerDismissedAt","hsos:notifBannerIosDismissedAt","hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
    }, tema);
    await logado(page, ADMIN, RESPOSTAS);
    await page.goto("/chat?agent=midas");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${DIR}/celular-${tema}.png` });
  });
}
