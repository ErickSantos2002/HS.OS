import { describe, expect, it } from "vitest";
import { chaveDaCopia } from "@/lib/video/copia-local";

describe("cópia local da prévia", () => {
  it("a chave ignora o link assinado (que muda) e separa a cópia com o fundo tirado", () => {
    expect(chaveDaCopia("https://estudio.dnia.ai/a/1791.e.ABC/meu-video/proxy/IMG_3075.MOV")).toBe("meu-video/proxy/IMG_3075.MOV");
    expect(chaveDaCopia("https://estudio.dnia.ai/a/9999.e.XYZ/meu-video/proxy/IMG_3075.MOV")).toBe("meu-video/proxy/IMG_3075.MOV");
    expect(chaveDaCopia("https://estudio.dnia.ai/a/1.e.A/meu-video/proxy-recorte/copy%20A.MOV")).toBe("meu-video/proxy-recorte/copy A.MOV");
  });
  it("original, arquivo enviado ou endereço de fora não viram cópia", () => {
    expect(chaveDaCopia("https://estudio.dnia.ai/a/1.e.A/meu-video/midias/IMG.MOV")).toBeNull();
    expect(chaveDaCopia("blob:http://localhost/abc")).toBeNull();
  });
});
