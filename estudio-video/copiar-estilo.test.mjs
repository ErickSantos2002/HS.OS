// Rodar: node --test vps/estudio-video/copiar-estilo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { problemaDaFicha, problemaDaAprovacao, travaDoGerar, temLogo, capaTemTitulo } from "./copiar-estilo.mjs";

test("logo: acha pelo campo, pelo bloco, pela mídia da marca e pelo código da cena", () => {
  const proj = (efeitos, midias = []) => ({ midias, conteudo: { efeitos } });
  assert.equal(temLogo(proj([])), false);
  assert.equal(temLogo(proj([{ parametros: { texto: "oi" } }])), false);
  assert.equal(temLogo(proj([{ parametros: { logo: true } }])), true);
  assert.equal(temLogo(proj([{ parametros: { logo: "nao" } }])), false);
  const R = { "marca-dnia": { padrao: { versao: "escura", logo: true } }, legenda: { padrao: {} } };
  assert.equal(temLogo(proj([{ receita: "marca-dnia", parametros: { versao: "light" } }]), R), true, "logo pelo padrão da receita");
  assert.equal(temLogo(proj([{ receita: "marca-dnia", parametros: { logo: false } }]), R), false, "desligado no efeito");
  assert.equal(temLogo(proj([{ receita: "legenda", parametros: {} }]), R), false);
  assert.equal(temLogo(proj([{ parametros: { blocos: "titulo: oi | logo: m4" } }])), true);
  assert.equal(temLogo(proj([{ parametros: { foto: "m7" } }], [{ id: "m7", origem: "marca:abc", arquivo: "x.png" }])), true);
  assert.equal(temLogo(proj([{ parametros: { foto: "m8" } }], [{ id: "m8", arquivo: "dnia-logo-branco.png" }])), true);
  assert.equal(temLogo(proj([{ parametros: { codigo: '<img data-parte="logo" src="x">' } }])), true);
  assert.equal(temLogo(proj([{ parametros: { codigo: '<svg id="logo" viewBox="0 0 100 32"></svg>' } }])), true);
  assert.equal(temLogo(proj([{ parametros: { codigo: '<div id="kicker"><span>bastidores · dn.ia day</span></div>' } }])), false, "nome escrito não é logo");
});

test("ficha precisa de números", () => {
  assert.match(problemaDaFicha("curta"), /curta/);
  const semCor = "Tipografia: grotesca grossa, título 9% da altura, entrelinha 0,9, tracking -2%. ".repeat(4);
  assert.match(problemaDaFicha(semCor), /hex/);
  const semPct = "Cores: fundo #0B0B0B, texto #F2F2F2, destaque #C6FF3D só na última palavra. ".repeat(4);
  assert.match(problemaDaFicha(semPct), /%/);
  assert.equal(problemaDaFicha(semCor + semPct), null);
});

const QUADROS = { turno: "t1", em: "2026-12-03T17:10:00Z", tempos: [2, 5] };
const ce = (extra = {}) => ({ turno: "t1", referencia: { midia: "m3" }, ficha: { texto: "x" }, quadros: QUADROS, aprovado: null, ...extra });

test("aprovação só numa resposta nova da pessoa", () => {
  const agora = Date.parse("2026-12-03T17:20:00Z");
  assert.match(problemaDaAprovacao(ce(), { id: "t1", origem: "dm", em: "2026-12-03T17:06:00Z" }, agora), /mesmo pedido/);
  assert.match(problemaDaAprovacao(ce(), { id: "t0", origem: "dm", em: "2026-12-03T17:00:00Z" }, agora), /antes dos quadros/); // turno velho
  assert.match(problemaDaAprovacao(ce(), { id: "t2", origem: "rotina", em: "2026-12-03T17:15:00Z" }, agora), /só a pessoa/);
  assert.match(problemaDaAprovacao(ce(), { id: "t2", origem: "dm", de_mind: true, em: "2026-12-03T17:15:00Z" }, agora), /só a pessoa/);
  assert.match(problemaDaAprovacao(ce(), null, agora), /confirmar/);
  assert.match(problemaDaAprovacao(ce({ quadros: null }), { id: "t2", origem: "dm", em: "2026-12-03T17:15:00Z" }, agora), /quadros/);
  assert.equal(problemaDaAprovacao(ce(), { id: "t2", origem: "dm", em: "2026-12-03T17:15:00Z" }, agora), null);
  assert.equal(problemaDaAprovacao(ce(), { id: "t2", origem: "voz", em: "2026-12-03T17:15:00Z" }, agora), null);
  assert.match(problemaDaAprovacao(ce(), { id: "t2", origem: "tarefa", em: "2026-12-03T17:15:00Z" }, agora), /só a pessoa/); // tarefa pode vir de automação
});

test("gerar: trava amostra e final até aprovado; prévia, cena e projeto comum passam", () => {
  assert.equal(travaDoGerar(null, "final"), null); // edição comum
  assert.equal(travaDoGerar(ce(), "previa"), null);
  assert.equal(travaDoGerar(ce(), "cena"), null);
  assert.equal(travaDoGerar({ turno: "t1" }, "amostra").copiar_estilo, "referencia");
  assert.equal(travaDoGerar(ce({ ficha: null }), "final").copiar_estilo, "ficha");
  assert.equal(travaDoGerar(ce({ quadros: null }), "final").copiar_estilo, "quadros");
  assert.equal(travaDoGerar(ce(), "final").copiar_estilo, "aprovar");
  assert.match(travaDoGerar(ce(), "final").instrucao, /espere o OK/);
  const ok = { escolha: "B", em: "2026-12-03T23:25:54Z" };
  assert.equal(travaDoGerar(ce({ aprovado: ok }), "amostra"), null, "aprovado: a amostra passa");
  assert.equal(travaDoGerar(ce({ saiu: { motivo: "pediu" } }), "final"), null);
});

test("final no copiar estilo: amostra depois da aprovação e comparada (3º teste, 03/12)", () => {
  const ok = { escolha: "B", em: "2026-12-03T23:25:54Z" };
  assert.equal(travaDoGerar(ce({ aprovado: ok }), "final").copiar_estilo, "amostra", "sem amostra");
  assert.equal(travaDoGerar(ce({ aprovado: ok }), "final", { amostraEm: "2026-12-03T23:00:00Z" }).copiar_estilo, "amostra", "amostra de antes da aprovação não vale");
  assert.equal(travaDoGerar(ce({ aprovado: ok }), "final", { amostraEm: "2026-12-03T23:30:00Z" }).copiar_estilo, "comparar");
  assert.equal(travaDoGerar(ce({ aprovado: ok, comparado: { amostra_em: "2026-12-03T23:30:00Z" } }), "final", { amostraEm: "2026-12-03T23:40:00Z" }).copiar_estilo, "comparar", "comparou uma amostra velha");
  assert.equal(travaDoGerar(ce({ aprovado: ok, comparado: { amostra_em: "2026-12-03T23:30:00Z" } }), "final", { amostraEm: "2026-12-03T23:30:00Z" }), null);
  assert.match(travaDoGerar(ce({ aprovado: ok }), "final").instrucao, /propor etapa 3/);
  // a pessoa tem de responder depois de ver a amostra comparada
  const comp = ce({ aprovado: ok, comparado: { amostra_em: "2026-12-03T23:30:00Z", em: "2026-12-03T23:31:00Z", turno: "t5" } });
  const o = (turno) => ({ amostraEm: "2026-12-03T23:30:00Z", turno, agora: Date.parse("2026-12-03T23:40:00Z") });
  assert.equal(travaDoGerar(comp, "final", o({ id: "t5", origem: "dm", em: "2026-12-03T23:28:00Z" })).copiar_estilo, "mostrar", "mesmo pedido da comparação");
  assert.equal(travaDoGerar(comp, "final", o(null)).copiar_estilo, "mostrar", "turno desconhecido");
  assert.equal(travaDoGerar(comp, "final", o({ id: "t6", origem: "rotina", em: "2026-12-03T23:35:00Z" })).copiar_estilo, "mostrar", "rotina não é a pessoa");
  assert.equal(travaDoGerar(comp, "final", o({ id: "t6", origem: "dm", em: "2026-12-03T23:35:00Z" })), null, "resposta dela depois");
  assert.equal(travaDoGerar(comp, "final", { amostraEm: "2026-12-03T23:30:00Z" }), null, "resumo sem turno");
});

test("capa: título grande de efeito na tela (medidas reais de cyber-dn-ia-o-gargalo, 03/12)", () => {
  const topo = [{ h: 0.021, w: 0.19 }, { h: 0.021, w: 0.15 }, { h: 0.021, w: 0.15 }], topoT = ["Menos ferramenta.", "Mais processo.", "Mais resultado."];
  const selo = { h: 0.104, w: 0.18 }, seloT = "OPERAÇÃO COM IA · DN.IA · OPERAÇÃO COM IA · DN.IA";
  const fx = (caixas, textos) => ({ efeitos: [{ texto: textos.join(" "), caixas, textos }] });
  assert.equal(capaTemTitulo(null), null);
  assert.equal(capaTemTitulo(fx(topo, topoT)), false, "0,2 s: só o topo miúdo");
  const letras = "OPERAÇÃO".split("");
  assert.equal(capaTemTitulo(fx([...topo, selo, ...letras.map(() => ({ h: 0.133, w: 0.07 }))], [...topoT, seloT, ...letras])), true, "2,6 s: OPERAÇÃO letra a letra");
  assert.equal(capaTemTitulo(fx([...topo, selo, { h: 0.036, w: 0.46 }, { h: 0.036, w: 0.15 }], [...topoT, seloT, "Comprar ferramenta é fácil.", "Mudar o"])), false, "7,2 s: selo e frase de apoio não são título");
  assert.equal(capaTemTitulo(fx([...topo, selo, { h: 0.113, w: 0.48 }], [...topoT, seloT, "PROCESSO"])), true, "10,5 s: PROCESSO");
});
