import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ambienteDosModelos } from "../modelos.mjs";

test("na VPS, medir usa o modelo instalado e nunca baixa outro", () => {
  const casa = mkdtempSync(join(tmpdir(), "casa-"));
  try {
    assert.deepEqual(ambienteDosModelos(casa), {}); // PC de desenvolvimento: vale o que já estiver definido
    mkdirSync(join(casa, "modelos/hf"), { recursive: true });
    assert.deepEqual(ambienteDosModelos(casa), { HF_HOME: join(casa, "modelos/hf"), HF_HUB_OFFLINE: "1" });
  } finally { rmSync(casa, { recursive: true, force: true }); }
});
