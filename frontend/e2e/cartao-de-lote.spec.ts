/**
 * Cartão de lote (PK-51, #2832) desenhado de verdade, no computador e no
 * celular: três ações do mesmo pedido têm de sair num cartão só, com um botão.
 */
import { expect, test } from "@playwright/test";
import { ADMIN, logado } from "./apoio";

const AGENTE = {
  id: "midas", name: "Midas", status: "online", model: "m", channels: [], channelConfigs: [], tools: [],
  systemPrompt: "", tokensUsed: 0, sessions: 0, lastActive: "", lastChannel: "",
};
const IDS = ["a1", "a2", "a3"];
const acao = (id: string, acao: string, payload: object) => ({ id, status: "pendente", sistema: "taskhs", acao, resumo: id, payload, resultado: null, erro: null });
const ITENS = [
  acao("a1", "comentar", { list_id: 3, card_id: 9, texto: "Peça comprada, chega na quinta.", _exibir: { tarefa: "Trocar o sensor da bancada" } }),
  acao("a2", "mover", { list_id: 3, card_id: 10, para_list_id: 5, _exibir: { tarefa: "Revisar o contrato", para_lista: "Concluído" } }),
  acao("a3", "atualizar", { list_id: 3, card_id: 11, campos: { due_date: "2027-01-08" }, _exibir: { tarefa: "Inventário de janeiro" } }),
];
const quando = (s: number) => new Date(Date.now() - s * 1000).toISOString();
const MENSAGENS = [
  { id: "00000000-0000-4000-8000-000000000201", agent_id: "midas", role: "user", content: "resolve as três", media: null, created_at: quando(60) },
  { id: "00000000-0000-4000-8000-000000000202", agent_id: "midas", role: "agent", content: "🔔 Aguardando sua confirmação: 3 ações", created_at: quando(50),
    media: IDS.map((id) => ({ type: "acao_aprovacao", id, name: id, mimeType: "", base64: "" })) },
];

for (const tela of [{ nome: "computador", width: 1280, height: 900 }, { nome: "celular", width: 390, height: 844 }]) {
  test(`três ações saem num cartão só (${tela.nome})`, async ({ page }, info) => {
    await page.setViewportSize(tela);
    await logado(page, ADMIN, {
      "GET /agents": { agents: [AGENTE] },
      "GET /conversations/midas": { messages: MENSAGENS, has_more: false },
      "GET /acoes/lote": { itens: ITENS },
      "POST /acoes/lote/decidir": { itens: ITENS.map((i) => ({ ...i, status: "feita", resultado: "Pronto." })) },
    });
    await page.goto("/chat?agent=midas");
    const botao = page.getByRole("button", { name: "Confirmar 3" });
    await expect(botao).toHaveCount(1);
    for (const t of ["Trocar o sensor da bancada", "Peça comprada, chega na quinta.", "Revisar o contrato", "Concluído", "Inventário de janeiro"]) {
      await expect(page.getByText(t)).toBeVisible();
    }
    await page.screenshot({ path: info.outputPath(`lote-${tela.nome}.png`) });
    await botao.click();
    await expect(page.getByText("3 feitas")).toBeVisible();
    await expect(botao).toHaveCount(0);
  });
}
