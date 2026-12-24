/**
 * Medida do editor com vídeo longo (#2801). Mede o pacote publicado, não o servidor de desenvolvimento, e sozinho na máquina:
 *
 *   VITE_API_URL=/api npx vite build --outDir <pasta>  &&  npx vite preview --outDir <pasta> --port 8095
 *   ESTUDIO_MEDIR=http://localhost:8095 npx playwright test e2e/estudio-medida.spec.ts
 */
import { expect, test } from "@playwright/test";
import { MotorFalso, projetoDeTeste } from "./motor-falso";

test.skip(!process.env.ESTUDIO_MEDIR, "defina ESTUDIO_MEDIR com o endereço do pacote publicado");
test.use({ viewport: { width: 1440, height: 900 }, baseURL: process.env.ESTUDIO_MEDIR });

test("vídeo de 12 min com 200 trechos: abre em 5 s e arrasta sem engasgar", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste({ trechos: 200, duracao: 720 }));
  const t0 = Date.now();
  await motor.abrir(page);
  await expect(page.locator(".estudio-tocar")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".estudio-clip--video").first()).toBeVisible();
  const abriu = Date.now() - t0;
  // o arraste é medido com a abertura terminada (miniaturas e som ainda chegando contariam como engasgo do arraste)
  await page.waitForTimeout(2000);
  const regua = (await page.locator(".estudio-tl__regua").boundingBox())!;
  await page.evaluate(() => {
    const w = window as unknown as { quadros: number[]; medir: boolean }; w.quadros = []; w.medir = true;
    let antes = performance.now();
    const passo = (t: number) => { w.quadros.push(t - antes); antes = t; if (w.medir) requestAnimationFrame(passo); };
    requestAnimationFrame((t) => { antes = t; requestAnimationFrame(passo); });
  });
  const y = regua.y + regua.height / 2, x = Math.max(regua.x, 100) + 60;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 0; i < 90; i++) await page.mouse.move(x + Math.sin(i / 14) * 500 + 500 * (i / 90), y);
  await page.mouse.up();
  const quadros = await page.evaluate(() => { const w = window as unknown as { quadros: number[]; medir: boolean }; w.medir = false; return w.quadros; });
  const pior = Math.max(...quadros), lentos = quadros.filter((q) => q > 50).map(Math.round);
  console.log(`12 min, 200 trechos: abriu em ${abriu} ms; ${quadros.length} quadros no arraste, pior ${pior.toFixed(0)} ms, acima de 50: [${lentos}]`);
  expect(abriu).toBeLessThanOrEqual(5000);
  expect(pior).toBeLessThanOrEqual(100);
});
