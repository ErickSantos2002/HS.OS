/**
 * Fase 0 do novo visual (09/12/2026): a casa abre no claro e escreve em Plus
 * Jakarta Sans. Quem já tinha escolhido o escuro continua nele — a troca do
 * padrão não pode passar por cima de uma escolha da pessoa.
 */
import { expect, test } from "@playwright/test";
import { ADMIN, logado } from "./apoio";

test("sem escolha salva, abre no claro", async ({ page }) => {
  await logado(page, ADMIN);
  await page.goto("/chat");
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});

test("quem escolheu escuro continua no escuro", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hsos-theme", "dark"));
  await logado(page, ADMIN);
  await page.goto("/chat");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
});

test("o corpo usa Plus Jakarta Sans", async ({ page }) => {
  await logado(page, ADMIN);
  await page.goto("/chat");
  const fonte = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(fonte).toContain("Plus Jakarta Sans");
});

test("título não usa Rajdhani", async ({ page }) => {
  await logado(page, ADMIN);
  await page.goto("/agents");
  await expect(page.locator(".font-display").first()).toBeAttached();
  const fontes = await page.$$eval(".font-display", (els) => els.map((e) => getComputedStyle(e).fontFamily));
  for (const f of fontes) expect(f).not.toContain("Rajdhani");
});

/**
 * A cor primária guardada na tabela `branding` (`203 79% 44%` em produção)
 * era gravada inline no <html> e passava por cima da ponte nos dois temas: o
 * azul de ação do DS nunca aparecia, e no escuro ficava o azul do claro.
 */
for (const [tema, esperado] of [["light", "203 73% 38%"], ["dark", "203 72% 58%"]] as const) {
  test(`a cor do branding não passa por cima do azul de ação (${tema})`, async ({ page }) => {
    await page.addInitScript((v) => localStorage.setItem("hsos-theme", v), tema);
    await logado(page, ADMIN);
    await page.goto("/chat");
    await page.waitForTimeout(800);
    const primaria = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--primary").trim(),
    );
    expect(primaria).toBe(esperado);
  });
}
