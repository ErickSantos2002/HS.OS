/*
 * FD-01: o balão (tooltip) do ECharts com formatter próprio vira innerHTML.
 * Todo texto que vem do JSON do agente (série, categoria, item, prefixo,
 * rótulo de eixo, cargo) tem de sair escapado. O marcador colorido
 * (`params.marker`) é HTML do próprio ECharts e passa intacto.
 */
import { describe, expect, it } from "vitest";
import { esc, montarOpcao, normalizarGrafico, type TemaDosGraficos } from "@/lib/graficos";

const TEMA: TemaDosGraficos = {
  texto: "#e5e7eb", textoSuave: "#9ca3af", borda: "#374151", fundo: "#0a0a0a",
  primaria: "rgb(61, 97, 255)", agente: "#8A5CFF", positivo: "#22D9D9", atencao: "#D7A74A", critico: "#E41A11", neutro: "#A6B0C9",
  cores: ["#3D61FF", "#8A5CFF", "#22D9D9", "#FF4FA0", "#D7A74A", "#A6B0C9"], fonte: "Inter",
  luxo: true, fundoPagina: "#050A12", superficie: "#0B1526", superficieAlt: "#101B2F", bordaPrimaria: "rgba(61, 97, 255, 0.45)", bordaNeutra: "rgba(143, 163, 199, 0.14)", brilhoPrimario: "rgba(61, 97, 255, 0.18)", brilhoIA: "rgba(138, 92, 255, 0.16)",
};

const XSS = "<img src=x onerror=alert(1)>";
const MARCADOR = '<span style="display:inline-block;background-color:#3D61FF;"></span>';
const j = (o: unknown) => JSON.stringify(o);
type Formatter = (p: unknown) => string;
const balao = (bruto: unknown): Formatter => {
  const g = normalizarGrafico(j(bruto));
  if (!g) throw new Error("gráfico não normalizou");
  const tooltip = montarOpcao(g, TEMA).tooltip as { formatter: Formatter };
  return tooltip.formatter;
};
const seguro = (html: string) => {
  expect(html).toContain("&lt;img");
  expect(html).not.toContain("<img");
};

describe("esc", () => {
  it("escapa & < > \" '", () => {
    expect(esc(`a & <b> "c" 'd'`)).toBe("a &amp; &lt;b&gt; &quot;c&quot; &#39;d&#39;");
    expect(esc(undefined)).toBe("");
    expect(esc(42)).toBe("42");
  });
});

describe("FD-01 — balão do gráfico escapa texto do agente", () => {
  it("cartesiano: categoria, nome de série e prefixo escapados; marcador do ECharts intacto", () => {
    const f = balao({ tipo: "barra", prefixo: XSS, dados: [{ mes: XSS, receita: 10 }], series: [{ chave: "receita", nome: XSS }] });
    const html = f([{ axisValueLabel: XSS, name: XSS, marker: MARCADOR, seriesName: XSS, seriesIndex: 0, value: 10 }]);
    seguro(html);
    expect(html).toContain(MARCADOR);
    expect(html.match(/&lt;img/g)?.length).toBe(3);
  });

  it("pizza e funil: nome do item e prefixo", () => {
    seguro(balao({ tipo: "pizza", prefixo: XSS, dados: [{ nome: XSS, valor: 10 }, { nome: "B", valor: 5 }] })({ name: XSS, value: 10, percent: 66 }));
    seguro(balao({ tipo: "funil", etapas: [{ nome: XSS, valor: 100 }, { nome: "B", valor: 50 }] })({ name: XSS, value: 100 }));
  });

  it("gauge: sufixo no valor", () => {
    const f = balao({ tipo: "gauge", valor: 50, meta: 80, sufixo: XSS });
    seguro(f({ seriesIndex: 0, value: 50 }));
    seguro(f({ seriesIndex: 1, value: 80 }));
  });

  it("heatmap: rótulos de linha e coluna", () => {
    seguro(balao({ tipo: "heatmap", x: [XSS], y: [XSS], valores: [[1]] })({ value: [0, 0, 1] }));
  });

  it("sankey: origem/destino do fluxo e nome do nó", () => {
    const f = balao({ tipo: "sankey", links: [{ origem: XSS, destino: "Site", valor: 10 }] });
    seguro(f({ dataType: "edge", data: { source: XSS, target: XSS }, value: 10 }));
    seguro(f({ dataType: "node", name: XSS, value: 10 }));
  });

  it("dispersão: rótulo do ponto, nome do grupo e nomes dos eixos", () => {
    const f = balao({ tipo: "dispersao", eixoX: XSS, eixoY: XSS, dados: [{ x: 1, y: 2, rotulo: XSS, grupo: XSS }] });
    seguro(f({ data: [1, 2, 0, XSS], seriesName: XSS }));
    seguro(f({ data: [1, 2, 0, ""], seriesName: XSS }));
  });

  it("organograma: nome e cargo", () => {
    const html = balao({ tipo: "organograma", raiz: { nome: XSS, cargo: XSS, tipo: "agente" } })({ name: XSS, value: XSS, data: { tipo: "agente" } });
    seguro(html);
    expect(html).toContain('<span style="opacity:.7">agente de IA</span>');
  });

  it("texto normal não muda (aparência preservada)", () => {
    const f = balao({ tipo: "barra", prefixo: "R$", dados: [{ mes: "Jan", receita: 1200 }], series: [{ chave: "receita", nome: "Receita" }] });
    expect(f([{ axisValueLabel: "Jan", marker: MARCADOR, seriesName: "Receita", seriesIndex: 0, value: 1200 }])).toBe(`<b>Jan</b><br/>${MARCADOR} Receita: <b>R$ 1.200</b>`);
  });
});
