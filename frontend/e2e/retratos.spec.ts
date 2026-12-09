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
const TELAS = [
  { rotulo: "chat", rota: "/chat" },
  { rotulo: "agentes", rota: "/agents" },
  { rotulo: "wiki", rota: "/base-de-conhecimento" },
  { rotulo: "configuracoes", rota: "/settings?tab=profile" },
];

for (const tema of ["light", "dark"] as const) {
  for (const t of TELAS) {
    test(`retrato ${t.rotulo} ${tema}`, async ({ page }) => {
      test.skip(!DIR, "sem RETRATOS_DIR");
      await page.addInitScript((v) => localStorage.setItem("hsos-theme", v), tema);
      await logado(page, ADMIN);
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
    await page.addInitScript((v) => localStorage.setItem("hsos-theme", v), tema);
    await logado(page, ADMIN);
    await page.goto("/chat");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${DIR}/celular-${tema}.png` });
  });
}
