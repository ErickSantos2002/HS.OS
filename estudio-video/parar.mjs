// Parar um trabalho do dn.estudio e o fim que fica à vista (24/11/2026, pedido do Rodrigo: "seria bom ter uma
// possibilidade de parar esse processo manualmente nesta gaveta mesmo").
//
// O que aconteceu em 23/11: um vídeo de 84 min foi analisado com o teto fixo de 40 min por mídia; a análise caiu em
// 28%, e a gaveta do chat continuou girando em "Analisando" a noite toda, porque o erro só aparecia por 2 min. Aqui
// ficam as contas que o servico.mjs usa (puras, para testar sem subir o serviço).

const MINUTO = 60_000;

/** Teto da análise de uma mídia: proporcional à duração. A transcrição (faster-whisper medium, int8, na VPS
 *  compartilhada) andou a ~0,6× o tempo real em 23/11; 2,5× a duração mais 15 min dá folga sem deixar um processo
 *  perdido rodando para sempre. Nunca menos que os 40 min de antes nem mais que 6 h. */
export function tempoMaxDaAnalise(duracaoEmSegundos) {
  const d = Number(duracaoEmSegundos);
  if (!Number.isFinite(d) || d <= 0) return 40 * MINUTO;
  return Math.min(6 * 60 * MINUTO, Math.max(40 * MINUTO, Math.ceil(d * 2.5 * 1000) + 15 * MINUTO));
}

/** Quem parou, em texto seguro para o registro e para a tela: só letras, números e pontuação simples. */
export function quemParou(quem) {
  const limpo = String(quem ?? "").normalize("NFC").replace(/[^\p{L}\p{N} .'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60);
  return limpo || "alguém";
}

/** "kira" → "Kira" (o mind parou pela ferramenta). */
export function nomeDoMind(autor) {
  const a = String(autor ?? "").trim();
  return a ? a.charAt(0).toUpperCase() + a.slice(1) : "o mind";
}

/**
 * O último fim que a gaveta deve mostrar quando nada roda nem espera na fila. `trabalhos` mistura os da memória e
 * os gravados em disco (trabalho-<id>.json), do mesmo projeto. Fim bom (pronto) vale só por 2 min, como antes; fim
 * ruim (erro ou parado) fica até outro trabalho do projeto terminar ou começar — é ele que diz por que nada anda.
 */
export function fimQueFica(trabalhos, agora = Date.now()) {
  const vistos = new Map();
  for (const t of trabalhos ?? []) if (t && t.id && !vistos.has(t.id)) vistos.set(t.id, t);
  const lista = [...vistos.values()];
  if (lista.some((t) => t.estado === "rodando" || t.estado === "na_fila")) return null;
  const ultimo = lista.filter((t) => t.fim).sort((a, b) => b.fim - a.fim)[0];
  if (!ultimo) return null;
  if (ultimo.estado === "erro" || ultimo.estado === "parado") return ultimo;
  return agora - ultimo.fim < 2 * MINUTO ? ultimo : null;
}

/** Recado do aviso ao mind quando a pessoa parou: deixa claro que não foi falha e que não é para refazer sozinho. */
export function detalheDoParado(por) {
  return `parada por ${quemParou(por)}, a pedido da pessoa. Não rode de novo sem ela pedir`;
}
