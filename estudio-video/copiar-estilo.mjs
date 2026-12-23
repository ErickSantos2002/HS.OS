// Modo COPIAR ESTILO com travas (03/12/2026). Funções puras, testadas em copiar-estilo.test.mjs.
//
// O PROBLEMA (teste do Rodrigo, 03/12 17:07): ele mandou uma imagem de referência e "adicione esse estilo". A Cora
// baixou a imagem com curl e nunca olhou; trabalhou pela descrição em texto que o dn.os gera, não fez a ficha nem
// os quadros parados e foi direto ao final, marcando ela mesma as etapas. A regra estava só na skill.
//
// AS TRAVAS (no serviço, não na boa vontade do mind):
//   0. Gatilho sem depender dela, pelo SENTIDO da conversa (03/12 noite): o dn.os lê os pedidos recentes da conversa e
//      um modelo decide se o pedido quer o estilo de uma referência mostrada (ver _shared/intencao-do-estudio.ts).
//   1. Olhar a referência de verdade: a etapa "referencia" traz a imagem do pedido para o projeto e a devolve como
//      imagem na resposta. A ficha só é aceita depois disso.
//   2. Amostra e final do mind ficam bloqueados até: ficha registrada, quadros parados registrados e a aprovação
//      vinda num pedido NOVO da pessoa (turno de conversa com hora depois dos quadros). Ela não consegue aprovar no
//      mesmo turno em que mostrou: precisa parar e esperar a pessoa responder.
// Edição comum (projeto sem a marca), a tela (exportar) e pessoas logadas pelo conector não passam por aqui.

/** Origens de turno que são uma pessoa escrevendo (rotina, tarefa, resumo de projeto e mind-para-mind não contam). */
export const ORIGENS_DE_PESSOA = new Set(["dm", "voz", "channel"]); // tarefa fica de fora: pode vir de automação

/** Tem o logo da marca no vídeo? (03/12: a versão nas cores da referência saiu sem.) Procura nos efeitos: campo logo
 *  ligado (no parâmetro ou no padrão da receita) ou com mídia, bloco "logo:", mídia da Biblioteca da marca ou com "logo" no nome, ou logo no código da cena. */
export function temLogo(p, receitas = {}) {
  const logos = new Set((p?.midias ?? []).filter((m) => String(m.origem || "").startsWith("marca:") || /logo/i.test(`${m.nome || ""} ${m.arquivo || ""}`)).map((m) => m.id));
  for (const e of p?.conteudo?.efeitos ?? []) {
    // o padrão da receita conta: marca-dnia e outras ligam o logo pelo padrão (logo: true) sem gravar em parametros
    const q = { ...(receitas?.[e?.receita]?.padrao ?? {}), ...(e?.parametros ?? {}) };
    if (q.logo === true || (typeof q.logo === "string" && q.logo && !/^(nao|não|false|0)$/i.test(q.logo))) return true;
    if (/(^|\|)\s*logo\s*:/i.test(String(q.blocos || ""))) return true;
    const txt = JSON.stringify(q);
    for (const id of logos) if (txt.includes(`"${id}"`)) return true;
    // logo dentro do código da cena: arquivo do logo, ou atributo data-parte/id/class/alt com "logo" (03/12: a v2 usava <svg id="logo">)
    if (/dnia-logo|logo-dnia|logo_dnia|(?:data-parte|id|class|alt)=\\?"[^"\\]*logo/i.test(txt)) return true;
  }
  return false;
}

/** A ficha tem de ter números: ao menos uma cor em hex e uma medida em %. */
export function problemaDaFicha(texto) {
  const t = String(texto || "").trim();
  if (t.length < 200) return "a ficha está curta: um item por linha (letra, tamanhos em % da altura, cores em hex e onde entram, grade e margens, elementos e como se movem, o que é foto/3D, ritmo)";
  if (!/#[0-9a-f]{6}\b/i.test(t)) return "faltam as cores em hex (#RRGGBB) e onde cada uma entra";
  if (!/\d+(?:[.,]\d+)?\s*%/.test(t)) return "faltam as medidas em % (tamanho do título em % da altura da tela, margens em % da largura)";
  return null;
}

/** Pode registrar a aprovação agora? null = pode; senão o motivo (para a resposta do serviço). */
export function problemaDaAprovacao(ce, turno, agora = Date.now()) {
  if (!ce?.quadros) return "mostre os quadros parados antes (etapa quadros)";
  if (!turno) return "não consegui confirmar no dn.os de que pedido veio esta aprovação; tente de novo em instantes";
  if (turno.id === ce.quadros.turno) return "a aprovação tem de vir da pessoa, numa resposta dela depois de ver os quadros. Mostre os quadros, pare e espere ela responder; não aprove no mesmo pedido em que mostrou";
  if (!ORIGENS_DE_PESSOA.has(String(turno.origem || "")) || turno.de_mind) return "só a pessoa aprova (rotina ou outro mind não contam)";
  const em = Date.parse(turno.em || "");
  if (!Number.isFinite(em) || em <= Date.parse(ce.quadros.em)) return "este pedido é de antes dos quadros: a aprovação vale só na resposta da pessoa depois de ver os quadros";
  if (em > agora + 60_000) return "hora do pedido inválida";
  return null;
}

/** O que falta para gerar amostra ou final num projeto marcado. null = liberado.
 *  Final (e o cartão de som e acabamento, que leva a ele) também pede, depois da aprovação (03/12, 3º teste: aprovada a
 *  B, a Cora foi direto ao cartão da etapa 3 sem amostra nem comparação): uma amostra gerada DEPOIS da aprovação
 *  (`amostraEm` = hora da última amostra) e a comparação dessa amostra com a referência (`ce.comparado`). */
export function travaDoGerar(ce, modo, opcoes = {}) {
  const { amostraEm = null } = opcoes;
  if (!ce || ce.saiu || !["amostra", "final"].includes(modo)) return null;
  let falta = !ce.referencia ? "referencia" : !ce.ficha ? "ficha" : !ce.quadros ? "quadros" : !ce.aprovado ? "aprovar" : null;
  if (!falta && modo === "final") {
    const am = Date.parse(amostraEm || "");
    if (!(am > Date.parse(ce.aprovado.em))) falta = "amostra";
    else if (!(ce.comparado && Date.parse(ce.comparado.amostra_em || "") >= am)) falta = "comparar";
    // a pessoa VIU a amostra: o pedido do mind tem de ser uma resposta dela depois da comparação (mesma regra da
    // aprovação dos quadros). Só quando quem chama diz o turno (o MCP); o resumo não passa turno.
    else if ("turno" in opcoes && problemaDaAprovacao({ quadros: { turno: ce.comparado.turno, em: ce.comparado.em } }, opcoes.turno, opcoes.agora ?? Date.now())) falta = "mostrar";
  }
  if (!falta) return null;
  const passos = {
    referencia: "Este vídeo está no modo COPIAR ESTILO e você ainda não olhou a referência. Chame acao copiar_estilo, etapa referencia (ela traz a imagem do pedido e mostra para você). A descrição em texto da imagem não serve.",
    ficha: "Modo COPIAR ESTILO: falta a ficha do estilo. Escreva a ficha com números (letra, tamanhos em %, cores em hex e onde entram, grade, elementos e movimento, o que é foto/3D, ritmo), registre com acao copiar_estilo etapa ficha e mostre à pessoa.",
    quadros: "Modo COPIAR ESTILO: faltam os quadros parados. Aplique a ficha em 2 ou 3 momentos (nas duas versões de cor) e chame acao copiar_estilo etapa quadros com os tempos; mostre as fotos à pessoa e PARE.",
    aprovar: "Modo COPIAR ESTILO: a pessoa ainda não aprovou os quadros parados. Mostre a ficha e os quadros e espere o OK dela; quando ela responder, registre com acao copiar_estilo etapa aprovar (escolha = o quadro e a versão que ela escolheu). Só depois gere.",
    amostra: "Modo COPIAR ESTILO: a pessoa aprovou os quadros; agora gere a AMOSTRA (acao gerar modo amostra, de/ate no trecho com o título e os elementos do estilo) e depois compare com a referência (acao comparar, midia = a referência). O cartão de som e acabamento (propor etapa 3) e o final ficam travados até a amostra comparada.",
    mostrar: "Modo COPIAR ESTILO: a amostra foi comparada, mas a pessoa ainda não respondeu depois de vê-la. Mostre a amostra e a folha da comparação, diga o que bateu e o que mudou e PARE. O cartão de som e acabamento e o final vêm na resposta dela.",
    comparar: "Modo COPIAR ESTILO: falta comparar a amostra com a referência: acao comparar com midia = a referência (a mídia da etapa referencia). Mostre a amostra e a folha lado a lado à pessoa, diga o que bateu e o que mudou e corrija o que destoar. Só depois o cartão de som e acabamento e o final.",
  };
  return { pendente: true, copiar_estilo: falta, instrucao: passos[falta] };
}

/** Tem título na foto da capa? (03/12: a capa proposta era o quadro cru, sem o título do estilo.) `amostra` é a medida
 *  do raio-x do texto (AmostraDeTexto). null = sem medida; true/false = há uma linha de título: caixa com pelo menos
 *  `alturaMin` da altura do quadro e cujo texto cabe deitado nela. Medido no projeto real (cyber-dn-ia-o-gargalo):
 *  "OPERAÇÃO" 13% e "PROCESSO" 11% passam; o anel do selo (40 letras em círculo numa caixa de 10%) e a frase de apoio
 *  (3,6%) não. `aspecto` = altura/largura do vídeo (16/9 em pé). */
export function capaTemTitulo(amostra, { alturaMin = 0.06, aspecto = 16 / 9 } = {}) {
  if (!amostra || !Array.isArray(amostra.efeitos)) return null;
  return amostra.efeitos.some((e) => (e?.caixas ?? []).some((k, i) => {
    const h = Number(k?.h), w = Number(k?.w);
    if (!(h >= alturaMin)) return false;
    if (!Array.isArray(e.textos)) return String(e?.texto || "").replace(/\s+/g, "").length >= 3;
    const tx = String(e.textos[i] ?? "").replace(/\s+/g, "");
    // linha deitada de verdade: cada letra tem ao menos ~1/4 da altura de largura (o texto do selo, em círculo, não cabe)
    return tx.length > 0 && tx.length * 0.25 * h * aspecto <= w * 1.2;
  }));
}

/** Resumo do método que vai junto nas respostas do modo (a skill pode estar velha numa conversa longa). */
export const METODO = [
  "MODO COPIAR ESTILO (releia a seção 'Modo COPIAR ESTILO' da skill dnos-estudio-direcao):",
  "1) olhe a referência (esta imagem) e escreva a FICHA com números: letra (família livre mais parecida, peso, caixa, tamanho do título em % da altura, entrelinha, tracking), cores em hex e onde cada uma entra, grade e margens, elementos recorrentes e como se movem (entrada, duração, easing), o que é foto/3D e o que é gráfico, ritmo. Registre: acao copiar_estilo etapa ficha. Mostre à pessoa.",
  "2) QUADROS PARADOS: aplique a ficha em 2 ou 3 momentos do vídeo dela, em duas versões (cores da referência; cores da marca), e registre: acao copiar_estilo etapa quadros com tempos. Mostre e PARE: amostra e final ficam travados até a pessoa aprovar numa resposta dela (etapa aprovar).",
  "3) Depois de aprovado: anime, gere a AMOSTRA, chame comparar com a referência e mostre os dois à pessoa; confira item por item da ficha e corrija. Só então o cartão de som e acabamento (etapa 3) e o final — o serviço trava antes disso. A capa é um quadro com o título do estilo inteiro na tela.",
  "Copie a linguagem, nunca a marca, os textos, os logos nem os objetos da referência. Logo da marca sempre. Textura que a referência tem, fica.",
].join("\n");
