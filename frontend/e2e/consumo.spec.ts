/** Aba Consumo do Analytics (#2833): abre pelo endereço e mostra quem gastou e quem cresceu. */
import { expect, test } from "@playwright/test";
import { ADMIN, logado } from "./apoio";

const l = (nome: string, custo: number, antes: number) => ({ nome, custo, antes, tokens: 1000 });

test("consumo por setor, com teto do mês e quem mais cresceu", async ({ page }) => {
  await logado(page, ADMIN, {
    "GET /configuracoes/orcamento_ia": { value: { teto_mensal: 100, aviso_pct: 80 } },
    "GET /configuracoes/cotacao_dolar": { value: 5 },
    "GET /analytics/consumo": {
      total: { custo: 3, antes: 2, tokens: 3000, sem_preco: 0 }, mes: 12,
      setores: [l("Vendas", 2, 1), l("Rotinas da casa", 1, 1)],
      pessoas: [l("Ana Teste", 2, 1), l("Rotinas da casa", 1, 1)],
      tipos: [l("Conversa", 2, 1), l("Rotina", 1, 1)], agentes: [l("Nina", 3, 2)],
      cresceram: [{ ...l("Ana Teste", 2, 1), cresceu: 1 }],
      dias: [{ dia: "2026-12-20", setores: { Vendas: 1, "Rotinas da casa": 0.5 } }, { dia: "2026-12-21", setores: { Vendas: 1, "Rotinas da casa": 0.5 } }],
    },
  });
  await page.goto("/analytics?aba=consumo");
  await expect(page.getByText("(60%)")).toBeVisible();
  await expect(page.getByText(/de R\$\s5,00 para R\$\s10,00/)).toBeVisible();
  await expect(page.locator("[data-desenho] svg")).toBeVisible();
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/consumo.png`, fullPage: true });
});
