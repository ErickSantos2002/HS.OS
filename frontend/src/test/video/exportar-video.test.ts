import { describe, expect, it } from "vitest";
import { conferirTrecho, lerTempo, nomeDoArquivo, pedidoDeExportar } from "@/lib/video/exportar";

describe("Exportar vídeo (14/10)", () => {
  it("lê tempo em segundos ou minutos:segundos", () => {
    expect(lerTempo("65")).toBe(65);
    expect(lerTempo("1:05")).toBe(65);
    expect(lerTempo("0:10,5")).toBe(10.5);
    expect(lerTempo("")).toBeNull();
    expect(lerTempo("abc")).toBeNull();
  });
  it("confere o trecho contra a duração", () => {
    expect(conferirTrecho(10, 45, 60)).toEqual({ ok: true, de: 10, ate: 45 });
    expect(conferirTrecho(10, 90, 60).ok).toBe(false);
    expect(conferirTrecho(10, 10.5, 60).ok).toBe(false);
    expect(conferirTrecho(null, 10, 60).ok).toBe(false);
  });
  it("monta o pedido só com o que mudou do padrão", () => {
    expect(pedidoDeExportar({ nome: "x", qualidade: "alta", trecho: null })).toEqual({ modo: "final" });
    expect(pedidoDeExportar({ nome: "x", qualidade: "leve", trecho: { de: 2, ate: 9 } })).toEqual({ modo: "final", qualidade: "leve", de: 2, ate: 9 });
  });
  it("nome de arquivo seguro", () => {
    expect(nomeDoArquivo("Reel: março/26")).toBe("Reel março 26.mp4");
    expect(nomeDoArquivo("final.mp4")).toBe("final.mp4");
  });
});
