/*
 * Os blocos que não são gráfico (fase 2): grade de KPIs, comparação, progresso,
 * linha do tempo, callout e agenda. Um código para dois lugares:
 *   - no CHAT, `BlocoBlock` desenha direto na bolha, com o tema do app;
 *   - no ARTEFATO, `responderGrafico` renderiza `<Bloco>` para HTML estático
 *     e a ponte coloca dentro do iframe.
 * Por isso TODO estilo é embutido (inline) e vem do tema resolvido — o iframe
 * não tem o CSS do app, e o agente não manda cor.
 */
import type { CSSProperties, ReactNode } from "react";
import { comAlfa, formatarValor, type TemaDosGraficos } from "@/lib/graficos";
import type { BlocoNormalizado, Evento, ItemDeComparacao, Kpi, NivelDeCallout } from "@/lib/blocos";
import { useTemaDosGraficos } from "@/hooks/use-tema-dos-graficos";

type Estilos = ReturnType<typeof estilos>;

function estilos(t: TemaDosGraficos) {
  return {
    // Manual: positivo = ciano, atenção = gold, crítico = vermelho.
    bom: t.positivo, ruim: t.critico, atencao: t.atencao,
    raiz: { fontFamily: t.fonte, color: t.texto, fontSize: 13, lineHeight: 1.4 } as CSSProperties,
    legenda: { fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: t.textoSuave, margin: "0 0 10px" } as CSSProperties,
    suave: { color: t.textoSuave, fontSize: 12 } as CSSProperties,
    // Recipe §2: card alternativo, borda neutra 10–18%, raio 16–24 em cards.
    cartao: { background: t.superficieAlt, border: `1px solid ${t.bordaNeutra}`, borderRadius: 16, padding: "14px 16px" } as CSSProperties,
    num: { fontVariantNumeric: "tabular-nums" } as CSSProperties,
  };
}

const valorTexto = (v: number | string, prefixo?: string, sufixo?: string) => (typeof v === "number" ? formatarValor(v, { prefixo, sufixo }) : v);

function Legenda({ titulo, s }: { titulo?: string; s: Estilos }) {
  return titulo ? <p style={s.legenda}>{titulo}</p> : null;
}

// ── KPIs ────────────────────────────────────────────────────────────────────
function Kpis({ itens, s }: { itens: Kpi[]; s: Estilos }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
      {itens.map((k, i) => {
        const subiu = (k.variacao ?? 0) > 0, caiu = (k.variacao ?? 0) < 0;
        const bom = k.melhor === "menor" ? caiu : subiu;
        const corVar = k.variacao === undefined || k.variacao === 0 ? undefined : bom ? s.bom : s.ruim;
        return (
          <div key={i} style={s.cartao}>
            <div style={{ ...s.suave, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", fontSize: 12 }}>{k.rotulo}</div>
            {/* Recipe §3: KPI 28–44 px, o número domina o card. */}
            <div style={{ ...s.num, fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.15, margin: "6px 0 4px" }}>{valorTexto(k.valor, k.prefixo, k.sufixo)}</div>
            {(k.variacao !== undefined || k.nota) && (
              <div style={{ ...s.suave, display: "flex", gap: 6, alignItems: "baseline", flexWrap: "wrap" }}>
                {k.variacao !== undefined && (
                  <span data-variacao={bom ? "boa" : caiu || subiu ? "ruim" : "neutra"} style={{ ...s.num, color: corVar, fontWeight: 600 }}>
                    {subiu ? "▲" : caiu ? "▼" : "•"} {formatarValor(Math.abs(k.variacao), { sufixo: "%" })}
                  </span>
                )}
                {k.nota && <span>{k.nota}</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Comparação ──────────────────────────────────────────────────────────────
function vencedor(i: ItemDeComparacao): "a" | "b" | null {
  if (i.melhor === "a" || i.melhor === "b") return i.melhor;
  if (i.melhor === "maior" || i.melhor === "menor") {
    if (typeof i.a !== "number" || typeof i.b !== "number" || i.a === i.b) return null;
    return (i.a > i.b) === (i.melhor === "maior") ? "a" : "b";
  }
  return null;
}
function Comparacao({ a, b, itens, s, t }: { a: string; b: string; itens: ItemDeComparacao[]; s: Estilos; t: TemaDosGraficos }) {
  const th: CSSProperties = { ...s.suave, fontWeight: 600, textAlign: "right", padding: "6px 8px", borderBottom: `1px solid ${comAlfa(t.texto, 0.12)}` };
  const td: CSSProperties = { ...s.num, textAlign: "right", padding: "8px", borderBottom: `1px solid ${comAlfa(t.texto, 0.07)}`, whiteSpace: "nowrap" };
  const ganha: CSSProperties = { color: t.primaria, fontWeight: 700 };
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><th style={{ ...th, textAlign: "left" }}>Métrica</th><th style={th}>{a}</th><th style={th}>{b}</th></tr></thead>
        <tbody>
          {itens.map((i, k) => {
            const v = vencedor(i);
            return (
              <tr key={k}>
                <td style={{ ...td, textAlign: "left", whiteSpace: "normal" }}>{i.metrica}</td>
                <td style={{ ...td, ...(v === "a" ? ganha : {}) }} data-vence={v === "a" ? "sim" : undefined}>{valorTexto(i.a, i.prefixo, i.sufixo)}{v === "a" && " ●"}</td>
                <td style={{ ...td, ...(v === "b" ? ganha : {}) }} data-vence={v === "b" ? "sim" : undefined}>{valorTexto(i.b, i.prefixo, i.sufixo)}{v === "b" && " ●"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Progresso ───────────────────────────────────────────────────────────────
function Progresso({ itens, s, t }: { itens: Array<{ nome: string; concluido: number; nota?: string }>; s: Estilos; t: TemaDosGraficos }) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {itens.map((i, k) => (
        <div key={k}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
            <span style={{ fontWeight: 500 }}>{i.nome}</span>
            <span style={{ ...s.num, ...s.suave, fontWeight: 600, color: i.concluido >= 100 ? s.bom : t.textoSuave }}>{i.concluido}%</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: comAlfa(t.texto, 0.1), overflow: "hidden" }}>
            <div data-progresso={i.concluido} style={{ width: `${i.concluido}%`, height: "100%", borderRadius: 3, background: i.concluido >= 100 ? s.bom : t.primaria }} />
          </div>
          {i.nota && <div style={{ ...s.suave, marginTop: 3 }}>{i.nota}</div>}
        </div>
      ))}
    </div>
  );
}

// ── Linha do tempo ──────────────────────────────────────────────────────────
function LinhaDoTempo({ eventos, s, t }: { eventos: Evento[]; s: Estilos; t: TemaDosGraficos }) {
  return (
    <div style={{ display: "grid", gap: 0 }}>
      {eventos.map((e, k) => {
        const cor = e.estado === "feito" ? s.bom : e.estado === "atual" ? t.primaria : t.textoSuave;
        const ultimo = k === eventos.length - 1;
        return (
          <div key={k} style={{ display: "grid", gridTemplateColumns: "16px 1fr", gap: 10 }}>
            <div style={{ position: "relative", display: "flex", justifyContent: "center" }}>
              <span data-estado={e.estado ?? "sem"} style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, background: e.estado === "futuro" || !e.estado ? "transparent" : cor, border: `2px solid ${cor}`, boxShadow: e.estado === "atual" ? `0 0 0 3px ${comAlfa(t.primaria, 0.25)}` : undefined, zIndex: 1 }} />
              {!ultimo && <span style={{ position: "absolute", top: 17, bottom: -4, width: 2, background: comAlfa(t.texto, 0.12) }} />}
            </div>
            <div style={{ paddingBottom: ultimo ? 0 : 14 }}>
              {e.data && <div style={{ ...s.suave, ...s.num }}>{e.data}{e.hora ? ` · ${e.hora}` : ""}</div>}
              <div style={{ fontWeight: 600 }}>{e.titulo}</div>
              {e.descricao && <div style={{ fontSize: 12, color: t.textoSuave, marginTop: 2 }}>{e.descricao}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Callout ─────────────────────────────────────────────────────────────────
const SIMBOLO: Record<NivelDeCallout, string> = { info: "i", sucesso: "✓", alerta: "!", erro: "×", destaque: "★" };
/** O agente escreve `**negrito**` também aqui; o resto do markdown não cabe num aviso. */
const comNegrito = (texto: string) =>
  texto.split(/\*\*(.+?)\*\*/g).map((parte, i) => (i % 2 ? <strong key={i}>{parte}</strong> : parte));
function Callout({ nivel, titulo, texto, s, t }: { nivel: NivelDeCallout; titulo?: string; texto: string; s: Estilos; t: TemaDosGraficos }) {
  const cor = nivel === "sucesso" ? s.bom : nivel === "alerta" ? s.atencao : nivel === "erro" ? s.ruim : nivel === "destaque" ? t.agente : t.primaria;
  return (
    <div data-nivel={nivel} style={{ display: "flex", gap: 10, padding: "10px 12px", borderRadius: 10, borderLeft: `3px solid ${cor}`, background: comAlfa(cor, 0.1) }}>
      <span aria-hidden style={{ width: 18, height: 18, borderRadius: 9, background: cor, color: "white", fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>{SIMBOLO[nivel]}</span>
      <div>
        {titulo && <div style={{ fontWeight: 600, marginBottom: texto ? 2 : 0 }}>{titulo}</div>}
        {texto && <div style={{ fontSize: 12.5, color: t.texto, opacity: 0.9 }}>{comNegrito(texto)}</div>}
      </div>
    </div>
  );
}

// ── Agenda ──────────────────────────────────────────────────────────────────
function Agenda({ eventos, s, t }: { eventos: Evento[]; s: Estilos; t: TemaDosGraficos }) {
  const grupos: Array<{ data: string; itens: Evento[] }> = [];
  for (const e of eventos) { const g = grupos.find((x) => x.data === e.data); if (g) g.itens.push(e); else grupos.push({ data: e.data, itens: [e] }); }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {grupos.map((g, k) => (
        <div key={k}>
          {g.data && <div style={{ ...s.suave, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>{g.data}</div>}
          <div style={{ display: "grid", gap: 6 }}>
            {g.itens.map((e, j) => (
              <div key={j} style={{ ...s.cartao, padding: "8px 12px", display: "grid", gridTemplateColumns: e.hora ? "48px 1fr" : "1fr", gap: 10, alignItems: "baseline" }}>
                {e.hora && <span style={{ ...s.num, color: t.primaria, fontWeight: 600, fontSize: 12 }}>{e.hora}</span>}
                <span><span style={{ fontWeight: 500 }}>{e.titulo}</span>{e.descricao && <span style={{ ...s.suave, marginLeft: 8 }}>{e.descricao}</span>}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** O bloco em si, com o tema já resolvido — serve o chat e o HTML do artefato. */
export function Bloco({ bloco, tema }: { bloco: BlocoNormalizado; tema: TemaDosGraficos }): ReactNode {
  const s = estilos(tema);
  let corpo: ReactNode;
  switch (bloco.tipo) {
    case "kpis": corpo = <Kpis itens={bloco.itens} s={s} />; break;
    case "comparacao": corpo = <Comparacao a={bloco.a} b={bloco.b} itens={bloco.itens} s={s} t={tema} />; break;
    case "progresso": corpo = <Progresso itens={bloco.itens} s={s} t={tema} />; break;
    case "linha-do-tempo": corpo = <LinhaDoTempo eventos={bloco.eventos} s={s} t={tema} />; break;
    case "agenda": corpo = <Agenda eventos={bloco.eventos} s={s} t={tema} />; break;
    case "callout": return <div data-bloco="callout" style={s.raiz}><Callout nivel={bloco.nivel} titulo={bloco.titulo} texto={bloco.texto} s={s} t={tema} /></div>;
  }
  return <div data-bloco={bloco.tipo} style={s.raiz}><Legenda titulo={bloco.titulo} s={s} />{corpo}</div>;
}

/** Na bolha do chat: moldura igual à do gráfico, tema do app. */
export function BlocoBlock({ bloco }: { bloco: BlocoNormalizado }) {
  const tema = useTemaDosGraficos();
  return (
    <div className="my-3 w-full min-w-[300px] max-w-full overflow-hidden rounded-xl border border-border/40 bg-card/40 p-3">
      <Bloco bloco={bloco} tema={tema} />
    </div>
  );
}

export default BlocoBlock;
