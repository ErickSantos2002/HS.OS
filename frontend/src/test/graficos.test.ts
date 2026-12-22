import { describe, expect, it } from "vitest";
import { alturaDoGrafico, formatarValor, montarOpcao, normalizarGrafico, tipoDeGrafico, type TemaDosGraficos } from "@/lib/graficos";

const TEMA: TemaDosGraficos = {
  texto: "#e5e7eb", textoSuave: "#9ca3af", borda: "#374151", fundo: "#0a0a0a",
  primaria: "rgb(61, 97, 255)", agente: "#8A5CFF", positivo: "#22D9D9", atencao: "#D7A74A", critico: "#E41A11", neutro: "#A6B0C9",
  cores: ["#3D61FF", "#8A5CFF", "#22D9D9", "#FF4FA0", "#D7A74A", "#A6B0C9"], fonte: "Inter",
  luxo: true, fundoPagina: "#050A12", superficie: "#0B1526", superficieAlt: "#101B2F", bordaPrimaria: "rgba(61, 97, 255, 0.45)", bordaNeutra: "rgba(143, 163, 199, 0.14)", brilhoPrimario: "rgba(61, 97, 255, 0.18)", brilhoIA: "rgba(138, 92, 255, 0.16)",
};

const j = (o: unknown) => JSON.stringify(o);
const tiposDeSerie = (g: ReturnType<typeof normalizarGrafico>) => {
  const s = montarOpcao(g!, TEMA).series;
  return (Array.isArray(s) ? s : [s]).map((x) => (x as { type: string }).type);
};

describe("tipoDeGrafico — aliases pt/en", () => {
  it("reconhece grafia variada e acento", () => {
    expect(tipoDeGrafico("Barra Horizontal")).toBe("barra-horizontal");
    expect(tipoDeGrafico("dispersão")).toBe("dispersao");
    expect(tipoDeGrafico("Mapa de Calor")).toBe("heatmap");
    expect(tipoDeGrafico("org-chart")).toBe("organograma");
    expect(tipoDeGrafico("donut")).toBe("rosca");
    expect(tipoDeGrafico("stacked")).toBe("empilhada");
    expect(tipoDeGrafico("qualquer coisa")).toBeNull();
  });
});

describe("normalizarGrafico — contrato antigo continua valendo", () => {
  it("barra simples: dados com nome/valor, sem series", () => {
    const g = normalizarGrafico(j({ tipo: "barra", titulo: "Receita", dados: [{ nome: "Jan", valor: 10 }, { nome: "Fev", valor: 12 }] }));
    expect(g?.tipo).toBe("barra");
    if (g?.tipo !== "barra") throw new Error();
    expect(g.eixo).toBe("nome");
    expect(g.series).toEqual([{ chave: "valor", nome: "valor" }]);
    expect(tiposDeSerie(g)).toEqual(["bar"]);
  });
  it("linha com duas séries declaradas e prefixo de moeda", () => {
    const g = normalizarGrafico(j({ type: "line", prefixo: "R$", data: [{ mes: "Jan", a: 1, b: 2 }], series: [{ key: "a", name: "A" }, "b"] }));
    if (g?.tipo !== "linha") throw new Error();
    expect(g.series.map((s) => s.nome)).toEqual(["A", "b"]);
    expect(g.formato.prefixo).toBe("R$");
    expect(tiposDeSerie(g)).toEqual(["line", "line"]);
  });
  it("JSON incompleto (streaming) ou sem dados devolve null", () => {
    expect(normalizarGrafico('{"tipo":"barra","dados":[{"nome":"Jan","valor":1')).toBeNull();
    expect(normalizarGrafico(j({ tipo: "barra", dados: [] }))).toBeNull();
    expect(normalizarGrafico(j({ tipo: "barra", dados: [{ nome: "só texto" }] }))).toBeNull();
  });
});

describe("normalizarGrafico — tipos novos", () => {
  it("funil aceita etapas ou dados", () => {
    const g = normalizarGrafico(j({ tipo: "funil", etapas: [{ nome: "Leads", valor: 1000 }, { nome: "MQL", valor: 300 }] }));
    if (g?.tipo !== "funil") throw new Error();
    expect(g.etapas).toHaveLength(2);
    expect(tiposDeSerie(g)).toEqual(["funnel"]);
    expect(normalizarGrafico(j({ tipo: "funnel", dados: [{ stage: "A", value: 1 }] }))).toBeNull(); // 1 etapa não é funil
  });
  it("gauge deduz max e guarda meta", () => {
    const g = normalizarGrafico(j({ tipo: "gauge", valor: 78, meta: 90, sufixo: "%", rotulo: "Meta do mês" }));
    if (g?.tipo !== "gauge") throw new Error();
    expect(g).toMatchObject({ valor: 78, min: 0, max: 100, meta: 90 });
    expect(tiposDeSerie(g)).toEqual(["gauge", "gauge"]);
  });
  it("radar por dimensões ou por tabela", () => {
    const a = normalizarGrafico(j({ tipo: "radar", dimensoes: ["Diagnóstico", "Execução", "Cultura"], series: [{ nome: "Atual", valores: [3, 2, 4] }] }));
    if (a?.tipo !== "radar") throw new Error();
    expect(a.dimensoes).toHaveLength(3);
    const b = normalizarGrafico(j({ tipo: "radar", dados: [{ nome: "Atual", x: 1, y: 2, z: 3 }, { nome: "Meta", x: 3, y: 3, z: 3 }] }));
    if (b?.tipo !== "radar") throw new Error();
    expect(b.series.map((s) => s.nome)).toEqual(["Atual", "Meta"]);
    expect(b.dimensoes).toEqual(["x", "y", "z"]);
  });
  it("treemap com filhos", () => {
    const g = normalizarGrafico(j({ tipo: "treemap", dados: [{ nome: "Comercial", filhos: [{ nome: "Inbound", valor: 300 }, { name: "Outbound", value: 200 }] }, { nome: "CS", valor: 100 }] }));
    if (g?.tipo !== "treemap") throw new Error();
    expect(g.nos[0].filhos).toHaveLength(2);
    expect(tiposDeSerie(g)).toEqual(["treemap"]);
  });
  it("heatmap em matriz ou em forma longa", () => {
    const a = normalizarGrafico(j({ tipo: "heatmap", x: ["Seg", "Ter"], y: ["9h", "10h"], valores: [[1, 2], [3, 4]] }));
    if (a?.tipo !== "heatmap") throw new Error();
    expect(a.valores).toEqual([[1, 2], [3, 4]]);
    const b = normalizarGrafico(j({ tipo: "mapa de calor", dados: [{ x: "Seg", y: "9h", valor: 5 }, { x: "Ter", y: "9h", valor: 7 }] }));
    if (b?.tipo !== "heatmap") throw new Error();
    expect(b.x).toEqual(["Seg", "Ter"]);
    expect(b.valores).toEqual([[5, 7]]);
  });
  it("sankey deduz os nós dos links", () => {
    const g = normalizarGrafico(j({ tipo: "sankey", links: [{ origem: "Meta", destino: "Site", valor: 800 }, { source: "Site", target: "Reunião", value: 120 }] }));
    if (g?.tipo !== "sankey") throw new Error();
    expect(g.nos).toEqual(["Meta", "Site", "Reunião"]);
    expect(tiposDeSerie(g)).toEqual(["sankey"]);
  });
  it("dispersão agrupa por grupo", () => {
    const g = normalizarGrafico(j({ tipo: "scatter", eixoX: "Funcionários", dados: [{ x: 5, y: 10, rotulo: "A", grupo: "SP" }, { x: 7, y: 12, rotulo: "B", grupo: "MG" }, { x: 9, y: 1, grupo: "SP" }] }));
    if (g?.tipo !== "dispersao") throw new Error();
    expect(g.series.map((s) => [s.nome, s.pontos.length])).toEqual([["SP", 2], ["MG", 1]]);
    expect(tiposDeSerie(g)).toEqual(["scatter", "scatter"]);
  });
  it("organograma: humano e agente no mesmo time", () => {
    const g = normalizarGrafico(j({ tipo: "organograma", raiz: { nome: "Carlos", cargo: "CEO", filhos: [{ nome: "Lia", tipo: "agente", cargo: "Pesquisa" }, { nome: "Rodrigo", tipo: "humano" }] } }));
    if (g?.tipo !== "organograma") throw new Error();
    expect(g.raiz.filhos.map((f) => f.tipo)).toEqual(["agente", "humano"]);
    expect(tiposDeSerie(g)).toEqual(["tree"]);
    expect(alturaDoGrafico(g)).toBeGreaterThan(200);
    const opcao = montarOpcao(g, TEMA);
    const dados = (opcao.series as Array<{ data: Array<{ children: Array<{ itemStyle: { color: string } }> }> }>)[0].data[0].children;
    expect(dados[0].itemStyle.color).toBe(TEMA.agente);
    expect(dados[1].itemStyle.color).toBe(TEMA.primaria);
  });
});

describe("formatarValor — pt-BR, compacto acima de milhão", () => {
  it("formata", () => {
    expect(formatarValor(152300, { prefixo: "R$" })).toBe("R$ 152,3 mil");
    expect(formatarValor(1892)).toBe("1.892");
    expect(formatarValor(142, { prefixo: "R$" })).toBe("R$ 142");
    expect(formatarValor(3.2, { sufixo: "%" })).toBe("3,2%");
    expect(formatarValor(1_250_000)).toMatch(/1,[23]\s?mi/);
    expect(formatarValor("x")).toBe("x");
  });
});

describe("contrato amplo (fase 3)", () => {
  it("tipo por série: barra de receita com linha de meta por cima", () => {
    const g = normalizarGrafico(j({ tipo: "barra", prefixo: "R$", dados: [{ mes: "Jan", receita: 100, meta: 120 }, { mes: "Fev", receita: 130, meta: 120 }], series: [{ chave: "receita", nome: "Receita" }, { chave: "meta", nome: "Meta", tipo: "linha" }] }));
    expect(tiposDeSerie(g)).toEqual(["bar", "line"]);
  });
  it("segundo eixo Y com formato próprio", () => {
    const g = normalizarGrafico(j({ tipo: "barra", prefixo: "R$", dados: [{ mes: "Jan", receita: 100, conversao: 2.5 }], series: [{ chave: "receita" }, { chave: "conversao", nome: "Conversão", tipo: "linha", eixo: "direita", sufixo: "%" }] }));
    if (g?.tipo !== "barra") throw new Error();
    expect(g.series[1]).toMatchObject({ eixo: "direita", formato: { sufixo: "%" } });
    const o = montarOpcao(g, TEMA);
    expect(Array.isArray(o.yAxis) ? o.yAxis.length : 0).toBe(2);
    const series = o.series as Array<{ yAxisIndex: number }>;
    expect(series.map((x) => x.yAxisIndex)).toEqual([0, 1]);
  });
  it("meta vira linha tracejada na primeira série; anotação vira marcador", () => {
    const g = normalizarGrafico(j({ tipo: "linha", meta: 40, anotacoes: [{ x: "S3", texto: "campanha começou" }], dados: [{ s: "S1", cpa: 45 }, { s: "S2", cpa: 38 }, { s: "S3", cpa: 35 }] }));
    if (g?.tipo !== "linha") throw new Error();
    expect(g.meta).toEqual({ valor: 40 });
    const [s0] = montarOpcao(g, TEMA).series as Array<{ markLine?: { data: Array<unknown> }; markPoint?: { data: Array<{ name: string; coord: unknown[] }> } }>;
    // meta = 1 item {yAxis}; anotação = 1 conector (par de coordenadas) com a pill na ponta
    expect(s0.markLine?.data[0]).toMatchObject({ yAxis: 40 });
    const conector = s0.markLine?.data[1] as Array<{ coord: unknown[]; name?: string }>;
    expect(conector[0].coord).toEqual(["S3", 35]);
    expect(conector[1].name).toBe("campanha começou");
    expect(s0.markPoint?.data[0]).toMatchObject({ name: "campanha começou", coord: ["S3", 35] });
  });
  it("ordena e limita pela primeira série", () => {
    const g = normalizarGrafico(j({ tipo: "barra horizontal", ordenar: "decrescente", limite: 2, dados: [{ canal: "A", leads: 10 }, { canal: "B", leads: 50 }, { canal: "C", leads: 30 }] }));
    if (g?.tipo !== "barra-horizontal") throw new Error();
    expect(g.dados.map((d) => d.canal)).toEqual(["B", "C"]);
  });
  it("empilhada em 100% converte para percentual por categoria", () => {
    const g = normalizarGrafico(j({ tipo: "empilhada-100", dados: [{ mes: "Jan", a: 30, b: 70 }, { mes: "Fev", a: 50, b: 50 }] }));
    if (g?.tipo !== "empilhada") throw new Error();
    expect(g.percentual).toBe(true);
    const series = montarOpcao(g, TEMA).series as Array<{ data: number[] }>;
    expect(series[0].data).toEqual([30, 50]);
    expect(series[1].data).toEqual([70, 50]);
  });
  it("min/max do eixo", () => {
    const g = normalizarGrafico(j({ tipo: "linha", min: 0, max: 100, dados: [{ x: "a", y: 5 }] }));
    if (g?.tipo !== "linha") throw new Error();
    expect(g.limites).toEqual({ min: 0, max: 100 });
    expect((montarOpcao(g, TEMA).yAxis as { max?: number }).max).toBe(100);
  });
});

describe("regras do manual Luxury Intelligence", () => {
  it("linha: só início, fim, máximo, mínimo e anotados ganham símbolo e rótulo", () => {
    const g = normalizarGrafico(j({ tipo: "linha", anotacoes: [{ x: "S3", texto: "x" }], dados: [{ s: "S1", v: 10 }, { s: "S2", v: 12 }, { s: "S3", v: 11 }, { s: "S4", v: 30 }, { s: "S5", v: 5 }, { s: "S6", v: 8 }] }));
    const [s0] = montarOpcao(g!, TEMA).series as Array<{ data: Array<{ symbolSize: number; label: { show: boolean } }> }>;
    expect(s0.data.map((d) => d.label.show)).toEqual([true, false, true, true, true, true]);
  });
  it("meta é pontilhada, branca a 50%, 1 px; anotação usa o azul dn.ia e a pill tem borda primária", () => {
    const g = normalizarGrafico(j({ tipo: "barra", meta: 5, anotacoes: [{ x: "a", texto: "n" }], dados: [{ x: "a", y: 1 }, { x: "b", y: 2 }] }));
    const [s0] = montarOpcao(g!, TEMA).series as Array<{ markLine: { data: Array<{ lineStyle?: { type: string; color: string; width: number } } | Array<{ label?: { backgroundColor: string; borderColor: string } }>> }; markPoint: { itemStyle: { color: string } } }>;
    const meta = s0.markLine.data[0] as { lineStyle: { type: string; color: string; width: number } };
    expect(meta.lineStyle).toMatchObject({ type: "dotted", width: 1 });
    expect(meta.lineStyle.color).toMatch(/rgba\(229, 231, 235, 0\.5\)|rgba\(245, 247, 255, 0\.5\)/);
    const conector = s0.markLine.data[1] as Array<{ label?: { backgroundColor: string; borderColor: string } }>;
    expect(conector[1].label).toMatchObject({ backgroundColor: TEMA.superficieAlt, borderColor: TEMA.bordaPrimaria });
    expect(s0.markPoint.itemStyle.color).toBe(TEMA.primaria);
  });
  it("rosca com mais de 5 fatias agrupa as menores em Outros; % só uma vez quando já é percentual", () => {
    const g = normalizarGrafico(j({ tipo: "rosca", dados: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ nome: `c${n}`, valor: n })) }));
    const [s0] = montarOpcao(g!, TEMA).series as Array<{ data: Array<{ name: string; value: number }>; label: { formatter: (p: { name: string; value: number; percent: number }) => string } }>;
    expect(s0.data).toHaveLength(5);
    expect(s0.data[4]).toMatchObject({ name: "Outros", value: 1 + 2 + 3 + 4 });
    expect(s0.label.formatter({ name: "Meta", value: 45, percent: 45 })).toBe("Meta\n45 · 45%");
    const gp = normalizarGrafico(j({ tipo: "rosca", sufixo: "%", dados: [{ nome: "Meta", valor: 45 }, { nome: "Google", valor: 55 }] }));
    const [sp] = montarOpcao(gp!, TEMA).series as Array<{ label: { formatter: (p: { name: string; value: number; percent: number }) => string } }>;
    expect(sp.label.formatter({ name: "Meta", value: 45, percent: 45 })).toBe("Meta\n45%");
  });
});

describe("formato do Chart.js — é o que o agente improvisa sem as instruções", () => {
  // 22/12/2026: o Guardi não recebe o contrato dos gráficos (contexto enxuto) e
  // respondeu assim a "mostra num gráfico". A tela devolvia null e a pessoa via
  // o JSON cru. Zero gráficos tinham sido desenhados desde 08/12.
  const real = { type: "bar", title: "Tarefas por semana — janeiro/2027", labels: ["04–10/01", "11–17/01", "18–24/01", "25–31/01"], datasets: [{ label: "Tarefas", data: [8, 3, 5, 1] }] };
  it("desenha o bloco real do Guardi", () => {
    const g = normalizarGrafico(j(real));
    if (g?.tipo !== "barra") throw new Error("não virou barra");
    expect(g.titulo).toBe(real.title);
    expect(g.dados.map((d) => [d[g.eixo], d[g.series[0].chave]])).toEqual([["04–10/01", 8], ["11–17/01", 3], ["18–24/01", 5], ["25–31/01", 1]]);
    expect(g.series.map((s) => s.nome)).toEqual(["Tarefas"]);
    expect(tiposDeSerie(g)).toEqual(["bar"]);
  });
  it("aceita `data` aninhado, duas séries de mesmo nome e valor faltando", () => {
    const g = normalizarGrafico(j({ type: "line", data: { labels: ["Jan", "Fev"], datasets: [{ label: "Total", data: [1, 2] }, { label: "Total", data: [3] }] } }));
    if (g?.tipo !== "linha") throw new Error();
    expect(g.series).toHaveLength(2);
    expect(new Set(g.series.map((s) => s.chave)).size).toBe(2);
    expect(tiposDeSerie(g)).toEqual(["line", "line"]);
  });
  it("sem rótulos ou sem séries continua sendo null", () => {
    expect(normalizarGrafico(j({ type: "bar", labels: [], datasets: [{ data: [1] }] }))).toBeNull();
    expect(normalizarGrafico(j({ type: "bar", labels: ["a"], datasets: [] }))).toBeNull();
  });
});
