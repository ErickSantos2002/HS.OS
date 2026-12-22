/**
 * O que a conversa DESENHA na resposta do agente (cartões 2654, 2815, 2817,
 * 2823, 2811). Ficaram "prontos" em 08/12/2026 só com teste de unidade, e em
 * 22/12 o primeiro gráfico pedido de verdade saiu como código na tela.
 */
import { expect, test } from "@playwright/test";
import { ADMIN, logado } from "./apoio";

const AGENTE = {
  id: "midas", name: "Midas", status: "online", model: "m", channels: [], channelConfigs: [], tools: [],
  systemPrompt: "", tokensUsed: 0, sessions: 0, lastActive: "", lastChannel: "",
};
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const msg = (n: number, role: string, content: string, extra = {}) => ({
  id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`, agent_id: "midas", role, content,
  media: null, created_at: new Date(Date.now() - (60 - n) * 1000).toISOString(), ...extra,
});
const DOC = "11111111-1111-4111-8111-111111111111";
const MENSAGENS = [
  msg(1, "user", "me mostra tudo"),
  msg(11, "agent", '```chart\n{"type":"bar","title":"Tarefas por semana","labels":["04/01","11/01"],"datasets":[{"label":"Tarefas","data":[8,3]}]}\n```'),
  msg(12, "agent", '```chart\n{"tipo":"kpis","itens":[{"rotulo":"Faturamento","valor":441712.8,"prefixo":"R$"}]}\n```'),
  msg(13, "agent", "```mermaid\nflowchart LR\n  A[Pedido] --> B[Entrega]\n```"),
  msg(14, "agent", "Três fotos.", { media: [1, 2, 3].map((i) => ({ type: "image", url: PIXEL, name: `foto-${i}.png`, mimeType: "image/png" })) }),
  msg(14.5, "agent", "Entraram R$ 12.300.", { media: [{ type: "conversa_agentes", agente: "nina", name: "Consulta a Nina", para: "Nina",
    pergunta: "Quanto entrou ontem?", resposta: "Foram **R$ 12.300** em 4 recebimentos." }] }),
  msg(15, "agent", `Criei o documento: https://hsos.healthsafetytech.com/base-de-conhecimento?doc=${DOC}`),
  msg(16, "agent", '```opcoes\n{"pergunta":"Qual cliente?","opcoes":["Acme","Beta"]}\n```'),
];

const SKILLS = [{ id: "faturamento", slug: "faturamento", name: "faturamento", description: "Quanto faturou", origem: "repositorio", agent_skills: [{ agent_id: "midas" }] }];

test("gráfico, indicadores, diagrama, imagens e botões aparecem desenhados", async ({ page }) => {
  await logado(page, ADMIN, {
    "GET /agents": { agents: [AGENTE] },
    [`GET /wiki/documentos/${DOC}`]: { id: DOC, space_id: DOC, title: "Procedimento de teste", content: "Começo do texto.", updated_at: "2026-12-22T12:00:00Z" },
    "GET /skills/catalogo": SKILLS, "GET /skills": SKILLS,
    "GET /conversations/midas": { messages: MENSAGENS, has_more: false },
  });
  await page.goto("/chat?agent=midas");
  await expect(page.getByText("me mostra tudo").first()).toBeVisible();
  await page.waitForTimeout(3000);
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/conversa-rica.png` });
  // A conversa entre agentes fica fechada até alguém querer conferir (#2997).
  const troca = page.locator("details", { hasText: "Resposta de Nina" });
  await expect(troca.getByText("Quanto entrou ontem?")).toBeHidden();
  await troca.locator("summary").click();
  await expect(troca.getByText("Quanto entrou ontem?")).toBeVisible();
  await expect(troca.locator("strong")).toHaveText("R$ 12.300");
  await expect(page.getByRole("button", { name: "Acme" })).toBeVisible();
  await expect(page.getByText(/R\$ 441,7 mil/).first()).toBeAttached();
  await expect(page.locator("canvas, svg[id^='mermaid'], [data-echarts], ._echarts_instance_").first()).toBeAttached();
  await expect(page.getByText(/"datasets"|flowchart LR/)).toHaveCount(0);
  await expect(page.getByText("Procedimento de teste")).toBeVisible();
  await expect(page.getByTitle("Tempo que o agente levou para responder").first()).toBeAttached();

  // Menu "/" do especialista (2824) e o "Mais" com os outros sistemas (2836).
  await page.locator("textarea").first().fill("/fat");
  await expect(page.getByText("Quanto faturou")).toBeVisible();
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/menu-skills.png` });
});
