import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { normalizarBloco, tipoDeBloco } from "@/lib/blocos";
import { Bloco } from "@/components/chat/Blocos";
import type { TemaDosGraficos } from "@/lib/graficos";

const TEMA: TemaDosGraficos = {
  texto: "rgb(229, 231, 235)", textoSuave: "#9ca3af", borda: "#374151", fundo: "#0a0a0a",
  primaria: "rgb(61, 97, 255)", agente: "#8A5CFF", positivo: "#22D9D9", atencao: "#D7A74A", critico: "rgb(228, 26, 17)", neutro: "#A6B0C9",
  cores: ["#3D61FF", "#8A5CFF", "#22D9D9", "#FF4FA0", "#D7A74A", "#A6B0C9"], fonte: "Inter",
  luxo: true, fundoPagina: "#050A12", superficie: "#0B1526", superficieAlt: "#101B2F", bordaPrimaria: "rgba(61, 97, 255, 0.45)", bordaNeutra: "rgba(143, 163, 199, 0.14)", brilhoPrimario: "rgba(61, 97, 255, 0.18)", brilhoIA: "rgba(138, 92, 255, 0.16)",
};
const j = (o: unknown) => JSON.stringify(o);
const html = (o: unknown) => { const b = normalizarBloco(j(o)); if (!b) throw new Error("não normalizou"); return renderToStaticMarkup(createElement(Bloco, { bloco: b, tema: TEMA })); };

describe("tipoDeBloco", () => {
  it("aliases pt/en e o que não é bloco", () => {
    expect(tipoDeBloco("KPI Grid")).toBe("kpis");
    expect(tipoDeBloco("timeline")).toBe("linha-do-tempo");
    expect(tipoDeBloco("antes e depois")).toBe("comparacao");
    expect(tipoDeBloco("calendário")).toBe("agenda");
    expect(tipoDeBloco("barra")).toBeNull();
  });
});

describe("kpis", () => {
  it("formata valor, marca variação boa/ruim conforme 'melhor'", () => {
    const h = html({ tipo: "kpis", titulo: "Mês", itens: [{ rotulo: "Receita", valor: 152300, prefixo: "R$", variacao: 12 }, { rotulo: "CPA", valor: 38.5, prefixo: "R$", variacao: -15, melhor: "menor" }, { rotulo: "Churn", valor: 3.2, sufixo: "%", variacao: 0.4, melhor: "menor" }] });
    expect(h).toContain("R$ 152,3 mil");
    expect(h).toContain("R$ 38,5");
    const variacoes = [...h.matchAll(/data-variacao="(\w+)"/g)].map((m) => m[1]);
    expect(variacoes).toEqual(["boa", "boa", "ruim"]);
    expect(h).toContain("▲ 12%");
    expect(h).toContain("▼ 15%");
  });
  it("sem itens válidos não vira bloco", () => {
    expect(normalizarBloco(j({ tipo: "kpis", itens: [{ rotulo: "x" }] }))).toBeNull();
  });
});

describe("comparacao", () => {
  it("decide o vencedor por 'menor'/'maior' ou explícito", () => {
    const h = html({ tipo: "comparacao", a: "Antes", b: "Depois", itens: [{ metrica: "CPA", a: 45, b: 38, melhor: "menor", prefixo: "R$" }, { metrica: "Leads", a: 300, b: 280, melhor: "maior" }, { metrica: "NPS", a: 70, b: 70, melhor: "maior" }, { metrica: "Time", a: "3 pessoas", b: "2 + 3 agentes", melhor: "b" }] });
    const linhas = h.split("<tr>").slice(2); // pula cabeçalho
    expect(linhas[0]).toMatch(/R\$ 38 ●/);
    expect(linhas[0]).not.toMatch(/R\$ 45 ●/);
    expect(linhas[1]).toMatch(/300 ●/);
    expect(linhas[2]).not.toContain("●");
    expect(linhas[3]).toMatch(/2 \+ 3 agentes ●/);
  });
});

describe("progresso, linha do tempo, callout, agenda", () => {
  it("progresso limita 0..100 e aceita feito:true", () => {
    const b = normalizarBloco(j({ tipo: "progresso", itens: [{ nome: "A", concluido: 140 }, { nome: "B", feito: true }, { nome: "C", percentual: "40%" }] }));
    if (b?.tipo !== "progresso") throw new Error();
    expect(b.itens.map((i) => i.concluido)).toEqual([100, 100, 40]);
    expect(html({ tipo: "progresso", itens: [{ nome: "A", concluido: 40 }] })).toContain('data-progresso="40"');
  });
  it("linha do tempo classifica o estado", () => {
    const h = html({ tipo: "timeline", eventos: [{ data: "Semana 1", titulo: "Onboarding", status: "concluído" }, { data: "Semana 2", titulo: "Diagnóstico", estado: "em andamento" }, { data: "Semana 3", titulo: "Plano" }] });
    expect([...h.matchAll(/data-estado="([\w-]+)"/g)].map((m) => m[1])).toEqual(["feito", "atual", "sem"]);
  });
  it("callout resolve o nível e aceita só título", () => {
    expect(html({ tipo: "aviso", nivel: "atenção", titulo: "Cuidado", texto: "Verba acaba dia 20" })).toContain('data-nivel="alerta"');
    expect(html({ tipo: "callout", titulo: "Só título" })).toContain('data-nivel="info"');
    expect(normalizarBloco(j({ tipo: "callout" }))).toBeNull();
  });
  it("agenda agrupa por data", () => {
    const h = html({ tipo: "agenda", eventos: [{ data: "10/09", hora: "14:00", titulo: "Reunião A" }, { data: "10/09", hora: "16:00", titulo: "Reunião B" }, { data: "11/09", titulo: "Entrega" }] });
    expect(h.match(/10\/09/g)).toHaveLength(1);
    expect(h).toContain("Reunião B");
    expect(h).toContain("11/09");
  });
});
