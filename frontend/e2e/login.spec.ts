/**
 * Entrada no sistema. O que tranca: sem token, qualquer rota cai no login; o
 * login por senha grava o token e leva ao chat.
 */
import { expect, test } from "@playwright/test";
import { ADMIN, apiFalsa, tokenFalso } from "./apoio";

test("sem sessão, /chat leva ao login", async ({ page }) => {
  await apiFalsa(page, { "GET /auth/status": { precisa_bootstrap: false } });
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: /entrar/i })).toBeVisible();
});

test("login por senha entra no chat", async ({ page }) => {
  let logou = false;
  await apiFalsa(page, {
    "GET /auth/status": { precisa_bootstrap: false },
    "POST /auth/login": () => { logou = true; return { access_token: tokenFalso(ADMIN.id) }; },
    "GET /auth/me": async (route) => {
      if (!logou) { await route.fulfill({ status: 401, json: { detail: "Autenticação necessária." } }); return "_tratada"; }
      return { id: ADMIN.id, email: ADMIN.email, nome: ADMIN.nome, papel: ADMIN.papel, avatar_url: null };
    },
  });
  await page.goto("/login");
  await page.getByLabel(/e-?mail/i).fill(ADMIN.email);
  await page.getByLabel(/senha/i).fill("qualquer-coisa");
  await page.getByRole("button", { name: /entrar/i }).click();
  await expect(page).toHaveURL(/\/chat/);
  expect(await page.evaluate(() => localStorage.getItem("hsos.token"))).toBeTruthy();
});

test("API fora do ar avisa em linguagem de gente, sem falar em Lovable", async ({ page }) => {
  // Até 22/12/2026 a queda da API mostrava "Instalação incompleta… peça o deploy
  // no Lovable" a qualquer colega: aviso do sistema de origem, que aqui não existe.
  await apiFalsa(page, {
    "GET /auth/status": async (route) => {
      await route.fulfill({ status: 502, body: "" });
      return "_tratada";
    },
  });
  await page.goto("/login");
  await expect(page.getByText("Serviço temporariamente indisponível")).toBeVisible();
  await expect(page.getByText(/Lovable|Instalação incompleta/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /entrar/i }).first()).toBeVisible();
});
