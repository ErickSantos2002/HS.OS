import { useState, useEffect, useCallback } from "react";
import { corDaFoto } from "@/lib/cor-do-agente";
import { toCanonicalAgentId } from "@/lib/agent-id";
import { api, lerToken } from "@/lib/api";
import { enviarArquivo, removerArquivos, urlPublica } from "@/lib/storage";
import { reduzirFoto } from "@/lib/reduzir-foto";

/** O que `/agents` devolve e este hook usa. */
interface AgenteComAvatar {
  id: string;
  openclawId: string | null;
  avatarUrl: string | null;
}

// ⚠️ "Foto errada até dar F5" (PK-27, item 3.4; correções do DN.OS de 14 e
// 15/09). Eram três defeitos juntos:
// 1. O veto de URL quebrada era PERMANENTE: uma falha de rede banía a foto boa
//    pela sessão inteira e o agente aparecia com a foto de outro cadastro.
//    Agora o veto vence em 5 minutos.
// 2. Cada candidato era sondado com `new Image()` e `?t=agora` — uma rajada que
//    não aproveitava cache e, ao falhar por concorrência, vetava a URL boa.
//    Agora não se sonda: a URL vai para o <img>, e quem avisa a falha é o
//    `onError` (`handleBrokenAvatar`).
// 3. Cada componente guardava a própria cópia, então o mesmo agente aparecia
//    com fotos diferentes na lista e nas bolhas. Agora o cache tem inscritos:
//    mudou para um, muda para todos.
const avatarCache = new Map<string, string>();
const VETO_MS = 5 * 60_000;
const vetadas = new Map<string, number>();
const inscritos = new Set<() => void>();

function vetada(url: string, agora = Date.now()): boolean {
  const ate = vetadas.get(url);
  if (ate === undefined) return false;
  if (ate > agora) return true;
  vetadas.delete(url);
  return false;
}

function avisarInscritos() {
  inscritos.forEach((f) => f());
}

function guardarNoCache(canonical: string, url: string | null) {
  const antes = avatarCache.get(canonical) ?? null;
  if (url) avatarCache.set(canonical, url); else avatarCache.delete(canonical);
  if (antes !== url) avisarInscritos();
}

function useCacheDeAvatares(): number {
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    const f = () => setVersao((v) => v + 1);
    inscritos.add(f);
    return () => { inscritos.delete(f); };
  }, []);
  return versao;
}

function canonicalizeAgentId(agentId: string) {
  return toCanonicalAgentId(agentId).trim().toLowerCase();
}

function stripCacheBust(url: string) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete("t");
    return parsed.toString();
  } catch {
    return url.split("?t=")[0].split("&t=")[0];
  }
}

function addCandidate(candidates: string[], url: string | null | undefined) {
  const clean = url?.trim();
  if (!clean) return;
  const stable = stripCacheBust(clean);
  if (vetada(stable)) return;
  if (!candidates.some((existing) => stripCacheBust(existing) === stable)) {
    candidates.push(stable);
  }
}

function buildPublicAvatarUrl(path: string) {
  return urlPublica("agent-files", path);
}

/** O primeiro candidato sem veto — sem baixar nada (ver o aviso no topo). */
async function firstLoadableAvatar(candidates: string[]): Promise<string | null> {
  return candidates.find((c) => !vetada(stripCacheBust(c))) ?? null;
}

/**
 * Nomes dos arquivos em `agent-files/avatars/`, perguntados uma vez.
 *
 * ⚠️ **Isto substitui uma sondagem por 404.** Antes, descobrir a foto de um
 * agente era tentar carregar `avatars/<id>.png`, `.jpg`, `.jpeg` e `.webp` até
 * uma dar certo. Com 13 ids e duas passadas, davam **72 requisições 404 em
 * toda carga de página** — medido no navegador em 10/08/2026. O custo real não
 * é a rede: é que o console fica com 72 erros falsos, e é exatamente ali que a
 * gente procura o erro de verdade quando algo quebra.
 *
 * Uma listagem responde a mesma pergunta com uma requisição e nenhum erro.
 */
let arquivosDeAvatar: Promise<Set<string>> | null = null;

function listarAvatares(): Promise<Set<string>> {
  arquivosDeAvatar ??= api<{ arquivos: string[] }>("/storage/listar/agent-files/avatars")
    .then((r) => new Set(r.arquivos ?? []))
    // Falha aqui não pode derrubar o carregamento: sem a lista, ninguém tem
    // foto descoberta por nome — o `avatarUrl` do banco continua valendo.
    .catch(() => new Set<string>());
  return arquivosDeAvatar;
}

/** Esquece a listagem, para um upload novo aparecer sem recarregar a página. */
export function invalidarListaDeAvatares() {
  arquivosDeAvatar = null;
}

async function discoverAvatarUrl(agentId: string): Promise<string | null> {
  // Só arquivos nomeados em `avatars/<id>.<ext>`. NÃO varre a pasta de
  // trabalho do agente (`<agentId>/...`) — lá há upload arbitrário do usuário
  // (captura de tela, documento) e algum viraria avatar.
  const existentes = await listarAvatares();
  const candidates: string[] = [];
  for (const ext of ["png", "jpg", "jpeg", "webp"]) {
    if (existentes.has(`${agentId}.${ext}`)) {
      candidates.push(buildPublicAvatarUrl(`avatars/${agentId}.${ext}`));
    }
  }
  if (candidates.length === 0) return null;
  return firstLoadableAvatar(candidates);
}

async function resolveAvatarUrl(agentId: string, savedUrl: string | null | undefined) {
  const candidates: string[] = [];
  if (savedUrl) {
    addCandidate(candidates, savedUrl);
  }
  const saved = await firstLoadableAvatar(candidates);
  return saved ?? discoverAvatarUrl(agentId);
}

/** Sync accessor — returns cached value or null */
export function getAgentAvatar(agentId: string): string | null {
  const canonical = canonicalizeAgentId(agentId);
  return avatarCache.get(canonical) ?? null;
}

export function markAgentAvatarBroken(agentId: string, url: string | null | undefined) {
  const canonical = canonicalizeAgentId(agentId);
  if (url) vetadas.set(stripCacheBust(url), Date.now() + VETO_MS);
  if (avatarCache.get(canonical) === url) guardarNoCache(canonical, null);
}

/** Fetch all avatar URLs from DB into cache (call once on app load) */
let allAvatarsLoaded = false;
let allAvatarsPromise: Promise<Record<string, string>> | null = null;

export async function loadAllAvatars(): Promise<Record<string, string>> {
  // Only fetch lightweight avatar_url column — never avatar_data
  // Antes eram duas consultas — `agent_avatars` e `agent_profiles`. O
  // `/agents` já junta as duas fontes no servidor e devolve `avatarUrl`, então
  // basta uma. A tabela `agent_avatars` deixou de ser lida daqui.
  const { agents } = await api<{ agents: AgenteComAvatar[] }>("/agents?incluir_inativos=true");

  const candidatesByAgent = new Map<string, string[]>();
  const ensureCandidates = (agentId: string) => {
    const canonical = canonicalizeAgentId(agentId);
    if (!canonical) return null;
    const existing = candidatesByAgent.get(canonical) ?? [];
    candidatesByAgent.set(canonical, existing);
    return existing;
  };

  for (const row of agents) {
    const candidates = ensureCandidates(row.id);
    if (candidates) addCandidate(candidates, row.avatarUrl);
    // O agente pode ser referido pelo id do gateway; o alias aponta para a
    // mesma foto.
    if (row.openclawId && row.openclawId !== row.id) {
      const alias = ensureCandidates(row.openclawId);
      if (alias) addCandidate(alias, row.avatarUrl);
    }
  }

  const map: Record<string, string> = {};
  await Promise.all(
    Array.from(candidatesByAgent.entries()).map(async ([canonical, candidates]) => {
      const namedFallback = await discoverAvatarUrl(canonical);
      if (namedFallback) addCandidate(candidates, namedFallback);
      const url = await firstLoadableAvatar(candidates);
      if (url) {
        guardarNoCache(canonical, url);
        map[canonical] = url;
      } else {
        guardarNoCache(canonical, null);
      }
    }),
  );

  // Pode haver arquivo nomeado para agente que ainda não tem linha de avatar
  // no banco. Os ids saem da própria listagem — antes havia oito nomes fixos
  // da instância original da dn.ia ("lia", "kira", "milo", "radar",
  // "rodrigo", "cs", "rock", "sigma") que não existem aqui e só geravam 404.
  const nomesEmDisco = await listarAvatares();
  const knownIds = new Set<string>([
    ...Array.from(candidatesByAgent.keys()),
    ...Array.from(nomesEmDisco, (n) => canonicalizeAgentId(n.replace(/\.[^.]+$/, ""))),
  ]);
  await Promise.all(
    Array.from(knownIds).map(async (canonical) => {
      if (map[canonical]) return;
      const discovered = await discoverAvatarUrl(canonical);
      if (discovered) {
        guardarNoCache(canonical, discovered);
        map[canonical] = discovered;
      }
    }),
  );

  // Rodrigo IA is still referenced both ways in a few legacy places.
  if (map.rodrigo && !map["rodrigo-ia"]) {
    avatarCache.set("rodrigo-ia", map.rodrigo);
    map["rodrigo-ia"] = map.rodrigo;
  }
  if (map["rodrigo-ia"] && !map.rodrigo) {
    avatarCache.set("rodrigo", map["rodrigo-ia"]);
    map.rodrigo = map["rodrigo-ia"];
  }

  allAvatarsLoaded = true;
  return map;
}

async function loadAvatarForAgent(canonical: string): Promise<string | null> {
  const candidates: string[] = [];
  try {
    const { agents } = await api<{ agents: AgenteComAvatar[] }>("/agents?incluir_inativos=true");
    for (const row of agents) {
      if (canonicalizeAgentId(row.id) === canonical
          || (row.openclawId && canonicalizeAgentId(row.openclawId) === canonical)) {
        addCandidate(candidates, row.avatarUrl);
      }
    }
  } catch (e) {
    console.warn("[avatar] Não foi possível consultar os agentes:", e);
  }

  const saved = await firstLoadableAvatar(candidates);
  if (saved) return saved;

  if (canonical === "rodrigo-ia") {
    return loadAvatarForAgent("rodrigo");
  }

  return discoverAvatarUrl(canonical);
}

export async function refreshAgentAvatar(agentId: string): Promise<string | null> {
  const canonical = canonicalizeAgentId(agentId);
  const url = await loadAvatarForAgent(canonical);
  guardarNoCache(canonical, url);
  return url;
}

export function useResolvedAgentAvatar(agentId?: string | null) {
  const canonical = agentId ? canonicalizeAgentId(agentId) : "";
  const [avatar, setAvatar] = useState<string | null>(() => (canonical ? avatarCache.get(canonical) ?? null : null));
  const versao = useCacheDeAvatares();
  useEffect(() => {
    if (canonical) setAvatar(avatarCache.get(canonical) ?? null);
  }, [versao, canonical]);

  useEffect(() => {
    if (!canonical) {
      setAvatar(null);
      return;
    }
    setAvatar(avatarCache.get(canonical) ?? null);
    let cancelled = false;
    loadAllAvatarsSingleton().then(() => {
      if (!cancelled) setAvatar(avatarCache.get(canonical) ?? null);
    });
    return () => { cancelled = true; };
  }, [canonical]);

  const handleBrokenAvatar = useCallback(() => {
    if (!canonical) return;
    const current = avatarCache.get(canonical) ?? avatar;
    markAgentAvatarBroken(canonical, current);
    setAvatar(null);
    refreshAgentAvatar(canonical).then((next) => setAvatar(next));
  }, [avatar, canonical]);

  return { avatar, handleBrokenAvatar };
}

function loadAllAvatarsSingleton(): Promise<Record<string, string>> {
  // Sem sessão não há o que carregar: `/agents` responde 401. A checagem
  // existe porque este módulo é importado pela tela de login, e sem ela a
  // primeira coisa que a pessoa vê no console — antes de digitar a senha — são
  // três 401 e um erro de "usuário não existe". Parece falha e não é.
  if (!lerToken()) return Promise.resolve({});
  if (!allAvatarsPromise) {
    allAvatarsPromise = loadAllAvatars().finally(() => { allAvatarsPromise = null; });
  }
  return allAvatarsPromise;
}

// Adianta as URLs assim que o módulo carrega — é leve, só URLs, e evita que a
// primeira tela abra com avatares em branco. Quando não há sessão, a linha
// acima transforma isto num no-op e quem entrar dispara o carregamento.
loadAllAvatarsSingleton();

/** Upload base64 data URL to Storage and return the public URL */
async function uploadAvatarToStorage(agentId: string, dataUrl: string): Promise<string> {
  // Convert data URL to blob
  const res = await fetch(dataUrl);
  const blob = await reduzirFoto(await res.blob());
  const ext = blob.type.includes("png") ? "png" : "jpg";
  const path = `avatars/${agentId}.${ext}`;

  // Upload (upsert)
  await enviarArquivo("agent-files", path, blob, `avatar.${ext}`);
  // O caminho é sempre o mesmo, então sem o `?t=` o navegador mostraria a foto
  // anterior até o cache expirar.
  return `${urlPublica("agent-files", path)}?t=${Date.now()}`;
}

export function useAgentAvatar(agentId: string) {
  const canonical = canonicalizeAgentId(agentId);
  const [avatar, setAvatarState] = useState<string | null>(() => avatarCache.get(canonical) ?? null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const url = await loadAvatarForAgent(canonical);
      if (cancelled) return;
      guardarNoCache(canonical, url);
      setAvatarState(url);
    })();
    return () => { cancelled = true; };
  }, [canonical]);

  const setAvatar = useCallback(async (dataUrl: string | null) => {
    if (dataUrl) {
      // Upload to storage, then save URL in DB
      const publicUrl = await uploadAvatarToStorage(canonical, dataUrl);
      const cor = await corDaFoto(await (await fetch(dataUrl)).blob());
      guardarNoCache(canonical, publicUrl);
      setAvatarState(publicUrl);
      // A URL passa a viver em `agent_profiles.avatar_url`, que é o que o
      // `/agents` devolve. A tabela `agent_avatars` sai do caminho.
      await api(`/agents/${encodeURIComponent(canonical)}`, {
        method: "PATCH",
        body: cor ? { avatar_url: publicUrl, color: cor } : { avatar_url: publicUrl },
      });
    } else {
      guardarNoCache(canonical, null);
      setAvatarState(null);
      await api(`/agents/${encodeURIComponent(canonical)}`, {
        method: "PATCH",
        body: { avatar_url: null },
      });
      // As duas extensões: a tela não sabe qual foi gravada, e apagar o que não
      // existe não é erro.
      await removerArquivos("agent-files", [
        `avatars/${canonical}.png`,
        `avatars/${canonical}.jpg`,
      ]);
    }
  }, [canonical]);

  const pickAvatar = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => setAvatar(reader.result as string);
      reader.readAsDataURL(file);
    };
    input.click();
  }, [setAvatar]);

  return { avatar, setAvatar, pickAvatar };
}

/** Hook to bulk-load all avatars (for list pages) */
export function useAllAvatars() {
  const [avatars, setAvatars] = useState<Record<string, string>>(() => {
    if (allAvatarsLoaded) return Object.fromEntries(avatarCache.entries());
    return {};
  });

  useEffect(() => {
    let cancelled = false;
    loadAllAvatarsSingleton().then((map) => {
      if (!cancelled) setAvatars(map);
    });
    return () => { cancelled = true; };
  }, []);

  // Foto trocada em qualquer lugar (upload, onError) chega aqui também.
  const versao = useCacheDeAvatares();
  useEffect(() => {
    if (versao > 0) setAvatars(Object.fromEntries(avatarCache.entries()));
  }, [versao]);

  return avatars;
}
