/**
 * A tela do HS.Estúdio (#2801), no computador e no celular. API e motor falsos:
 * confere o que a pessoa vê e o que sai dela, incluindo o arrastar para a pasta
 * e o envio de verdade do navegador, que o jsdom não faz.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
import { ADMIN, COLAB, logado } from "./apoio";

const VIDEO = readFileSync(new URL("./arquivos/video-curto.mp4", import.meta.url));
const MOTOR = "https://video.exemplo";
const LIVRE = { "access-control-allow-origin": "*" };
const ha = (dias: number) => new Date(Date.now() - dias * 86400_000).toISOString();
const video = (projeto: string, nome: string, x = {}) => ({
  projeto, nome, duracao: 42, cenas: 6, atualizado: ha(0.1), autores: ["cora"], ultimo: null, tem_videos: true, final: false, etapa: "montagem",
  historico: [{ autor: "cora", resumo: "montou o corte com 6 cenas", quando: ha(0.1) }], base: `${MOTOR}/a/9999999999.l.x/${projeto}`,
  capa: `${MOTOR}/a/9999999999.l.x/${projeto}/saidas/a.mp4`, dono_id: COLAB.id, dono: COLAB.nome, pasta_id: null, arquivado: false, ...x,
});
const pasta = (id: string, nome: string, cor: string, x = {}) => ({ id, nome, cor, ordem: 0, visibilidade: "equipe", pessoas: [], criado_por: COLAB.id, pai_id: null, ...x });

async function abrir(page: Page, quem = COLAB, outras: Record<string, unknown> = {}) {
  const projetos = [
    video("capacete-1", "Como ajustar o capacete", { etapa: "final", final: true, pasta_id: "p2" }),
    video("integra-1", "Integração de novos colaboradores", { pasta_id: "p1", atualizado: ha(0.2) }),
    video("sinal-1", "Sinalização na obra", { exportando: { estado: "rodando", pct: 42, etapa: null, antes: 0, desde: Date.now() - 60_000 }, etapa: "gerando_final" }),
    video("bafo-1", "Teste do bafômetro, passo a passo", { etapa: "analisando", cenas: 0, duracao: 0, capa: null, historico: [] }),
    video("feira-1", "Bastidores da feira", { atualizado: ha(11.5), etapa: "final", final: true, dono_id: "x", dono: "Ana Souza" }),
    video("ergo-1", "Dica rápida: ergonomia no escritório", { atualizado: ha(21), etapa: "videos_apagados", tem_videos: false, final: true, capa: null }),
    video("depo-1", "Depoimento de cliente", { etapa: "erro", cenas: 0, duracao: 0, capa: null, pasta_id: "p4", ultimo: { autor: "estudio", resumo: "a análise não terminou: o arquivo chegou sem imagem", quando: ha(4) } }),
  ];
  const pedidos: [string, string, unknown][] = [];
  const anotar = (r: Route, u: URL) => { pedidos.push([r.request().method(), u.pathname.replace("/api", ""), r.request().postDataJSON()]); };
  let itens = [{ item: "antigo-1--1766500000000", projeto: "antigo-1", nome: "Teste de gravação", apagado_em: ha(1), por: "caio", some_em: ha(-14) }];
  await page.route(`${MOTOR}/**`, (r) => {
    const u = r.request().url();
    if (r.request().method() !== "GET") { pedidos.push([r.request().method(), new URL(u).pathname.split("/").slice(4).join("/"), null]); return r.fulfill({ json: { ok: true }, headers: LIVRE }); }
    if (u.includes(".json")) return r.fulfill({ json: { ok: true, saidas: {} }, headers: LIVRE });
    return r.fulfill({ body: VIDEO, contentType: "video/mp4", headers: LIVRE });
  });
  await logado(page, quem, {
    "GET /estudio/acesso": { pode: true, admin: quem === ADMIN, instalado: true },
    "GET /estudio/projetos": () => ({ projetos, guardar_dias: 14 }),
    "GET /estudio/pastas": { pastas: [pasta("p1", "Treinamentos", "#1f89ca"), pasta("p2", "EPIs", "#1f89ca", { pai_id: "p1" }), pasta("p3", "Redes sociais", "#10b981"), pasta("p4", "Meus rascunhos", "#7a7677", { visibilidade: "so_eu" })] },
    "GET /estudio/pessoas": { pessoas: [{ id: COLAB.id, nome: COLAB.nome }, { id: "x", nome: "Ana Souza" }], eu: quem.id },
    "GET /estudio/lixeira": () => ({ itens, lixeira_dias: 15 }),
    "POST /estudio/lixeira/antigo-1--1766500000000/restaurar": (r: Route, u: URL) => { anotar(r, u); itens = []; return { projeto: "antigo-1" }; },
    "PATCH /estudio/projetos/sinal-1": (r: Route, u: URL) => { anotar(r, u); projetos[2].pasta_id = "p3"; return { ok: true }; },
    "POST /estudio/projetos": (r: Route, u: URL) => { anotar(r, u); return { projeto: "novo-1", base: `${MOTOR}/a/9999999999.e.x/novo-1` }; },
    "POST /conversations/cora": (r: Route, u: URL) => { anotar(r, u); return { id: "00000000-0000-4000-8000-000000000999", agent_id: "cora", ...r.request().postDataJSON() }; },
    ...outras,
  });
  await page.addInitScript(() => {
    for (const k of ["hsos:notifBannerDismissedAt", "hsos:notifBannerIosDismissedAt", "hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
  });
  await page.goto("/estudio");
  return pedidos;
}
const retrato = async (page: Page, nome: string) => {
  if (!process.env.RETRATOS_DIR) return;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${process.env.RETRATOS_DIR}/${nome}.png` });
};

test("arrastar um vídeo para a pasta guarda e a contagem muda", async ({ page }) => {
  const pedidos = await abrir(page);
  await expect(page.getByText("Exportando 42%")).toBeVisible();
  const destino = page.getByTitle("Todos do Estúdio").filter({ hasText: "Redes sociais" });
  await page.getByRole("listitem").filter({ hasText: "Sinalização na obra" }).dragTo(destino);
  await expect.poll(() => pedidos).toEqual([["PATCH", "/estudio/projetos/sinal-1", { pasta_id: "p3" }]]);
  await expect(destino).toContainText("1");
  await destino.click();
  await expect(page.getByText("Como ajustar o capacete")).toBeHidden();
});

test("o guia abre na própria tela, cabe no celular e fecha", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page);
  await page.getByRole("button", { name: "Como usar" }).click();
  const guia = page.getByRole("dialog", { name: "Como usar o Estúdio" });
  await expect(guia.getByText("Confira o corte")).toBeVisible();
  expect(await guia.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/guia-celular.png` });
  await page.setViewportSize({ width: 1280, height: 860 });
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/guia-computador.png` });
  await page.keyboard.press("Escape");
  await expect(guia).toBeHidden();
});

test("restaurar da lixeira", async ({ page }) => {
  const pedidos = await abrir(page);
  await page.getByRole("button", { name: "Lixeira" }).click();
  await expect(page.getByText(/some em 14 dias/)).toBeVisible();
  await retrato(page, "lixeira");
  await page.getByRole("button", { name: "Restaurar" }).click();
  await expect(page.getByText("Lixeira vazia")).toBeVisible();
  expect(pedidos).toHaveLength(1);
});

test("enviar um vídeo novo: chega ao motor e só depois a Cora é avisada", async ({ page }) => {
  const pedidos = await abrir(page);
  await page.getByRole("button", { name: "Novo vídeo" }).click();
  await page.getByLabel("Nome", { exact: true }).fill("Protetor auricular");
  await page.locator("input[type=file]").setInputFiles({ name: "bruto.mp4", mimeType: "video/mp4", buffer: VIDEO });
  await retrato(page, "novo");
  await page.getByRole("button", { name: "Enviar para a Cora" }).click();
  await expect(page.getByText(/chegou ao Estúdio/)).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(pedidos.map(([m, c]) => `${m} ${c}`)).toEqual(["POST /estudio/projetos", "POST upload", "POST iniciar", "POST /conversations/cora"]);
});

test("estúdio fora do ar: a tela diz, e o resto do HS.OS abre", async ({ page }) => {
  await abrir(page, COLAB, { "GET /estudio/projetos": (r: Route) => { void r.fulfill({ status: 503, json: { detail: "fora" } }); return "_tratada"; } });
  await expect(page.getByText("O Estúdio está fora do ar")).toBeVisible();
  await retrato(page, "fora");
  await page.locator('a[href="/chat"]').first().click();
  await expect(page).toHaveURL(/\/chat/);
});

test("celular: pastas em cima, detalhe em tela cheia e o voltar do aparelho fecha", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page);
  await expect(page.getByRole("navigation", { name: "Pastas" })).toBeVisible();
  const capa = page.getByRole("listitem").filter({ hasText: "Integração de novos" }).locator("canvas");
  await expect.poll(() => capa.evaluate((c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3])).toBe(255);
  await retrato(page, "celular");
  await page.getByRole("button", { name: "Como ajustar o capacete", exact: true }).click();
  await expect(page.getByText(/O editor abre só no computador/)).toBeAttached();
  await retrato(page, "celular-detalhe");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goBack();
  await expect(page.getByText(/O editor abre só no computador/)).toBeHidden();
  await expect(page.getByText("Bastidores da feira")).toBeVisible();
});

for (const tema of ["light", "dark"] as const) {
  test(`computador, tema ${tema}: lista e detalhe cabem na tela`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 820 });
    await page.addInitScript((t) => localStorage.setItem("hsos-theme", t), tema);
    await abrir(page, ADMIN);
    await page.getByRole("button", { name: "Como ajustar o capacete", exact: true }).click();
    await expect(page.getByRole("button", { name: "Baixar final" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Quem usa o Estúdio" })).toBeVisible();
    await expect(page.locator("html")).toHaveClass(tema === "dark" ? /dark/ : /^(?!.*dark)/);
    await retrato(page, `capas-${tema}`);
    await page.getByRole("button", { name: "Lista", exact: true }).click();
    await retrato(page, `lista-${tema}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
