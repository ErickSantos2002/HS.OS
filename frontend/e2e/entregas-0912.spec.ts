/**
 * O que entrou em 09/12/2026 no cartão 2880, visto de ponta a ponta:
 * - 4.8: o Manual abre com o setor da pessoa e "Levar ao Guardi" chega ao campo
 *   da conversa com o Guardi, sem enviar;
 * - 4.7: a aba Erros do Analytics mostra o que a API devolve;
 * - 5.1: os endereços das telas aposentadas caem no chat, e o menu não as mostra.
 */
import { expect, test } from "@playwright/test";
import { ADMIN, COLAB, logado } from "./apoio";

const GUARDI = { id: "caio-bot", name: "Caio Bot", model: "deepseek/deepseek-chat", workspace: "", allowedUserIds: [COLAB.id] };

test("Manual: setor da pessoa primeiro e o pedido vai para o campo do Guardi", async ({ page }) => {
  const chamadas = await logado(page, COLAB, {
    "GET /profiles/me": { id: COLAB.id, email: COLAB.email, full_name: COLAB.nome, departamento: "EXPEDIÇÃO", status: "active" },
    "GET /bots/meu": { agent_id: GUARDI.id, nome: GUARDI.name, prefixo: "Caio", sufixo: "Bot", avatar_url: null },
    "GET /agents": { agents: [GUARDI] },
  });
  await page.goto("/settings?tab=manual");
  await expect(page.getByText("Manual do HS.OS", { exact: true })).toBeVisible();
  const meu = page.locator("details", { hasText: "seu setor" });
  await expect(meu).toContainText("Expedição");

  await meu.getByText("Levar ao Guardi").first().click();
  await expect(page).toHaveURL(/\/chat\?agent=caio-bot/);
  await expect(page.locator("textarea").first()).toHaveValue(/Quais caixas estão em cada fase agora\?/);
  // Levar ao Guardi não envia: nenhum /send saiu (o /recuperar é o chat abrindo).
  expect(chamadas.filter((c) => /^POST \/conversations\/.*\/send/.test(c))).toEqual([]);
});

test("colaborador não vê a Documentação técnica; o link antigo abre o Manual", async ({ page }) => {
  await logado(page, COLAB);
  await page.goto("/settings?tab=documentation");
  await expect(page.getByText("Manual do HS.OS", { exact: true })).toBeVisible();
  await expect(page.getByText("Documentação técnica")).toHaveCount(0);
});

test("Analytics → Erros mostra o relatório", async ({ page }) => {
  await logado(page, ADMIN, {
    "GET /analytics/erros": {
      resumo: { erros: 3, pedidos: 120, pessoas: 2 },
      anterior: { erros: 1, pedidos: 100 },
      grupos: [{ motivo: "billing", rotulo: "Provedor de IA sem crédito", agente: "iris", nome: "Iris",
                 recurso: "chat", vezes: 3, pessoas: 2, ultima: "2026-12-09T12:00:00Z" }],
      lista: [{ id: "e1", quando: "2026-12-09T12:00:00Z", agente: "iris", nome: "Iris", recurso: "chat",
                motivo: "billing", rotulo: "Provedor de IA sem crédito", detalhe: null, referencia: null, pessoa: "Caio Colab" }],
    },
  });
  await page.goto("/analytics?aba=erros");
  await expect(page.getByText("Provedor de IA sem crédito").first()).toBeVisible();
  await expect(page.getByText("2,5%")).toBeVisible(); // 3 de 120
  await expect(page.getByRole("table").first()).toContainText("Provedor de IA sem crédito");
  await expect(page.getByRole("table").nth(1)).toContainText("Caio Colab");
});

for (const antigo of ["/tasks", "/arenas", "/arenas/123", "/automacoes"]) {
  test(`endereço aposentado ${antigo} cai no chat`, async ({ page }) => {
    await logado(page, ADMIN);
    await page.goto(antigo);
    await expect(page).toHaveURL(/\/chat/);
  });
}

test("o menu não mostra as telas aposentadas", async ({ page }) => {
  await logado(page, ADMIN);
  await page.goto("/chat");
  await expect(page.locator('a[href="/chat"]').first()).toBeVisible();
  for (const rota of ["/tasks", "/arenas", "/automacoes"]) {
    await expect(page.locator(`a[href="${rota}"]`)).toHaveCount(0);
  }
});
