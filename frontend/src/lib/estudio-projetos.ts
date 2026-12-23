/* Lista de vídeos do HS.Estúdio (#2801, do pacote do dn.os): filtra, conta, monta a árvore de pastas e decide a
   etapa. Puro. A API já manda a pasta, o dono e o arquivado em cada projeto, e só o que a pessoa pode ver. */

export type Etapa = "analisando" | "analisado" | "montagem" | "amostra" | "gerando_final" | "final" | "videos_apagados" | "erro";

export interface Passo { autor: string; resumo: string; quando: string; desfeito?: boolean }
export interface ProjetoDoServico {
  projeto: string; nome: string; duracao: number; cenas: number; atualizado: string; criado?: string; autores: string[];
  ultimo: Passo | null; historico?: Passo[];
  tem_videos: boolean; final: boolean; etapa?: Etapa; capa: string | null; base?: string;
  avisos?: string[];
  /** o final deste vídeo na máquina agora, mesmo pedido por outra pessoa */
  exportando?: { estado: "na_fila" | "rodando"; pct: number | null; etapa: string | null; antes: number; desde: number | null } | null;
  dono_id: string | null; dono: string | null; pasta_id: string | null; arquivado: boolean;
}
export type QuemVe = "equipe" | "so_eu" | "pessoas";
export interface Pasta {
  id: string; nome: string; cor: string | null; ordem: number;
  // quem vê a pasta (e os vídeos dela); só quem criou muda
  visibilidade?: QuemVe; pessoas?: string[]; criado_por?: string | null;
  pai_id?: string | null; // até 3 níveis
}
export interface PessoaDoEstudio { id: string; nome: string }

/** Como a pasta aparece para quem olha: "Todos do Estúdio", "Só você", "Só Fulano", "Você + 2 pessoas"…
 *  Subpasta "da equipe" herda da de cima: mostra o rótulo da pasta fechada mais próxima acima dela. */
export function rotuloDeQuemVe(pasta: Pasta, pessoas: PessoaDoEstudio[], eu: string | null, todas: Pasta[] = []): string {
  const v = pasta.visibilidade ?? "equipe";
  if (v === "equipe") {
    const fechada = acima(todas, pasta.id).find((x) => (x.visibilidade ?? "equipe") !== "equipe");
    return fechada ? rotuloDeQuemVe(fechada, pessoas, eu) : "Todos do Estúdio";
  }
  const dono = pasta.criado_por === eu ? "você" : pessoas.find((x) => x.id === pasta.criado_por)?.nome.split(" ")[0] ?? "quem criou";
  if (v === "so_eu") return pasta.criado_por === eu ? "Só você" : `Só ${dono}`;
  const n = (pasta.pessoas ?? []).filter((id) => id !== pasta.criado_por).length;
  const Dono = dono.charAt(0).toUpperCase() + dono.slice(1);
  return n === 0 ? `Só ${dono}` : `${Dono} + ${n} ${n === 1 ? "pessoa" : "pessoas"}`;
}
// ---------- subpastas: até 3 níveis; o banco garante, a tela só não oferece o que ele recusaria
export const NIVEIS_DE_PASTA = 3;

/** As pastas acima desta, da mais próxima à do topo. */
export function acima(pastas: Pasta[], id: string): Pasta[] {
  const porId = new Map(pastas.map((p) => [p.id, p]));
  const lista: Pasta[] = [];
  let atual = porId.get(id)?.pai_id ?? null;
  while (atual && lista.length < 10) {
    const p = porId.get(atual);
    if (!p) break; // pasta de cima que a pessoa não vê (não deveria acontecer: o banco esconde a de baixo junto)
    lista.push(p);
    atual = p.pai_id ?? null;
  }
  return lista;
}

/** Nível da pasta: 1 no topo. */
export const nivelDe = (pastas: Pasta[], id: string) => acima(pastas, id).length + 1;

/** A pasta e todas as de dentro dela (em qualquer nível). */
export function comSubpastas(pastas: Pasta[], id: string): Set<string> {
  const ids = new Set([id]);
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const p of pastas) if (p.pai_id && ids.has(p.pai_id) && !ids.has(p.id)) { ids.add(p.id); mudou = true; }
  }
  return ids;
}

/** Quantos níveis há abaixo da pasta (0 = nenhuma subpasta). */
function alturaDe(pastas: Pasta[], id: string): number {
  const filhas = pastas.filter((p) => p.pai_id === id);
  return filhas.length ? 1 + Math.max(...filhas.map((f) => alturaDe(pastas, f.id))) : 0;
}

/** Dá para pôr a pasta `id` dentro de `alvo` (null = no topo)? Sem ciclo e sem passar de 3 níveis. */
export function podeMoverPara(pastas: Pasta[], id: string, alvo: string | null): boolean {
  if (alvo === null) return true;
  if (comSubpastas(pastas, id).has(alvo)) return false;
  return nivelDe(pastas, alvo) + 1 + alturaDe(pastas, id) <= NIVEIS_DE_PASTA;
}

/** A árvore achatada na ordem de desenho, com o nível; as fechadas não mostram as de dentro. */
export function emArvore(pastas: Pasta[], fechadas: Set<string> = new Set()): { pasta: Pasta; nivel: number; temFilhas: boolean }[] {
  const ids = new Set(pastas.map((p) => p.id));
  const filhasDe = (pai: string | null) => pastas
    .filter((p) => (p.pai_id && ids.has(p.pai_id) ? p.pai_id : null) === pai)
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
  const saida: { pasta: Pasta; nivel: number; temFilhas: boolean }[] = [];
  const andar = (pai: string | null, nivel: number) => {
    for (const p of filhasDe(pai)) {
      const filhas = filhasDe(p.id);
      saida.push({ pasta: p, nivel, temFilhas: filhas.length > 0 });
      if (filhas.length && !fechadas.has(p.id) && nivel < 10) andar(p.id, nivel + 1);
    }
  };
  andar(null, 1);
  return saida;
}

export type Visao = { tipo: "todos" | "recentes" | "sem_pasta" | "arquivados" } | { tipo: "pasta"; id: string };

export interface ProjetoNaLista extends ProjetoDoServico { etapaFinal: Etapa }

export const ROTULO_DA_ETAPA: Record<Etapa, string> = {
  analisando: "Analisando", analisado: "Análise pronta", montagem: "Montagem a aprovar", amostra: "Amostra a aprovar",
  gerando_final: "Exportando", final: "Final pronto", videos_apagados: "Originais removidos", erro: "Não analisou",
};

export const CORES_DE_PASTA = ["#1f89ca", "#10b981", "#f59e0b", "#ef4444", "#2563eb", "#7a7677"];

const SETE_DIAS = 7 * 86400_000;

/** Serviço sem a etapa (versão antiga): deduz do que dá. */
function etapaDe(p: ProjetoDoServico): Etapa {
  if (p.etapa) return p.etapa;
  if (!p.tem_videos) return "videos_apagados";
  if (p.final) return "final";
  return p.cenas ? "montagem" : "analisando";
}

/** ⚠️ O motor assina um link novo a cada busca; sem guardar o primeiro, a capa e o vídeo aberto recarregariam a cada 10 s. */
const capas = new Map<string, { arquivo: string; url: string }>();
function capaEstavel(p: ProjetoDoServico): string | null {
  if (!p.capa) return null;
  const arquivo = p.capa.split("/").pop() ?? "", antes = capas.get(p.projeto);
  if (antes?.arquivo === arquivo && Number(/\/a\/(\d+)\./.exec(antes.url)?.[1] ?? 0) > Date.now() / 1000 + 3600) return antes.url;
  capas.set(p.projeto, { arquivo, url: p.capa });
  return p.capa;
}

export const preparar = (projetos: ProjetoDoServico[]): ProjetoNaLista[] =>
  projetos.map((p) => ({ ...p, capa: capaEstavel(p), etapaFinal: etapaDe(p) }));

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** `daPasta`: com uma pasta aberta, os ids dela e das subpastas (os vídeos das de dentro aparecem também). */
export function filtrar(lista: ProjetoNaLista[], visao: Visao, busca: string, agora = Date.now(), daPasta?: Set<string>): ProjetoNaLista[] {
  const termo = semAcento(busca.trim());
  return lista.filter((p) => {
    if (visao.tipo === "arquivados") { if (!p.arquivado) return false; }
    else if (p.arquivado) return false;
    if (visao.tipo === "recentes" && agora - Date.parse(p.atualizado) > SETE_DIAS) return false;
    if (visao.tipo === "sem_pasta" && p.pasta_id) return false;
    if (visao.tipo === "pasta" && !(daPasta ? !!p.pasta_id && daPasta.has(p.pasta_id) : p.pasta_id === visao.id)) return false;
    if (termo && !semAcento(p.nome).includes(termo)) return false;
    return true;
  });
}

/** `pastas` : o número da pasta soma os vídeos das subpastas. */
export function contar(lista: ProjetoNaLista[], agora = Date.now(), pastas: Pasta[] = []) {
  const ativos = lista.filter((p) => !p.arquivado);
  const porPasta: Record<string, number> = {};
  for (const p of ativos) {
    if (!p.pasta_id) continue;
    porPasta[p.pasta_id] = (porPasta[p.pasta_id] ?? 0) + 1;
    for (const de of acima(pastas, p.pasta_id)) porPasta[de.id] = (porPasta[de.id] ?? 0) + 1;
  }
  return {
    todos: ativos.length,
    recentes: ativos.filter((p) => agora - Date.parse(p.atualizado) <= SETE_DIAS).length,
    sem_pasta: ativos.filter((p) => !p.pasta_id).length,
    arquivados: lista.length - ativos.length,
    porPasta,
  };
}

/** Dias até os originais saírem do Estúdio, só quando faltam 3 ou menos. */
export function diasParaSair(p: Pick<ProjetoNaLista, "tem_videos" | "atualizado" | "etapaFinal">, guardarDias: number | null, agora = Date.now()): number | null {
  if (!guardarDias || !p.tem_videos || p.etapaFinal === "analisando" || p.etapaFinal === "gerando_final") return null;
  const faltam = Math.ceil((Date.parse(p.atualizado) + guardarDias * 86400_000 - agora) / 86400_000);
  return faltam <= 3 ? Math.max(0, faltam) : null;
}

export const falarDias = (n: number) => (n <= 0 ? "hoje" : n === 1 ? "em 1 dia" : `em ${n} dias`);
export const falarDuracao = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
export const falarTamanho = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace(".", ",")} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
