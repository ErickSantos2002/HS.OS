// Janela de contexto e nome amigável de cada modelo. O preço NÃO mora aqui:
// o custo vem pronto do servidor (`backend/app/precos.py`).

// Janelas confirmadas contra o Gateway real (openclaw sessions list / config):
// deepseek-chat = 131072 (estava 64000 aqui, o que dobrava o % exibido sempre
// que o snapshot não trazia context_window); v4-pro e v4-flash = 1M.
export const CONTEXT_WINDOWS: Record<string, number> = {
  "deepseek-v4-pro":   1_000_000,
  "deepseek-v4-flash": 1_000_000,
  "deepseek-chat":       131_072,
  "claude-opus-4":       200_000,
  "claude-sonnet-4":     200_000,
  "claude-sonnet-4-6":   200_000,
  "claude-haiku-4":      200_000,
  "claude-haiku-4-5":    200_000,
  "gpt-4o":              128_000,
};

export const DEFAULT_CONTEXT_WINDOW = 128_000;

const MODEL_LABELS: Record<string, string> = {
  "deepseek-v4-pro":   "DeepSeek V4 Pro",
  "deepseek-v4-flash": "DeepSeek V4 Flash",
  "deepseek-chat":     "DeepSeek Chat",
  "claude-opus-4":     "Claude Opus 4",
  "claude-sonnet-4":   "Claude Sonnet 4",
  "claude-sonnet-4-6": "Claude Sonnet 4.6",
  "claude-haiku-4":    "Claude Haiku 4",
  "claude-haiku-4-5":  "Claude Haiku 4.5",
  "gpt-4o":            "GPT-4o",
};

export function getContextWindowFor(model: string | null | undefined): number {
  if (!model) return DEFAULT_CONTEXT_WINDOW;
  return CONTEXT_WINDOWS[model] ?? DEFAULT_CONTEXT_WINDOW;
}

export function getModelLabel(model: string | null | undefined): string {
  if (!model) return "Modelo desconhecido";
  return MODEL_LABELS[model] ?? model;
}

export function formatTokensShort(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}
