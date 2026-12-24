/* Metáforas em 3D (21/11). O Rodrigo explica com metáforas ("o agente é um carro: o motor é a LLM, o combustível são
   os tokens, o volante é o prompt, o motorista é o agente"). Aqui ficam os objetos prontos, desenhados uma vez com
   cuidado: o objeto se abre em peças (vista explodida, como a Apple mostra um aparelho) e cada peça acende, com a
   etiqueta do que ela é, quando a fala diz. Metáfora recorrente vira objeto da biblioteca; a Cora só escolhe o objeto
   e escreve o que cada peça significa.

   O 3D usa o three.js. No editor ele é carregado só quando um vídeo tem metáfora (carregarTres); na página das
   camadas do motor ele vem junto (camadas-entrada chama definirTres). Tudo é função do tempo, como o resto. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tres = any;
let TRES: Tres | null = null;
let carregando: Promise<Tres> | null = null;
/** Motor: entrega o three.js já carregado (sem esperar). */
export function definirTres(t: Tres) { TRES = t; }
/** Editor: carrega o three.js na primeira metáfora (fica em cache). */
export function carregarTres(): Promise<Tres> { return (carregando ??= import("three").then((m) => (TRES = m))); }
export const tresPronto = () => TRES;

export interface PecaDaMetafora { id: string; nome: string; sugestao: string }
export interface ObjetoDaMetafora { id: string; nome: string; descricao: string; pecas: PecaDaMetafora[] }

/** O catálogo (o que a Cora e o painel veem). Cada peça tem o nome no objeto e uma sugestão do que ela significa. */
export const OBJETOS_DA_METAFORA: Record<string, ObjetoDaMetafora> = {
  carro: { id: "carro", nome: "Carro", descricao: "Um sedã que se abre em peças. A metáfora do detector (motor = sensor, combustível = calibração, volante = procedimento, motorista = quem usa).",
    pecas: [{ id: "motor", nome: "Motor", sugestao: "o sensor" }, { id: "combustivel", nome: "Combustível", sugestao: "a calibração" },
      { id: "volante", nome: "Volante", sugestao: "o procedimento" }, { id: "motorista", nome: "Motorista", sugestao: "quem usa" },
      { id: "porta-malas", nome: "Porta-malas", sugestao: "os registros" }, { id: "freio", nome: "Freio", sugestao: "as regras" },
      { id: "marcador", nome: "Marcador", sugestao: "a leitura" }] },
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/** "motor: a LLM | combustível: os tokens" → peças na ordem escrita, com o que cada uma significa. Peça que o objeto não
    tem fica de fora; peça sem ":" usa a sugestão. */
export function pecasDaMetafora(objeto: string, texto: string): { id: string; nome: string; valor: string }[] {
  const ob = OBJETOS_DA_METAFORA[objeto] ?? OBJETOS_DA_METAFORA.carro;
  const out: { id: string; nome: string; valor: string }[] = [];
  for (const parte of String(texto ?? "").split("|").map((x) => x.trim()).filter(Boolean)) {
    const [k, ...v] = parte.split(":");
    const pc = ob.pecas.find((p) => semAcento(p.id) === semAcento(k) || semAcento(p.nome) === semAcento(k));
    if (pc && !out.some((o) => o.id === pc.id)) out.push({ id: pc.id, nome: pc.nome, valor: v.join(":").trim() || pc.sugestao });
  }
  return out;
}

// ---------- o carro
interface Mundo { cena: Tres; cam: Tres; render: Tres; pecas: Record<string, { g: Tres; sobe: Tres; mats: Tres[] }>; casca: Tres[]; rodas: Tres[] }
function construirCarro(T: Tres, canvas: HTMLCanvasElement, w: number, h: number, claro: boolean): Mundo {
  const render = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: true });
  render.setPixelRatio(1); render.setSize(w, h, false); render.setClearColor(0x000000, 0);
  render.shadowMap.enabled = true; render.shadowMap.type = T.PCFSoftShadowMap;
  render.toneMapping = T.ACESFilmicToneMapping; render.outputColorSpace = T.SRGBColorSpace;
  const cena = new T.Scene();
  const cam = new T.PerspectiveCamera(28, w / h, 0.1, 100);
  cena.add(new T.HemisphereLight("#d6dfff", claro ? "#c9cfdb" : "#132238", claro ? 1.1 : 0.75));
  const sol = new T.DirectionalLight("#ffffff", 2.4); sol.position.set(5, 9, 6); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024);
  Object.assign(sol.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); cena.add(sol);
  const contra = new T.DirectionalLight("#6f8cff", 1.2); contra.position.set(-6, 4, -5); cena.add(contra);
  // sombra no chão sem pintar o chão (o fundo é o da moldura)
  const chao = new T.Mesh(new T.CircleGeometry(7, 64), new T.ShadowMaterial({ opacity: claro ? 0.18 : 0.45 })); chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true; cena.add(chao);
  const m = (c: string, o: Record<string, unknown> = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.2, ...o });
  const malha = (geo: Tres, mt: Tres, x: number, y: number, z: number, pai: Tres) => { const k = new T.Mesh(geo, mt); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; pai.add(k); return k; };
  // carroceria: perfil de sedã extrudado, cantos arredondados
  const matCasca = m(claro ? "#DDE3EE" : "#E8ECF5", { roughness: 0.25, metalness: 0.45, transparent: true });
  const perfil = new T.Shape();
  ([[-2.2, 0.42], [-2.2, 0.9], [-1.55, 0.98], [-1.0, 1.46], [0.35, 1.48], [1.05, 1.02], [2.05, 0.9], [2.22, 0.7], [2.2, 0.42]] as [number, number][])
    .forEach(([x, y], i) => (i ? perfil.lineTo(x, y) : perfil.moveTo(x, y)));
  perfil.lineTo(-2.2, 0.42);
  const corpoGeo = new T.ExtrudeGeometry(perfil, { depth: 1.62, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 4, steps: 1 }); corpoGeo.translate(0, 0, -0.81);
  malha(corpoGeo, matCasca, 0, 0, 0, cena);
  const janela = new T.Shape(); ([[-1.45, 1.02], [-0.95, 1.4], [0.3, 1.42], [0.92, 1.04]] as [number, number][]).forEach(([x, y], i) => (i ? janela.lineTo(x, y) : janela.moveTo(x, y))); janela.lineTo(-1.45, 1.02);
  const vidroGeo = new T.ExtrudeGeometry(janela, { depth: 1.78, bevelEnabled: false }); vidroGeo.translate(0, 0, -0.89);
  const matVidro = m("#16244a", { transparent: true, opacity: 0.9, metalness: 0.7, roughness: 0.15 });
  malha(vidroGeo, matVidro, 0, 0, 0, cena);
  const pecas: Mundo["pecas"] = {};
  const peca = (id: string, sobe: [number, number, number], criar: (g: Tres) => void) => {
    const g = new T.Group(); cena.add(g); criar(g); const mats: Tres[] = [];
    g.traverse((o: Tres) => { if (o.isMesh) { mats.push(o.material); o.material.userData.brilho = o.material.emissiveIntensity ?? 0; o.material.userData.cor0 = o.material.emissive.clone(); } });
    pecas[id] = { g, sobe: new T.Vector3(...sobe), mats };
  };
  const metal = () => m("#aeb6c6", { metalness: 0.85, roughness: 0.3 });
  peca("motor", [0.5, 2.3, 0], (g) => {
    malha(new T.BoxGeometry(0.9, 0.42, 0.9), metal(), 1.5, 0.66, 0, g);
    for (let i = 0; i < 4; i++) malha(new T.CylinderGeometry(0.1, 0.1, 0.24, 20), metal(), 1.22 + i * 0.19, 0.98, 0, g);
    const p = malha(new T.CylinderGeometry(0.16, 0.16, 0.08, 24), m("#2b3245"), 1.98, 0.7, 0.2, g); p.rotation.z = Math.PI / 2; });
  peca("combustivel", [-0.3, 0.15, 1.9], (g) => { const c = malha(new T.CapsuleGeometry(0.24, 0.8, 8, 24), m("#e8743b", { metalness: 0.3 }), -1.45, 0.5, 0, g); c.rotation.z = Math.PI / 2; });
  peca("volante", [1.1, 2.0, 0.5], (g) => {
    const v = malha(new T.TorusGeometry(0.26, 0.045, 16, 48), m("#2b3245"), 0.55, 1.08, -0.38, g); v.rotation.y = Math.PI / 2; v.rotation.x = 0.4;
    for (const a of [0, 2.1, 4.2]) { const r = malha(new T.BoxGeometry(0.03, 0.26, 0.03), m("#2b3245"), 0.55, 1.08, -0.38, g); r.rotation.x = a; } });
  peca("motorista", [-0.9, 2.2, 0.4], (g) => {
    const azul = () => m("#1F89CA", { emissive: "#1F89CA", emissiveIntensity: 0.3 });
    malha(new T.CapsuleGeometry(0.2, 0.34, 8, 16), azul(), 0.0, 0.98, -0.38, g); malha(new T.SphereGeometry(0.16, 24, 16), azul(), 0.0, 1.4, -0.38, g); });
  peca("porta-malas", [-0.9, 1.4, -0.4], (g) => {
    malha(new T.BoxGeometry(0.6, 0.32, 0.5), m("#c9a96e", { roughness: 0.6 }), -1.75, 0.72, 0.3, g);
    malha(new T.BoxGeometry(0.5, 0.26, 0.45), m("#8a7a62", { roughness: 0.6 }), -1.75, 0.72, -0.25, g);
    malha(new T.BoxGeometry(0.42, 0.2, 0.4), m("#d8c39a", { roughness: 0.6 }), -1.72, 1.0, 0.05, g); });
  peca("freio", [0.6, 0.6, 1.4], (g) => {
    const d = malha(new T.CylinderGeometry(0.27, 0.27, 0.05, 40), m("#c3c9d6", { metalness: 0.9 }), 1.42, 0.42, 0.88, g); d.rotation.x = Math.PI / 2;
    malha(new T.BoxGeometry(0.16, 0.22, 0.12), m("#d8452e"), 1.42, 0.62, 0.88, g); });
  peca("marcador", [1.4, 1.3, 1.2], (g) => {
    const mostrador = malha(new T.CylinderGeometry(0.2, 0.2, 0.05, 32), m("#0f1626"), 0.78, 1.02, 0.2, g); mostrador.rotation.z = Math.PI / 2;
    const aro = malha(new T.TorusGeometry(0.2, 0.025, 12, 40), m("#c9cfdb", { metalness: 0.9 }), 0.81, 1.02, 0.2, g); aro.rotation.y = Math.PI / 2;
    const ponteiro = malha(new T.BoxGeometry(0.02, 0.15, 0.02), m("#e8743b", { emissive: "#e8743b", emissiveIntensity: 0.6 }), 0.82, 1.06, 0.22, g); ponteiro.rotation.x = -0.7; });
  const rodas: Tres[] = [];
  for (const [x, z] of [[1.42, 0.93], [1.42, -0.93], [-1.42, 0.93], [-1.42, -0.93]]) {
    const w = new T.Group(); w.position.set(x, 0.42, z); w.userData.z = z; cena.add(w); rodas.push(w);
    malha(new T.TorusGeometry(0.31, 0.12, 16, 40), m("#11151d", { roughness: 0.9 }), 0, 0, 0, w);
    const aro = malha(new T.CylinderGeometry(0.24, 0.24, 0.12, 32), m("#c9cfdb", { metalness: 0.9, roughness: 0.25 }), 0, 0, 0, w); aro.rotation.x = Math.PI / 2;
  }
  return { cena, cam, render, pecas, casca: [matCasca, matVidro], rodas };
}

const lim = (x: number) => Math.max(0, Math.min(1, x));
const sai = (x: number) => 1 - (1 - lim(x)) ** 3;
const vai = (x: number) => (lim(x) < 0.5 ? 4 * lim(x) ** 3 : 1 - (-2 * lim(x) + 2) ** 3 / 2);
const f3 = (x: number) => x.toFixed(3);

/**
 * Desenha a metáfora dentro de `area` (o espaço livre da moldura). `marcas` = quando cada peça escrita é dita (s desde
 * o início do efeito). O objeto se monta, abre um pouco antes da 1ª peça, cada peça acende na sua vez (as já ditas
 * ficam apagadas) e fecha no fim. Sem o three.js ainda (editor carregando), desenha só as etiquetas.
 */
export function montarMetafora(area: HTMLElement, opcoes: { objeto: string; pecas: { id: string; nome: string; valor: string }[]; marcas: number[]; cor: string;
  claro: boolean; fs: (px: number) => number; texto: string; suave: string; mono: string; sora: string }) {
  const W = area.clientWidth || 800, H = area.clientHeight || 800, doc = area.ownerDocument;
  const caixa = doc.createElement("div"); caixa.style.cssText = `position:relative;width:${W}px;height:${H}px;flex:none`; area.appendChild(caixa);
  const canvas = doc.createElement("canvas"); canvas.width = Math.round(W); canvas.height = Math.round(H);
  canvas.style.cssText = `position:absolute;inset:0;width:${W}px;height:${H}px`; caixa.appendChild(canvas);
  const SVGNS = "http://www.w3.org/2000/svg";
  const fios = doc.createElementNS(SVGNS, "svg"); fios.setAttribute("width", String(W)); fios.setAttribute("height", String(H)); fios.setAttribute("style", "position:absolute;inset:0;overflow:visible"); caixa.appendChild(fios);
  const { cor } = opcoes;
  // etiquetas no tamanho do palco (o fs do quadro encolhe demais num espaço grande e baixo)
  // etiquetas no tamanho do palco: o nome da peça ~3,6% e o que ela é ~7% do lado menor
  const U = Math.max(Math.min(W, H), W * 0.62);
  const etiquetas = opcoes.pecas.map((pc) => {
    const d = doc.createElement("div"); d.style.cssText = "position:absolute;white-space:nowrap;opacity:0";
    // estilo por cssText: o nome da fonte tem aspas, que quebravam o atributo style escrito em innerHTML
    const k = doc.createElement("div"), v = doc.createElement("div");
    k.style.cssText = `font:700 ${f3(U * 0.05)}px/1 ${opcoes.mono};letter-spacing:.16em;text-transform:uppercase;color:${cor}`;
    v.style.cssText = `font:700 ${f3(U * 0.11)}px/1.08 ${opcoes.sora};letter-spacing:-.01em;color:${opcoes.texto};margin-top:${f3(U * 0.014)}px;text-shadow:0 0 ${f3(U * 0.03)}px ${opcoes.claro ? "rgba(255,255,255,.95)" : "rgba(3,6,12,.95)"}, 0 0 ${f3(U * 0.012)}px ${opcoes.claro ? "#fff" : "#0D1B2A"}`;
    k.textContent = pc.nome; v.textContent = pc.valor; d.appendChild(k); d.appendChild(v);
    caixa.appendChild(d);
    const l = doc.createElementNS(SVGNS, "line"); l.setAttribute("stroke", cor); l.setAttribute("stroke-width", f3(Math.max(1.5, U * 0.003))); fios.appendChild(l);
    const p = doc.createElementNS(SVGNS, "circle"); p.setAttribute("r", f3(Math.max(3, U * 0.008))); p.setAttribute("fill", cor); fios.appendChild(p);
    return { pc, d, l, p };
  });
  let mundo: Mundo | null = null, semTres = false;
  // faixa de baixo do palco reservada à etiqueta (fração da altura)
  const FAIXA = 0.26;
  return (tl: number, dur: number, visivel: number): string => {
    const T = TRES;
    // sem WebGL (navegador sem 3D), fica só com as etiquetas em vez de derrubar o vídeo
    if (!mundo && !semTres && T && opcoes.objeto === "carro") { try { mundo = construirCarro(T, canvas, W, H, opcoes.claro); } catch { semTres = true; } }
    const primeira = opcoes.marcas.length ? opcoes.marcas[0] : 1.2;
    const abre = vai((tl - (primeira - 0.9)) / 0.8) * (1 - vai((tl - (dur - 1.1)) / 0.7));
    let atual = -1; opcoes.marcas.forEach((m, i) => { if (tl >= m - 0.1 && tl < dur - 1.1) atual = i; });
    canvas.style.opacity = f3(visivel);
    if (mundo && T) {
      const { cam } = mundo;
      // o carro ocupa os ~74% de cima do palco, inteiro (montado e aberto); a faixa de baixo é da etiqueta
      const ang = 0.62 + tl * 0.04, d = 11.2 * Math.max(1, 0.95 / (W / H));
      cam.position.set(Math.cos(ang) * d, 4.6 + abre * 1.6, Math.sin(ang) * d); cam.lookAt(0, 1.0 + abre * 1.0, 0); cam.aspect = W / H;
      cam.setViewOffset(W, H, 0, H * FAIXA / 2, W, H); cam.updateProjectionMatrix();
      mundo.casca[0].opacity = 1 - 0.82 * abre; mundo.casca[1].opacity = 0.9 * (1 - 0.8 * abre);
      const azul = new T.Color(cor);
      for (const [id, pc] of Object.entries(mundo.pecas)) {
        pc.g.position.copy(pc.sobe).multiplyScalar(abre);
        const i = opcoes.pecas.findIndex((x) => x.id === id);
        const aceso = i === atual ? sai((tl - (opcoes.marcas[i] - 0.1)) / 0.3) : 0;
        // a peça da vez acende na cor; as outras voltam ao brilho de sempre
        for (const mt of pc.mats) { mt.emissive.copy(aceso > 0 ? azul : mt.userData.cor0); mt.emissiveIntensity = aceso > 0 ? 0.25 + aceso * 0.75 : mt.userData.brilho; }
      }
      for (const w of mundo.rodas) w.position.z = w.userData.z * (1 + abre * 0.7);
      mundo.render.render(mundo.cena, cam);
    }
    let ass = `${f3(tl)}${f3(abre)}${atual}`;
    // onde cada peça está na tela; a etiqueta vai para a coluna do lado dela, sem encostar nas outras da mesma coluna
    const pontos = etiquetas.map(({ pc }, i) => {
      const g = mundo?.pecas[pc.id]?.g;
      let x = W * (0.25 + 0.5 * (i % 2)), y = H * (0.2 + 0.12 * i);
      if (g && T) { const c = new T.Box3().setFromObject(g).getCenter(new T.Vector3()).project(mundo!.cam); x = (c.x + 1) / 2 * W; y = (1 - c.y) / 2 * H; }
      return { x, y, dir: x > W / 2, i };
    });
    const folga = U * 0.04;
    pontos.forEach((pt) => {
      // a etiqueta da vez fica na faixa de baixo do palco, do lado da peça (nunca em cima do carro); o fio desce da
      // peça até ela
      const { d, l, p } = etiquetas[pt.i], larg = d.offsetWidth, alt = d.offsetHeight;
      const ly = H - folga * 0.5 - alt / 2;
      const lx = pt.dir ? Math.max(folga, W - folga - larg) : folga;
      const fx = Math.max(lx + U * 0.02, Math.min(lx + larg - U * 0.02, pt.x)), fy = ly - alt / 2 - U * 0.012;
      // só a etiqueta da peça da vez (como a Apple mostra um aparelho por partes): entra com a peça e sai na seguinte
      const ent = sai((tl - (opcoes.marcas[pt.i] - 0.1)) / 0.3), proxima = opcoes.marcas[pt.i + 1];
      const said = proxima !== undefined ? 1 - lim((tl - (proxima - 0.15)) / 0.2) : 1;
      const op = (abre > 0.6 ? 1 : 0) * Math.min(ent, said) * (1 - vai((tl - (dur - 1.2)) / 0.3)) * visivel;
      d.style.left = `${f3(lx)}px`; d.style.top = `${f3(ly - d.offsetHeight / 2)}px`; d.style.opacity = f3(op);
      l.setAttribute("x1", f3(pt.x)); l.setAttribute("y1", f3(pt.y)); l.setAttribute("x2", f3(fx)); l.setAttribute("y2", f3(fy)); l.style.opacity = f3(op);
      p.setAttribute("cx", f3(pt.x)); p.setAttribute("cy", f3(pt.y)); p.style.opacity = f3(op);
      ass += f3(op);
    });
    return ass;
  };
}
