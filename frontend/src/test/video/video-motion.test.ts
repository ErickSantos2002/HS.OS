import { describe, expect, it } from "vitest";
import { MODELOS_DE_MOTION, catalogoDeMotion, cenaDoEfeito, documentoDaCena, partesDoEfeito, valoresDaCena } from "@/lib/video/motion";
import { RECEITAS, efeitoFixo, parametrosEfetivos } from "@/lib/video/efeitos";

describe("cena animada (motion)", () => {
  it("a biblioteca de movimento traz as peças de cinema (câmera com profundidade, golpe e mergulho)", () => {
    const d = documentoDaCena("<p>x</p>", {});
    for (const nome of ["profundidade:profundidade", "golpe:golpe", "mergulho:mergulho"]) expect(d).toContain(nome);
    for (const nome of ["vidro:vidro", "bisel:bisel", "reflexo:reflexo", "grao:grao", "multidao:multidao"]) expect(d).toContain(nome);
    expect(d).toContain("palco.__mq!==t"); // mergulho terminado solta a câmera; vários no mesmo invólucro não brigam
    expect(d).toContain("data-inteiro"); // a trava que não deixa a câmera cortar o herói
    expect(d).toContain("el.__cx&&el.__cx.w>0"); // medida zerada não fica guardada
  });
  it("a cena recebe o endereço do dn.os (iframe isolado não tem origem: sem isso o avatar do mind sumia no editor)", () => {
    const g = globalThis as unknown as { __dnosEndereco?: string };
    const antes = g.__dnosEndereco;
    g.__dnosEndereco = "https://dnos.dnia.ai/";
    try {
      expect(documentoDaCena("<p>x</p>", {})).toContain('window.__dnosEndereco="https://dnos.dnia.ai";');
    } finally {
      g.__dnosEndereco = antes;
    }
  });
  it("modelo: campos do modelo com os valores do efeito por cima, e chave inválida fica de fora", () => {
    const c = cenaDoEfeito({ modelo: "numero", campos_motion: [{ chave: "valor", valor: "42" }, { chave: "x<script>", valor: "nada" }] });
    expect(c.modelo?.id).toBe("numero");
    expect(c.campos.find((x) => x.chave === "valor")?.valor).toBe("42");
    expect(c.campos.find((x) => x.chave === "rotulo")?.valor).toBe("tempo de edição por vídeo");
    expect(c.campos.some((x) => x.chave.includes("<"))).toBe(false);
  });
  it("cena própria usa o código dela e os campos que ela declarou", () => {
    const c = cenaDoEfeito({ codigo: "<div id=a></div><script>function desenhar(t){}</script>", campos_motion: [{ chave: "titulo", rotulo: "Título", tipo: "texto", valor: "Oi" }] });
    expect(c.modelo).toBeUndefined();
    expect(c.codigo).toContain("desenhar");
    expect(c.campos).toEqual([{ chave: "titulo", rotulo: "Título", tipo: "texto", valor: "Oi" }]);
  });
  it("mídia vira endereço; logo vazio = logo da dn.ia só no dn.os da dn.ia (no cliente, sem logo)", () => {
    const campos = cenaDoEfeito({ modelo: "abertura" }).campos;
    const w = globalThis as unknown as { __dnosEndereco?: string };
    w.__dnosEndereco = "https://dnos.dnia.ai";
    const v = valoresDaCena(campos, { m2: { url: "https://x/logo.png" } });
    expect(v.logo.startsWith("data:image/png;base64,")).toBe(true);
    w.__dnosEndereco = "https://empresa-cliente.lovable.app";
    expect(valoresDaCena(campos, {}).logo).toBe("");
    delete w.__dnosEndereco;
    const v2 = valoresDaCena(campos.map((c) => c.chave === "logo" ? { ...c, valor: "m2" } : c), { m2: { url: "https://x/logo.png" } });
    expect(v2.logo).toBe("https://x/logo.png");
  });
  it("o documento não deixa o valor fechar o script, e desliga animação CSS", () => {
    const d = documentoDaCena("<p>x</p>", { titulo: "</script><script>alert(1)</script>" });
    expect(d).not.toContain("</script><script>alert(1)");
    expect(d).toContain("animation:none!important");
  });
  it("receita motion existe, é de tela inteira e o catálogo dos agentes traz os 4 modelos", () => {
    expect(RECEITAS.motion.fixo).toBe(true);
    expect(parametrosEfetivos("motion", {}).modelo).toBe("abertura");
    expect(Object.keys(MODELOS_DE_MOTION)).toEqual(["abertura", "app", "tipografia", "numero", "rodape", "frase", "topico", "episodio", "cromada", "ficha", "comente", "colagem_fundo", "colagem", "conversa", "chat_dnos", "apresentacao_mind", "blocos"]);
    expect(catalogoDeMotion(false).modelos.every((m) => !("codigo" in m))).toBe(true);
    expect(catalogoDeMotion(true).modelos.every((m) => "codigo" in m)).toBe(true);
  });
  it("cena de tela cheia fica fixa; por cima do vídeo se move (pelo modelo ou por_cima)", () => {
    expect(efeitoFixo("motion", { modelo: "abertura" })).toBe(true);
    expect(efeitoFixo("motion", { modelo: "rodape" })).toBe(false);
    expect(efeitoFixo("motion", { modelo: "abertura", por_cima: "sim" })).toBe(false);
    expect(efeitoFixo("motion", { codigo: "<p>x</p>" })).toBe(true);
    expect(efeitoFixo("motion", { codigo: "<p>x</p>", por_cima: true })).toBe(false);
    expect(efeitoFixo("cta", {})).toBe(true);
    expect(efeitoFixo("titulo-abertura", {})).toBe(false);
  });
  it("partes arrastadas: só nomes simples e números, presos em -1..1", () => {
    expect(partesDoEfeito({ partes_motion: { nome: [0.1, -0.2], "x y": [1, 1], selo: [5, 0], vazio: [0, 0], ruim: "a" } }))
      .toEqual({ nome: [0.1, -0.2], selo: [1, 0] });
    expect(documentoDaCena("<p>x</p>", {}, { nome: [0.1, 0] })).toContain('window.PARTES={"nome":[0.1,0]}');
  });
  it("o código dos modelos sai com as barras certas (regex e escapes dentro do template)", () => {
    expect(MODELOS_DE_MOTION.frase.codigo).toContain("split(/\\s+/)");
    expect(MODELOS_DE_MOTION.abertura.codigo).toContain("/^(\\d+)(.*)$/");
  });
});

describe("biblioteca de movimento (mov)", () => {
  // a biblioteca roda dentro do iframe da cena: tira o script do documento e avalia aqui
  const doc = documentoDaCena("<p>x</p>", {});
  const ajudas = doc.slice(doc.indexOf("window.PARTES={};") + "window.PARTES={};".length, doc.indexOf("</script></head>"));
  type Mov = Record<string, (...a: unknown[]) => unknown>;
  const mov = new Function(`${ajudas}; return mov;`)() as Mov;
  it("fica num nome só, sem criar funções globais que colidam com as cenas da Cora", () => {
    expect(doc).toContain("var mov=(function(){");
    expect(new Function(`${ajudas}; return [typeof assenta, typeof palavras, typeof camera, typeof mov.camera];`)()).toEqual(["undefined", "undefined", "undefined", "function"]);
  });
  it("assenta não passa do ponto; quique passa e volta", () => {
    const a = Array.from({ length: 60 }, (_, i) => mov.assenta(i / 30, 0, 0.6) as number);
    expect(a[0]).toBe(0);
    expect(Math.max(...a)).toBeLessThanOrEqual(1);
    expect(a.every((v, i) => i === 0 || v >= a[i - 1])).toBe(true);
    expect(a[59]).toBeGreaterThan(0.99);
    const q = Array.from({ length: 60 }, (_, i) => mov.quique(i / 30, 0, 0.7) as number);
    expect(Math.max(...q)).toBeGreaterThan(1);
    expect(q[59]).toBe(1);
  });
  it("tempos-chave, escalonamento, contagem e digitação", () => {
    expect(mov.kf(0.2, [[0, 0], [0.4, 10], [1, 10]], (x: number) => x)).toBeCloseTo(5);
    expect(mov.kf(5, [[0, 0], [0.4, 10]])).toBe(10);
    expect(mov.kf(0.2, [[0, [0, 0]], [0.4, [10, 20]]], (x: number) => x)).toEqual([5, 10]);
    expect(mov.cada(1, 2, 0.5, 0.1, 0.5)).toBeCloseTo(0.6);
    expect(mov.contar(0, 1500, 1)).toBe("1.500");
    expect(mov.digitar("oi 👋 tudo", 0.5)).toBe("oi 👋 ");
    expect(mov.corEntre("#000", "#ffffff", 0.5)).toBe("rgb(128,128,128)");
  });
  it("sorteio com semente se repete igual (o vídeo final sai igual à prévia)", () => {
    const a = mov.semente(7) as () => number, b = mov.semente(7) as () => number;
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
