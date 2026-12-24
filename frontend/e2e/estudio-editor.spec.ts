/**
 * O editor do HS.Estúdio (#2801) no navegador de verdade, com o motor de mentira (`motor-falso.ts`).
 */
import { expect, test, type Page } from "@playwright/test";
import { MotorFalso, projetoDeTeste } from "./motor-falso";

test.use({ viewport: { width: 1440, height: 900 } });

const pronto = (page: Page) => expect(page.locator(".estudio-tocar")).toBeVisible({ timeout: 20_000 });

test("abre o vídeo com as nove abas, sem a chave de escrita no endereço", async ({ page }) => {
  test.setTimeout(60_000);
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/estudio/editar/capacete-1");
  const abas = page.getByRole("navigation", { name: "Catálogo" });
  for (const a of ["Mídia", "Edição", "Presets", "Legendas", "Efeitos", "Motion", "Animações", "Transições", "Sons"]) {
    await abas.getByRole("button", { name: a }).click();
    await expect(page.locator(".estudio-tocar")).toBeVisible();
    if (process.env.RETRATOS_DIR) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.RETRATOS_DIR}/ed-${a}.png` }); }
  }
});

const aba = (page: Page, nome: string) => page.getByRole("navigation", { name: "Catálogo" }).getByRole("button", { name: nome }).click();
const efeitos = (m: MotorFalso) => m.projeto.conteudo.efeitos;

test("Animações: a clicada entra na agulha com a duração dela e troca o texto no painel", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  const avisos: string[] = [];
  page.on("console", (m) => { if (/cena/i.test(m.text()) && m.type() !== "log") avisos.push(m.text()); });
  await aba(page, "Animações");
  await page.getByLabel("Buscar animação").fill("Três passos");
  await page.locator(".estudio-amostra", { hasText: "Três passos" }).first().click();
  await expect.poll(() => efeitos(motor).length, { timeout: 10_000 }).toBe(1);
  // 5 s da animação, mais a entrada da moldura: com a duração padrão da receita ela saía cortada
  expect(efeitos(motor)[0]).toMatchObject({ receita: "cena-pronta", parametros: { cena: "three-steps" } });
  expect(efeitos(motor)[0].duracao).toBeGreaterThan(5);
  const campo = page.getByLabel("Resultado").first();
  await expect(campo).toHaveValue("Equipe pronta para entrar");
  await campo.fill("Pode começar"); await campo.blur();
  await expect.poll(() => JSON.stringify(efeitos(motor)[0].parametros), { timeout: 10_000 }).toContain("Pode começar");
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/ed-animacao-posta.png` });
  // cena que não desenha some e avisa no console: aqui nenhuma pode
  expect(avisos).toEqual([]);
});

test("Motion: a cena vira modelo da equipe e volta na aba", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  await aba(page, "Motion");
  await page.locator(".estudio-esq .estudio-amostra, .estudio-amostras .estudio-amostra").first().click();
  await expect.poll(() => efeitos(motor)[0]?.receita, { timeout: 10_000 }).toBe("motion");
  await page.getByRole("button", { name: "Salvar como modelo da equipe…" }).click();
  await page.getByPlaceholder("ex.: Conversa com 3 pessoas").fill("Abertura da semana");
  await page.getByRole("button", { name: "Salvar modelo" }).click();
  await expect(page.locator(".estudio-amostra", { hasText: "Abertura da semana" })).toBeVisible();
  expect(motor.modelos).toHaveLength(1);
});

test("Presets: aplica um pronto, salva o da equipe e tira", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  await aba(page, "Presets");
  await page.locator(".estudio-amostra").first().click();
  await expect.poll(() => motor.projeto.conteudo.estilo.video, { timeout: 10_000 }).toBeTruthy();
  await page.getByRole("button", { name: "Salvar para a equipe" }).click();
  await page.getByLabel("Nome do preset").fill("Dica rápida");
  await page.getByRole("button", { name: "Salvar preset da equipe" }).click();
  await expect(page.getByText("Presets da equipe")).toBeVisible();
  if (process.env.RETRATOS_DIR) await page.screenshot({ path: `${process.env.RETRATOS_DIR}/ed-preset-salvo.png` });
  await page.getByRole("button", { name: "Tirar o preset Dica rápida" }).click();
  await page.getByRole("button", { name: "Tirar", exact: true }).click();
  await expect(page.getByText("Presets da equipe")).toHaveCount(0);
  expect(motor.presets).toEqual([]);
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

const passos = (m: MotorFalso) => m.projeto.historico.slice(1).map((x) => x.resumo);

test("duas telas no mesmo vídeo: nenhuma perde o que fez", async ({ context }) => {
  const motor = new MotorFalso(projetoDeTeste());
  const [a, b] = [await context.newPage(), await context.newPage()];
  for (const p of [a, b]) { await p.setViewportSize({ width: 1440, height: 900 }); await motor.abrir(p); await pronto(p); }
  const pedacos = motor.projeto.conteudo.pedacos.length;
  // cada uma corta um ponto diferente, sem ver o corte da outra
  await a.keyboard.press("Shift+ArrowRight"); await a.keyboard.press("Shift+ArrowRight");
  for (let i = 0; i < 9; i++) await b.keyboard.press("Shift+ArrowRight");
  await Promise.all([a.keyboard.press("s"), b.keyboard.press("s")]);
  await expect.poll(() => motor.projeto.conteudo.pedacos.length, { timeout: 15_000 }).toBe(pedacos + 2);
  for (const p of [a, b]) await expect(p.locator(".estudio-clip--video")).toHaveCount(pedacos + 2, { timeout: 15_000 });
});

test("link vencido no meio da edição: pega outro sozinho e grava", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  const pedacos = motor.projeto.conteudo.pedacos.length;
  motor.vencidas.add(`${motor.chaves}.e.x`);
  await page.keyboard.press("Shift+ArrowRight"); await page.keyboard.press("s");
  await expect.poll(() => motor.projeto.conteudo.pedacos.length, { timeout: 10_000 }).toBe(pedacos + 1);
  expect(motor.chaves).toBe(2);
  await expect(page.locator(".estudio-tocar")).toBeVisible();
});

test("clique duplo em Exportar: um pedido só", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  await page.getByRole("button", { name: "Exportar vídeo" }).click();
  motor.demoraDoGerar = 800;
  // os dois cliques no mesmo instante, antes de a tela se redesenhar
  await page.getByRole("dialog").getByRole("button", { name: "Exportar", exact: true }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect.poll(() => page.evaluate(() => localStorage.getItem("dnos-estudio-exportacoes") ?? "")).toContain("/a/9.l.x/");
  expect(motor.pedidos.filter((p) => p === "POST gerar")).toHaveLength(1);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(".e.x"); // a chave de escrita não fica guardada
});

test("motor fora: sair pela conversa e voltar não perde o ajuste", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  const pedacos = motor.projeto.conteudo.pedacos.length;
  motor.fora = true;
  await page.keyboard.press("Shift+ArrowRight"); await page.keyboard.press("s");
  await page.getByRole("button", { name: "Cora", exact: true }).click();
  await page.getByRole("link", { name: "Abrir no chat" }).click();
  await expect(page.getByText(/ficaram neste navegador/)).toBeVisible({ timeout: 10_000 });
  motor.fora = false;
  await page.goBack();
  await pronto(page);
  await expect(page.getByText(/Recuperei 1 ajuste seu/)).toBeVisible();
  await expect.poll(() => motor.projeto.conteudo.pedacos.length, { timeout: 10_000 }).toBe(pedacos + 1);
});

test("duplo clique na faixa de notas abre a nota; arrastar leva a agulha", async ({ page }) => {
  await new MotorFalso(projetoDeTeste()).abrir(page);
  await pronto(page);
  const faixa = page.locator(".estudio-tl__faixa--notas"), c = (await faixa.boundingBox())!;
  await page.mouse.move(c.x + 200, c.y + 8); await page.mouse.down(); await page.mouse.move(c.x + 260, c.y + 8, { steps: 4 });
  await expect(page.locator(".estudio-raspando")).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator(".estudio-raspando")).toHaveCount(0);
  await faixa.dblclick({ position: { x: 300, y: 8 } });
  await expect(page.locator(".estudio-balao")).toBeVisible();
});

test("só pelo teclado: tocar, andar, cortar, aparar, desfazer, trocar a legenda e exportar", async ({ page }) => {
  const motor = new MotorFalso(projetoDeTeste());
  await motor.abrir(page);
  await pronto(page);
  const n = () => motor.projeto.conteudo.pedacos.length, inicio = n();
  /** Anda de Tab até o controle; todo ponto em que o foco para tem de aparecer na tela. */
  const semFoco = new Set<string>();
  const ateChegar = async (nome: RegExp, limite = 150) => {
    for (let i = 0; i < limite; i++) {
      await page.keyboard.press("Tab");
      const f = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement, c = getComputedStyle(e), k = e.getBoundingClientRect();
        return { nome: (e.getAttribute("aria-label") || e.innerText || e.title || e.tagName).trim().slice(0, 60), corpo: e === document.body,
          visivel: k.width > 0 && ((c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0) || c.boxShadow !== "none") };
      });
      if (!f.corpo && !f.visivel) semFoco.add(f.nome);
      if (nome.test(f.nome)) return;
    }
    throw Error(`o Tab não chegou em ${nome}`);
  };
  await page.keyboard.press("Space");
  const tocando = () => page.locator(".estudio-player video").evaluateAll((vs) => vs.some((v) => !(v as HTMLVideoElement).paused));
  await expect.poll(tocando).toBe(true);
  await page.keyboard.press("Space");
  await expect.poll(tocando).toBe(false);
  await page.keyboard.press("Shift+ArrowLeft"); // volta ao começo
  for (let i = 0; i < 2; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("s");
  await expect.poll(n).toBe(inicio + 1);
  const durou = () => motor.projeto.conteudo.pedacos.reduce((s, p) => s + p.ate - p.de, 0), antes = durou();
  await page.keyboard.press("Shift+ArrowRight"); await page.keyboard.press("q");
  await expect.poll(durou).toBeLessThan(antes - 0.5);
  await page.keyboard.press("Control+z");
  await expect.poll(durou).toBeCloseTo(antes, 1);
  await ateChegar(/^Legendas$/); await page.keyboard.press("Enter");
  const legenda = () => JSON.stringify(motor.projeto.conteudo.estilo), era = legenda();
  await ateChegar(/marcador/i); await page.keyboard.press("Enter");
  await expect.poll(legenda).not.toBe(era);
  await ateChegar(/Exportar vídeo/); await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await ateChegar(/^Exportar$/); await page.keyboard.press("Enter");
  await expect.poll(() => motor.pedidos.filter((p) => p === "POST gerar").length).toBe(1);
  expect([...semFoco]).toEqual([]);
});

test("espaço logo que abre: toca, mesmo com o vídeo ainda carregando", async ({ page }) => {
  // a hora do quadro vem antes da do play, como o Chrome faz com a página ocupada
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => f(t - 40)); });
  const motor = new MotorFalso(projetoDeTeste());
  motor.demoraDosRecortes = 1500;
  await motor.abrir(page);
  await pronto(page);
  await page.keyboard.press("Space");
  await expect.poll(() => page.locator(".estudio-player video").evaluateAll((vs) => vs.some((v) => (v as HTMLVideoElement).currentTime > 0.3))).toBe(true);
  await expect(page.locator(".estudio-tocar")).toHaveAttribute("aria-label", "Pausar");
});
