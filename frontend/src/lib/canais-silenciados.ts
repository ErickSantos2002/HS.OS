/**
 * Canais que eu silenciei — estado de módulo, para quem não é React
 * (`use-notifications`) também saber (spec 2026-11-03, `025_silenciar_canal`).
 *
 * Silenciar corta push, som, notificação local e o toast do canal. O contador
 * do canal na lista continua (esclarecimento 5), mas desde 30/11/2026 o
 * silenciado **não soma no número da aba nem no ícone do app**: o Erick
 * silenciou dois grupos e o "(12)" no título seguia acusando as 12 mensagens
 * deles — o total dizia "tem coisa para você" sobre o que ele pediu para não
 * ser avisado. Menção a mim e `@todos` furam, como no push
 * (`app/push_regras.py`), aqui e no total.
 *
 * Quem enche é o `useCanaisSilenciados`, montado pelo `NotificationsProvider`.
 */
import { hasEveryoneMention } from "@/lib/channel-notifications";

let silenciados = new Set<string>();
let meuNome = "";
const ouvintes = new Set<() => void>();

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function definirSilenciados(ids: Iterable<string>): void {
  silenciados = new Set(ids);
  ouvintes.forEach((f) => f());
}

export function definirMeuNome(nome: string | null | undefined): void {
  meuNome = normalizar((nome ?? "").trim());
}

export function estaSilenciado(channelId: string | null | undefined): boolean {
  return !!channelId && silenciados.has(channelId);
}

export function listaDeSilenciados(): string[] {
  return [...silenciados];
}

export function ouvirSilenciados(f: () => void): () => void {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

function mencionaMe(texto: string): boolean {
  if (!meuNome) return false;
  const t = normalizar(texto);
  let i = t.indexOf(`@${meuNome}`);
  while (i >= 0) {
    const depois = t.charAt(i + 1 + meuNome.length);
    if (!depois || !/[\p{L}\p{N}_]/u.test(depois)) return true;
    i = t.indexOf(`@${meuNome}`, i + 1);
  }
  return false;
}

/** A notificação deste canal deve ficar sem som, toast e notificação local? */
export function deveCalar(channelId: string | null | undefined, previa: string): boolean {
  if (!estaSilenciado(channelId)) return false;
  return !(hasEveryoneMention(previa || "") || mencionaMe(previa || ""));
}

/**
 * Não lidas por canal que devem somar no total (título da aba, ícone do app).
 * O silenciado fica de fora, salvo a mensagem que fura o silenciar.
 */
export function naoLidasQueContam(
  notificacoes: { read: boolean; channel_id: string | null; content_preview?: string | null }[],
): Record<string, number> {
  const porCanal: Record<string, number> = {};
  for (const n of notificacoes) {
    if (n.read || !n.channel_id) continue;
    if (deveCalar(n.channel_id, n.content_preview ?? "")) continue;
    porCanal[n.channel_id] = (porCanal[n.channel_id] || 0) + 1;
  }
  return porCanal;
}
