/**
 * Gráfico desenhado direto na bolha do chat.
 *
 * O agente manda um bloco ```chart com JSON e o HS.OS desenha. A escolha de
 * receber DADO e não CÓDIGO é deliberada: é o único formato visual em que nada
 * que o agente escreve executa no navegador de quem lê. Artefato (```html) roda
 * num iframe e por isso vive atrás de um clique, no painel lateral; gráfico
 * aparece na conversa porque não há o que executar.
 *
 * O contrato (tipos, campos, aliases) e a montagem da opção do ECharts moram
 * em `@/lib/graficos` — puro e testado. Aqui fica só o que precisa de DOM:
 * resolver as cores do tema, carregar o motor tarde e emoldurar.
 *
 * JSON inválido NÃO some da tela: cai de volta no bloco de código cru. Resposta
 * torta é melhor que resposta engolida — e no streaming o JSON está incompleto
 * quase o tempo todo, então esse caminho é a regra, não a exceção.
 */

import { Suspense, lazy, useMemo } from "react";
import { importComRecarga } from "@/lib/import-com-recarga";
import { VisualComAcoes } from "@/components/chat/VisualComAcoes";
import { useTemaDosGraficos } from "@/hooks/use-tema-dos-graficos";
import { MolduraDoGrafico } from "@/components/chat/MolduraDoGrafico";
import { alturaDoGrafico, larguraMinima, montarOpcao, type GraficoNormalizado } from "@/lib/graficos";

export { normalizarGrafico, tipoDeGrafico, type GraficoNormalizado, type TipoDeGrafico } from "@/lib/graficos";

const EChart = lazy(importComRecarga(() => import("@/components/chat/EChart")));

export function ChartBlock({ grafico }: { grafico: GraficoNormalizado }) {
  const altura = alturaDoGrafico(grafico);
  return (
    <VisualComAcoes titulo={grafico.titulo} prefixo="grafico" expandido={<Desenho grafico={grafico} altura={Math.max(460, Math.round(altura * 1.7))} />}>
      <Desenho grafico={grafico} altura={altura} />
    </VisualComAcoes>
  );
}

function Desenho({ grafico, altura }: { grafico: GraficoNormalizado; altura: number }) {
  const tema = useTemaDosGraficos();
  const opcao = useMemo(() => montarOpcao(grafico, tema), [grafico, tema]);
  return (
    // A moldura (card, ícone, título, leitura, Insight IA) é a mesma do
    // artefato — recipe Luxury Intelligence. A largura mínima existe porque a
    // bolha do chat é `w-max` e encolhia o gráfico a uma faixa (medido: 119px).
    <MolduraDoGrafico grafico={grafico} tema={tema} compacto>
      {/* Tipo que precisa de largura (organograma, mapa de calor) rola na
          horizontal em vez de espremer — a bolha do chat é estreita. */}
      <div className="w-full overflow-x-auto overflow-y-hidden">
        <div data-desenho style={{ minWidth: larguraMinima(grafico) }}>
          <Suspense fallback={<div className="w-full animate-pulse rounded-lg bg-muted/30" style={{ height: altura }} aria-label="Carregando gráfico" />}>
            <EChart opcao={opcao} altura={altura} />
          </Suspense>
        </div>
      </div>
    </MolduraDoGrafico>
  );
}

export default ChartBlock;
