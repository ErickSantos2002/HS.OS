import { describe, expect, it } from "vitest";
import { sonsDaCena } from "@/lib/video/sons";

describe("som em cada movimento da cena animada (29/10)", () => {
  it("golpe e mergulho falam sozinhos; os sons declarados entram no segundo pedido", () => {
    const codigo = `mov.golpe(ponto,document.getElementById("mundo"),t,0.45,{cor:"#3D61FF"});
      mov.mergulho(document.getElementById("card"),document.getElementById("mundo"),t,3.6,0.8,{cor:"#3D61FF"});`;
    const r = sonsDaCena({ codigo, sons: [{ em: 1.2, som: "pop" }, { em: 2, som: "nao-existe" }] }, "woosh")!;
    expect(r.map((x) => x.motivo)).toEqual(["entrada da cena", "golpe", "movimento da cena", "mergulho"]);
    expect(r.find((x) => x.motivo === "golpe")).toMatchObject({ som: "impacto", dt: 0.45 });
    expect(r.find((x) => x.motivo === "movimento da cena")).toMatchObject({ som: "pop", dt: 1.2 });
    expect(r.find((x) => x.motivo === "mergulho")!.dt).toBeGreaterThan(3.6);
  });
  it("cena sem nada disso continua só com a entrada (null)", () => {
    expect(sonsDaCena({ codigo: "<p>oi</p>" }, "woosh")).toBeNull();
  });
});

describe("troca por mergulho não toca dois woosh (29/10)", () => {
  it("a entrada da cena seguinte fica calada quando o mergulho da anterior já soou", async () => {
    const { sonsAutomaticos } = await import("@/lib/video/sons");
    const cena1 = { id: "e1", receita: "motion", inicio: 1, fim: 3.5, parametros: { codigo: `mov.mergulho(document.getElementById("a"),document.getElementById("m"),t,1.6,0.8,{cor:"#3D61FF"});` } };
    const cena2 = { id: "e2", receita: "motion", inicio: 3.5, fim: 6, parametros: { codigo: "<p>x</p>" } };
    const linha = { efeitos: [cena1, cena2], pedacos: [], duracao: 6 } as unknown as Parameters<typeof sonsAutomaticos>[0];
    const r = sonsAutomaticos(linha);
    const wooshs = r.filter((x) => x.som === "woosh");
    expect(wooshs.some((x) => x.motivo.startsWith("mergulho"))).toBe(true);
    expect(wooshs.some((x) => x.t === 3.5)).toBe(false);
  });
});
