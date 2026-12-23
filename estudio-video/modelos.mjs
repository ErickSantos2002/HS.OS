import { existsSync } from "node:fs";
import { join } from "node:path";

/** Onde o instalador põe o modelo de fala. Sem isto, fora do serviço, o faster-whisper baixaria outro da internet. */
export function ambienteDosModelos(casa) {
  const hf = join(casa, "modelos/hf");
  return existsSync(hf) ? { HF_HOME: hf, HF_HUB_OFFLINE: "1" } : {};
}
