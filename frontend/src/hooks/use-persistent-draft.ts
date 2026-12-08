import { api } from "@/lib/api";
import { assinar } from "@/lib/realtime";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuthContext } from "@/contexts/auth-context";

const draftCache = new Map<string, string>();

function getCacheKey(userId: string, draftKey: string) {
  return `${userId}:${draftKey}`;
}

function getStorageKey(userId: string, draftKey: string) {
  return `draft:${userId}:${draftKey}`;
}

function readLocalDraft(userId: string, draftKey: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(getStorageKey(userId, draftKey)) ?? "";
  } catch {
    return "";
  }
}

function writeLocalDraft(userId: string, draftKey: string, content: string) {
  if (typeof window === "undefined") return;
  try {
    const key = getStorageKey(userId, draftKey);
    if (content) window.localStorage.setItem(key, content);
    else window.localStorage.removeItem(key);
  } catch {
    /* ignore quota errors */
  }
}

/* Rascunho que volta ao campo depois de enviar — PK-27, portado do DN.OS
 * (correções de 11/09 e 04/11). Duas corridas:
 * (a) Enter logo depois da gravação automática soltava "gravar" e "apagar"
 *     juntos; se "gravar" chegasse por último, o texto enviado ficava no
 *     servidor e voltava. Fila: uma gravação por vez, por rascunho.
 * (b) A tela remontava (ou o eco do tempo real chegava) antes de o servidor
 *     apagar. Janela de 15 s em que texto vindo do servidor é o já enviado.
 * E uma terceira, só nossa: de 07/08 a 08/12/2026 a carga e a escuta do tempo
 * real estavam DUPLICADAS neste hook (a edição do Realtime colou o bloco duas
 * vezes) — duas cargas e dois ecos por evento, correndo entre si. */
const limpoRecentemente = new Map<string, number>();
const JANELA_DE_LIMPEZA_MS = 15_000;
const filaDeGravacao = new Map<string, Promise<unknown>>();

/** Limpo há pouco nesta sessão: um texto que chega do servidor agora é o que acabou de ser enviado. */
export function textoJaEnviado(cacheKey: string, recebido: string, agora = Date.now()): boolean {
  const limpoEm = limpoRecentemente.get(cacheKey);
  return !!recebido && limpoEm !== undefined && agora - limpoEm < JANELA_DE_LIMPEZA_MS;
}

export function marcarRascunhoLimpo(cacheKey: string, agora = Date.now()) {
  limpoRecentemente.set(cacheKey, agora);
}

function persistDraft(userId: string, draftKey: string, content: string, cacheKey: string): Promise<string> {
  const anterior = filaDeGravacao.get(cacheKey) ?? Promise.resolve();
  const esta = anterior.catch(() => undefined).then(() => gravarNoServidor(userId, draftKey, content, cacheKey));
  filaDeGravacao.set(cacheKey, esta);
  void esta.catch(() => undefined).finally(() => { if (filaDeGravacao.get(cacheKey) === esta) filaDeGravacao.delete(cacheKey); });
  return esta;
}

async function gravarNoServidor(userId: string, draftKey: string, content: string, cacheKey: string) {
  const normalizedContent = content;

  // Um PUT só para os dois casos: o servidor apaga a linha quando o conteúdo
  // vem vazio, que era o `delete` separado daqui. Guardar rascunho vazio faria
  // a tela restaurar string vazia por cima do que a pessoa digitou noutra aba.
  await api(`/drafts/${encodeURIComponent(draftKey)}`, {
    method: "PUT",
    body: { content: normalizedContent },
  });

  if (normalizedContent) {
    draftCache.set(cacheKey, normalizedContent);
    return normalizedContent;
  }
  draftCache.delete(cacheKey);
  return "";
}

export function usePersistentDraft(draftKey: string | null) {
  const { user } = useAuthContext();
  const userId = user?.id ?? null;
  const cacheKey = useMemo(() => (userId && draftKey ? getCacheKey(userId, draftKey) : null), [draftKey, userId]);

  const initialValue = useMemo(() => {
    if (!userId || !draftKey || !cacheKey) return "";
    return readLocalDraft(userId, draftKey) || draftCache.get(cacheKey) || "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  const [value, setValueState] = useState(initialValue);
  const [loading, setLoading] = useState(false);
  const lastSyncedRef = useRef(initialValue);
  const valueRef = useRef(initialValue);
  const dirtyDuringLoadRef = useRef(false);
  // ⚠️ Ref, não o `loading` do estado: quem escreve no MESMO commit em que a
  // carga começa (o handoff do encaminhar, 27/11/2026) tem um `setValue` do
  // render anterior, com `loading` ainda `false` — e a resposta do servidor
  // apagava o texto. O ref liga junto com a carga, de forma síncrona.
  const loadingRef = useRef(false);
  const persistRef = useRef<() => Promise<void>>(async () => {});
  const activeKeyRef = useRef<string | null>(cacheKey);

  // Synchronously reset state when the draft key changes so the consumer
  // never sees the previous chat's draft on the first render after a switch.
  // NOTE: do not mutate valueRef here — pending flush of the previous key
  // (run in effect cleanup below) still needs the old value.
  if (activeKeyRef.current !== cacheKey) {
    activeKeyRef.current = cacheKey;
    dirtyDuringLoadRef.current = false;
    setValueState(initialValue);
  }

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const setValue = useCallback(
    (next: string | ((prev: string) => string)) => {
      setValueState((previous) => {
        const resolved = typeof next === "function" ? next(previous) : next;
        valueRef.current = resolved;
        if (loadingRef.current) dirtyDuringLoadRef.current = true;

        if (cacheKey) {
          if (resolved) draftCache.set(cacheKey, resolved);
          else draftCache.delete(cacheKey);
        }

        // Immediate local persistence so refresh never loses the in-progress text.
        if (userId && draftKey) writeLocalDraft(userId, draftKey, resolved);

        if (resolved === previous) return previous;
        return resolved;
      });
    },
    [cacheKey, draftKey, userId],
  );

  const clear = useCallback(() => {
    setValue("");
    if (cacheKey) marcarRascunhoLimpo(cacheKey);
    // Apaga no servidor na hora, sem esperar o flush: a próxima montagem não pode achar o texto lá.
    if (userId && draftKey && cacheKey) {
      void persistDraft(userId, draftKey, "", cacheKey).then(() => { lastSyncedRef.current = ""; }).catch(() => { /* o flush tenta de novo */ });
    }
  }, [setValue, cacheKey, draftKey, userId]);

  useEffect(() => {
    persistRef.current = async () => {
      if (!userId || !draftKey || !cacheKey) return;
      if (valueRef.current === lastSyncedRef.current) return;

      try {
        const persistedValue = await persistDraft(userId, draftKey, valueRef.current, cacheKey);
        lastSyncedRef.current = persistedValue;
      } catch (error) {
        console.error("Failed to persist draft", error);
      }
    };
  }, [cacheKey, draftKey, userId]);

  useEffect(() => {
    let cancelled = false;

    if (!userId || !draftKey || !cacheKey) {
      setValueState("");
      valueRef.current = "";
      lastSyncedRef.current = "";
      dirtyDuringLoadRef.current = false;
      loadingRef.current = false;
      setLoading(false);
      return;
    }

    // Prefer localStorage first for instant restoration after refresh, then fall back to in-memory cache.
    const localValue = readLocalDraft(userId, draftKey);
    const cachedValue = localValue || draftCache.get(cacheKey) || "";
    setValueState(cachedValue);
    valueRef.current = cachedValue;
    lastSyncedRef.current = cachedValue;
    dirtyDuringLoadRef.current = false;
    loadingRef.current = true;
    setLoading(true);

    void api<{ content: string }>(`/drafts/${encodeURIComponent(draftKey)}`)
      .then((d) => ({ data: d, error: null as Error | null }),
            (e: Error) => ({ data: null, error: e }))
      .then(({ data, error }) => {
        if (cancelled) return;

        if (error) {
          console.error("Failed to load draft", error);
          loadingRef.current = false;
          setLoading(false);
          return;
        }

        const remoteValue = data?.content ?? "";
        // Limpo há pouco nesta sessão: o que está no servidor é o texto já enviado.
        if (textoJaEnviado(cacheKey, remoteValue)) {
          draftCache.delete(cacheKey);
          lastSyncedRef.current = "";
          loadingRef.current = false;
          setLoading(false);
          return;
        }

        // Choose the more recent value: if the user already typed locally (dirty), keep local.
        // Otherwise, server wins (covers cross-device case where another session typed something).
        if (dirtyDuringLoadRef.current) {
          if (remoteValue) draftCache.set(cacheKey, remoteValue);
          else draftCache.delete(cacheKey);
          lastSyncedRef.current = remoteValue;
          loadingRef.current = false;
          setLoading(false);
          return;
        }

        if (remoteValue !== valueRef.current) {
          setValueState(remoteValue);
          valueRef.current = remoteValue;
          writeLocalDraft(userId, draftKey, remoteValue);
        }
        if (remoteValue) draftCache.set(cacheKey, remoteValue);
        else draftCache.delete(cacheKey);
        lastSyncedRef.current = remoteValue;
        loadingRef.current = false;
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, draftKey, userId]);

  // Cross-device realtime sync: listen for updates from other sessions of the same user.
  useEffect(() => {
    if (!userId || !draftKey || !cacheKey) return;

    // O evento diz que `drafts` mudou, não qual virou o quê — então o conteúdo
    // vem do endpoint. Vai pelo tópico da pessoa: o backend roteia por
    // `user_id`, então só as sessões DELA recebem, que é justamente o ponto
    // deste hook (sincronizar rascunho entre dispositivos do mesmo usuário).
    const cancelar = assinar(`usuario:${userId}`, async (_tipo, dados) => {
      if ((dados as { tabela?: string })?.tabela !== "drafts") return;

      const { content } = await api<{ content: string }>(
        `/drafts/${encodeURIComponent(draftKey)}`,
      ).catch(() => ({ content: "" }));
      const incoming = content ?? "";

      // Eco da nossa própria escrita — ignorar, senão o cursor pula enquanto
      // a pessoa digita.
      if (incoming === valueRef.current) return;
      if (incoming === lastSyncedRef.current) return;
      // O eco da gravação automática chegava depois do envio e punha a mensagem de volta no campo.
      if (textoJaEnviado(cacheKey, incoming)) return;

      setValueState(incoming);
      valueRef.current = incoming;
      lastSyncedRef.current = incoming;
      if (incoming) draftCache.set(cacheKey, incoming);
      else draftCache.delete(cacheKey);
      writeLocalDraft(userId, draftKey, incoming);
    });

    return () => {
      cancelar();
    };
  }, [cacheKey, draftKey, userId]);

  useEffect(() => {
    if (!userId || !draftKey || !cacheKey || loading) return;
    if (value === lastSyncedRef.current) return;

    const timeoutId = window.setTimeout(() => {
      void persistRef.current();
    }, 1000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [cacheKey, draftKey, loading, userId, value]);

  useEffect(() => {
    if (!userId || !draftKey || !cacheKey) return;

    return () => {
      void persistRef.current();
    };
  }, [cacheKey, draftKey, userId]);

  useEffect(() => {
    const flushDraft = () => {
      void persistRef.current();
    };

    window.addEventListener("beforeunload", flushDraft);
    return () => {
      window.removeEventListener("beforeunload", flushDraft);
    };
  }, []);

  return {
    value,
    setValue,
    clear,
    loading,
  };
}
