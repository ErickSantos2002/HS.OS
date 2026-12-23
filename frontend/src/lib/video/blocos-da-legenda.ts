/* Os blocos da legenda como a prévia e o vídeo final mostram (11/10): com o "palavras por bloco" que a pessoa ajustou
   (estilo do projeto), e não só o do preset. A faixa Texto e a seleção usavam o do preset e, com o ajuste, mostravam
   blocos diferentes dos da prévia — o lugar de um bloco caía na palavra de outro. */
import type { Projeto } from "./projeto";
import { estiloDoPedaco, type LinhaDoTempo } from "./linha-do-tempo";
import { presetEfetivo } from "./presets";
import { montarBlocos } from "./legenda";

export function palavrasPorBloco(p: Projeto, linha: LinhaDoTempo): number {
  const e = estiloDoPedaco(p, linha.pedacos[0]?.id ?? "");
  return presetEfetivo(e.preset, e.propriedades).legenda.palavras_por_bloco;
}

/** O preset da legenda do projeto (o do primeiro pedaço, com os ajustes do estilo): é ele que monta os blocos. */
export function legendaDoProjeto(p: Projeto, linha: LinhaDoTempo) {
  const e = estiloDoPedaco(p, linha.pedacos[0]?.id ?? "");
  return presetEfetivo(e.preset, e.propriedades).legenda;
}

export function blocosDoProjeto(p: Projeto, linha: LinhaDoTempo) {
  const cena = new Map(p.conteudo.pedacos.map((x) => [x.id, x.cena]));
  return montarBlocos(linha.legenda, legendaDoProjeto(p, linha), (id) => cena.get(id) ?? id);
}
