// Os primeiros minutos de um projeto que a Cora abre: o que ela manda é pouco, e o que vier errado aqui a pessoa só
// percebe na prévia (vídeo deitado cortado em pé, um arquivo por cima do outro, montagem de 0 s).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { comServico } from "./rodar-servico.mjs";

let pasta;
const video = (sub, tamanho, segundos) => {
  mkdirSync(join(pasta, sub), { recursive: true });
  const arq = join(pasta, sub, "IMG_0001.mp4");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `testsrc=s=${tamanho}:d=${segundos}:r=10`, "-pix_fmt", "yuv420p", arq]);
  return arq;
};
before(() => { pasta = mkdtempSync(join(tmpdir(), "brutos-")); });
after(() => rmSync(pasta, { recursive: true, force: true }));

async function abrir(api, dados, corpo) {
  const r = await api({ acao: "novo", nome: "Teste", ...corpo });
  assert.equal(r.ok, true, JSON.stringify(r));
  for (let i = 0; i < 600; i++) {
    try { return { id: r.projeto, p: JSON.parse(readFileSync(join(dados, "projetos", r.projeto, "projeto.json"), "utf8")) }; } catch { await new Promise((ok) => setTimeout(ok, 100)); }
  }
  throw Error("a análise não terminou");
}

test("o formato segue o vídeo, e o pedido da pessoa manda mais", async () => {
  const deitado = video("a", "640x360", 1), emPe = video("b", "360x640", 1), quadrado = video("c", "400x400", 1);
  await comServico(async ({ dados, api }) => {
    const medida = async (caminho, briefing) => { const { p } = await abrir(api, dados, { midias: [{ caminho }], briefing }); return [p.saida.largura, p.saida.altura]; };
    assert.deepEqual(await medida(deitado), [1920, 1080]);
    assert.deepEqual(await medida(emPe), [1080, 1920]);
    assert.deepEqual(await medida(quadrado), [1080, 1080]);
    assert.deepEqual(await medida(deitado, { formato: "9:16 Reels" }), [1080, 1920]);
  });
});

test("dois arquivos com o mesmo nome viram dois, cada um com a própria duração", async () => {
  const midias = [{ caminho: video("d", "320x180", 1) }, { caminho: video("e", "320x180", 3) }];
  await comServico(async ({ dados, api }) => {
    const { p } = await abrir(api, dados, { midias });
    assert.equal(new Set(p.midias.map((m) => m.arquivo)).size, 2);
    assert.deepEqual(p.midias.map((m) => Math.round(m.duracao)), [1, 3]);
  });
});

const analise = (frases) => {
  const palavras = frases.flatMap((t, i) => t.split(" ").map((texto, j) => ({ de: i * 2 + j * 0.3, ate: i * 2 + j * 0.3 + 0.25, texto })));
  return { versao: 1, midia: "m1", arquivo: "IMG_0001.mp4", duracao: 6, palavras, pausas: [], planos: [{ de: 0, ate: 6, tipo: "tela" }],
    frases: frases.map((texto, i) => { const ps = palavras.filter((w) => w.de >= i * 2 && w.de < i * 2 + 2); return { id: `f${i + 1}`, de: ps[0].de, ate: ps.at(-1).ate, texto, palavras: ps }; }) };
};

test("sem fala, montar diz isso; montagem vazia não é gravada; DNA não vira outra marca", async () => {
  const caminho = video("f", "320x180", 6);
  await comServico(async ({ dados, api }) => {
    const { id } = await abrir(api, dados, { midias: [{ caminho }] });
    const arq = (n) => join(dados, "projetos", id, n);
    const montar = (itens) => api({ acao: "montar", projeto: id, autor: "cora", cenas: [{ nome: "Tudo", itens }] });
    assert.match((await montar(["f1"])).erro, /não tem fala/);
    writeFileSync(arq("analises.json"), JSON.stringify([analise([])]));
    assert.match((await montar(["f1"])).erro, /não tem fala/);

    const a = analise(["o exame de DNA confirma"]);
    writeFileSync(arq("analises.json"), JSON.stringify([a]));
    const p = JSON.parse(readFileSync(arq("projeto.json"), "utf8")); p.midias[0].transcricao = a.palavras;
    writeFileSync(arq("projeto.json"), JSON.stringify(p));
    assert.match((await montar([])).erro, /nenhum trecho/);
    const r = await montar(["f1"]);
    assert.doesNotMatch(JSON.stringify(r), /dn\.ia/i);
  });
});

test("o mesmo final pedido de novo enquanto roda é o mesmo trabalho; com a edição mudada, é outro", async () => {
  const caminho = video("g", "320x180", 20);
  await comServico(async ({ dados, api }) => {
    const { id } = await abrir(api, dados, { midias: [{ caminho }], montar_tudo: true });
    const final = () => api({ acao: "gerar", projeto: id, modo: "final", confirmar: "sim", autor: "cora" });
    const pasta = join(dados, "projetos", id);
    // o gerar segura a resposta até o vídeo sair: o segundo clique acontece com o primeiro ainda aberto
    const um = final();
    for (let i = 0; i < 200 && !readdirSync(pasta, { recursive: true }).some((f) => /final/.test(f)); i++) await new Promise((ok) => setTimeout(ok, 50));
    const dois = await final();
    assert.equal(dois.ja_estava, true, JSON.stringify(dois)); assert.equal(dois.estado, "rodando");
    await api({ acao: "operar", projeto: id, autor: "cora", operacoes: [{ tipo: "formato", largura: 1080, altura: 1080 }] });
    const tres = final();
    await new Promise((ok) => setTimeout(ok, 500));
    await api({ acao: "parar", projeto: id, autor: "cora" });
    assert.equal((await um).trabalho, dois.trabalho);
    assert.notEqual((await tres).trabalho, dois.trabalho);
  });
});
