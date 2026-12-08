import { useCallback, useEffect, useMemo, useState } from "react";
import { ouvirConversaLimpa } from "@/lib/limpar-conversa";
import { api } from "@/lib/api";
import { assinar } from "@/lib/realtime";
import { aplicarEventoDeCanal, mudancaPedeRecarga, reconcileMessages } from "@/lib/eventos-de-canal";
import { useAuthContext } from "@/contexts/auth-context";

export interface Channel {
  id: string;
  name: string;
  description: string | null;
  type: "public" | "private" | "dm" | "pessoal";
  created_by: string;
  created_at: string;
  /** Canal de avisos: só os escolhidos e o administrador enviam. */
  so_alguns_escrevem?: boolean;
}

export interface ChannelAttachment {
  id?: string; // anexo privado (bucket anexos) — URL resolvida por id
  name: string;
  url: string;
  size: number;
  mimeType: string;
}

export interface ChannelMessage {
  id: string;
  channel_id: string;
  author_id: string;
  author_type: "human" | "agent";
  author_name: string;
  author_avatar: string | null;
  content: string;
  thread_id: string | null;
  created_at: string;
  audio_url: string | null;
  edited_at: string | null;
  deleted_at: string | null;
  attachments: ChannelAttachment[] | null;
  /** Encaminhada (047, 27/11/2026): a bolha mostra "↪ Encaminhada". */
  encaminhada?: boolean;
}

export interface ChannelMember {
  channel_id: string;
  user_id: string;
  joined_at: string;
  member_type?: string;
  /** Escolhido para escrever num canal de avisos. */
  pode_escrever?: boolean;
}

let cachedChannels: Channel[] | null = null;

export function useChannels() {
  const { user } = useAuthContext();
  const [channels, setChannels] = useState<Channel[]>(cachedChannels || []);
  const [loading, setLoading] = useState(!cachedChannels);

  const fetchChannels = useCallback(async () => {
    if (!user) return;
    try {
      cachedChannels = await api<Channel[]>("/channels");
      setChannels(cachedChannels);
    } catch (e) {
      console.error("Erro ao carregar canais:", e);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchChannels();
  }, [fetchChannels]);

  const createChannel = async (
    name: string,
    description: string,
    type: "public" | "private" | "dm",
    memberIds?: string[],
    agentIds?: string[],
    escrita?: { soAlgunsEscrevem: boolean; escritores: string[] },
  ): Promise<Channel | null> => {
    if (!user) return null;
    // Uma chamada só. Eram quatro inserts independentes, cada um podendo falhar
    // sozinho — dava para criar canal sem membro nenhum, inclusive sem o
    // criador, e aí o RLS escondia o canal de todo mundo. Agora é transação no
    // servidor: ou tudo entra, ou nada entra.
    //
    // A recusa não é silenciada aqui: quem chama precisa do `detail` que o
    // backend escreveu — inclusive o 403 do invariante da 014 (pessoa e
    // agente que não fecham) — não só de um `null` genérico.
    const channel = await api<Channel>("/channels", {
      method: "POST",
      body: {
        name,
        description: description || null,
        type,
        member_ids: memberIds ?? [],
        agent_ids: agentIds ?? [],
        so_alguns_escrevem: escrita?.soAlgunsEscrevem ?? false,
        escritores: escrita?.soAlgunsEscrevem ? escrita.escritores : [],
      },
    });

    await fetchChannels();
    return channel;
  };

  const joinChannel = async (channelId: string) => {
    if (!user) return;
    // Use upsert-like approach: ignore duplicate
    try {
      await api(`/channels/${encodeURIComponent(channelId)}/members/me`, { method: "PUT" });
    } catch (e) {
      console.error("Join channel error:", e);
    }
  };

  return { channels, loading, createChannel, joinChannel, refetch: fetchChannels };
}

/* ── Module-level message cache for instant hydration ── */
const channelMessageCache: Record<string, ChannelMessage[]> = {};
const CHANNEL_MESSAGES_CACHE_LIMIT = 200;

/** Prefetch channel messages into cache (no-op if already cached) */
export async function prefetchChannelMessages(channelId: string): Promise<void> {
  if (channelMessageCache[channelId]) return;
  try {
    // Já vem em ordem cronológica e só o nível de cima (sem respostas de
    // thread) — o filtro que era `.is("thread_id", null)` agora é do endpoint.
    channelMessageCache[channelId] = await api<ChannelMessage[]>(
      `/channels/${encodeURIComponent(channelId)}/messages?limite=${CHANNEL_MESSAGES_CACHE_LIMIT}`,
    );
  } catch (e) {
    console.error("Failed to prefetch channel messages:", e);
  }
}

/**
 * "Apagar para mim" (30/10/2026) feito nesta sessão. O servidor já não devolve
 * a mensagem, mas um `load()` que saiu antes do clique pode voltar com ela —
 * e o `reconcileMessages` a reporia. Filtrar aqui fecha essa janela.
 */
const escondidasNestaSessao = new Set<string>();

export function useChannelMessages(channelId: string | null) {
  const [messages, setMessages] = useState<ChannelMessage[]>(
    channelId ? (channelMessageCache[channelId] ?? []) : []
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    if (!channelId) {
      setMessages([]);
      return;
    }

    // Hydrate immediately from cache
    const cached = channelMessageCache[channelId];
    if (cached) {
      setMessages(cached);
      setLoading(false);
    } else {
      setMessages([]);
      setLoading(true);
    }

    // Buffer realtime events that arrive before initial load completes
    const pendingBuffer: ChannelMessage[] = [];
    const loadedRef = { current: !!cached };

    // Atomic state+cache updater (guarded by cancellation)
    const updateMessages = (fn: (prev: ChannelMessage[]) => ChannelMessage[]) => {
      if (cancelled) return;
      setMessages(prev => {
        const next = fn(prev).filter((m) => !escondidasNestaSessao.has(m.id));
        channelMessageCache[channelId] = next;
        return next;
      });
    };

    // Background revalidation
    const load = async () => {
      try {
        const data = await api<ChannelMessage[]>(
          `/channels/${encodeURIComponent(channelId)}/messages?limite=${CHANNEL_MESSAGES_CACHE_LIMIT}`,
        );
        if (cancelled) return;
        {
          const msgs = data;
          if (msgs.length === 0 && (channelMessageCache[channelId]?.length ?? 0) > 0) {
            const buffered = pendingBuffer.splice(0);
            if (buffered.length > 0) {
              updateMessages(prev => reconcileMessages(prev, buffered));
            }
          } else {
            const buffered = pendingBuffer.splice(0);
            updateMessages(prev => reconcileMessages(prev, [...msgs, ...buffered]));
          }
        }
        if (cancelled) return;
        setLoading(false);
        loadedRef.current = true;
      } catch (err) {
        console.error("Channel messages load exception:", err);
        if (cancelled) return;
        setLoading(false);
        loadedRef.current = true;
      }
    };
    load();

    // Re-sync when tab regains focus
    const resync = () => {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        load();
      }
    };
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("focus", resync);

    // "Limpar conversa" (27/11/2026): o `reconcileMessages` funde o que chega
    // com o que já estava, então só recarregar deixaria tudo na tela. Esvazia
    // e recarrega — o servidor já não devolve o que foi escondido; no
    // "Desfazer", a mesma recarga traz de volta.
    const pararLimpeza = ouvirConversaLimpa((id) => {
      if (id !== channelId || cancelled) return;
      updateMessages(() => []);
      void load();
    });

    // Tempo real por WebSocket, no lugar do `postgres_changes` do Supabase.
    // A mensagem chega pronta do servidor — não precisa recarregar a página
    // para descobrir o que mudou.
    const cancelarAssinatura = assinar(`canal:${channelId}`, (tipo, dados) => {
      if (cancelled) return;
      // ⚠️ **Editar e apagar também são eventos, e ficavam de fora.** Este
      // trecho tratava só `"mensagem"`; `"mensagem-editada"` e
      // `"mensagem-removida"` chegavam e eram descartados, e a tela só se
      // corrigia no `enquete` de 60s abaixo. Ver `lib/eventos-de-canal.ts`.
      if (tipo === "mensagem" && !loadedRef.current) {
        const msg = dados as ChannelMessage;
        if (!msg.thread_id) pendingBuffer.push(msg);
        return;
      }
      // Mensagem nova vista só pelo aviso do banco (outro worker): buscar.
      if (mudancaPedeRecarga(channelMessageCache[channelId] ?? [], tipo, dados)) {
        void load();
        return;
      }
      updateMessages((prev) => aplicarEventoDeCanal(prev, tipo, dados));
    });

    // Rede de segurança, bem espaçada: se a conexão cair e a reconexão demorar,
    // isto garante que a conversa não fica parada. Antes era de 4 em 4 segundos
    // e era o único caminho; agora é o plano B.
    const enquete = window.setInterval(load, 60_000);

    return () => {
      cancelled = true;
      pararLimpeza();
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("focus", resync);
      cancelarAssinatura();
      window.clearInterval(enquete);
    };
  }, [channelId]);

  /**
   * Ensure a specific message (by id) is loaded into state.
   * Used by deep-links from search to scroll to older messages
   * that fell outside the default page of CHANNEL_MESSAGES_CACHE_LIMIT.
   */
  const ensureMessageLoaded = useCallback(async (messageId: string): Promise<boolean> => {
    if (!channelId || !messageId) return false;
    // Already in cache?
    if ((channelMessageCache[channelId] ?? []).some((m) => m.id === messageId)) return true;

    let incoming: ChannelMessage[];
    try {
      const target = await api<ChannelMessage>(
        `/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}`,
      );
      // Tudo daquele instante em diante, para a tela renderizar um trecho
      // contíguo do alvo até agora — em vez de um buraco no meio da conversa.
      const range = await api<ChannelMessage[]>(
        `/channels/${encodeURIComponent(channelId)}/messages`
        + `?desde=${encodeURIComponent(target.created_at)}`,
      );
      incoming = [...range, target];
    } catch (e) {
      console.error("Erro ao carregar a mensagem:", e);
      return false;
    }
    setMessages((prev) => {
      const next = reconcileMessages(prev, incoming);
      channelMessageCache[channelId] = next;
      return next;
    });
    return true;
  }, [channelId]);




  const sendMessage = useCallback(async (
    channelId: string,
    authorId: string,
    authorName: string,
    content: string,
    authorType: "human" | "agent" = "human",
    authorAvatar?: string | null,
    audioUrl?: string | null,
    attachments?: ChannelAttachment[] | null,
    threadId?: string | null
  ) => {
    // Fallback: if profile context hasn't populated avatar yet, fetch it once
    // so replies (especially in threads) don't end up with a missing avatar.
    let resolvedAvatar = authorAvatar ?? null;
    let resolvedName = authorName;
    if (authorType === "human" && (!resolvedAvatar || !resolvedName || resolvedName.includes("@"))) {
      try {
        const todos = await api<Array<{ id: string; avatar_url: string | null; full_name: string | null }>>("/profiles");
        const prof = todos.find((p) => p.id === authorId);
        if (prof) {
          if (!resolvedAvatar && prof.avatar_url) resolvedAvatar = prof.avatar_url;
          if ((!resolvedName || resolvedName.includes("@")) && prof.full_name) resolvedName = prof.full_name;
        }
      } catch {
        // best-effort only
      }
    }

    // Optimistic: add message to state immediately
    const optimisticMsg: ChannelMessage = {
      id: `optimistic-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      channel_id: channelId,
      author_id: authorId,
      author_type: authorType,
      author_name: resolvedName,
      author_avatar: resolvedAvatar,
      content,
      thread_id: threadId ?? null,
      created_at: new Date().toISOString(),
      audio_url: audioUrl || null,
      edited_at: null,
      deleted_at: null,
      attachments: attachments || null,
    };
    if (!threadId) {
      setMessages(prev => {
        const next = [...prev, optimisticMsg];
        channelMessageCache[channelId] = next;
        return next;
      });
    } else {
      // Optimistically reflect the reply inside any open ThreadPanel
      const { pushOptimisticThreadMessage } = await import("@/hooks/use-channel-threads");
      pushOptimisticThreadMessage(channelId, optimisticMsg);
    }

    // Insert into DB (Realtime will replace the optimistic msg)
    let error: unknown = null;
    try {
      // O servidor resolve nome e avatar quando não vierem, então mandar
      // `resolvedName`/`resolvedAvatar` aqui é só o atalho de quem já os tem.
      await api(`/channels/${encodeURIComponent(channelId)}/messages`, {
        method: "POST",
        body: {
          author_id: authorId,
          author_type: authorType,
          author_name: resolvedName,
          author_avatar: resolvedAvatar,
          content,
          audio_url: audioUrl || null,
          attachments: attachments || null,
          thread_id: threadId ?? null,
        },
      });
    } catch (e) {
      error = e;
    }

    if (error) {
      // Rollback optimistic message on failure
      if (!threadId) {
        setMessages(prev => {
          const next = prev.filter(m => m.id !== optimisticMsg.id);
          channelMessageCache[channelId] = next;
          return next;
        });
      }
      console.error("Send message error:", error);
    }
    // Falhou = `false` (a mensagem otimista já saiu da tela). Quem chama e
    // não confere segue como antes; o GIF confere (13/11/2026).
    return !error;
  }, []);

  /** Tira da tela na hora; quem chama grava no servidor e, se falhar, `reexibir`. */
  const esconder = useCallback((id: string) => {
    escondidasNestaSessao.add(id);
    setMessages((prev) => {
      const next = prev.filter((m) => m.id !== id);
      if (channelId) channelMessageCache[channelId] = next;
      return next;
    });
  }, [channelId]);

  /** O "Desfazer" — e o recuo quando o servidor recusa. */
  const reexibir = useCallback((msg: ChannelMessage) => {
    escondidasNestaSessao.delete(msg.id);
    setMessages((prev) => {
      const next = reconcileMessages(prev, [msg]);
      if (channelId) channelMessageCache[channelId] = next;
      return next;
    });
  }, [channelId]);

  return { messages, loading, sendMessage, ensureMessageLoaded, esconder, reexibir };
}

export function useChannelMembers(channelId: string | null, refreshKey?: number) {
  // ⚠️ A lista guarda DE QUAL canal ela é. Antes, ao trocar de DM, os membros
  // da conversa anterior ficavam na tela até a nova resposta chegar — o
  // cabeçalho mostrava a pessoa errada (PK-27, achado 01-49, mesmo defeito do
  // DN.OS). Zerar no início do efeito piscaria a cada recarga do mesmo canal.
  const [estado, setEstado] = useState<{ canal: string | null; membros: ChannelMember[] }>({ canal: null, membros: [] });

  useEffect(() => {
    if (!channelId) {
      setEstado({ canal: null, membros: [] });
      return;
    }

    let isActive = true;

    const loadMembers = async () => {
      try {
        const data = await api<ChannelMember[]>(
          `/channels/${encodeURIComponent(channelId)}/members`,
        );
        if (isActive) setEstado({ canal: channelId, membros: data });
      } catch (e) {
        console.error("Erro ao carregar membros do canal:", e);
      }
    };

    void loadMembers();

    // Membros mudam raramente; um intervalo largo basta e não vale um tópico
    // próprio de WebSocket.
    const enquete = window.setInterval(() => void loadMembers(), 60_000);

    return () => {
      isActive = false;
      window.clearInterval(enquete);
    };
  }, [channelId, refreshKey]);

  return useMemo(() => (estado.canal === channelId ? estado.membros : []), [estado, channelId]);
}
