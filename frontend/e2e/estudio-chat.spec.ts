/**
 * Os cartões do HS.Estúdio na conversa da Cora (#2801), no computador e no
 * celular. A API e o motor são falsos; o que se confere é o que a pessoa vê e a
 * mensagem que sai dela.
 */
import { readFileSync, truncateSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page, type Route } from "@playwright/test";
import { COLAB, logado } from "./apoio";

const VIDEO = readFileSync(new URL("./arquivos/video-curto.mp4", import.meta.url));
const MOTOR = "https://video.exemplo";
const BASE = `${MOTOR}/a/9999999999.l.nova/nr33-abc123`;
const VELHO = `${MOTOR}/a/1791570492.l.velha/nr33-abc123`;
const CORA = {
  id: "cora", name: "Cora", status: "online", model: "m", channels: [], channelConfigs: [], tools: [],
  systemPrompt: "", tokensUsed: 0, sessions: 0, lastActive: "", lastChannel: "",
};
const comum = { projeto: "nr33-abc123", nome: "Treinamento NR-33" };
const CARTOES: Record<string, object> = {
  montagem: { tipo: "montagem", duracao: 42.4, etapa: 1, aprovadas: [], estado_url: `${BASE}/estado.json`,
    cenas: [{ nome: "O risco que ninguém vê", inicio: 0, fim: 8 }, { nome: "O que a norma pede", inicio: 8, fim: 27 }, { nome: "Fale com a H&S", inicio: 27, fim: 42.4 }],
    apoios: [{ inicio: 9, fim: 14, motivo: "detector de gás" }], perguntas: ["O nome do supervisor pode aparecer?"], avisos: [],
    fora: [{ texto: "é... deixa eu repetir", motivo: "erro de gravação" }], conferido: ["2 repetições fora", "nomes certos na legenda"] },
  proposta: { tipo: "proposta", etapa: 2, aprovadas: [1], estado_url: `${BASE}/estado.json`,
    presets: [{ id: "limpo", nome: "Limpo", descricao: "Legenda discreta, pouco movimento" }, { id: "serio", nome: "Documentário", descricao: "Tom sério, cortes calmos" }, { id: "viral", nome: "Dinâmico", descricao: "Palavras grandes e ritmo rápido" }],
    kit: { letra: "Plus Jakarta Sans", cor: "#0B5CAB", recursos: ["título", "seta"] },
    itens: [{ texto: "Gancho", onde: "0:00", n: 1, funcao_nome: "Gancho", recurso_nome: "Título grande", visual: "Você entraria aqui?", de: 0, fala: "todo ano pessoas entram" },
      { texto: "Dado", onde: "0:11", n: 2, funcao_nome: "Prova", recurso_nome: "Número na tela", visual: "4 gases medidos", de: 11, fala: "o aparelho mede quatro gases" }] },
  ganchos: { tipo: "ganchos", ate: 6, opcoes: [{ letra: "A", nome: "Pergunta", descricao: "Calmo, direto ao risco", url: `${BASE}/saidas/a.mp4` }, { letra: "B", nome: "Dado", descricao: "Abre com o número", url: `${BASE}/saidas/b.mp4` }] },
  amostra: { tipo: "amostra", etapa: 2, aprovadas: [1], url: `${VELHO}/saidas/amostra.mp4`, janela: { de: 0, ate: 8 }, conferido: ["textos legíveis", "rosto livre"] },
  final: { tipo: "final", etapa: 3, aprovadas: [1, 2, 3], url: `${BASE}/saidas/final.mp4`, conferido: ["som nivelado", "capa"] },
};

async function abrir(page: Page, quais: string[], outras: Record<string, unknown> = {}, andamento: object = { fase: "parado", trabalho: null, na_fila: [], recente: null, analisado: true, passos: [] }) {
  const msgs = quais.map((q, i) => ({
    id: `00000000-0000-4000-8000-0000000002${String(i).padStart(2, "0")}`, agent_id: "cora", role: "agent", media: null,
    content: `Olha só:\n\n\`\`\`estudio-video\n${JSON.stringify({ ...comum, ...CARTOES[q] })}\n\`\`\``, created_at: new Date(Date.now() - (60 - i) * 1000).toISOString(),
  }));
  const enviadas: string[] = [];
  await page.route(`${MOTOR}/**`, (r) => {
    const u = r.request().url();
    if (u.includes("andamento.json")) return r.fulfill({ json: { ok: true, ...andamento }, headers: { "access-control-allow-origin": "*" } });
    if (u.includes("estado.json")) return r.fulfill({ json: { ok: true, saidas: { previa: { arquivo: "saidas/p.mp4", url: `${BASE}/saidas/p.mp4` } } }, headers: { "access-control-allow-origin": "*" } });
    return r.fulfill({ body: VIDEO, contentType: "video/mp4" });
  });
  const chamadas = await logado(page, COLAB, {
    "GET /agents": { agents: [CORA] },
    "GET /conversations/cora": { messages: msgs, has_more: false },
    "POST /conversations/cora": (r: Route) => {
      const corpo = r.request().postDataJSON();
      enviadas.push(corpo.content);
      return { id: "00000000-0000-4000-8000-000000000999", agent_id: "cora", ...corpo };
    },
    "GET /estudio/acesso": { pode: true, admin: false, instalado: true },
    "GET /estudio/em-andamento": { projeto: null },
    "GET /estudio/projetos/nr33-abc123/link": { url: BASE, expira_em: "2099-01-01T00:00:00Z" },
    ...outras,
  });
  await page.addInitScript(() => {
    for (const k of ["hsos:notifBannerDismissedAt", "hsos:notifBannerIosDismissedAt", "hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
  });
  await page.goto("/chat?agent=cora");
  return { chamadas, enviadas };
}
const retrato = async (page: Page, nome: string) => {
  if (!process.env.RETRATOS_DIR) return;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${process.env.RETRATOS_DIR}/${nome}.png` });
};

test("aprovar o corte manda uma mensagem só, mesmo com dois cliques", async ({ page }) => {
  const { enviadas } = await abrir(page, ["montagem"]);
  const botao = page.getByRole("button", { name: "Aprovar corte" });
  await expect(botao).toBeVisible();
  await botao.dblclick();
  await expect(page.getByText("Enviado", { exact: true })).toBeVisible();
  await expect.poll(() => enviadas.length).toBe(1);
  await page.waitForTimeout(500);
  expect(enviadas).toHaveLength(1);
});

test("pedir ajuste só preenche o campo", async ({ page }) => {
  const { enviadas } = await abrir(page, ["montagem"]);
  await page.getByRole("button", { name: "Pedir ajuste" }).click();
  await expect(page.locator("textarea").first()).toHaveValue("No corte, muda isto: ");
  expect(enviadas).toHaveLength(0);
});

test("amostra com link vencido abre com o novo", async ({ page }) => {
  await abrir(page, ["amostra"]);
  await expect(page.locator("video")).toHaveAttribute("src", `${BASE}/saidas/amostra.mp4`);
});

test("estúdio fora: o cartão diz, e a conversa segue", async ({ page }) => {
  await abrir(page, ["amostra"], { "GET /estudio/projetos/nr33-abc123/link": (r: Route) => { void r.fulfill({ status: 503, json: { detail: "fora" } }); return "_tratada"; } });
  await expect(page.getByText(/não está respondendo agora/)).toBeVisible();
  await retrato(page, "fora");
  await page.locator("textarea").first().fill("oi");
  await expect(page.locator("textarea").first()).toHaveValue("oi");
});

test("a faixa mostra o vídeo que está sendo trabalhado", async ({ page }) => {
  await abrir(page, ["montagem"], { "GET /estudio/em-andamento": { projeto: "nr33-abc123" } },
    { fase: "trabalhando", trabalho: { tipo: "previa", rotulo: "Gerando a prévia", etapa: null, pct: 62 }, na_fila: [], recente: null, analisado: true, passos: [] });
  await expect(page.getByRole("progressbar", { name: "Gerando a prévia" })).toBeVisible();
  await retrato(page, "andamento");
});

for (const tema of ["light", "dark"]) {
  for (const [onde, tamanho] of [["computador", { width: 1280, height: 1000 }], ["celular", { width: 375, height: 812 }]] as const) {
    for (const q of Object.keys(CARTOES)) {
      test(`cabe na tela: ${q}, ${onde}, ${tema}`, async ({ page }) => {
        await page.addInitScript((t) => localStorage.setItem("hsos-theme", t), tema);
        await page.setViewportSize(tamanho);
        await abrir(page, [q]);
        const cartao = page.getByTestId("cartao-do-estudio");
        await expect(cartao).toBeVisible();
        await expect(cartao.locator("video").first().or(cartao.getByText("gerando a imagem…").first())).toBeVisible();
        const caixa = (await cartao.boundingBox())!;
        expect(caixa.x).toBeGreaterThanOrEqual(0);
        expect(caixa.x + caixa.width).toBeLessThanOrEqual(tamanho.width);
        expect(await cartao.evaluate((e) => [...e.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().right + 1).length)).toBe(0);
        // a lista de cenas e a de itens não levam os marcadores do texto da mensagem
        expect(await cartao.evaluate((e) => [...e.querySelectorAll("ol, ul")].every((l) => getComputedStyle(l).listStyleType === "none"))).toBe(true);
        // nome cortado e botão da cor do próprio fundo já apareceram no celular
        expect(await cartao.locator("b").evaluateAll((bs) => bs.filter((b) => b.scrollWidth > b.clientWidth + 1 && getComputedStyle(b).display === "block").map((b) => b.textContent))).toEqual([]);
        expect(await cartao.locator("a").evaluateAll((as) => as.filter((x) => getComputedStyle(x).color === getComputedStyle(x).backgroundColor).length)).toBe(0);
        await page.setViewportSize({ width: tamanho.width, height: 1500 });
        await retrato(page, `${onde}-${tema}-${q}`);
        if (process.env.RETRATOS_DIR) await cartao.screenshot({ path: `${process.env.RETRATOS_DIR}/cartao-${onde}-${tema}-${q}.png` });
      });
    }
  }
}

/** Vídeo acima do limite do anexo (envio de verdade do navegador, que o jsdom não faz). */
for (const [nome, largura, tema] of [["computador", 1366, "light"], ["computador escuro", 1366, "dark"], ["celular", 390, "light"]] as const) {
  test(`vídeo de mais de 100 MB: recarregar no meio e continuar de onde parou (${nome})`, async ({ page }, info) => {
    test.setTimeout(60_000); // cada pedaço de 16 MB leva mais de 1 s neste navegador
    const arquivo = info.outputPath("palestra.mp4");
    writeFileSync(arquivo, ""); truncateSync(arquivo, 110 * 1024 * 1024);
    let guardado = 0, preso = true;
    const inicios: number[] = [];
    await page.setViewportSize({ width: largura, height: 820 });
    await page.addInitScript((t) => localStorage.setItem("hsos-theme", t), tema);
    // servidor de verdade, com a consulta OPTIONS que o navegador faz porque o envio acompanha o progresso
    const motor = createServer((req, res) => {
      let veio = 0;
      const u = new URL(req.url!, "http://x"), de = Number(u.searchParams.get("offset")), total = Number(u.searchParams.get("total"));
      const envio = u.pathname.endsWith("/upload") && req.method === "POST";
      if (envio && preso && inicios.length === 3) { req.resume(); return; } // a internet parou aqui
      if (envio) inicios.push(de / 1048576);
      req.on("data", (d: Buffer) => { veio += d.length; }).on("end", () => {
        const dizer = (s: number, x: object) => { res.writeHead(s, { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }); res.end(JSON.stringify(x)); };
        if (!envio) return dizer(200, { ok: true });
        if (de !== guardado) return dizer(409, { ok: false, recebido: guardado });
        guardado += veio;
        dizer(200, guardado < total ? { ok: true, parcial: true, recebido: guardado } : { ok: true });
      });
    });
    await new Promise<void>((ok) => { motor.listen(0, "127.0.0.1", ok); });
    const base = `http://127.0.0.1:${(motor.address() as AddressInfo).port}/a/x/palestra-1`;
    const { enviadas } = await abrir(page, [], {
      "GET /estudio/acesso": { pode: true, admin: false, instalado: true },
      "GET /estudio/em-andamento": { projeto: null },
      "POST /estudio/projetos": { projeto: "palestra-1", base },
      "POST /estudio/projetos/palestra-1/retomar": { base, comecou: false },
    });
    const anexar = async () => {
      const escolha = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: largura < 500 ? "Anexar" : "Mais opções", exact: true }).click();
      await (largura < 500 ? page.getByRole("button", { name: "Documento", exact: true }) : page.getByRole("button", { name: "Anexar arquivo" })).click();
      await (await escolha).setFiles(arquivo);
      await expect(page.getByText("palestra.mp4").first()).toBeVisible();
    };
    const mandar = () => page.getByRole("button", { name: largura < 500 ? "Enviar" : "Enviar mensagem", exact: true }).click();
    await anexar();
    await page.locator("textarea").last().fill("40 segundos, vertical");
    await mandar();
    await expect(page.getByText(/Enviando "palestra"/)).toBeVisible();
    await expect.poll(() => guardado / 1048576, { timeout: 20_000 }).toBe(48);
    await expect(page.getByText("44%")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const cancelar = (await page.getByRole("button", { name: "Cancelar envio" }).boundingBox())!;
    expect(cancelar.x + cancelar.width).toBeLessThanOrEqual(largura);
    await retrato(page, `envio-${nome}`);

    page.on("dialog", (d) => void d.accept()); // "sair da página?"
    await page.reload();
    preso = false;
    await expect(page.getByText(/O envio de "palestra" parou em 44%/)).toBeVisible();
    await retrato(page, `parado-${nome}`);
    await anexar();
    await mandar();
    await expect.poll(() => enviadas.length, { timeout: 20_000 }).toBe(1);
    expect(enviadas[0]).toContain("40 segundos, vertical");
    expect(inicios).toEqual([0, 16, 32, 48, 64, 80, 96]);
    await expect(page.getByText(/parou em/)).toBeHidden();
    motor.closeAllConnections(); motor.close();
  });
}
