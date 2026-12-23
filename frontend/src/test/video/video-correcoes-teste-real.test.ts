import { describe, expect, it } from "vitest";
import { escondeLegenda, parametrosEfetivos } from "@/lib/video/efeitos";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { validarRoteiro } from "@/lib/video/roteiro-visual";
import { rockV2 } from "./fixtures/video-rock";

// 16/10: correções achadas editando o vídeo real IMG_3077 com a mesma ferramenta da Cora
describe("texto de exemplo não vaza", () => {
  it("título de abertura com só a 1ª linha não ganha o \"24 horas\" do exemplo", () => {
    const p = parametrosEfetivos("titulo-abertura", { titulo: "IA FRAGMENTADA" });
    expect(p.titulo).toBe("IA FRAGMENTADA");
    expect(p.destaque).toBeUndefined();
    expect(p.cor).toBeDefined(); // o que não é texto de exemplo continua com o padrão
  });
  it("sem nada preenchido, o exemplo aparece inteiro (amostra do catálogo)", () => {
    expect(parametrosEfetivos("titulo-abertura", {}).destaque).toBe("24 horas");
  });
  it("nome e cargo com só o nome não herda o cargo do exemplo", () => {
    expect(parametrosEfetivos("nome-cargo", { titulo: "Ana Souza" }).subtitulo).toBeUndefined();
  });
});

describe("legenda sai quando o efeito ocupa o lugar dela", () => {
  const ef = (receita: string, parametros: Record<string, unknown> = {}) => [{ receita, parametros, inicio: 1, fim: 3 }];
  it("título de abertura e apagão tiram a legenda", () => {
    expect(escondeLegenda(ef("titulo-abertura"), 2)).toBe(true);
    expect(escondeLegenda(ef("apagao"), 2)).toBe(true);
  });
  it("holofote só tira quando tem palavra", () => {
    expect(escondeLegenda(ef("holofote"), 2)).toBe(false);
    expect(escondeLegenda(ef("holofote", { titulo: "TUDO NUM LUGAR" }), 2)).toBe(true);
  });
});

describe("roteiro visual não joga momento fora em silêncio", () => {
  it("mais momentos que o limite do vídeo é erro explicado, não corte calado", () => {
    const l = linhaDoTempo(rockV2().p);
    const limite = Math.max(10, Math.ceil(l.duracao / 5));
    const muitos = Array.from({ length: limite + 1 }, (_, i) => ({ funcao: "ritmo", recurso: "zoom-seco", de: Math.min(l.duracao - 1, i * 0.5) }));
    expect(validarRoteiro(muitos, l).erros.join(" ")).toMatch(/no máximo/);
    expect(validarRoteiro(muitos.slice(0, limite), l).itens).toHaveLength(limite);
  });
});
