/** O acompanhamento de exportação fica no navegador (#2801): não pode levar a chave que escreve no vídeo sem login. */
import { beforeEach, expect, it, vi } from "vitest";

const CHAVE = "dnos-estudio-exportacoes";
const item = (letra: string) => ({ projeto: `p-${letra}`, nome: "V", servico: `https://video.exemplo/a/99.${letra}.x/p-${letra}`, desde: Date.now(), fase: "gerando" });
beforeEach(() => { localStorage.clear(); vi.resetModules(); });

it("chave de escrita guardada por versão antiga é descartada ao abrir", async () => {
  localStorage.setItem(CHAVE, JSON.stringify([item("e"), item("l")]));
  const v = await import("@/lib/video/vigia-de-exportacoes");
  v.esquecerExportacao("outro"); // regrava a lista
  expect(JSON.parse(localStorage.getItem(CHAVE)!).map((e: { projeto: string }) => e.projeto)).toEqual(["p-l"]);
});

it("sair da conta apaga o acompanhamento", async () => {
  localStorage.setItem(CHAVE, JSON.stringify([item("l")]));
  (await import("@/lib/video/vigia-de-exportacoes")).esquecerExportacoes();
  expect(localStorage.getItem(CHAVE)).toBeNull();
});
