/** Projetos de teste do motor, montados pelas mesmas operações que a tela e a Cora usam. */
import { aplicar, novoProjeto } from "../lib/video.mjs";

export const AGORA = "2026-12-23T12:00:00.000Z";
const FALA = "a equipe confere o detector de gases antes de entrar no espaço confinado e anota o resultado na permissão de entrada".split(" ");
/** Uma palavra a cada meio segundo: basta para a legenda; não pretende bater com o áudio. */
const palavras = (ate) => Array.from({ length: Math.floor(ate * 2) }, (_, i) => ({ de: i / 2, ate: i / 2 + 0.45, texto: FALA[i % FALA.length] }));

export function projetoSimples({ arquivo, duracao, largura = 1080, altura = 1920, fps = 30, comFala = true, trechos }) {
  const p = novoProjeto({ id: "teste-do-motor", nome: "Teste do motor", briefing: { formato: "9:16" },
    midias: [{ id: "m1", arquivo, tipo: "video", duracao, largura, altura, fps, transcricao: comFala ? palavras(duracao) : [] }] });
  return aplicar(p, { tipo: "montar", cenas: (trechos ?? [[0, duracao]]).map(([de, ate], i) => ({ nome: `Cena ${i + 1}`, pedacos: [{ midia: "m1", de, ate }] })) }, "teste", AGORA).projeto;
}

/** Um pouco de tudo o que o navegador desenha: legenda, título, número, cena pronta e transição. */
export function projetoCheio(arquivo) {
  let p = projetoSimples({ arquivo, duracao: 60, trechos: [[0, 4], [6, 12]] });
  const [a, b] = p.conteudo.pedacos.map((x) => x.id);
  for (const op of [
    { tipo: "transicao", pedaco: b, transicao: { tipo: "deslizar", duracao: 0.4 } },
    { tipo: "efeito", ancora: a, deslocamento: 0.3, duracao: 2.5, receita: "palavra-gigante", parametros: { titulo: "SEGURANÇA" } },
    { tipo: "efeito", ancora: b, deslocamento: 0.6, duracao: 2, receita: "numero", parametros: { titulo: "20,9%", texto: "oxigênio" } },
    { tipo: "efeito", ancora: b, deslocamento: 3, duracao: 2.5, receita: "cena-pronta", parametros: { cena: "animated-bar-chart", props: "{}" } },
  ]) p = aplicar(p, op, "teste", AGORA).projeto;
  return p;
}
