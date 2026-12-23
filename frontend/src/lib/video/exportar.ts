/* "Exportar vídeo" do editor do dn.estudio (14/10): as escolhas da janela viram o pedido à máquina de vídeo. Puro. */

export type Qualidade = "alta" | "leve";
export interface OpcoesDeExportar { nome: string; qualidade: Qualidade; trecho: { de: number; ate: number } | null }

/** "1:05", "65", "1:05,5" → segundos; vazio ou inválido → null. */
export function lerTempo(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!t) return null;
  const partes = t.split(":");
  if (partes.length > 3 || partes.some((p) => p === "" || isNaN(Number(p)))) return null;
  return partes.reduce((acc, p) => acc * 60 + Number(p), 0);
}

export const mostrarTempo = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0").replace(".", ",")}`;

/** O trecho só vale se couber no vídeo e tiver pelo menos 1 s; devolve o motivo quando não vale. */
export function conferirTrecho(de: number | null, ate: number | null, duracao: number): { ok: true; de: number; ate: number } | { ok: false; motivo: string } {
  if (de === null || ate === null) return { ok: false, motivo: "Escreva o início e o fim (ex.: 0:10 e 0:45)." };
  if (de < 0 || ate > duracao + 0.05) return { ok: false, motivo: `O vídeo vai de 0:00 a ${mostrarTempo(duracao)}.` };
  if (ate - de < 1) return { ok: false, motivo: "O trecho precisa ter pelo menos 1 segundo." };
  return { ok: true, de, ate: Math.min(ate, duracao) };
}

/** Corpo do pedido ao serviço (POST …/gerar). */
export const pedidoDeExportar = (o: OpcoesDeExportar) => ({
  modo: "final",
  ...(o.qualidade === "leve" ? { qualidade: "leve" } : {}),
  ...(o.trecho ? { de: o.trecho.de, ate: o.trecho.ate } : {}),
});

/** Nome de arquivo para o "Salvar como…" (sem caracteres que o sistema recusa, com .mp4). */
export function nomeDoArquivo(nome: string): string {
  const base = nome.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().replace(/\.mp4$/i, "") || "video";
  return `${base}.mp4`;
}

/** Endereço do serviço com permissão de edição, tirado do link do editor que a lista recebe (…?projeto=<base>/projeto.json). */
export function servicoDoEditor(linkDoEditor: string): string | undefined {
  try {
    const p = new URL(linkDoEditor, "https://x").searchParams.get("projeto") ?? "";
    return /^https?:\/\/.+\/a\/[^/]+\/[a-z0-9-]+\/projeto\.json$/.test(p) ? p.replace(/\/projeto\.json$/, "") : undefined;
  } catch { return undefined; }
}

export type PedidoDeExportar = { tipo: "aceito"; jaEstava: boolean } | { tipo: "recusado" | "erro"; texto: string };

/** Pede o final à máquina de vídeo. Quem acompanha é o vigia (vigia-de-exportacoes): registre logo depois. */
export async function pedirExportacao(servico: string, opcoes: OpcoesDeExportar): Promise<PedidoDeExportar> {
  const r = await fetch(`${servico}/gerar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(pedidoDeExportar(opcoes)) }).catch(() => null);
  if (!r?.ok) return { tipo: "erro", texto: "Não consegui pedir o vídeo ao dn.estudio." };
  const aceito = await r.json().catch(() => null);
  if (aceito?.pendente) return { tipo: "recusado", texto: "O dn.estudio não começou o vídeo: o projeto ainda está numa etapa anterior. Peça à Cora para seguir ou tente de novo." };
  return { tipo: "aceito", jaEstava: !!aceito?.ja_estava };
}
