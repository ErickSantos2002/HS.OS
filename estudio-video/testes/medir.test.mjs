import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gerar } from "./gerar-amostras.mjs";
import { CHROME, RAIZ, rodar } from "./rodar-motor.mjs";

const AMOSTRAS = process.env.ESTUDIO_AMOSTRAS ?? join(tmpdir(), "hs-estudio-amostras");

test("uma linha JSON por vídeo, com tempo e memória de cada etapa", { skip: !process.env.ESTUDIO_PYTHON && "defina ESTUDIO_PYTHON" }, async () => {
  await gerar(AMOSTRAS, ["sem-fala.mp4"]);
  const obra = mkdtempSync(join(tmpdir(), "medir-"));
  try {
    const { stdout } = await rodar(process.execPath, [join(RAIZ, "medir.mjs"), "--videos", `${join(AMOSTRAS, "sem-fala.mp4")},${join(AMOSTRAS, "nao-existe.mp4")}`,
      "--python", process.env.ESTUDIO_PYTHON, "--chromium", CHROME, "--modelo", "small", "--trabalho", obra], { maxBuffer: 1e7 }).catch((e) => e);
    const [a, b] = stdout.trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(a.video, "sem-fala.mp4"); assert.equal(a.ok, true); assert.equal(a.duracao, 10); assert.equal(a.modelo, "small");
    for (const etapa of ["analise", "previa", "final"]) assert.ok(a[etapa].segundos > 0 && a[etapa].memoria_mb > 0, `${etapa}: ${JSON.stringify(a[etapa])}`);
    assert.ok(a.disco_mb > 0); assert.ok("swap_mb" in a.final); assert.equal(a.frases, 0);
    assert.equal(b.ok, false); assert.match(b.erro, /nao-existe/);
  } finally { rmSync(obra, { recursive: true, force: true, maxRetries: 5 }); }
});
