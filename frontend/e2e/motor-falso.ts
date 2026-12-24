/** O motor de vídeo de mentira, com a regra que importa: PUT com base velha volta 409 e o projeto novo. */
import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import type { Operacao } from "../src/lib/video/operacoes";
import type { Projeto } from "../src/lib/video/projeto";
// o pacote do motor: o Node não importa os .json de src/lib/video
import { aplicar, novoProjeto } from "../../estudio-video/lib/video.mjs";
import { COLAB, logado } from "./apoio";

export const VIDEO = readFileSync(new URL("./arquivos/video-editor.mp4", import.meta.url));
export const MOTOR = "https://video.exemplo";
const LIVRE = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
const FALA = "Antes de subir confira o capacete ajuste a fita do queixo e veja se o cinto está preso no ponto certo".split(" ");

/** `trechos` pedaços seguidos de um vídeo de `duracao` segundos, com a fala transcrita por cima. */
export function projetoDeTeste({ trechos = 4, duracao = 24 } = {}): Projeto {
  const passo = duracao / trechos;
  const palavras = Array.from({ length: Math.floor(duracao / 0.5) }, (_, i) => ({ texto: FALA[i % FALA.length], de: i * 0.5, ate: i * 0.5 + 0.42 }));
  const bruto = novoProjeto({
    id: "capacete-1", nome: "Como ajustar o capacete", briefing: { formato: "9:16" },
    midias: [{ id: "fala", arquivo: "fala.mp4", nome: "Gravação na obra", tipo: "video", duracao, largura: 270, altura: 480, fps: 30, etiquetas: ["fala", "rosto"], transcricao: palavras }],
  });
  return aplicar(bruto, { tipo: "montar", cenas: Array.from({ length: trechos }, (_, i) => ({
    nome: `Cena ${i + 1}`, pedacos: [{ midia: "fala", de: +(i * passo).toFixed(3), ate: +((i + 1) * passo - 0.1).toFixed(3) }] })) }, "cora", new Date().toISOString()).projeto;
}

export class MotorFalso {
  projeto: Projeto;
  pedidos: string[] = [];
  mensagens: string[] = [];
  vencidas = new Set<string>();
  chaves = 0;
  /** O que a equipe salvou: os presets e os modelos de cena. */
  presets: Record<string, unknown>[] = [];
  modelos: Record<string, unknown>[] = [];
  /** Quanto a lista de recortes demora: até ela chegar, o editor ainda não tem os vídeos na página. */
  demoraDosRecortes = 0;
  constructor(p: Projeto) { this.projeto = p; }
  /** Máquina de vídeo fora: nenhum pedido responde. */
  fora = false;
  /** Quanto o pedido de exportar demora: sem isto o segundo clique chega com a janela já fechada. */
  demoraDoGerar = 0;
  /** Outra pessoa (ou a Cora) mexe no vídeo direto no motor. */
  mexer(op: Operacao, autor = "cora") { this.projeto = aplicar(this.projeto, op, autor, new Date().toISOString()).projeto; }

  async ligar(page: Page) {
    await page.route(`${MOTOR}/**`, async (r) => {
      const req = r.request(), u = new URL(req.url()), [, , chave, , ...resto] = u.pathname.split("/"), rota = resto.join("/"), m = req.method();
      if (m === "OPTIONS") return r.fulfill({ status: 204, headers: LIVRE });
      const json = (status: number, corpo: unknown) => r.fulfill({ status, json: corpo, headers: LIVRE });
      if (m !== "GET") this.pedidos.push(`${m} ${rota}`);
      if (this.fora) return r.abort();
      if (rota === "gerar") await new Promise((ok) => setTimeout(ok, this.demoraDoGerar));
      if (this.vencidas.has(chave)) return json(403, { ok: false, erro: "link vencido" });
      if (rota === "projeto.json") {
        if (m === "GET") return json(200, this.projeto);
        const c = req.postDataJSON() as { projeto: Projeto; base_passos: number };
        if (c.base_passos !== this.projeto.historico.length) return json(409, { ok: false, projeto: this.projeto });
        this.projeto = c.projeto;
        return json(200, { ok: true });
      }
      if (rota === "exportar" || rota === "final") return json(200, { ok: true, trabalho: "t1" });
      if (rota === "recortes.json") { await new Promise((ok) => setTimeout(ok, this.demoraDosRecortes)); return json(200, { ok: true, recortes: {} }); }
      if (rota === "avisos.json") return json(200, { ok: true, avisos: [] });
      if (rota === "presets.json") return json(200, { ok: true, presets: this.presets });
      if (rota === "modelos-motion.json") return json(200, { ok: true, modelos: this.modelos });
      if (rota === "presets") {
        const c = req.postDataJSON() as Record<string, unknown>;
        if (c.remover) { this.presets = this.presets.filter((x) => x.id !== c.remover); return json(200, { ok: true }); }
        const preset = { id: `dn-${this.presets.length + 1}`, descricao: "", look: "natural", ...c };
        this.presets.push(preset);
        return json(200, { ok: true, preset });
      }
      if (rota === "modelos-motion") {
        const modelo = { id: `mm-${this.modelos.length + 1}`, ...(req.postDataJSON() as Record<string, unknown>) };
        this.modelos.push(modelo);
        return json(200, { ok: true, modelo });
      }
      if (rota === "biblioteca.json") return json(200, { ok: true, musicas: [{ id: "m1", arquivo: "m1.mp3", nome: "Manhã calma", artista: "Domínio público", humor: ["calmo"], licenca: "CC0", duracao: 90, url: `${MOTOR}/m1.mp3` }] });
      if (/^(proxy|midias)\//.test(rota)) {
        const f = /bytes=(\d+)-(\d*)/.exec(req.headers().range ?? ""), total = VIDEO.length;
        const de = f ? Number(f[1]) : 0, ate = f?.[2] ? Math.min(Number(f[2]), total - 1) : total - 1;
        return r.fulfill({ status: f ? 206 : 200, body: VIDEO.subarray(de, ate + 1), contentType: "video/mp4",
          headers: { ...LIVRE, "accept-ranges": "bytes", "x-dnos-versao": "1", ...(f ? { "content-range": `bytes ${de}-${ate}/${total}` } : {}) } });
      }
      return json(200, { ok: true });
    });
  }

  /** Página logada com o editor aberto neste vídeo. */
  async abrir(page: Page, respostas: Record<string, unknown> = {}) {
    await this.ligar(page);
    await logado(page, COLAB, {
      "GET /estudio/acesso": { pode: true, admin: false, instalado: true },
      "GET /estudio/projetos": { projetos: [{ projeto: this.projeto.id, nome: this.projeto.nome, tem_videos: true, etapa: "montagem", cenas: 4, duracao: 24, autores: [], ultimo: null, final: false, capa: null, atualizado: new Date().toISOString() }], guardar_dias: 14 },
      "GET /estudio/looks": { looks: [] },
      [`GET /estudio/projetos/${this.projeto.id}/link`]: { url: `${MOTOR}/a/9.l.x/${this.projeto.id}` },
      [`POST /estudio/projetos/${this.projeto.id}/editar`]: () => ({ base: `${MOTOR}/a/${++this.chaves}.e.x/${this.projeto.id}`, autor: "caio" }),
      "GET /agents": { agents: [{ id: "cora", name: "Cora", status: "online", model: "m", channels: [], channelConfigs: [], tools: [], systemPrompt: "", tokensUsed: 0, sessions: 0, lastActive: "", lastChannel: "" }] },
      "GET /conversations/cora": { messages: [], has_more: false },
      "POST /conversations/cora": (r: Route) => {
        const corpo = r.request().postDataJSON();
        this.mensagens.push(corpo.content);
        return { id: "00000000-0000-4000-8000-000000000999", agent_id: "cora", ...corpo };
      },
      "GET /estudio/em-andamento": { projeto: null },
      ...respostas,
    });
    await page.addInitScript(() => {
      for (const k of ["hsos:notifBannerDismissedAt", "hsos:notifBannerIosDismissedAt", "hsos:notifBannerNegadoDispensado"]) localStorage.setItem(k, String(Date.now()));
    });
    await page.goto(`/estudio/editar/${this.projeto.id}`);
  }
}
