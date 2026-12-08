/*
 * A moldura de um gráfico no modo Luxury Intelligence (recipe §2, §3, §7):
 * card em glass escuro quase opaco com borda neutra de 1 px, ícone do tipo num
 * tile de superfície alternativa, título em Sora versalete, subtítulo de leitura
 * ("o que mudou"), e o Insight IA ao lado do dado — nunca por cima dele.
 *
 * Um código para dois lugares: no chat envolve o ECharts vivo; no artefato é
 * renderizado para HTML estático em volta do SVG. Por isso todo estilo é
 * embutido e vem do tema resolvido.
 */
import type { CSSProperties, ReactNode } from "react";
import { comAlfa, type GraficoNormalizado, type Insight, type TemaDosGraficos } from "@/lib/graficos";

const ICONES: Record<string, string> = {
  // Lucide, traçado 2, 24x24 — o path muda por tipo; a moldura é a mesma.
  barra: "M3 3v18h18M7 16V9M12 16V5M17 16v-4",
  "barra-horizontal": "M3 3v18h18M7 8h9M7 12h12M7 16h6",
  empilhada: "M3 3v18h18M7 16v-4h4v4M12 16V8h4v8",
  linha: "M3 3v18h18M6 15l4-5 4 3 5-7",
  area: "M3 3v18h18M6 15l4-5 4 3 5-7v9H6z",
  pizza: "M12 3a9 9 0 1 1-9 9h9V3z M14 3a8 8 0 0 1 7 7h-7z",
  rosca: "M12 3a9 9 0 1 1-9 9h4a5 5 0 1 0 5-5V3z",
  funil: "M4 4h16l-6 8v6l-4 2v-8z",
  gauge: "M4 14a8 8 0 0 1 16 0M12 14l4-4",
  radar: "M12 3l8 6-3 9H7L4 9z M12 8l4 3-1.5 4.5h-5L8 11z",
  treemap: "M3 3h18v18H3z M3 12h11M14 3v18",
  heatmap: "M3 3h18v18H3z M3 9h18M3 15h18M9 3v18M15 3v18",
  sankey: "M3 6h6c4 0 4 12 8 12h4M3 18h6c4 0 4-12 8-12h4",
  dispersao: "M3 3v18h18M8 14a1 1 0 1 0 0 .1M13 9a1 1 0 1 0 0 .1M17 13a1 1 0 1 0 0 .1",
  organograma: "M12 3v4M6 11v-4h12v4M6 11v4M18 11v4M12 7v4",
};

function Icone({ tipo, cor }: { tipo: string; cor: string }) {
  const d = ICONES[tipo] ?? ICONES.barra;
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Faisca({ cor }: { cor: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill={cor} aria-hidden>
      <path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" />
    </svg>
  );
}

/** O Insight IA como componente (recipe §7): gatilho, rótulo, conclusão, implicação, ação. */
export function InsightIA({ insight, tema, compacto }: { insight: Insight; tema: TemaDosGraficos; compacto?: boolean }) {
  const cor = tema.agente; // violeta = inteligência genérica
  const rotulo = (insight.rotulo ?? "Insight IA").toUpperCase();
  return (
    <aside data-insight style={{
      background: tema.superficieAlt, border: `1px solid ${comAlfa(cor, 0.45)}`, borderRadius: 14, padding: compacto ? "10px 12px" : "12px 14px",
      boxShadow: tema.luxo ? `0 0 18px ${tema.brilhoIA}` : undefined, minWidth: compacto ? undefined : 220, maxWidth: compacto ? undefined : 320, flex: "0 1 300px",
      display: "flex", alignItems: "flex-start", gap: 10, fontFamily: tema.fonte,
    }}>
      <span style={{ marginTop: 2, flexShrink: 0 }}><Faisca cor={cor} /></span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.12em", color: cor, marginBottom: 3 }}>{rotulo}</div>
        <div style={{ fontSize: 13, fontWeight: 500, color: tema.texto, lineHeight: 1.35 }}>{insight.conclusao}</div>
        {insight.implicacao && <div style={{ fontSize: 12, color: tema.textoSuave, lineHeight: 1.35, marginTop: 2 }}>{insight.implicacao}</div>}
      </div>
      {insight.acao && <span aria-hidden style={{ color: cor, fontSize: 16, lineHeight: 1, marginTop: 4 }}>›</span>}
    </aside>
  );
}

export function MolduraDoGrafico({ grafico, tema, children, compacto }: { grafico: GraficoNormalizado; tema: TemaDosGraficos; children: ReactNode; compacto?: boolean }) {
  const card: CSSProperties = {
    background: tema.superficie, // --card: um tom acima do fundo (Brand OS §4)
    border: `1px solid ${tema.bordaNeutra}`,
    borderRadius: compacto ? 16 : 20,
    padding: compacto ? 16 : 24,
    fontFamily: tema.fonte, color: tema.texto,
    boxSizing: "border-box", width: "100%", minWidth: 300, maxWidth: "100%", overflow: "hidden",
  };
  const temCabecalho = !!(grafico.titulo || grafico.leitura || grafico.insight);
  return (
    <figure data-moldura={grafico.tipo} style={{ ...card, margin: "12px 0" }}>
      {temCabecalho && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 14, marginBottom: compacto ? 14 : 22 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0, flex: "1 1 260px" }}>
            <span aria-hidden style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", background: tema.superficieAlt, border: `1px solid ${tema.bordaPrimaria}` }}>
              <Icone tipo={grafico.tipo} cor={tema.primaria} />
            </span>
            <div style={{ minWidth: 0 }}>
              {grafico.titulo && <figcaption style={{ fontSize: 14, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: tema.texto, lineHeight: 1.3 }}>{grafico.titulo}</figcaption>}
              {grafico.leitura && <p style={{ margin: "6px 0 0", fontSize: 13, color: tema.textoSuave, lineHeight: 1.4 }}>{grafico.leitura}</p>}
            </div>
          </div>
          {grafico.insight && <InsightIA insight={grafico.insight} tema={tema} compacto={compacto} />}
        </div>
      )}
      {children}
    </figure>
  );
}

export default MolduraDoGrafico;
