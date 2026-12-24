/**
 * O que a pessoa vê no editor é o que sai no arquivo (#2801): o mesmo projeto passa pela prévia e pelo motor de verdade, e
 * o quadro do mesmo segundo é comparado (SSIM). Precisa de ffmpeg e gera um vídeo; por isso só roda quando pedido:
 *
 *   ESTUDIO_FIDELIDADE=1 npx playwright test e2e/estudio-fidelidade.spec.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { motor as gerar } from "../../estudio-video/testes/rodar-motor.mjs";
import { aplicar } from "../../estudio-video/lib/video.mjs";
import { MotorFalso, projetoDeTeste, VIDEO } from "./motor-falso";

test.skip(!process.env.ESTUDIO_FIDELIDADE, "defina ESTUDIO_FIDELIDADE=1 (usa ffmpeg)");
test.use({ viewport: { width: 1700, height: 2200 } });
test.setTimeout(240_000);

const PONTOS = { "fala com legenda": 1, "logo depois do corte": 3.05, efeito: 7.5, cor: 10.5 };

test("prévia e final mostram o mesmo quadro", async ({ page }) => {
  const obra = process.env.RETRATOS_DIR ? join(process.env.RETRATOS_DIR, "fidelidade") : mkdtempSync(join(tmpdir(), "fidelidade-"));
  mkdirSync(obra, { recursive: true });
  let p = projetoDeTeste({ trechos: 4, duracao: 12 });
  const [, , c, d] = p.conteudo.pedacos.map((x: { id: string }) => x.id);
  for (const op of [
    { tipo: "transicao", pedaco: c, transicao: { tipo: "deslizar", duracao: 0.4 } },
    { tipo: "efeito", ancora: c, deslocamento: 0.6, duracao: 2, receita: "numero", parametros: { valor: 23, sufixo: "%", rotulo: "OXIGÊNIO MÁXIMO" } },
    { tipo: "aplicar_estilo", alcance: { tipo: "pedaco", id: d }, propriedades: { imagem: { look: "teal-laranja" } } },
  ]) p = aplicar(p, op, "caio", new Date().toISOString()).projeto;

  writeFileSync(join(obra, "projeto.json"), JSON.stringify(p));
  writeFileSync(join(obra, "fala.mp4"), VIDEO);
  await gerar({ projeto: join(obra, "projeto.json"), midias: obra, saida: join(obra, "final.mp4"), trabalho: join(obra, "trabalho"), modo: "final" });

  await new MotorFalso(p).abrir(page);
  const tela = page.locator(".estudio-player");
  await expect(page.locator(".estudio-tocar")).toBeVisible({ timeout: 20_000 });
  await page.addStyleTag({ content: ".estudio-player{border-radius:0!important} .estudio-player__carregando{display:none!important}" });
  await page.waitForTimeout(3000);
  const notas: Record<string, number> = {};
  const ff = (...a: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]);
  // o ffmpeg entrega o primeiro quadro que começa depois do ponto pedido
  const quadroFinal = (n: number, saida: string) => ff("-ss", String(n / 30 - 0.01), "-i", join(obra, "final.mp4"), "-frames:v", "1", saida);
  /** `parte`: fração de cima do quadro que entra na conta. */
  const ssim = (a: string, b: string, parte = 1) => {
    const nota = join(obra, "ssim.txt"), igual = `scale=540:960:flags=area,crop=540:${960 * parte}:0:0,format=yuv420p`;
    ff("-i", a, "-i", b, "-lavfi", `[0]${igual}[a];[1]${igual}[b];[a][b]ssim=f='${nota.replaceAll("\\", "/").replace(":", "\\:")}'`, "-f", "null", "-");
    return Number(/All:([\d.]+)/.exec(readFileSync(nota, "utf8"))![1]);
  };
  let quadro = 0;
  const irPara = async (alvo: number) => {
    for (; quadro < alvo; quadro += quadro + 30 <= alvo ? 30 : 1) await page.keyboard.press(quadro + 30 <= alvo ? "Shift+ArrowRight" : "ArrowRight");
    await page.waitForTimeout(1200);
  };
  for (const [nome, t] of Object.entries(PONTOS)) {
    const alvo = Math.round(t * 30), previa = join(obra, `${alvo}-previa.png`), final = join(obra, `${alvo}-final.png`);
    await irPara(alvo);
    await tela.screenshot({ path: previa });
    quadroFinal(alvo, final);
    notas[nome] = ssim(previa, final);
  }

  // Transição: só existe tocando. Guarda o que o canvas pintou e compara com o meio da passagem: no final ela é
  // centrada no corte (5,8 s); na prévia começa nele, porque o trecho seguinte ainda não está decodificado antes.
  // A legenda não está no canvas; por isso só a metade de cima entra na conta.
  // A tela pinta em instantes que não são os do final, e a imagem se mexe rápido: o mesmo código deu de 0,918 a 0,980.
  // Por isso a passagem toca de novo até um quadro coincidir.
  notas["meio da transição"] = 0; let par = "";
  for (let vez = 0; vez < 8 && notas["meio da transição"] < 0.97; vez++) {
    for (let i = 0; i < 12; i++) await page.keyboard.press("Shift+ArrowLeft"); // para no começo
    for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowRight");
    for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowRight"); // 4,5 s
    await page.waitForTimeout(1200);
    const quadros = await page.evaluate(() => new Promise<string[]>((pronto) => {
      const c = document.querySelector<HTMLCanvasElement>("canvas.estudio-player__tela")!, copias: HTMLCanvasElement[] = [], inicio = performance.now();
      (document.querySelector(".estudio-tocar") as HTMLElement).click();
      const passo = () => {
        const k = document.createElement("canvas"); k.width = 540; k.height = 960; k.getContext("2d")!.drawImage(c, 0, 0, 540, 960); copias.push(k);
        if (performance.now() - inicio < 2500) requestAnimationFrame(passo); else pronto(copias.map((x) => x.toDataURL("image/png")));
      };
      passo();
    }));
    // os quadros da passagem têm a emenda no meio: em vez de adivinhar qual é qual, vale o mais parecido com cada quadro do final
    const unicos = [...new Set(quadros)];
    for (const f of readdirSync(obra)) if (/^t-\d+\.png$/.test(f)) rmSync(join(obra, f)); // sobra da passagem anterior
    unicos.forEach((q, i) => writeFileSync(join(obra, `t-${String(i).padStart(3, "0")}.png`), Buffer.from(q.split(",")[1], "base64")));
    for (const n of [172, 173, 174, 175, 176]) {
      const final = join(obra, `${n}-final.png`), nota = join(obra, "transicao.txt");
      quadroFinal(n, final);
      ff("-framerate", "30", "-i", join(obra, "t-%03d.png"), "-loop", "1", "-framerate", "30", "-i", final, "-lavfi",
        `[0]crop=540:480:0:0,format=yuv420p[a];[1]scale=540:960:flags=area,crop=540:480:0:0,format=yuv420p[b];[a][b]ssim=shortest=1:f='${nota.replaceAll("\\", "/").replace(":", "\\:")}'`, "-f", "null", "-");
      for (const m of readFileSync(nota, "utf8").matchAll(/All:([\d.]+)/g)) if (Number(m[1]) > notas["meio da transição"]) { notas["meio da transição"] = Number(m[1]); par = `final ${n}, passagem ${vez + 1}`; }
    }
  }
  console.log(notas, par, obra);
  for (const [nome, n] of Object.entries(notas)) expect.soft(n, nome).toBeGreaterThanOrEqual(0.97);
});
