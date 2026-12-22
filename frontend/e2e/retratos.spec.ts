/**
 * Retratos das telas para comparar o visual antes e depois de uma troca de
 * tema (Fase 0 do Design System da H&S, 09/12/2026). Só roda com
 * RETRATOS_DIR — fica fora do `npm run test:e2e`.
 *
 *   RETRATOS_DIR=~/projetos/hsos-visual/trabalho/antes npx playwright test e2e/retratos.spec.ts
 */
import { expect, test } from "@playwright/test";
import { ADMIN, apiFalsa, logado } from "./apoio";

const DIR = process.env.RETRATOS_DIR;
// O padrão da API falsa é `[]`, e a tela de perfil espera objeto ou erro: sem
// isto o retrato de Configurações era só o "Algo deu errado".
const MEDIDA = { respostas: 128, mediana_ms: 22_400, p90_ms: 58_000, fases: { modelo: 62, ferramentas: 27, preparo: 11 } };
const RESPOSTAS = {
  "GET /agents": { agents: [
    { id: "midas", name: "Midas", status: "online", model: "m" }, { id: "nina", name: "Nina", status: "online", model: "m" },
  ].map((a) => ({ channels: [], channelConfigs: [], tools: [], systemPrompt: "", tokensUsed: 0, sessions: 0, lastActive: "", lastChannel: "", ...a })) },
  "GET /bots/meu": { agent_id: "ana-bot", nome: "Guardi da Ana", prefixo: "Guardi", sufixo: "da Ana", avatar_url: null },
  "GET /bots/meu/combinado": { chamar_de: "Ana", carteira: "", estilo: "", resumo_hora: "07:30", silencio_de: "19:00", silencio_ate: "07:00" },
  "GET /analytics/velocidade": { ativo: true, geral: MEDIDA, modelos: [{ ...MEDIDA, chave: "m", nome: "deepseek-chat", tokens_lidos: 35200, tokens_escritos: 451 }],
    agentes: [{ ...MEDIDA, chave: "midas", nome: "Midas", tokens_lidos: 35200, tokens_escritos: 451 }] },
  "GET /conversations/midas": { has_more: false, messages: [
    { id: "00000000-0000-4000-8000-000000000001", agent_id: "midas", role: "user", content: "Quanto entrou ontem?", media: null, created_at: "2026-12-22T12:00:00.000Z" },
    { id: "00000000-0000-4000-8000-000000000002", agent_id: "midas", role: "agent", content: "Entraram **R$ 12.300** em 4 recebimentos.\n\n| Cliente | Valor |\n|---|---|\n| Acme | R$ 8.000 |\n| Beta | R$ 4.300 |", media: null, created_at: "2026-12-22T12:00:21.000Z" },
  ] },
};
const CANAL = "00000000-0000-4000-8000-0000000000c1";
const BIA = "00000000-0000-4000-8000-000000000003";
const recado = (n: number, quem: "eu" | "bia" | "midas", content: string, mais: object = {}) => ({
  id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`, channel_id: CANAL, thread_id: null,
  author_id: quem === "eu" ? ADMIN.id : quem === "bia" ? BIA : "midas", author_type: quem === "midas" ? "agent" : "human",
  author_name: quem === "eu" ? ADMIN.nome : quem === "bia" ? "Bia Teste" : "Midas", author_avatar: null, content,
  created_at: `2026-12-22T12:${String(n).padStart(2, "0")}:00.000Z`, audio_url: null, edited_at: null, deleted_at: null, attachments: null, ...mais,
});
const DO_CANAL = {
  "GET /channels": [{ id: CANAL, name: "vendas", description: "Fechamentos da semana", type: "public", created_by: ADMIN.id, created_at: "2026-12-01T12:00:00.000Z" }],
  [`GET /channels/${CANAL}/members`]: [ADMIN.id, BIA, "midas"].map((user_id) => ({
    channel_id: CANAL, user_id, joined_at: "2026-12-01T12:00:00.000Z", member_type: user_id === "midas" ? "agent" : "human" })),
  [`GET /channels/${CANAL}/messages`]: [
    recado(1, "bia", "Fechamos com a Acme hoje 🎉"), recado(2, "eu", "Boa! Qual foi o valor?", { edited_at: "2026-12-22T12:03:00.000Z" }),
    recado(4, "midas", "**R$ 8.000**, com entrada para 05/01."), recado(5, "bia", "Mensagem apagada", { deleted_at: "2026-12-22T12:06:00.000Z" }),
  ],
  "GET /profiles": [ADMIN, { id: BIA, email: "bia@hs.test", nome: "Bia Teste" }].map((p) => ({
    id: p.id, email: p.email, full_name: p.nome, avatar_url: null, status: "active", departamento: "Vendas" })),
};
const TELAS = [
  { rotulo: "chat", rota: "/chat?agent=midas" },
  { rotulo: "canal", rota: `/chat?channel=${CANAL}` },
  { rotulo: "velocidade", rota: "/analytics?aba=velocidade" },
  { rotulo: "agentes", rota: "/agents" },
  { rotulo: "wiki", rota: "/base-de-conhecimento" },
  { rotulo: "configuracoes", rota: "/settings?tab=profile" },
  { rotulo: "ficha", rota: "/agents/midas" },
  { rotulo: "times", rota: "/teams" },
  { rotulo: "sessoes", rota: "/sessions" },
  { rotulo: "skills", rota: "/skills" },
  { rotulo: "resultados", rota: "/results" },
  { rotulo: "artefatos", rota: "/artefatos" },
  { rotulo: "agenda", rota: "/agenda" },
  { rotulo: "pendencias", rota: "/pendencias" },
  { rotulo: "monitoramento", rota: "/monitoring" },
  { rotulo: "usuarios", rota: "/settings?tab=users" },
  { rotulo: "empresa", rota: "/settings?tab=empresa" },
  { rotulo: "conectores", rota: "/settings?tab=connectors" },
];

for (const tema of ["light", "dark"] as const) {
  for (const t of TELAS) {
    test(`retrato ${t.rotulo} ${tema}`, async ({ page }) => {
      test.skip(!DIR, "sem RETRATOS_DIR");
      await page.addInitScript((v) => {
        localStorage.setItem("hsos-theme", v);
        for (const k of ["hsos:notifBannerDismissedAt","hsos:notifBannerIosDismissedAt","hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
      }, tema);
      await logado(page, ADMIN, { ...RESPOSTAS, ...DO_CANAL });
      await page.goto(t.rota);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${DIR}/${t.rotulo}-${tema}.png` });
    });
  }
  test(`retrato login ${tema}`, async ({ page }) => {
    test.skip(!DIR, "sem RETRATOS_DIR");
    await page.addInitScript((v) => localStorage.setItem("hsos-theme", v), tema);
    await apiFalsa(page, { "GET /auth/status": { precisa_bootstrap: false } });
    await page.goto("/login");
    await expect(page.getByRole("button", { name: /entrar/i }).first()).toBeVisible();
    await page.screenshot({ path: `${DIR}/login-${tema}.png` });
  });
  test(`retrato celular ${tema}`, async ({ page }) => {
    test.skip(!DIR, "sem RETRATOS_DIR");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((v) => {
      localStorage.setItem("hsos-theme", v);
      for (const k of ["hsos:notifBannerDismissedAt","hsos:notifBannerIosDismissedAt","hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
    }, tema);
    await logado(page, ADMIN, RESPOSTAS);
    await page.goto("/chat?agent=midas");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${DIR}/celular-${tema}.png` });
  });
}
