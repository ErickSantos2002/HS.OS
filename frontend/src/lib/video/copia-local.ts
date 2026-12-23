/* Cópia local da prévia (11/10): o vídeo leve de cada mídia fica guardado no computador, e a prévia do editor toca
   dele. Medido no editor: salto da agulha de 1.952 ms (média, até 4,3 s) pelo servidor para 23 ms com o arquivo local.
   O servidor continua com tudo (vídeo, projeto, histórico, final); a cópia é só para a prévia e se refaz sozinha.

   Dois lugares (passo 2, 11/10):
   - navegador (padrão): Cache Storage — funciona em todos (Chrome, Edge, Safari, Firefox), sem a pessoa ver onde;
   - uma pasta escolhida pela pessoa (Chrome e Edge: File System Access). A permissão da pasta fica guardada; quando o
     navegador pede de novo, o editor mostra "Liberar a pasta" (só funciona com um clique).
   Chave = projeto + tipo da cópia + arquivo; versão = x-dnos-versao do servidor. Versão nova baixa de novo e apaga a
   velha. Enquanto a cópia leve não existe, o servidor redireciona para o original (/midias/): isso nunca é guardado. */

const CAIXA = "dn-estudio-copias-v1";
const BASE = "https://copias.dn-estudio.local/";
const USO = "dn-estudio-copias-uso"; // localStorage: chave → última vez usada (para limpar o que ficou parado)
const PRAZO_SEM_USO = 30 * 86_400_000;

export interface CopiaLocal { url: string; tamanho: number }
/** Endereço da pasta do app (0.8.16): toca no <video>, mas sem CORS (o WebKit recusa nesse esquema vindo de https). */
export const ehEnderecoDoApp = (url: string | undefined) => !!url && (url.startsWith("dnoscopia:") || url.startsWith("http://dnoscopia.localhost/"));
export const corsPara = (url: string | undefined): "anonymous" | undefined => (ehEnderecoDoApp(url) ? undefined : "anonymous");

/** "…/a/<ass>/<projeto>/proxy-recorte/<arquivo>" → "projeto/proxy-recorte/arquivo" (o link assinado muda; a chave não). */
export function chaveDaCopia(urlDoServidor: string): string | null {
  const m = /\/a\/[^/]+\/([^/]+)\/(proxy|proxy-recorte)\/([^/?#]+)/.exec(urlDoServidor);
  return m ? `${m[1]}/${m[2]}/${decodeURIComponent(m[3])}` : null;
}

/** Nome do arquivo na pasta: legível no Finder e com a versão (projeto--tipo--arquivo--versao.mp4). */
export function nomeNaPasta(chave: string, versao: string): string {
  const limpo = (t: string) => t.replace(/[^\w.-]+/g, "_").slice(0, 80);
  const [projeto, tipo, ...resto] = chave.split("/");
  return `${limpo(projeto)}--${tipo === "proxy-recorte" ? "sem-fundo" : "leve"}--${limpo(resto.join("/"))}--${limpo(versao)}.mp4`;
}
const prefixoNaPasta = (chave: string) => nomeNaPasta(chave, "").replace(/--\.mp4$/, "--");

// ---------- onde guardar
interface Lugar {
  ler(chave: string, versao: string | null): Promise<Blob | null>;
  gravar(chave: string, versao: string, b: Blob): Promise<void>;
  listar(): Promise<{ nome: string; bytes: number; chave: string }[]>;
  apagar(nome: string): Promise<void>;
  /** app 0.8.16: endereço que toca direto do arquivo na pasta (sem ler o vídeo inteiro antes) */
  endereco?(chave: string, versao: string | null): Promise<CopiaLocal | null>;
}

const disponivel = () => typeof caches !== "undefined" && typeof fetch !== "undefined";
const pedido = (chave: string, versao: string) => new Request(`${BASE}${encodeURIComponent(chave)}?v=${encodeURIComponent(versao)}`);
const chaveDoPedido = (url: string) => decodeURIComponent(url.slice(BASE.length).split("?")[0]);

const navegador: Lugar = {
  async ler(chave, versao) {
    const caixa = await caches.open(CAIXA);
    const ks = (await caixa.keys()).filter((k) => chaveDoPedido(k.url) === chave);
    const k = versao ? ks.find((x) => x.url.endsWith(`?v=${encodeURIComponent(versao)}`)) : ks[0];
    const r = k ? await caixa.match(k) : undefined;
    return r ? r.blob() : null;
  },
  async gravar(chave, versao, b) {
    const caixa = await caches.open(CAIXA);
    await caixa.put(pedido(chave, versao), new Response(b, { headers: { "content-type": b.type || "video/mp4", "content-length": String(b.size) } }));
    for (const k of await caixa.keys()) if (chaveDoPedido(k.url) === chave && !k.url.endsWith(`?v=${encodeURIComponent(versao)}`)) await caixa.delete(k);
  },
  async listar() {
    const caixa = await caches.open(CAIXA);
    const out = [];
    for (const k of await caixa.keys()) out.push({ nome: k.url, chave: chaveDoPedido(k.url), bytes: Number((await caixa.match(k))?.headers.get("content-length")) || 0 });
    return out;
  },
  async apagar(nome) { await (await caches.open(CAIXA)).delete(nome); },
};

// pasta escolhida: o "handle" fica no IndexedDB (é o único lugar que guarda a permissão)
type Pasta = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  values?: () => AsyncIterable<FileSystemHandle>;
};
function banco(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => { const r = indexedDB.open("dn-estudio", 1); r.onupgradeneeded = () => r.result.createObjectStore("config"); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
}
async function config<T>(chave: string, valor?: T | null): Promise<T | undefined> {
  const db = await banco();
  return new Promise((ok, falha) => {
    const t = db.transaction("config", valor === undefined ? "readonly" : "readwrite"), s = t.objectStore("config");
    const r = valor === undefined ? s.get(chave) : valor === null ? s.delete(chave) : s.put(valor, chave);
    r.onsuccess = () => ok(valor === undefined ? (r.result as T) : undefined); r.onerror = () => falha(r.error);
  });
}

function lugarNaPasta(p: Pasta): Lugar {
  const arquivos = async () => { const out: FileSystemFileHandle[] = []; if (p.values) for await (const h of p.values()) if (h.kind === "file" && h.name.endsWith(".mp4")) out.push(h as FileSystemFileHandle); return out; };
  return {
    async ler(chave, versao) {
      const nome = versao ? nomeNaPasta(chave, versao) : (await arquivos()).find((h) => h.name.startsWith(prefixoNaPasta(chave)))?.name;
      if (!nome) return null;
      try { return await (await p.getFileHandle(nome)).getFile(); } catch { return null; }
    },
    async gravar(chave, versao, b) {
      const nome = nomeNaPasta(chave, versao);
      const w = await (await p.getFileHandle(`${nome}.parcial`, { create: true })).createWritable();
      await w.write(b); await w.close();
      // grava com outro nome e só depois troca: arquivo pela metade nunca vira cópia
      const h = await p.getFileHandle(`${nome}.parcial`) as FileSystemFileHandle & { move?: (n: string) => Promise<void> };
      if (h.move) await h.move(nome);
      else { const w2 = await (await p.getFileHandle(nome, { create: true })).createWritable(); await w2.write(await h.getFile()); await w2.close(); await p.removeEntry(`${nome}.parcial`); }
      for (const a of await arquivos()) if (a.name !== nome && a.name.startsWith(prefixoNaPasta(chave))) await p.removeEntry(a.name).catch(() => {});
    },
    async listar() { return Promise.all((await arquivos()).map(async (h) => ({ nome: h.name, chave: h.name, bytes: (await h.getFile()).size }))); },
    async apagar(nome) { await p.removeEntry(nome).catch(() => {}); },
  };
}

// app do dn.os (casca 0.8.14+): o WKWebView não tem o seletor de pasta da web; a casca abre o nativo e guarda/lê os
// arquivos por comandos (copias_*). Casca antiga não tem a marca copiasEstudio: segue guardando no navegador.
type Invocar = (cmd: string, args?: unknown, opcoes?: { headers?: Record<string, string> }) => Promise<unknown>;
// 0.8.15: a página publicada fala com a casca por IPC de texto — bytes crus chegavam como JSON ("corpo_nao_binario").
// Com a marca copiasPartes, grava e lê em pedaços base64.
const temPartes = () => !!(typeof window !== "undefined" && (window as unknown as { __DNOS_DESKTOP__?: { copiasPartes?: boolean } }).__DNOS_DESKTOP__?.copiasPartes);
const PEDACO = 4 * 1024 * 1024;
const paraBase64 = (b: Blob) => new Promise<string>((ok, falha) => {
  const r = new FileReader(); r.onload = () => ok(String(r.result).slice(String(r.result).indexOf(",") + 1)); r.onerror = () => falha(r.error); r.readAsDataURL(b);
});
const temEndereco = () => !!(typeof window !== "undefined" && (window as unknown as { __DNOS_DESKTOP__?: { copiasEndereco?: boolean } }).__DNOS_DESKTOP__?.copiasEndereco);
let baseDoApp: Promise<string | null> | null = null;
// o endereço próprio da casca toca mesmo nesta página? (testa uma vez por abertura com um <video> de verdade; se não
// tocar em 5 s, fica no caminho antigo, que lê o arquivo em pedaços)
let enderecoToca: Promise<boolean> | null = null;
const tocaPeloEndereco = (url: string) => (enderecoToca ??= new Promise<boolean>((ok) => {
  const v = document.createElement("video");
  const fim = (r: boolean) => { clearTimeout(id); v.removeAttribute("src"); v.load(); ok(r); };
  const id = setTimeout(() => fim(false), 5000);
  v.muted = true; v.preload = "metadata"; // sem crossOrigin: o WebKit recusa CORS nesse endereço vindo de página https
  v.onloadedmetadata = () => fim(v.duration > 0); v.onerror = () => fim(false);
  v.src = url;
}));
const deBase64 = async (s: string) => (await fetch(`data:application/octet-stream;base64,${s}`)).arrayBuffer();
const invocar = (): Invocar | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { __DNOS_DESKTOP__?: { copiasEstudio?: boolean }; __TAURI__?: { core?: { invoke?: Invocar } } };
  return w.__DNOS_DESKTOP__?.copiasEstudio && w.__TAURI__?.core?.invoke ? w.__TAURI__.core.invoke : null;
};
interface EstadoNoApp { pasta?: string | null; existe: boolean; arquivos: number; bytes: number }
const estadoNoApp = async () => (await invocar()!("copias_estado")) as EstadoNoApp;
const nomeDaPasta = (caminho: string) => caminho.split(/[\\/]/).filter(Boolean).pop() ?? caminho;

function lugarNoApp(inv: Invocar): Lugar {
  const listar = async () => ((await inv("copias_listar")) as { nome: string; bytes: number }[]).map((x) => ({ ...x, chave: x.nome }));
  return {
    async ler(chave, versao) {
      const nome = versao ? nomeNaPasta(chave, versao) : (await listar()).find((x) => x.nome.startsWith(prefixoNaPasta(chave)))?.nome;
      if (!nome) return null;
      try {
        if (!temPartes()) return new Blob([(await inv("copias_ler", { nome })) as ArrayBuffer], { type: "video/mp4" });
        const partes: ArrayBuffer[] = [];
        for (let inicio = 0, total = Infinity; inicio < total;) {
          const r = (await inv("copias_ler_parte", { nome, inicio, tamanho: 8 * 1024 * 1024 })) as { dados: string; total: number };
          total = r.total; const ab = await deBase64(r.dados); if (!ab.byteLength) break;
          partes.push(ab); inicio += ab.byteLength;
        }
        return new Blob(partes, { type: "video/mp4" });
      } catch { return null; }
    },
    async gravar(chave, versao, b) {
      const nome = nomeNaPasta(chave, versao), prefixo = prefixoNaPasta(chave);
      if (!temPartes()) { await inv("copias_gravar", new Uint8Array(await b.arrayBuffer()), { headers: { "x-nome": nome, "x-prefixo": prefixo } }); return; }
      for (let i = 0; i < b.size || i === 0; i += PEDACO) await inv("copias_gravar_parte", { nome, dados: await paraBase64(b.slice(i, i + PEDACO)), inicio: i === 0 });
      await inv("copias_gravar_fim", { nome, prefixo });
    },
    listar,
    async apagar(nome) { await inv("copias_apagar", { nome }); },
    endereco: temEndereco() ? async (chave, versao) => {
      // a cópia sem fundo é lida pixel a pixel pelo player (molde): segue pelo caminho que permite ler a imagem
      if (chave.split("/")[1] === "proxy-recorte") return null;
      const lista = await listar();
      const item = versao ? lista.find((x) => x.nome === nomeNaPasta(chave, versao)) : lista.find((x) => x.nome.startsWith(prefixoNaPasta(chave)));
      if (!item) return null;
      const base = await (baseDoApp ??= (inv("copias_endereco") as Promise<string>).catch(() => null));
      if (!base) return null;
      const url = `${base}${encodeURIComponent(item.nome)}`;
      return (await tocaPeloEndereco(url)) ? { url, tamanho: item.bytes } : null;
    } : undefined,
  };
}

/** Dá para escolher a pasta aqui? (app do dn.os novo, Chrome e Edge sim; Safari e Firefox não.) */
export const podeEscolherPasta = () => !!invocar() || (typeof window !== "undefined" && "showDirectoryPicker" in window);

export type EstadoDoLugar = { tipo: "navegador" } | { tipo: "pasta"; nome: string; liberada: boolean };

let lugarAtual: Promise<Lugar> | null = null;
async function lugar(): Promise<Lugar> {
  if (!lugarAtual) lugarAtual = (async () => {
    const inv = invocar();
    if (inv) { try { if ((await estadoNoApp()).existe) return lugarNoApp(inv); } catch { /* segue no navegador */ } return navegador; }
    try {
      const p = await config<Pasta>("pasta");
      if (p && (await p.queryPermission?.({ mode: "readwrite" })) === "granted") return lugarNaPasta(p);
    } catch { /* sem IndexedDB ou pasta que sumiu: navegador */ }
    return navegador;
  })();
  return lugarAtual;
}

export async function estadoDoLugar(): Promise<EstadoDoLugar> {
  if (invocar()) {
    try { const e = await estadoNoApp(); if (e.pasta) return { tipo: "pasta", nome: nomeDaPasta(e.pasta), liberada: e.existe }; } catch { /* segue */ }
    return { tipo: "navegador" };
  }
  try {
    const p = await config<Pasta>("pasta");
    if (p) return { tipo: "pasta", nome: p.name, liberada: (await p.queryPermission?.({ mode: "readwrite" })) === "granted" };
  } catch { /* segue */ }
  return { tipo: "navegador" };
}

/** Abre o seletor de pasta (precisa vir de um clique) e passa a guardar lá; as cópias do navegador são levadas junto. */
export async function escolherPasta(): Promise<EstadoDoLugar> {
  const inv = invocar();
  if (inv) {
    const r = (await inv("copias_escolher_pasta")) as { pasta?: string | null };
    if (!r.pasta) return { tipo: "navegador" };
    lugarAtual = Promise.resolve(lugarNoApp(inv));
    void moverDoNavegador(lugarNoApp(inv));
    return { tipo: "pasta", nome: nomeDaPasta(r.pasta), liberada: true };
  }
  const p = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<Pasta> }).showDirectoryPicker({ id: "dn-estudio-copias", mode: "readwrite", startIn: "documents" });
  await config("pasta", p);
  lugarAtual = Promise.resolve(lugarNaPasta(p));
  void moverDoNavegador(lugarNaPasta(p));
  return { tipo: "pasta", nome: p.name, liberada: true };
}

/** O navegador pede a permissão da pasta de novo depois de reabrir: precisa de um clique ("Liberar a pasta"). */
export async function liberarPasta(): Promise<boolean> {
  const inv = invocar();
  if (inv) { lugarAtual = null; return (await estadoNoApp()).existe; } // no app não há permissão: é a pasta (ou o HD) de volta
  const p = await config<Pasta>("pasta");
  if (!p) return false;
  const ok = (await p.requestPermission?.({ mode: "readwrite" })) === "granted";
  if (ok) lugarAtual = Promise.resolve(lugarNaPasta(p));
  return ok;
}

/** Volta a guardar no navegador (os arquivos da pasta ficam lá; a pessoa apaga se quiser). */
export async function voltarParaONavegador(): Promise<void> {
  const inv = invocar();
  if (inv) await inv("copias_voltar"); else await config("pasta", null);
  lugarAtual = Promise.resolve(navegador);
}

async function moverDoNavegador(destino: Lugar) {
  try {
    const caixa = await caches.open(CAIXA);
    for (const k of await caixa.keys()) {
      const r = await caixa.match(k); if (!r) continue;
      const versao = decodeURIComponent(k.url.split("?v=")[1] ?? "");
      await destino.gravar(chaveDoPedido(k.url), versao, await r.blob());
      await caixa.delete(k);
    }
  } catch (e) { anotarErro("levar para a pasta", e); } // o que não deu para mover fica no navegador e continua valendo
}

function marcarUso(chave: string) {
  try { const m = JSON.parse(localStorage.getItem(USO) || "{}"); m[chave] = Date.now(); localStorage.setItem(USO, JSON.stringify(m)); } catch { /* sem localStorage: segue */ }
}

/** A versão que o servidor tem agora, ou null se ele ainda está entregando o original (cópia leve em preparo). */
async function versaoNoServidor(url: string): Promise<{ versao: string; tamanho: number } | null> {
  const r = await fetch(url, { method: "HEAD", cache: "no-store" });
  if (!r.ok || /\/midias\//.test(new URL(r.url).pathname)) return null;
  const versao = r.headers.get("x-dnos-versao");
  return versao ? { versao, tamanho: Number(r.headers.get("content-length")) || 0 } : null;
}

const baixando = new Map<string, Promise<CopiaLocal | null>>();

// o último erro ao gravar/levar cópias (11/10: na pasta do app nada aparecia e o erro ficava mudo); o painel mostra
let ultimoErro: string | null = null;
const anotarErro = (onde: string, e: unknown) => { ultimoErro = `${onde}: ${String((e as Error)?.message ?? e).slice(0, 160)}`; };
export const erroDasCopias = () => ultimoErro;

/** A cópia local desta mídia, se já está guardada e na versão do servidor. Sem ela, começa a baixar em segundo plano
    e devolve `pronta` (quem chama usa o endereço do servidor enquanto isso). */
/** `baixar: false` (abertura): só diz se já está guardada, sem começar a baixar. */
export async function copiaLocal(urlDoServidor: string, { baixar = true }: { baixar?: boolean } = {}): Promise<{ agora: CopiaLocal | null; pronta?: Promise<CopiaLocal | null> }> {
  const chave = chaveDaCopia(urlDoServidor);
  if (!chave || !disponivel()) return { agora: null };
  let atual: { versao: string; tamanho: number } | null = null;
  try { atual = await versaoNoServidor(urlDoServidor); } catch { /* sem rede: vale a que estiver guardada */ }
  const onde = await lugar();
  if (onde.endereco) {
    const direto = await onde.endereco(chave, atual?.versao ?? null).catch(() => null);
    if (direto) { marcarUso(chave); return { agora: direto }; }
  }
  let guardada = await onde.ler(chave, atual?.versao ?? null).catch(() => null);
  if (!guardada && onde !== navegador) {
    // estava no navegador, mas a pessoa escolheu uma pasta: usa e leva para a pasta (antes ficava só no navegador)
    guardada = await navegador.ler(chave, atual?.versao ?? null).catch(() => null);
    const versaoDela = atual?.versao;
    if (guardada && versaoDela) {
      const b = guardada;
      void onde.gravar(chave, versaoDela, b).then(() => navegador.listar())
        .then((l) => Promise.all(l.filter((x) => x.chave === chave).map((x) => navegador.apagar(x.nome))))
        .then(() => { ultimoErro = null; }).catch((e) => anotarErro("levar para a pasta", e));
    }
  }
  if (guardada) { marcarUso(chave); return { agora: { url: URL.createObjectURL(guardada), tamanho: guardada.size } }; }
  if (!atual || !baixar) return { agora: null }; // cópia leve ainda em preparo (ou sem rede e nada guardado)
  const versao = atual.versao;
  if (!baixando.has(chave)) {
    baixando.set(chave, (async () => {
      try {
        const r = await fetch(urlDoServidor, { cache: "no-store" });
        if (!r.ok || /\/midias\//.test(new URL(r.url).pathname)) return null;
        const b = await r.blob();
        try { await navigator.storage?.persist?.(); } catch { /* o navegador decide */ }
        try { await (await lugar()).gravar(chave, versao, b); ultimoErro = null; }
        catch (e) { anotarErro("gravar na pasta", e); await navegador.gravar(chave, versao, b).catch(() => {}); } // sem a pasta, guarda no navegador
        marcarUso(chave);
        return { url: URL.createObjectURL(b), tamanho: b.size };
      } catch (e) { anotarErro("baixar a cópia", e); return null; } finally { baixando.delete(chave); }
    })());
  }
  return { agora: null, pronta: baixando.get(chave) };
}

/** Grava na pasta de agora as cópias destes endereços (os vídeos abertos), sem esperar reabrir. */
export async function guardarAgora(urls: string[]): Promise<void> {
  for (const u of urls) { try { const r = await copiaLocal(u); if (r.pronta) await r.pronta; } catch (e) { anotarErro("guardar", e); } }
}

/** Quanto as cópias ocupam e quantas são, no lugar de agora. */
export async function espacoDasCopias(): Promise<{ arquivos: number; bytes: number }> {
  if (!disponivel()) return { arquivos: 0, bytes: 0 };
  try { const l = await (await lugar()).listar(); return { arquivos: l.length, bytes: l.reduce((s, x) => s + x.bytes, 0) }; }
  catch { return { arquivos: 0, bytes: 0 }; }
}

/** Apaga as cópias paradas há mais de 30 dias (ou todas). Nada se perde: o servidor tem o vídeo e ela volta a baixar. */
export async function limparCopias(todas = false): Promise<number> {
  if (!disponivel()) return 0;
  let uso: Record<string, number> = {};
  try { uso = JSON.parse(localStorage.getItem(USO) || "{}"); } catch { /* vazio */ }
  let n = 0;
  for (const onde of new Set([await lugar(), navegador])) {
    for (const x of await onde.listar().catch(() => [])) {
      // na pasta o nome é o do arquivo: a última vez usada vem da chave cujo prefixo bate com ele
      const usado = uso[x.chave] ?? Math.max(0, ...Object.entries(uso).filter(([k]) => x.nome.startsWith(prefixoNaPasta(k))).map(([, t]) => t));
      if (todas || Date.now() - usado > PRAZO_SEM_USO) { await onde.apagar(x.nome); n++; }
    }
  }
  if (todas) try { localStorage.removeItem(USO); } catch { /* segue */ }
  return n;
}
