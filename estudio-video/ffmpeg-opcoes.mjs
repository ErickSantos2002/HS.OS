import { spawnSync } from "node:child_process";

/** A opção que lê o grafo de filtros de um arquivo mudou de nome no ffmpeg 7 e a antiga saiu depois. */
export function opcaoDoGrafo(saida = String(spawnSync("ffmpeg", ["-version"]).stdout ?? "")) {
  const maior = /^ffmpeg version n?(\d+)\./.exec(saida)?.[1];
  return maior && Number(maior) < 7 ? "-filter_complex_script" : "-/filter_complex"; // sem número: versão do dia, nova
}
