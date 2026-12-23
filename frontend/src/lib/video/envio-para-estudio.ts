/**
 * Vídeo acima do limite do anexo, na conversa com a Cora (#2801): vai direto para
 * a máquina de vídeo pelo mesmo envio da tela (`novo-video.ts`), e o texto da
 * mensagem é o recado, que só chega à Cora quando a análise começa.
 */
import { api } from "@/lib/api";
import { enviarVideo, recusaDoArquivo } from "@/lib/video/novo-video";

const ehVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(f.name);

/** `true` se o Estúdio recebe; um texto com o motivo se é vídeo mas não serve; `false` = vale o limite comum. */
export async function oEstudioRecebe(f: File): Promise<true | false | string> {
  if (!ehVideo(f)) return false;
  const pode = await api<{ pode: boolean }>("/estudio/acesso").then((r) => r.pode, () => false);
  return pode && (recusaDoArquivo(f) ?? true);
}

/** `false` = já há um envio em andamento. */
export function mandarDoChat(arquivos: File[], recado: string): boolean {
  const nome = arquivos[0].name.replace(/\.[^.]+$/, "").slice(0, 60) || "Vídeo";
  return enviarVideo({ nome, arquivos, links: [], recado: recado.trim(), pasta: null });
}
