/**
 * O editor do HS.Estúdio (#2801) no navegador de verdade, com o motor de mentira (`motor-falso.ts`).
 */
import { expect, test, type Page } from "@playwright/test";
import { MotorFalso, projetoDeTeste } from "./motor-falso";

test.use({ viewport: { width: 1440, height: 900 } });

const pronto = (page: Page) => expect(page.locator(".estudio-tocar")).toBeVisible({ timeout: 20_000 });

test("abre o vídeo com as seis abas, sem a chave de escrita no endereço", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/estudio/editar/capacete-1");
  const abas = page.getByRole("navigation", { name: "Catálogo" });
  for (const a of ["Mídia", "Edição", "Legendas", "Efeitos", "Transições", "Sons"]) {
    await abas.getByRole("button", { name: a }).click();
    if (process.env.RETRATOS_DIR) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.RETRATOS_DIR}/ed-${a}.png` }); }
  }
});

test("a Cora ao lado: a mensagem leva o ponto e a moldura acende com a versão dela", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  await page.getByRole("button", { name: "Cora", exact: true }).click();
  const campo = page.getByLabel("Mensagem para Cora");
  await expect(campo).toBeFocused();
  motor.mexer({ tipo: "renomear", nome: "Capacete certo" } as never);
  await expect(page.getByText("Cora está mexendo no vídeo")).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole("button", { name: "Capacete certo" })).toBeVisible();
  // atalhos do editor não valem dentro da conversa: "s" cortaria o vídeo
  const passos = motor.projeto.historico.length;
  await campo.pressSequentially("tira isso ");
  await page.waitForTimeout(1500);
  expect(motor.projeto.historico.length).toBe(passos);
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/ed-cora.png` });
  await campo.press("Enter");
  await expect(page.getByText("Capacete certo · 0:00")).toBeVisible();
  await expect(page.getByText(/dn\.estudio/)).toHaveCount(0);
  expect(motor.mensagens).toEqual(['[dn.estudio · projeto capacete-1 ("Capacete certo") · agulha em 0:00.0 do vídeo final]\n\ntira isso']);
});
