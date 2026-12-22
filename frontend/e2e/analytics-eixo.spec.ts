/** Analytics → Uso: os números do eixo cabem inteiros (#2893). */
import { expect, test } from "@playwright/test";
import { ADMIN, logado } from "./apoio";

test("tendência diária mostra a escala inteira, sem corte à esquerda", async ({ page }) => {
  const dia = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  await logado(page, ADMIN, {
    "GET /configuracoes/cotacao_dolar": { value: 5 },
    "GET /uso/eventos": [1, 2, 3, 4].map((n) => ({
      ts: dia(n), agent_id: "nina", model: "m", kind: "dm", label: null, total_tokens: n * 31_500_000, cost_usd: 1,
    })),
  });
  await page.goto("/analytics");
  const numeros = page.locator(".recharts-yAxis .recharts-cartesian-axis-tick-value");
  await expect(numeros.filter({ hasText: /\d\smi$/ }).first()).toBeVisible();
  // O texto que passa da borda esquerda do SVG é o que aparecia cortado.
  const sobra = await numeros.evaluateAll((els) => els.map((el) =>
    el.getBoundingClientRect().left - el.closest("svg")!.getBoundingClientRect().left));
  expect(Math.min(...sobra)).toBeGreaterThanOrEqual(0);
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/analytics-eixo.png`, fullPage: true });
});
