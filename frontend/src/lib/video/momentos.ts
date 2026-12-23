/* Momentos fortes da fala (08/10, passo 3 da direção editorial). A Cora espalhava efeito por tempo; agora a
   ferramenta lê a legenda do corte montado e aponta os momentos que a própria fala oferece: o gancho, números,
   perguntas, listas, viradas, nomes, a frase mais forte de cada cena e a chamada final. Cada um com o tempo no
   vídeo final, a frase, a função sugerida e os recursos que servem a ela (tabela da skill dnos-estudio-direcao).
   Só aponta: quem decide o que entra é a Cora, no roteiro visual. */
import type { LinhaDoTempo, PalavraNoTempo } from "./linha-do-tempo";

export interface Momento { tipo: string; funcao: string; de: number; ate: number; frase: string; gatilho: string; recursos: string[] }

const RECURSOS: Record<string, string[]> = {
  gancho: ["cromada", "palavra-gigante", "titulo-abertura", "frase"],
  dado: ["numero (cena)", "numero", "cromada (se for o gancho)"],
  pergunta: ["caixa-pergunta", "conversa", "pergunta"],
  lista: ["topico", "checklist", "moldura-cartoes"],
  virada: ["zoom-seco + palavra-gigante", "tipografia", "flash"],
  apresentacao: ["rodape", "colagem", "nome-cargo", "cartao-agente"],
  tese: ["tipografia", "frase", "letreiro-mascara"],
  erro: ["colagem", "circulo", "palavra-gigante"],
  chamada: ["comente (com a palavra falada)", "cta"],
};

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const limpa = (s: string) => sem(s).replace(/[^\p{L}\p{N}%]/gu, "");

/** Frases: quebra em pontuação final ou pausa de 0,6 s. */
export function frasesDaFala(legenda: PalavraNoTempo[]): { de: number; ate: number; palavras: PalavraNoTempo[]; texto: string }[] {
  const out: { de: number; ate: number; palavras: PalavraNoTempo[]; texto: string }[] = [];
  let atual: PalavraNoTempo[] = [];
  legenda.forEach((w, i) => {
    atual.push(w);
    const prox = legenda[i + 1];
    if (/[.?!…]["”]?$/.test(w.texto.trim()) || !prox || prox.inicio - w.fim >= 0.6) {
      out.push({ de: atual[0].inicio, ate: atual[atual.length - 1].fim, palavras: atual, texto: atual.map((x) => x.texto).join(" ").trim() });
      atual = [];
    }
  });
  return out;
}

const NUMERO_POR_EXTENSO = /^(dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|vinte|trinta|quarenta|cinquenta|cem|cento|mil|milhao|milhoes|bilhao|metade|dobro|triplo)$/;
const PERGUNTA = /^(como|por que|porque|pra que|qual|quais|quanto|quantos|quantas|sera|voce ja|ja pensou|e se|o que)\b/;
const VIRADA = /\b(mas|so que|porem|entretanto|o problema|na verdade|ao inves|em vez de|nao e .{1,30} e|o segredo|a verdade|so que nao)\b/;
const ERRO = /\b(erro|errado|errada|falha|fracass\w*|problema|risco|cuidado|nunca|perigo|armadilha)\b/;
// "primeiro/segundo" só abrindo a frase ("automatizaria primeiro" não é lista)
const LISTA = /(^ (primeiro|segundo|terceiro|quarto|em primeiro lugar)\b|\b(numero um|numero dois|tres (coisas|erros|passos|dicas|motivos|formas|pontos)|duas (coisas|formas)|(\d+) (coisas|erros|passos|dicas|motivos|formas|pontos))\b)/;
const CHAMADA = /\b(coment[ae]\w*|segue|siga|salva|salve|compartilh\w*|link|manda|me chama|clica|clique|inscrev\w*)\b/;
const APRESENTA = /\b(eu sou|meu nome e|aqui e o|aqui e a|sou o|sou a|fundador|fundadora|ceo|diretor|diretora)\b/;
const FORTE = /\b(nunca|sempre|todo mundo|ninguem|precisa|o segredo|a verdade|nao e sobre|muda tudo|o que importa)\b/;

/** Os momentos que a fala oferece, em ordem de tempo (no máximo ~2 por tipo a cada 30 s, para não virar lista). */
export function momentosDaFala(linha: LinhaDoTempo, termos: string[] = []): Momento[] {
  const frases = frasesDaFala(linha.legenda);
  const out: Momento[] = [];
  const add = (tipo: string, funcao: string, f: { de: number; ate: number; texto: string }, gatilho: string) =>
    out.push({ tipo, funcao, de: Math.round(f.de * 10) / 10, ate: Math.round(f.ate * 10) / 10, frase: f.texto.slice(0, 160), gatilho, recursos: RECURSOS[funcao] ?? [] });
  const nomes = termos.map((t) => sem(t).trim()).filter((t) => t.length > 1);

  // gancho: o que é dito nos primeiros 3 s
  const gancho = frases.filter((f) => f.de < 3);
  if (gancho.length) add("gancho", "gancho", { de: gancho[0].de, ate: gancho[gancho.length - 1].ate, texto: gancho.map((f) => f.texto).join(" ") }, "primeiros 3 s");

  for (const f of frases) {
    const t = ` ${sem(f.texto).replace(/[^\p{L}\p{N}% ]/gu, " ").replace(/\s+/g, " ")} `;
    const num = f.palavras.find((w) => /\d/.test(w.texto) || NUMERO_POR_EXTENSO.test(limpa(w.texto)) || /%/.test(w.texto));
    if (num) add("numero", "dado", f, num.texto.replace(/[.,!?]$/, ""));
    if (/\?["”]?$/.test(f.texto.trim()) || PERGUNTA.test(t.trim())) add("pergunta", "pergunta", f, "pergunta");
    const lista = LISTA.exec(t); if (lista) add("lista", "lista", f, lista[0].trim());
    const virada = VIRADA.exec(t); if (virada && f.de >= 3) add("virada", "virada", f, virada[0].trim());
    const erro = ERRO.exec(t); if (erro && !virada) add("erro", "erro", f, erro[0].trim());
    const chamada = CHAMADA.exec(t); if (chamada && f.de > linha.duracao * 0.6) add("chamada", "chamada", f, chamada[0].trim());
    const apresenta = APRESENTA.exec(t); if (apresenta) add("apresentacao", "apresentacao", f, apresenta[0].trim());
    const nome = nomes.find((n) => t.includes(` ${n} `)); if (nome && !apresenta) add("nome", "apresentacao", f, nome);
  }
  // frase mais forte de cada cena: a que tem palavra-chave marcada ou palavra de convicção; desempate pela mais curta
  for (const c of linha.cenas) {
    // os 3 primeiros segundos já são o gancho
    const daCena = frases.filter((f) => f.de >= Math.max(3, c.inicio - 0.05) && f.de < c.fim && f.palavras.length >= 4);
    const nota = (f: (typeof daCena)[number]) => f.palavras.filter((w) => w.destaque).length * 2 + (FORTE.test(` ${sem(f.texto)} `) ? 3 : 0) - f.palavras.length / 20;
    const melhor = [...daCena].sort((a, b) => nota(b) - nota(a))[0];
    if (melhor && nota(melhor) > 0 && !out.some((m) => Math.abs(m.de - melhor.de) < 0.05 && m.funcao === "tese")) add("frase_forte", "tese", melhor, c.nome || "cena");
  }
  out.sort((a, b) => a.de - b.de || a.tipo.localeCompare(b.tipo));
  // não repete o mesmo tipo em menos de 4 s (fala que cita dois números seguidos vira um momento só)
  const filtrados: Momento[] = [];
  for (const m of out) if (!filtrados.some((x) => x.tipo === m.tipo && Math.abs(x.de - m.de) < 4)) filtrados.push(m);
  return filtrados;
}
