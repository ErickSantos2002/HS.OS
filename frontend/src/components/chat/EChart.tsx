/*
 * O desenho em si — o único lugar que importa o ECharts. Carregado tarde
 * (`React.lazy` no ChartBlock): a conversa não paga o motor de gráficos até
 * o primeiro gráfico aparecer. Só os tipos usados entram no chunk.
 *
 * Renderer SVG, não canvas: o "copiar como imagem" do chat exporta o <svg>
 * (svgParaPng) — com canvas ele não acharia o desenho. E em SVG o gráfico
 * fica nítido em qualquer zoom.
 */
import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart, FunnelChart, GaugeChart, RadarChart, TreemapChart, HeatmapChart, SankeyChart, ScatterChart, TreeChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, TitleComponent, MarkLineComponent, MarkPointComponent } from "echarts/components";
import { LabelLayout, LegacyGridContainLabel } from "echarts/features";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";

echarts.use([
  BarChart, LineChart, PieChart, FunnelChart, GaugeChart, RadarChart, TreemapChart, HeatmapChart, SankeyChart, ScatterChart, TreeChart,
  GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, TitleComponent, MarkLineComponent, MarkPointComponent,
  // `grid.containLabel` virou legado no ECharts 6 (avisava no console): registra o
  // suporte em vez de trocar por outerBounds em cada opção.
  LabelLayout, LegacyGridContainLabel, SVGRenderer,
]);

/**
 * Desenha fora da tela e devolve o SVG como texto — é o que o artefato recebe
 * pela ponte (ele não pode importar o motor). Mesma opção, mesmo tema.
 */
export function renderizarSvg(opcao: EChartsOption, largura: number, altura: number): string {
  const chart = echarts.init(null, undefined, { renderer: "svg", ssr: true, width: largura, height: altura });
  try { chart.setOption(opcao); return chart.renderToSVGString(); } finally { chart.dispose(); }
}

export default function EChart({ opcao, altura }: { opcao: EChartsOption; altura: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const instancia = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = ref.current; if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "svg" });
    instancia.current = chart;
    // A bolha muda de largura (lista recolhida, tela cheia): acompanha.
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => { ro.disconnect(); chart.dispose(); instancia.current = null; };
  }, []);

  useEffect(() => {
    instancia.current?.setOption(opcao, { notMerge: true, lazyUpdate: true });
  }, [opcao]);

  useEffect(() => { instancia.current?.resize(); }, [altura]);

  return <div ref={ref} className="w-full" style={{ height: altura }} />;
}
