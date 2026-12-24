// Kit do vídeo (14/11): uma letra e uma cor de destaque para o vídeo inteiro; efeitos e cenas herdam.
import { describe, expect, it } from "vitest";
import { kitDoProjeto, linhaDoTempo, corViva } from "@/lib/video/linha-do-tempo";
import { aplicar } from "@/lib/video/operacoes";
import { parametrosEfetivos } from "@/lib/video/efeitos";
import { camposComKit, cenaDoEfeito, documentoDaCena } from "@/lib/video/motion";
import { conferenciaAutomatica } from "@/lib/video/roteiro-visual";
import { lerCartaoDoEstudio } from "@/lib/estudio-cartao";
import type { Projeto } from "@/lib/video/projeto";
import { AGORA, rockV2 } from "./fixtures/video-rock";

const op = (p: Projeto, o: Parameters<typeof aplicar>[1]) => aplicar(p, o, "cora", AGORA).projeto;
// projeto novo já nasce com o kit automático ({}): letra e cor da legenda
const comKit = (kit?: NonNullable<Projeto["conteudo"]["estilo"]["kit"]>) => (kit ? op(rockV2().p, { tipo: "kit", kit }) : rockV2().p);

describe("kit do vídeo: de onde vêm a letra e a cor", () => {
  it("projeto de antes não tem kit; o kit automático usa a letra e a cor de destaque da legenda", () => {
    expect(rockV2().p.conteudo.estilo.kit).toEqual({}); // projeto novo nasce com o kit automático
    const antigo = rockV2().p;
    delete antigo.conteudo.estilo.kit;
    expect(kitDoProjeto(antigo)).toBeNull();
    const k = kitDoProjeto(comKit())!;
    expect(k).toMatchObject({ fonte: "legenda", familia: "Plus Jakarta Sans", cor: "#1F89CA", recursos: [] }); // preset Moderno
    const limpa = kitDoProjeto(op(comKit(), { tipo: "trocar_preset", preset: "limpa" }))!; // trocar a legenda leva o kit junto
    expect(limpa).toMatchObject({ familia: "Plus Jakarta Sans", cor: "#FF8A3D" });
    expect(kitDoProjeto(op(comKit(), { tipo: "trocar_preset", preset: "minimal" }))!.cor).toBeNull(); // destaque branco: cada efeito fica com a cor dele
  });
  it("a operação kit escolhe letra, cor e recursos; recusa o que não existe; null tira", () => {
    const p = op(comKit(), { tipo: "kit", kit: { fonte: "montserrat", cor: "#00cc88", recursos: ["palavra-gigante", "motion:numero", "palavra-gigante"] } });
    expect(kitDoProjeto(p)).toEqual({ fonte: "montserrat", familia: "Montserrat", cor: "#00CC88", recursos: ["palavra-gigante", "motion:numero"] });
    expect(kitDoProjeto(op(p, { tipo: "kit", kit: { cor: "legenda" } }))).toMatchObject({ familia: "Montserrat", cor: "#1F89CA" }); // só a cor volta ao automático
    expect(() => op(p, { tipo: "kit", kit: { fonte: "comic-sans" } })).toThrow(/fonte/);
    expect(() => op(p, { tipo: "kit", kit: { cor: "azul" } })).toThrow(/#RRGGBB/);
    expect(() => op(p, { tipo: "kit", kit: { recursos: ["foguete-3d"] } })).toThrow(/catálogo/);
    expect(kitDoProjeto(op(p, { tipo: "kit", kit: null }))).toBeNull();
    expect([corViva("#FFFFFF"), corViva("#0A0A0A"), corViva("#888888"), corViva("#FF8A3D")]).toEqual([false, false, false, true]);
  });
});

describe("kit do vídeo: herança", () => {
  const comEfeito = (p: Projeto, receita: string, parametros: Record<string, unknown> = {}) =>
    op(p, { tipo: "efeito", ancora: p.conteudo.pedacos[0].id, deslocamento: 1, duracao: 3, receita, parametros });
  it("cada efeito da linha do tempo leva a letra e a cor do kit; sem kit, nada", () => {
    const p = comEfeito(op(comKit(), { tipo: "trocar_preset", preset: "limpa" }), "nome-cargo", { titulo: "Rock", subtitulo: "vendas" });
    expect(linhaDoTempo(p).efeitos[0].parametros).toMatchObject({ kit_fonte: "Plus Jakarta Sans", kit_cor: "#FF8A3D" });
    const semKit = op(p, { tipo: "kit", kit: null });
    expect(linhaDoTempo(semKit).efeitos[0].parametros).not.toHaveProperty("kit_fonte");
    expect(p.conteudo.efeitos[0].parametros).not.toHaveProperty("kit_fonte"); // o projeto guarda só o que a pessoa escolheu
  });
  it("a cor de fábrica (azul, amarelo) vira a do kit; cor com sentido próprio e cor escolhida ficam", () => {
    expect(parametrosEfetivos("nome-cargo", { kit_cor: "#FF8A3D" }).cor).toBe("#FF8A3D"); // era o azul
    expect(parametrosEfetivos("numero", { kit_cor: "#FF8A3D" }).cor).toBe("#FF8A3D"); // era o amarelo
    expect(parametrosEfetivos("checklist", { kit_cor: "#FF8A3D" }).cor).toBe("#4DE38A"); // verde de "feito"
    expect(parametrosEfetivos("circulo", { kit_cor: "#FF8A3D" }).cor).toBe("#FF5A5F"); // vermelho de alerta
    expect(parametrosEfetivos("nome-cargo", { kit_cor: "#FF8A3D", cor: "#111111" }).cor).toBe("#111111"); // escolhida no efeito
    expect(parametrosEfetivos("nome-cargo", {}).cor).toBe("#1F89CA"); // sem kit, como sempre
  });
  it("cena animada: o campo de cor de fábrica do modelo vira a do kit, e a cena recebe KIT e as variáveis", () => {
    const p = { modelo: "numero", kit_cor: "#FF8A3D", kit_fonte: "Montserrat" };
    const cena = cenaDoEfeito(p);
    const fabrica = cena.campos.filter((c) => c.tipo === "cor" && ["#1F89CA", "#FFE14D"].includes(c.valor.toUpperCase())).map((c) => c.chave);
    expect(fabrica.length).toBeGreaterThan(0);
    const campos = camposComKit(p, cena);
    for (const k of fabrica) expect(campos.find((c) => c.chave === k)!.valor).toBe("#FF8A3D");
    const mexido = { ...p, campos_motion: [{ chave: fabrica[0], valor: "#1F89CA" }] }; // a pessoa quis o azul
    expect(camposComKit(mexido, cenaDoEfeito(mexido)).find((c) => c.chave === fabrica[0])!.valor).toBe("#1F89CA");
    const doc = documentoDaCena("<p>x</p>", {}, {}, false, { w: 1080, h: 1920 }, { fonte: "Montserrat", cor: "#FF8A3D" });
    expect(doc).toContain('window.KIT={"fonte":"Montserrat","cor":"#FF8A3D"}');
    expect(doc).toContain('--kit-fonte:"Montserrat";--kit-cor:#FF8A3D;');
    expect(documentoDaCena("<p>x</p>", {})).toContain("window.KIT=null"); // sem kit, a cena fica como era
  });
});

describe("kit do vídeo: conferência e cartão", () => {
  it("recurso posto fora do kit vira aviso; os do kit, não", () => {
    let p = op(comKit(), { tipo: "kit", kit: { recursos: ["palavra-gigante"] } });
    const ped = p.conteudo.pedacos[0].id;
    p = op(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 2, receita: "palavra-gigante", parametros: { titulo: "PROCESSO", destaque: "-" } });
    p = op(p, { tipo: "efeito", ancora: ped, deslocamento: 4, duracao: 2, receita: "nome-cargo", parametros: { titulo: "Rock", subtitulo: "vendas" } });
    const { avisos } = conferenciaAutomatica(linhaDoTempo(p), null, null, { kit: kitDoProjeto(p) });
    const aviso = avisos.find((a) => a.startsWith("fora do kit do vídeo"))!;
    expect(aviso).toContain("Nome e cargo");
    expect(aviso).not.toContain("Palavra gigante");
    expect(conferenciaAutomatica(linhaDoTempo(p), null, null, { kit: { recursos: [] } }).avisos.some((a) => a.includes("fora do kit"))).toBe(false);
  });
  it("o cartão da proposta leva o kit", () => {
    const bloco = JSON.stringify({ tipo: "proposta", projeto: "p1", nome: "Rock", etapa: 2, presets: [], itens: [{ texto: "Dado · Número", onde: "0:03" }],
      kit: { letra: "Plus Jakarta Sans", cor: "#ff8a3d", recursos: ["Palavra gigante", "Número com barras"] } });
    const c = lerCartaoDoEstudio(bloco);
    expect(c).toMatchObject({ tipo: "proposta", kit: { letra: "Plus Jakarta Sans", cor: "#FF8A3D", recursos: ["Palavra gigante", "Número com barras"] } });
  });
});
