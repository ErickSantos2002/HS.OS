// Texto de efeito dentro do quadro em todo formato. Em 24/12/2026 (#2801) o final deitado saiu com a última linha do título
// cortada, e a Cora gastou quatro minutos e um segundo final tentando contornar: o desenho só olhava a largura.
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { CHROME, RAIZ } from "./rodar-motor.mjs";

const EFEITOS = [
  ["titulo-abertura", { titulo: "Inspeção do detector", destaque: "" }],
  ["titulo-abertura", { titulo: "Como fazer a inspeção do detector de gases", destaque: "antes de entrar em espaço confinado" }],
  ["grafico", { titulo: "Calibrações por mês", barras: "Jan 120 | Fev 180 | Mar 310 | Abr 640" }],
  ["grafico", { titulo: "Calibrações por mês", barras: "Jan 120 | Fev 180 | Mar 310", tipo: "linha" }],
  ["convite-aula", { titulo: "Como conferir a calibração do seu aparelho", subtitulo: "Assista hoje" }],
];

test("título, gráfico e convite cabem no quadro em pé, 4:5, quadrado e deitado", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "quadro-")), arq = join(pasta, "q.html");
  writeFileSync(arq, `<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="quadro"></div><script src="${pathToFileURL(join(RAIZ, "lib/camadas.js"))}"></script>`);
  const nav = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    const pagina = await nav.newPage();
    await pagina.goto(pathToFileURL(arq).href);
    const fora = await pagina.evaluate((efeitos) => {
      const q = document.getElementById("quadro"), saiu = [];
      for (const [w, h] of [[1080, 1920], [1080, 1350], [1080, 1080], [1920, 1080]]) for (const [receita, parametros] of efeitos) {
        q.style.cssText = `position:relative;overflow:hidden;width:${w}px;height:${h}px`;
        const fx = DnosVideo.criarCamadaDeEfeitos(q, [{ id: "x", receita, inicio: 0, fim: 4, parametros }], w / 1080, { duracaoVideo: 4, inicioJanela: 0 });
        fx.desenhar(2.4);
        const textos = document.createTreeWalker(q, NodeFilter.SHOW_TEXT);
        for (let n; (n = textos.nextNode());) {
          const faixa = document.createRange(); faixa.selectNodeContents(n);
          for (const c of faixa.getClientRects()) if (c.width && (c.top < 0 || c.left < 0 || c.right > w || c.bottom > h)) saiu.push(`${w}x${h} ${receita}: "${n.textContent}"`);
        }
        fx.destruir();
      }
      return saiu;
    }, EFEITOS);
    assert.deepEqual(fora, []);
  } finally { await nav.close(); rmSync(pasta, { recursive: true, force: true }); }
});
