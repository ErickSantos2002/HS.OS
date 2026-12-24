// A Cora ao lado do editor (#2801), tropeços do primeiro uso em produção, em 24/12/2026: ela disse "não tem zoom" num
// trecho aproximado, porque o `ler` não trazia; e pediu confirmação por um corte que a pessoa já tinha desfeito. Depois,
// tirou o zoom e respondeu que não havia zoom: o `operar` só devolvia como ficou.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { aplicar } from "../lib/video.mjs";
import { projetoSimples } from "./projeto-de-teste.mjs";
import { comServico } from "./rodar-servico.mjs";

const passos = (p, lista) => lista.reduce((x, [op, autor]) => aplicar(x, typeof op === "function" ? op(x) : op, autor).projeto, p);
const zoom = (alvo, z) => ({ tipo: "enquadrar", alvo, enquadramento: { zoom: z, zoom_fim: z } });

async function comProjeto(lista, fazer) {
  await comServico(async ({ dados, api }) => {
    const base = { ...projetoSimples({ arquivo: "midias/a.mp4", duracao: 6 }), id: "um-video" }, alvo = base.conteudo.pedacos[0].id;
    const pasta = join(dados, "projetos", "um-video"); mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, "projeto.json"), JSON.stringify(passos(base, lista(alvo))));
    await fazer({ api, alvo });
  });
}
const cortar = (alvo) => [{ tipo: "dividir", pedaco: alvo, em: 2 }, "ana"], desfazer = [(p) => ({ tipo: "desfazer", passo: p.historico.at(-1).id }), "ana"];

test("o ler mostra a aproximação do trecho", async () => {
  await comProjeto((a) => [[zoom(a, 1.3), "cora"]], async ({ api, alvo }) => {
    const r = await api({ acao: "ler", projeto: "um-video" }), x = r.cenas.flatMap((c) => c.pedacos).find((y) => y.id === alvo);
    assert.deepEqual([x.zoom, x.zoom_fim], [1.3, 1.3]);
  });
});

test("cortou e desfez: a Cora grava sem perguntar; mudança que valeu, pergunta", async () => {
  const operar = (api, alvo) => api({ acao: "operar", projeto: "um-video", autor: "cora", operacoes: [zoom(alvo, 1)] });
  await comProjeto((a) => [[zoom(a, 1.3), "cora"], cortar(a), desfazer], async ({ api, alvo }) => {
    const r = await operar(api, alvo);
    assert.notEqual(r.gravado, false, JSON.stringify(r).slice(0, 300));
    assert.deepEqual(r.voce_mudou_agora, [{ id: alvo, antes: { zoom: 1.3, zoom_fim: 1.3 }, depois: { zoom: 1, zoom_fim: 1 } }]);
    assert.match(r.ultimos_passos?.at(-1) ?? JSON.stringify(r), /enquadramento do trecho/);
  });
  await comProjeto((a) => [[zoom(a, 1.3), "cora"], [zoom(a, 1.6), "ana"]], async ({ api, alvo }) => {
    assert.equal((await operar(api, alvo)).pendente, "mexeram_depois_de_voce");
  });
});
