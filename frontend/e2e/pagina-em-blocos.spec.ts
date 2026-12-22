/**
 * A página que o agente publica em blocos (PK-25, #2816) abre sem login e sai
 * desenhada: era HTML escrito pelo modelo, cada uma com um visual.
 */
import { expect, test } from "@playwright/test";
import { apiFalsa } from "./apoio";

const BLOCOS = [
  { tipo: "texto", texto: "## Resumo\n\nReceita **acima** da meta." },
  { tipo: "kpis", itens: [{ rotulo: "Receita", valor: 152300, prefixo: "R$", variacao: 12 }] },
  { tipo: "barra", titulo: "Por mês", prefixo: "R$", dados: [{ nome: "Jan", valor: 120 }, { nome: "Fev", valor: 180 }] },
  { tipo: "tabela", titulo: "Clientes", colunas: ["Cliente", "Valor"], linhas: [["Acme", 1234.5], ["Beta", 90]] },
  { tipo: "callout", nivel: "alerta", texto: "Números **fictícios**, só para teste." },
  { tipo: "texto", texto: "<img src=x onerror=\"window.__rodou=1\"><script>window.__rodou=1</script>" },
];

test("blocos viram página desenhada, sem login e sem executar nada", async ({ page }) => {
  await apiFalsa(page, {
    "GET /artefatos/publicados/p1": { id: "p1", title: "Vendas de dezembro", views: 3, expires_at: null,
      html_content: JSON.stringify({ hsos_pagina: 1, blocos: BLOCOS }) },
  });
  await page.goto("/artifact/p1");
  await expect(page.getByRole("heading", { name: "Resumo" })).toBeVisible();
  await expect(page.getByText("Receita", { exact: true })).toBeVisible();
  await expect(page.locator("[data-desenho] svg")).toBeVisible();
  await expect(page.getByRole("cell", { name: "1.234,5" })).toBeVisible();
  // 22/12/2026: o aviso saía com os asteriscos, porque o agente escreve markdown em tudo.
  await expect(page.locator('[data-bloco="callout"] strong')).toHaveText("fictícios");
  await expect(page.getByText("**")).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(await page.evaluate(() => (window as { __rodou?: number }).__rodou)).toBeUndefined();
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/pagina-em-blocos.png` });
});
