// node --test vps/estudio-video/parar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { detalheDoParado, fimQueFica, nomeDoMind, quemParou, tempoMaxDaAnalise } from "./parar.mjs";

const MIN = 60_000;

test("o teto da análise cresce com a duração, entre 40 min e 6 h", () => {
  assert.equal(tempoMaxDaAnalise(60), 40 * MIN, "vídeo curto: o mínimo de antes");
  assert.equal(tempoMaxDaAnalise(undefined), 40 * MIN);
  assert.equal(tempoMaxDaAnalise(-3), 40 * MIN);
  // o vídeo de 23/11: 83,7 min, que caiu em 28% com o teto fixo
  const teto = tempoMaxDaAnalise(5020.8);
  assert.ok(teto > 3.4 * 60 * MIN && teto < 3.8 * 60 * MIN, `84 min de vídeo → ~3,6 h de teto (deu ${teto / MIN} min)`);
  assert.equal(tempoMaxDaAnalise(10 * 3600), 6 * 60 * MIN, "nunca mais que 6 h");
});

test("quem parou vira texto seguro", () => {
  assert.equal(quemParou("Rodrigo Nascimento"), "Rodrigo Nascimento");
  assert.equal(quemParou("  <script>alert(1)</script>  "), "scriptalert1script");
  assert.equal(quemParou(""), "alguém");
  assert.equal(quemParou(null), "alguém");
  assert.equal(quemParou("x".repeat(100)).length, 60);
  assert.equal(nomeDoMind("kira"), "Kira");
  assert.equal(nomeDoMind(""), "o mind");
});

test("erro e parada ficam à vista; pronto só por 2 min", () => {
  const agora = 10_000_000;
  const erro = { id: "a", estado: "erro", fim: agora - 9 * 3600_000, erro: "foi interrompido" };
  assert.equal(fimQueFica([erro], agora), erro, "o erro de ontem continua dizendo por que nada anda");
  const parado = { id: "b", estado: "parado", fim: agora - 60 * MIN, parado_por: "Rodrigo" };
  assert.equal(fimQueFica([erro, parado], agora), parado, "vale o mais recente");
  const pronto = { id: "c", estado: "pronto", fim: agora - 30_000 };
  assert.equal(fimQueFica([erro, pronto], agora), pronto, "um trabalho bom depois apaga o erro");
  assert.equal(fimQueFica([{ ...pronto, fim: agora - 3 * MIN }], agora), null, "pronto antigo some, como antes");
  assert.equal(fimQueFica([erro, { id: "d", estado: "rodando" }], agora), null, "algo rodando: a gaveta mostra o trabalho");
  assert.equal(fimQueFica([erro, { id: "e", estado: "na_fila" }], agora), null);
  assert.equal(fimQueFica([], agora), null);
  assert.equal(fimQueFica([erro, { ...erro }], agora), erro, "o mesmo trabalho da memória e do disco conta uma vez");
});

test("o recado ao mind diz quem parou e que não é para refazer sozinho", () => {
  assert.match(detalheDoParado("Rodrigo"), /parada por Rodrigo, a pedido da pessoa\. Não rode de novo sem ela pedir/);
});
