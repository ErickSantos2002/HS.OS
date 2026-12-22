/**
 * Playwright do HS.OS — item 5.4 do cartão 2880 (09/12/2026).
 *
 * Era o config do Lovable (`lovable-agent-playwright-config`), pacote que nunca
 * esteve no package.json: nenhum E2E rodava. Este sobe o Vite numa porta só
 * dele e os testes falam com uma API FALSA (`e2e/apoio.ts`, por `page.route`):
 * roda sem backend, sem banco e sem gateway — e por isso não toca produção (o
 * `.env` local aponta para o banco de verdade).
 *
 *   npm run test:e2e            # headless
 *   npx playwright test --ui    # para depurar
 */
import { defineConfig, devices } from "@playwright/test";

const PORTA = 8091; // 8080 é o `npm run dev` do dia a dia; não disputar com ele

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORTA}`,
    trace: "retain-on-failure",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    // O service worker do PWA intercepta fetch e passaria por cima do page.route.
    serviceWorkers: "block",
  },
  // Usa o Google Chrome da máquina: o download do Chromium do Playwright travou
  // na extração no Fedora (09/12/2026, ~2h parado em "100%"), que não é SO
  // suportado oficialmente. Sem Chrome instalado: PW_CHROMIUM=1 e
  // `npx playwright install chromium --only-shell`.
  projects: [{
    name: "chrome",
    use: { ...devices["Desktop Chrome"], ...(process.env.PW_CHROMIUM ? {} : { channel: "chrome" }) },
  }],
  webServer: {
    command: `npx vite --port ${PORTA} --strictPort`,
    url: `http://localhost:${PORTA}`,
    // ⚠️ Endereço fixo: o `.env` de quem desenvolve pode apontar para a API de
    // produção, e aí o `page.route("**/api/**")` não pega nada — 10 testes
    // falhavam batendo no servidor de verdade (22/12/2026).
    env: { VITE_API_URL: "/api" },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
