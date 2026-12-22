/**
 * Retratos do que a tela vazia esconde: cartões de aprovação, gravação de
 * áudio, mapa de agentes, agenda com itens, painel dentro do celular e as
 * novidades. Só roda com RETRATOS_DIR, como o `retratos.spec.ts`.
 */
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, logado } from "./apoio";

const DIR = process.env.RETRATOS_DIR;
const CANAL = "00000000-0000-4000-8000-0000000000c1";
const agente = (id: string, status: string) => ({ id, name: id[0].toUpperCase() + id.slice(1), status, model: "deepseek-chat", channels: [], channelConfigs: [],
  tools: [], systemPrompt: "", tokensUsed: 0, sessions: 0, lastActive: new Date().toISOString(), lastChannel: "" });
const hora = (h: number) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const msg = (n: number, role: string, content: string, media: unknown = null) => ({ id: `00000000-0000-4000-8000-0000000003${n}`, agent_id: "midas", role, content, media,
  created_at: new Date(Date.now() - (60 - n) * 1000).toISOString() });
const RESPOSTAS = {
  "GET /agents": { agents: [agente("nina", "active"), agente("midas", "active"), agente("radar", "inactive"), agente("lia", "recent"), agente("hermes", "error")] },
  "GET /profiles": [{ id: ADMIN.id, email: ADMIN.email, full_name: ADMIN.nome, avatar_url: null, status: "active", departamento: "TI", cargo: "Analista" },
    { id: "b", email: "bia@hs.test", full_name: "Bia Teste", avatar_url: null, status: "active", departamento: "Vendas", cargo: "Vendas" }],
  "GET /conversations/midas": { has_more: false, messages: [msg(10, "user", "Manda o e-mail e avisa o administrador"),
    msg(11, "agent", "Preparei os dois:", [{ type: "email_aprovacao", id: "e1", name: "e1", mimeType: "", base64: "" }, { type: "pedido_agente", id: "p1", name: "p1", mimeType: "", base64: "" }])] },
  "GET /email/pendentes/e1": { id: "e1", status: "pendente", hash: "h", de: "ada@hs.test", para: ["bia@hs.test"], cc: [], cco: [], assunto: "Proposta revisada", corpo: "Olá, Bia.\n\nSegue a proposta revisada.", anexos: [], erro: null },
  "GET /pedidos/p1": { id: "p1", agentId: "midas", assunto: "Confirmar o vencimento", detalhe: "A nota venceu ontem e não achei a baixa.", gravidade: "atencao", status: "em_andamento",
    criadoEm: new Date().toISOString(), solicitante: { id: "b", nome: "Bia Teste" }, emAndamentoPor: "Ada Admin", emAndamentoEm: new Date().toISOString() },
  "GET /agenda/lembretes": { lembretes: [{ id: "l1", titulo: "Conferir o backup", instrucao: null, regra: { tipo: "diario", hora: "09:00" }, proximo_em: hora(9), ativo: true, criado_por: "pessoa", ultimo_disparo_em: null, ultimo_status: null }] },
  "GET /agenda/outlook": { estado: "ok", eventos: [{ titulo: "Reunião de vendas", inicio: hora(14), fim: hora(15), dia_inteiro: false, local: "Sala 1", ocupado: true }] },
  "GET /channels": [{ id: CANAL, name: "vendas", description: "Fechamentos", type: "public", created_by: ADMIN.id, created_at: "2026-12-01T12:00:00.000Z" }],
  [`GET /channels/${CANAL}/members`]: [ADMIN.id, "b", "midas"].map((user_id) => ({ channel_id: CANAL, user_id, joined_at: "2026-12-01T12:00:00.000Z", member_type: user_id === "midas" ? "agent" : "human" })),
};

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["microphone"] });

for (const tema of ["light", "dark"] as const) {
  const abrir = async (page: Page, rota: string, tela = { width: 1280, height: 900 }) => {
    test.skip(!DIR, "sem RETRATOS_DIR");
    await page.setViewportSize(tela);
    await page.addInitScript((v) => {
      localStorage.setItem("hsos-theme", v);
      for (const k of ["hsos:notifBannerDismissedAt", "hsos:notifBannerIosDismissedAt", "hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
    }, tema);
    await logado(page, ADMIN, RESPOSTAS);
    await page.goto(rota);
    await page.waitForTimeout(1500);
  };
  const foto = (page: Page, nome: string) => page.screenshot({ path: `${DIR}/estado-${nome}-${tema}.png` });

  test(`cartões e gravação ${tema}`, async ({ page }) => {
    await abrir(page, "/chat?agent=midas");
    await expect(page.getByText("Proposta revisada").first()).toBeVisible();
    await foto(page, "cartoes");
    await page.locator("button:has(svg.lucide-mic)").last().click();
    await page.waitForTimeout(1200);
    await foto(page, "gravacao");
  });
  test(`mapa de agentes ${tema}`, async ({ page }) => {
    await abrir(page, "/agents", { width: 1280, height: 1500 });
    await foto(page, "mapa");
  });
  test(`agenda ${tema}`, async ({ page }) => {
    await abrir(page, "/agenda");
    await foto(page, "agenda");
  });
  test(`participantes no celular ${tema}`, async ({ page }) => {
    await abrir(page, `/chat?channel=${CANAL}`, { width: 390, height: 844 });
    await page.locator("button:has(svg.lucide-ellipsis-vertical)").first().click();
    await page.getByText("Participantes", { exact: true }).last().click();
    await expect(page.getByText("Membros do canal")).toBeHidden();
    await page.waitForTimeout(600);
    await foto(page, "participantes");
  });
  test(`usuários e novo agente ${tema}`, async ({ page }) => {
    await abrir(page, "/settings?tab=users", { width: 1280, height: 1300 });
    await foto(page, "usuarios");
    await page.getByRole("button", { name: "Adicionar Agente" }).click();
    await page.waitForTimeout(500);
    await foto(page, "novo-agente");
  });
  test(`novidades ${tema}`, async ({ page }) => {
    await abrir(page, "/chat");
    await page.locator("button:has(svg.lucide-panel-left)").first().click();
    await page.locator('button[title^="Ver novidades"]').click();
    await page.waitForTimeout(500);
    await foto(page, "novidades");
  });
}
