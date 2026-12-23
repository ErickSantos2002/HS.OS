/* O vídeo do Rock de 02/10 (86 s → 42,6 s, aprovado pelo Rodrigo), refeito
   pelas operações: o projeto de teste do dn.estudio. */
import { novoProjeto, type Projeto } from "@/lib/video/projeto";
import { aplicar, type Operacao } from "@/lib/video/operacoes";
import transcricao from "./video-rock-transcricao.json";

export const AGORA = "2026-10-02T12:00:00.000Z";
const tela = { zoom: 1.28, zoom_fim: 1.5, foco_y: 0.3 };

export function rockBruto(): Projeto {
  return novoProjeto({
    id: "rock-02-10", nome: "Rock - Análise do processo de vendas",
    briefing: { formato: "9:16", duracao_maxima: 45, nao_pode_sair: ["nome de pessoa da equipe sai"] },
    midias: [{ id: "rock", arquivo: "rock-bruto.mov", tipo: "video", duracao: 85.97, largura: 1080, altura: 1920, fps: 30,
      etiquetas: ["fala", "tela", "rosto"], transcricao }],
  });
}

export const MONTAGEM: Operacao = { tipo: "montar", cenas: [
  { nome: "Gancho", pedacos: [{ midia: "rock", de: 0, ate: 5.02 }] },
  { nome: "Apresenta o Rock", pedacos: [{ midia: "rock", de: 5.02, ate: 13.16, enquadramento: tela }] },
  { nome: "A pergunta", motivo: "sem as pausas de digitação", pedacos: [
    [17.85, 18.95], [19.62, 20.25], [20.75, 22.45], [22.75, 23.6], [24.6, 25.5], [25.95, 26.6], [27.25, 28.05],
  ].map(([de, ate]) => ({ midia: "rock", de, ate, enquadramento: tela })) },
  { nome: "Vai até o CRM", pedacos: [{ midia: "rock", de: 31.8, ate: 33.42, enquadramento: tela }] },
  { nome: "O que achou", pedacos: [{ midia: "rock", de: 40.05, ate: 45.8, enquadramento: tela }] },
  { nome: "Gaps, roteiro e script", pedacos: [{ midia: "rock", de: 45.8, ate: 53.05, enquadramento: tela }] },
  { nome: "Sênior 24 por 7", pedacos: [{ midia: "rock", de: 53.16, ate: 58.14 }] },
  { nome: "Convite", pedacos: [{ midia: "rock", de: 62.45, ate: 64.52 }, { midia: "rock", de: 78.25, ate: 81.52 }] },
] };

export const ids = (p: Projeto, cena: string) => {
  const c = p.conteudo.cenas.find((x) => x.nome === cena)!;
  return p.conteudo.pedacos.filter((x) => x.cena === c.id).map((x) => x.id);
};

/** Refaz a V2 aprovada, com cada pedido no mesmo lado de quem fez. */
export function rockV2() {
  let p = aplicar(rockBruto(), MONTAGEM, "cora", AGORA).projeto;
  p = aplicar(p, { tipo: "apagar_fala", midia: "rock", de: 41.95, ate: 44.1 }, "cora", AGORA).projeto; // "Fulana, que é a nossa vendedora"
  const gaps = ids(p, "Gaps, roteiro e script")[0];
  p = aplicar(p, { tipo: "por_apoio", ancora: gaps, deslocamento: 4.8, midia: "rock", de: 36.4, ate: 38.85,
    enquadramento: tela, motivo: "a câmera virava para a parede" }, "cora", AGORA).projeto;
  const gancho = ids(p, "Gancho")[0];
  const nota = aplicar(p, { tipo: "nota", ancora: gancho, deslocamento: 2.6, texto: "põe a tela do Rock por cima no começo" }, "rodrigo", AGORA);
  p = nota.projeto;
  const apoio = aplicar(p, { tipo: "por_apoio", ancora: gancho, deslocamento: 2.6, midia: "rock", de: 33.5, ate: 35.92,
    enquadramento: tela, motivo: "a câmera girava para o notebook" }, "cora", AGORA);
  p = apoio.projeto;
  p = aplicar(p, { tipo: "resolver_nota", nota: nota.criado! }, "cora", AGORA).projeto;
  p = aplicar(p, { tipo: "enquadrar", alvo: ids(p, "Convite")[1], enquadramento: { zoom: 1.12 } }, "cora", AGORA).projeto;
  return { p, notaId: nota.criado!, apoioId: apoio.criado!, passoDoApoio: apoio.passo.id };
}


const CHAVES = ["rock", "vendas", "crm", "gaps", "roteiro", "script", "sênior", "diretor", "inteligência", "artificial", "demonstração", "24", "7", "evaporando"];

/** V2 com as palavras-chave marcadas pela Cora (o sublinhado azul do preset Moderno). */
export function rockV2ComDestaques(): Projeto {
  let { p } = rockV2();
  const vistas = new Set<number>();
  for (const pedaco of p.conteudo.pedacos) {
    for (const w of transcricao) {
      const limpa = w.texto.toLowerCase().replace(/[.,?!]/g, "");
      if (!CHAVES.includes(limpa) || w.de < pedaco.de - 0.05 || (w.de + w.ate) / 2 >= pedaco.ate || vistas.has(w.de)) continue;
      vistas.add(w.de);
      p = aplicar(p, { tipo: "corrigir_legenda", midia: "rock", de: w.de, destaque: true }, "cora", AGORA).projeto;
    }
  }
  return p;
}
