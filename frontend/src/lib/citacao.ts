/**
 * Responder citando — no celular, deslizar a bolha (spec 2026-11-03, item 4);
 * no desktop e na folha do celular, o "Responder" das ações da mensagem, que
 * substituiu o "Responder em thread" em 10/11/2026.
 *
 * Não existe coluna de "resposta a" no banco, e não vale criar uma para isto:
 * a citação vai no próprio texto, em Markdown — `> **Autor:** trecho`. É o
 * mesmo formato que o "Citar" das conversas anteriores já usa
 * (`acrescentarCitacao`).
 * Celular e desktop reconhecem o bloco e desenham o cartão da citação.
 */
import { semContextoDoEstudio } from "@/lib/estudio-no-chat";

const LIMITE_TRECHO = 140;

export interface Citacao {
  autor: string;
  texto: string;
  /**
   * Os 8 primeiros caracteres do id da citada (30/11/2026). Sem ele, duas
   * mensagens do mesmo autor, sem texto e com "image.png" eram indistinguíveis
   * e o clique levava à errada. Citação antiga não tem — cai na busca por
   * autor e texto.
   */
  id?: string;
}

/** O pedaço do id que vai na citação: 8 caracteres bastam dentro de uma conversa. */
export function idDaCitada(id: string): string {
  return id.replace(/-/g, "").slice(0, 8).toLowerCase();
}

/** O trecho citado: uma linha só, sem a citação que a própria mensagem já trazia. */
export function trechoParaCitar(conteudo: string): string {
  const { resto } = separarCitacao(semContextoDoEstudio(conteudo));
  const linha = resto.replace(/\s+/g, " ").trim();
  return linha.length > LIMITE_TRECHO ? `${linha.slice(0, LIMITE_TRECHO).trimEnd()}…` : linha;
}

/** O que a citação grava quando a mensagem citada não tem texto (só anexo). */
export const TEXTO_SO_ANEXO = "📎 anexo";

/**
 * O texto que vai na citação — e o que `acharCitada` compara. ⚠️ Os dois lados
 * TÊM que usar esta função: até 30/11/2026 quem citava gravava "📎 anexo" para
 * mensagem só de anexo e a busca comparava com o texto vazio, então clicar na
 * citação de uma imagem dizia que ela "não está mais na conversa".
 */
export function textoDaCitacao(
  conteudo: string | null | undefined,
  anexos?: ReadonlyArray<{ name?: string | null }> | null,
): string {
  const trecho = trechoParaCitar(conteudo || "");
  if (trecho) return trecho;
  // Com o nome do arquivo, duas imagens seguidas deixam de ser iguais.
  const nome = (anexos?.[0]?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  return nome ? `📎 ${nome}` : TEXTO_SO_ANEXO;
}

/**
 * Quem a citação nomeia: o nome de verdade, também quando a mensagem citada é
 * minha. "Você" gravado no texto seria lido como "você" por todos os outros.
 */
export function autorDaCitacao(ehMinha: boolean, meuNome: string, nomeDoAutor: string): string {
  return ehMinha ? meuNome : nomeDoAutor;
}

export function montarResposta(citacao: Citacao | null, texto: string): string {
  if (!citacao) return texto;
  const id = citacao.id ? ` {#${citacao.id}}` : "";
  return `> **${citacao.autor}:** ${citacao.texto}${id}\n\n${texto}`;
}

const PADRAO = /^> \*\*(.+?):\*\* (.*)\n\n([\s\S]*)$/;
const MARCA_ID = / \{#([0-9a-f]{8})\}$/;

export function separarCitacao(conteudo: string): { citacao: Citacao | null; resto: string } {
  const m = PADRAO.exec(conteudo ?? "");
  if (!m) return { citacao: null, resto: conteudo ?? "" };
  const id = MARCA_ID.exec(m[2]);
  const citacao: Citacao = { autor: m[1], texto: id ? m[2].slice(0, id.index) : m[2] };
  if (id) citacao.id = id[1];
  return { citacao, resto: m[3] };
}

/**
 * A mensagem que uma citação aponta, para o clique levar até ela (10/11/2026).
 * A citação não guarda id — é texto —, então procura pelo trecho, de trás
 * para a frente a partir da resposta. `null` quando a citada não está na
 * lista (apagada, ou numa página que ainda não carregou).
 */
export interface MensagemCitavel {
  id: string;
  content: string | null;
  /** O nome que a citação gravaria para quem escreveu (`autorDaCitacao`). */
  autor?: string;
  anexos?: ReadonlyArray<{ name?: string | null }> | null;
}

/**
 * ⚠️ Com `autor` na mensagem, só casa citação do mesmo autor. Em 30/11/2026 o
 * Erick citou o próprio cartão de voo (só imagem) e o clique levou à captura do
 * cmd da Lidisay: com "📎 anexo" toda mensagem só de anexo era igual e ganhava
 * a mais recente. As citações antigas de anexo continuam "📎 anexo" — por isso
 * elas casam qualquer mensagem sem texto, e o autor desempata.
 */
export function acharCitada(
  mensagens: ReadonlyArray<MensagemCitavel>,
  idDaResposta: string,
  citacao: Citacao,
): string | null {
  const fim = mensagens.findIndex((m) => m.id === idDaResposta);
  const ate = fim < 0 ? mensagens.length : fim;
  if (citacao.id) {
    // Com id, é ele ou nada: chutar a parecida foi o defeito de 30/11/2026.
    for (let i = ate - 1; i >= 0; i--) {
      if (idDaCitada(mensagens[i].id) === citacao.id) return mensagens[i].id;
    }
    return null;
  }
  for (let i = ate - 1; i >= 0; i--) {
    const m = mensagens[i];
    if (m.autor !== undefined && m.autor !== citacao.autor) continue;
    const texto = textoDaCitacao(m.content, m.anexos);
    const antiga = citacao.texto === TEXTO_SO_ANEXO && !trechoParaCitar(m.content || "");
    if (texto === citacao.texto || antiga) return m.id;
  }
  return null;
}
