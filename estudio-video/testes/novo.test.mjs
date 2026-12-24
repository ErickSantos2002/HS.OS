// Os primeiros minutos de um projeto que a Cora abre: o que ela manda é pouco, e o que vier errado aqui a pessoa só
// percebe na prévia (vídeo deitado cortado em pé, um arquivo por cima do outro, montagem de 0 s).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { linhaDoTempo } from "../lib/video.mjs";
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
    frases: frases.map((texto, i) => { const ps = palavras.filter((w) => w.de >= i * 2 && w.de < i * 2 + 2); return { id: `f${i + 1}`, de: ps[0].de, ate: ps.at(-1).ate, texto, palavras: [palavras.indexOf(ps[0]), palavras.indexOf(ps.at(-1))] }; }) };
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

test("arquivo que não é vídeo: o motivo sai em português, com o nome que a pessoa reconhece", async () => {
  mkdirSync(join(pasta, "g"), { recursive: true });
  const caminho = join(pasta, "g", "gravação.mp4"); writeFileSync(caminho, "texto com nome de vídeo");
  await comServico(async ({ dados, api }) => {
    const { projeto } = await api({ acao: "novo", nome: "Teste", midias: [{ caminho }] });
    const onde = join(dados, "projetos", projeto), ler = () => readdirSync(onde).filter((x) => x.startsWith("trabalho-")).map((x) => readFileSync(join(onde, x), "utf8")).join();
    for (let i = 0; i < 100 && !ler().includes('"erro":"'); i++) await new Promise((ok) => setTimeout(ok, 100));
    const tudo = ler();
    assert.match(tudo, /grava[cç][aã]o\.mp4: o arquivo está incompleto ou não é vídeo/);
    assert.doesNotMatch(tudo, /ffprobe/);
  });
});

// A revisão olha os quadros com Python e OpenCV, que só existem na VPS: aqui ela entra como já feita para o corte de agora.
const cartaoDe = async (api, onde, projeto) => {
  const p = JSON.parse(readFileSync(join(onde, "projeto.json"), "utf8"));
  const corte = linhaDoTempo(p).pedacos.map((x) => [x.midia, x.de, x.ate, x.velocidade ?? 1]);
  writeFileSync(join(onde, "revisao.json"), JSON.stringify({ hash: createHash("sha1").update(JSON.stringify(corte)).digest("hex").slice(0, 12), pontos: [], folha: null }));
  const r = await api({ acao: "revisar", projeto, autor: "cora", confirmar: "sim" });
  assert.ok(r.cartao, JSON.stringify(r).slice(0, 400));
  return r.cartao;
};

test("trecho removido com a fala dentro: a Cora é avisada, o cartão mostra à pessoa e não leva a chave de edição", async () => {
  const caminho = video("i", "320x180", 6);
  await comServico(async ({ dados, api }) => {
    const { id } = await abrir(api, dados, { midias: [{ caminho }] }), onde = join(dados, "projetos", id), arq = join(onde, "projeto.json");
    const a = analise(["confira o aparelho", "olhe a bateria", "faça o teste"]);
    writeFileSync(join(onde, "analises.json"), JSON.stringify([a]));
    const p = JSON.parse(readFileSync(arq, "utf8")); p.midias[0].transcricao = a.palavras;
    writeFileSync(arq, JSON.stringify(p));
    // grava a montagem e só depois revisa: sem o Python a resposta é erro, mas o corte já está no projeto
    await api({ acao: "montar", projeto: id, autor: "cora", confirmar: "sim", cenas: ["f1", "f2", "f3"].map((f) => ({ nome: f, itens: [f] })) });
    const pedacos = JSON.parse(readFileSync(arq, "utf8")).conteudo.pedacos;
    assert.equal(pedacos.length, 3);
    const lido = async () => { const c = await cartaoDe(api, onde, id); assert.doesNotMatch(c, /\d{9,}\.e\./); return JSON.parse(c.match(/\{.*\}/)[0]); };
    assert.deepEqual((await lido()).avisos, []);

    const r = await api({ acao: "operar", projeto: id, autor: "cora", operacoes: [{ tipo: "remover", id: pedacos[1].id }] });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 700));
    assert.deepEqual(r.fala_que_saiu, ["olhe a bateria"]);
    const c = await lido();
    assert.deepEqual(c.avisos, ['Ficou de fora no meio da fala: "olhe a bateria"']);
    assert.deepEqual(c.cenas.map((x) => x.nome), ["f1", "f3"], "cena vazia não aparece");
  });
});
