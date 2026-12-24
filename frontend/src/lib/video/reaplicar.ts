/* Editar junto sem perder trabalho (02/10, fase C do dn.estudio). O editor guarda
   as operações que a pessoa fez desde o último salvamento. Quando a Cora (ou
   outra pessoa) muda o projeto nesse meio-tempo, em vez de pedir para refazer,
   as mesmas operações são aplicadas de novo, na ordem, por cima da versão nova.

   Os ids mudam no caminho: o passo que era h15 aqui vira h17 lá, e a tela de
   apoio criada como a20 pode nascer a22. Cada operação reaplicada atualiza o
   mapa velho → novo, e as seguintes (mover a20, desfazer h15) são reescritas
   com os ids novos. A que não cabe mais (a Cora apagou o pedaço que você ia
   aparar) fica de fora, e a pessoa é avisada. */
import { aplicar, type Operacao } from "./operacoes";
import type { Projeto } from "./projeto";

export interface Pendente { op: Operacao; passo: string; criado?: string }
export interface Reaplicado { projeto: Projeto; pendentes: Pendente[]; perdidas: { op: Operacao; erro: string }[];
  /** id criado aqui → id na versão nova (`null` = não coube). */
  trocados: Map<string, string | null> }

// campos das operações que guardam id de algo do projeto
const CAMPOS_DE_ID = new Set(["id", "ancora", "alvo", "pedaco", "nota", "passo", "cena"]);

// id que só existia na versão local (passo ou item criado aqui) e não foi refeito não
// pode cair num homônimo da versão nova (desfazer h15 desfaria o passo da Cora)
function trocarIds(op: Operacao, mapa: Map<string, string>, locais: Set<string>): Operacao {
  const novo = JSON.parse(JSON.stringify(op)) as Record<string, unknown>;
  for (const [k, v] of Object.entries(novo)) {
    if (!CAMPOS_DE_ID.has(k) || typeof v !== "string") continue;
    if (mapa.has(v)) novo[k] = mapa.get(v);
    else if (locais.has(v)) throw Error("depende de um ajuste seu que não coube na versão nova");
  }
  return novo as Operacao;
}

export function reaplicar(remoto: Projeto, pendentes: Pendente[], autor: string, agora?: string): Reaplicado {
  const mapa = new Map<string, string>();
  const novos: Pendente[] = [];
  const perdidas: Reaplicado["perdidas"] = [];
  const locais = new Set(pendentes.flatMap((p) => (p.criado ? [p.passo, p.criado] : [p.passo])));
  let atual = remoto;
  for (const p of pendentes) {
    let op = p.op;
    try {
      op = trocarIds(p.op, mapa, locais);
      const r = aplicar(atual, op, autor, agora);
      atual = r.projeto;
      mapa.set(p.passo, r.passo.id);
      if (p.criado && r.criado) mapa.set(p.criado, r.criado);
      novos.push({ op, passo: r.passo.id, ...(r.criado ? { criado: r.criado } : {}) });
    } catch (e) {
      perdidas.push({ op, erro: e instanceof Error ? e.message : String(e) });
    }
  }
  const trocados = new Map(pendentes.flatMap((p) => (p.criado ? [[p.criado, mapa.get(p.criado) ?? null] as const] : [])));
  return { projeto: atual, pendentes: novos, perdidas, trocados };
}
