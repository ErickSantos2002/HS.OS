/**
 * Cartão de ação do bot no TaskHS: o dono confirma o que o PAYLOAD diz, não
 * um texto livre — os campos estruturados aparecem sempre.
 */
import { describe, expect, it } from "vitest";
import { cartaoDaAcao, dataBrasilia, nomeDoSistema, rotuloAcao } from "./acoes";

describe("cartão de ação", () => {
  it("status", () => {
    expect(rotuloAcao("feita")).toMatch(/feito/i);
    expect(rotuloAcao("pendente")).not.toMatch(/feito/i);
  });
  it("lista pelo nome quando o servidor resolveu; id só como recurso", () => {
    // 06/11: "Na lista 368" não dizia nada a ninguém.
    expect(cartaoDaAcao("criar", { list_id: 368, title: "T", _exibir: { lista: "EM ANDAMENTO - ERICK" } }).linhas[0])
      .toEqual(["Lista", "EM ANDAMENTO - ERICK"]);
    expect(cartaoDaAcao("criar", { list_id: 368, title: "T" }).linhas[0]).toEqual(["Lista", "lista 368"]);
  });
  it("criar separa descrição e checklist", () => {
    const c = cartaoDaAcao("criar", { list_id: 3, title: "Nova", priority: "high", due_date: "2026-11-10",
      description: "d", checklist: { title: "Checklist", items: ["a", "b"] } });
    expect(c.titulo).toBe("Nova");
    expect(c.linhas).toEqual([["Lista", "lista 3"], ["Membro", "você"], ["Prioridade", "Alta"], ["Prazo", "10/11/2026"]]);
    expect(c.texto).toEqual({ rotulo: "Descrição", valor: "d" });
    expect(c.checklists[0].itens.map((i) => i.texto)).toEqual(["a", "b"]);
  });
  it("mover, comentar e atualizar", () => {
    expect(cartaoDaAcao("mover", { list_id: 3, card_id: 9, para_list_id: 4, _exibir: { tarefa: "X", para_lista: "Feito" } }))
      .toMatchObject({ titulo: "X", linhas: [["Para", "Feito"]] });
    expect(cartaoDaAcao("comentar", { list_id: 3, card_id: 9, texto: "ok" }))
      .toMatchObject({ titulo: "card 9", texto: { rotulo: "Comentário", valor: "ok" } });
    const a = cartaoDaAcao("atualizar", { list_id: 3, card_id: 9, campos: { done: true },
      marcar_itens: [{ checklist_id: 5, item_id: 50, checked: true }], _exibir: { itens: { "5:50": "Miguel" } } });
    expect(a.linhas).toEqual([["Concluída", "sim"]]);
    expect(a.checklists[0].itens).toEqual([{ texto: "Miguel", feito: true }]);
  });
  it("atualizar descrição aparece no bloco de texto", () => {
    const a = cartaoDaAcao("atualizar", { list_id: 3, card_id: 9, campos: { description: "" } });
    expect(a.linhas).toEqual([]);
    expect(a.texto?.valor).toBe("(apagar a descrição)");
  });
  it("checklist novo e itens a marcar aparecem OS DOIS", () => {
    // Revisão de segurança: com `??`, o checklist novo escondia as marcações
    // — e o clique aprovava algo que o cartão não mostrou.
    const a = cartaoDaAcao("atualizar", { list_id: 3, card_id: 9, campos: {},
      checklist: { title: "Novo", items: ["x"] },
      marcar_itens: [{ checklist_id: 5, item_id: 50, checked: true }] });
    expect(a.checklists.map((c) => c.titulo)).toEqual(["Novo", "Marcar no checklist"]);
  });
  it("membros: quem entra e quem sai, pelo nome", () => {
    const c = cartaoDaAcao("membros", { list_id: 3, card_id: 9, adicionar: [2], remover: [1, 5],
      _exibir: { tarefa: "Card", adicionar: ["Ellen"], remover: ["Erick"] } });
    expect(c.verbo).toBe("Membros da tarefa");
    expect(c.titulo).toBe("Card");
    expect(c.linhas).toEqual([["Entram", "Ellen"], ["Saem", "Erick, user_id 5"]]);
  });
  it("acrescentar itens e excluir checklist aparecem no cartão", () => {
    const c = cartaoDaAcao("atualizar", { list_id: 3, card_id: 9, campos: {},
      adicionar_itens: { checklist_id: 5, items: ["Membros de card"] }, excluir_checklist: 6,
      _exibir: { tarefa: "Mudanças HS.OS", adicionar_em: "Mudanças", excluir: { titulo: "Mudanças", itens: 5 } } });
    expect(c.checklists).toEqual([{ titulo: "Acrescentar em “Mudanças”", itens: [{ texto: "Membros de card" }] }]);
    expect(c.linhas).toEqual([["Excluir checklist", "Mudanças (5 itens)"]]);
  });
});

describe("itens do checklist e descrição (PK-49)", () => {
  it("remover, renomear e acrescentar aparecem com o texto do item", () => {
    // O clique aprova exatamente isto: item sem nome seria aprovar no escuro.
    const c = cartaoDaAcao("atualizar", { list_id: 3, card_id: 9, campos: {},
      acrescentar_descricao: "Ligar antes.",
      remover_itens: [{ checklist_id: 6, item_id: 60 }],
      renomear_itens: [{ checklist_id: 5, item_id: 50, text: "Novo" }],
      _exibir: { tarefa: "X", itens: { "6:60": "Velho", "5:50": "Antigo" } } });
    expect(c.linhas).toEqual([["Remover do checklist", "Velho"], ["Renomear item", "Antigo → Novo"]]);
    expect(c.texto).toEqual({ rotulo: "Acrescentar à descrição", valor: "Ligar antes." });
  });
});

describe("cartão do GestorHS (Expedição)", () => {
  it("nome do sistema no cabeçalho", () => {
    expect(nomeDoSistema("gestorhs")).toBe("GestorHS");
    expect(nomeDoSistema("taskhs")).toBe("TaskHS");
  });
  it("receber: o cliente em cada aparelho e o aviso da fase", () => {
    // A série falada pode ser de aparelho de outro cliente: sem o cliente em
    // cada linha, a pessoa confirmaria OS no cliente errado.
    const c = cartaoDaAcao("receber", {
      caixa: 40, data_chegada: null,
      aparelhos: [
        { equipamento_cliente: 5, tipo_servico: "C", condicao_chegada: null, checklist: [8], pilhas: 0, bocais: 2, observacoes: null },
        { equipamento_cliente: 6, tipo_servico: "M", condicao_chegada: "Com avarias", checklist: [], pilhas: 0, bocais: 0, observacoes: null },
      ],
      _exibir: { caixa: "caixa 40", clientes: 2, aviso: "a OS já entra em Laboratório",
        linhas: [{ cliente: "ACME", modelo: "Phoebus", serie: "F1", acessorios: ["Maleta"] },
                 { cliente: "Beta Ltda", modelo: "Phoebus", serie: "F2", acessorios: [] }] },
    });
    expect(c.verbo).toBe("Receber aparelhos");
    expect(c.titulo).toBe("Caixa 40");
    expect(c.linhas).toEqual([["Aparelhos", "2"], ["Clientes", "2 — confira"]]);
    const itens = c.checklists[0].itens.map((i) => i.texto);
    expect(itens[0]).toBe("Phoebus · série F1 · ACME · calibração · Maleta · 2 bocais");
    expect(itens[1]).toContain("Beta Ltda");
    expect(itens[1]).toContain("Com avarias");
    expect(c.texto).toEqual({ rotulo: "Atenção", valor: "a OS já entra em Laboratório" });
  });
  it("receber em caixa nova, de um cliente só, sem aviso", () => {
    const c = cartaoDaAcao("receber", { caixa: null,
      aparelhos: [{ equipamento_cliente: 5, tipo_servico: "A" }],
      _exibir: { caixa: "caixa nova", clientes: 1, aviso: null, linhas: [{ cliente: "ACME", modelo: "P", serie: "F1" }] } });
    expect(c.titulo).toBe("Caixa nova");
    expect(c.linhas).toEqual([["Aparelhos", "1"]]);
    expect(c.texto).toBeUndefined();
  });
  it("avançar caixa", () => {
    const c = cartaoDaAcao("avancar_caixa", { caixa: 41, cliente_principal: 2,
      _exibir: { fase: "Recebido", funcao: "Expedição", total_os: 3, cliente_principal: "Beta Ltda" } });
    expect(c).toMatchObject({ verbo: "Avançar caixa", titulo: "Caixa 41",
      linhas: [["Fase atual", "Recebido"], ["OS", "3"], ["Cliente principal", "Beta Ltda"]] });
  });
  it("fechar caixa mostra o rastreio", () => {
    const c = cartaoDaAcao("fechar_caixa", { caixa: 42, cod_retorno: "BR123",
      _exibir: { total_os: 1, clientes: ["ACME"] } });
    expect(c).toMatchObject({ verbo: "Fechar caixa", titulo: "Caixa 42" });
    expect(c.linhas[0]).toEqual(["Rastreio", "BR123"]);
  });
  it("gerar certificado: as 5 leituras, a média do servidor e o aviso de que conclui", () => {
    // O técnico confirma número por número: leitura escondida seria certificado
    // da Qualidade aprovado sem ser visto. E regerar mostra a data antiga.
    const c = cartaoDaAcao("gerar_certificado", {
      ordem: 11700, calib_cert: "HF02961", calib_temp: "22.0", calib_pressao: "1017.3",
      calib_teste1: "0,170", calib_teste2: "0,170", calib_teste3: "0,170", calib_teste4: "0,180",
      calib_teste5: "0,190", calib_teste_media: "0,176", calib_situacao: "Aparelho subsequente",
      _exibir: { os: 11700, cliente: "ACME", modelo: "Phoebus", serie: "F006097", data: "2026-11-10",
                 substitui: true, tipo: "calibração e manutenção", manutencao: true },
    });
    expect(c.verbo).toBe("Gerar certificado");
    expect(c.titulo).toBe("OS 11700 · série F006097");
    expect(c.linhas).toEqual([["Cliente", "ACME"], ["Modelo", "Phoebus"], ["Código", "HF02961"],
      ["Temperatura", "22.0 °C"], ["Pressão", "1017.3 hPa"], ["Média", "0,176"],
      ["Situação", "Aparelho subsequente"], ["Data", "10/11/2026"]]);
    expect(c.checklists).toEqual([{ titulo: "Leituras",
      itens: ["0,170", "0,170", "0,170", "0,180", "0,190"].map((x, i) => ({ texto: `${i + 1}ª: ${x}` })) }]);
    expect(c.texto?.rotulo).toBe("Atenção");
    expect(c.texto?.valor).toContain("conclui o aparelho");
    expect(c.texto?.valor).toContain("substitui o certificado já gerado");
    expect(c.texto?.valor).toContain("relatório de manutenção");
  });
  it("gerar certificado pela primeira vez sai com a data de hoje e sem 'substitui'", () => {
    const c = cartaoDaAcao("gerar_certificado", { ordem: 1, calib_teste1: "0,1",
      _exibir: { serie: "F1", data: "hoje", substitui: false, manutencao: false } });
    expect(c.linhas).toContainEqual(["Data", "hoje"]);
    expect(c.texto?.valor).not.toContain("substitui");
    expect(c.texto?.valor).not.toContain("manutenção");
  });
  it("cadastrar aparelho", () => {
    const c = cartaoDaAcao("cadastrar_aparelho", { cliente: 1, equipamento: 2, serie: "F9", patrimonio: "P1",
      _exibir: { cliente: "ACME", modelo: "Phoebus" } });
    expect(c).toMatchObject({ verbo: "Cadastrar aparelho", titulo: "Série F9",
      linhas: [["Cliente", "ACME"], ["Modelo", "Phoebus"], ["Patrimônio", "P1"]] });
  });
  it("nova proposta: total, itens com o preço do payload e os lembretes em destaque", () => {
    // Fase 2c. O que vai ao PDF do cliente é o payload: preço e quantidade saem
    // dele; lembrete escondido seria a pessoa confirmando sem ler o que fugiu
    // do padrão.
    const c = cartaoDaAcao("criar_proposta", {
      destinatario: { tipo: "cliente", id: 7 }, frete: 150, desconto: 10, condicao_pagamento: "60 dias",
      validade_dias: 30,
      itens: [{ descricao: "CALIBRAÇÃO COM GÁS", sku: "312", quantidade: 3, unidade: "UN", preco_un: 350 },
              { descricao: "BOCAL", sku: "P1", quantidade: 1200, unidade: "UN", preco_un: 2 }],
      aparelhos: [{ equipamento_cliente: 70 }],
      _exibir: { cliente: "ACME Transportes", total: 3590, modelo: "padrão",
        itens: [{ fora_do_catalogo: true }, { fora_do_catalogo: false }],
        aparelhos: [{ modelo: "Alcoolímetro X", serie: "F1" }],
        lembretes: ["Preço diferente do catálogo.", "Aparelho F2 ficou fora."] },
    });
    expect(c.verbo).toBe("Nova proposta");
    expect(c.titulo).toBe("ACME Transportes");
    expect(c.linhas).toEqual([["Total", "R$ 3.590,00"], ["Frete", "R$ 150,00"], ["Desconto", "R$ 10,00"],
      ["Pagamento", "60 dias"], ["Validade", "30 dias"], ["Modelo", "padrão"]]);
    expect(c.checklists[0]).toEqual({ titulo: "Itens", itens: [
      { texto: "3 × CALIBRAÇÃO COM GÁS — R$ 350,00 = R$ 1.050,00 (≠ catálogo)" },
      { texto: "1200 × BOCAL — R$ 2,00 = R$ 2.400,00" }] });
    expect(c.checklists[1]).toEqual({ titulo: "Aparelhos", itens: [{ texto: "Alcoolímetro X · série F1" }] });
    expect(c.texto).toEqual({ rotulo: "Lembretes", valor: "Preço diferente do catálogo.\nAparelho F2 ficou fora." });
  });
  it("nova proposta no padrão: sem desconto, sem lembrete, pagamento em branco", () => {
    const c = cartaoDaAcao("criar_proposta", { frete: 0, itens: [], _exibir: { cliente: "X", total: 0, lembretes: [] } });
    expect(c.linhas.map(([k]) => k)).not.toContain("Desconto");
    expect(c.linhas).toContainEqual(["Pagamento", "em branco"]);
    expect(c.texto).toBeUndefined();
  });
  it("alterar proposta: total antes → depois, uma linha por mudança, o que entra e o que sai", () => {
    // O `PUT` substitui a lista inteira: o cartão tem que mostrar o que SAI,
    // senão a pessoa aprova perder um aparelho sem ver.
    const c = cartaoDaAcao("alterar_proposta", { proposta: 500, corpo: { condicao_pagamento: "60 dias" },
      _exibir: { numero: 1234, cliente: "ACME", total_antes: 940, total_depois: 1335,
        mudancas: [["Pagamento", "30 dias", "60 dias"]],
        itens_entram: ["3 × CALIBRAÇÃO — R$ 395,00"], itens_saem: ["2 × CALIBRAÇÃO — R$ 395,00"],
        aparelhos_entram: [], aparelhos_saem: ["Alcoolímetro X · série F3"],
        lembretes: ["O texto de outros itens foi editado na tela."] } });
    expect(c.verbo).toBe("Alterar proposta");
    expect(c.titulo).toBe("Proposta 1234 · ACME");
    expect(c.linhas).toEqual([["Total", "R$ 940,00 → R$ 1.335,00"], ["Pagamento", "30 dias → 60 dias"]]);
    expect(c.checklists).toEqual([
      { titulo: "Entram", itens: [{ texto: "3 × CALIBRAÇÃO — R$ 395,00" }] },
      { titulo: "Saem", itens: [{ texto: "2 × CALIBRAÇÃO — R$ 395,00" }, { texto: "Alcoolímetro X · série F3" }] }]);
    expect(c.texto).toEqual({ rotulo: "Lembretes", valor: "O texto de outros itens foi editado na tela." });
  });
});

describe("cartão do HSGrowth", () => {
  it("o sistema tem nome", () => {
    expect(nomeDoSistema("hsgrowth")).toBe("HSGrowth");
  });
  it("cartão do registrar mostra as quatro partes", () => {
    // O vendedor confirma o que o cartão mostra: campo, nota, etapa e tarefas
    // têm que estar todos lá, com valores do payload. Faltar uma parte seria
    // aprovar o que não foi visto.
    const c = cartaoDaAcao("hsgrowth_registrar", {
      card_id: 7, campos: { value: 1500, modality: "locacao" }, nota: "Falei com o diretor.",
      mover_para: 61, campos_personalizados: [{ field_definition_id: 3, value: "Sim" }],
      tarefas: [{ op: "criar", title: "Ligar", task_type: "call", priority: "high", due_date: "2026-11-19T13:00:00Z" },
                { op: "concluir", task_id: 9, valida: true }, { op: "concluir", task_id: 10, valida: false }],
      _exibir: { card: "ACME", cliente: "ACME SA", antes: { value: 1000, modality: null },
        campos_personalizados: ["Nº de bafômetros"], tarefas: ["Ligar", "Reunião X", "Ligar Y"],
        etapa_para: "Qualificação", aviso: "Falta reunião agendada." } });
    expect(c.verbo).toBe("Atualizar card");
    expect(c.titulo).toBe("ACME");
    expect(c.linhas).toEqual([
      ["Cliente", "ACME SA"], ["Valor", "1500 (antes: 1000)"], ["Modalidade", "locacao (antes: (vazio))"],
      ["Nº de bafômetros", "Sim"],
      ["Nova tarefa", "Ligação · Ligar · prioridade Alta · 19/11/2026 10:00"],
      ["Concluir", "Reunião X · realizada"], ["Concluir", "Ligar Y · tentativa sem resultado"],
      ["Mover para", "Qualificação"], ["Atenção", "Falta reunião agendada."]]);
    expect(c.texto).toEqual({ rotulo: "Nota", valor: "Falei com o diretor." });
  });
  it("perder mostra o motivo", () => {
    const c = cartaoDaAcao("hsgrowth_perder", { card_id: 7, motivo: "Sem orçamento", _exibir: { card: "ACME" } });
    expect(c.verbo).toBe("Marcar como PERDIDO");
    expect(c.linhas).toEqual([["Motivo", "Sem orçamento"]]);
    expect(cartaoDaAcao("hsgrowth_ganhar", { card_id: 7, _exibir: { card: "ACME" } }).verbo).toBe("Marcar como GANHO");
    expect(cartaoDaAcao("hsgrowth_noshow", { card_id: 7, task_id: 2, _exibir: { card: "ACME", reuniao: "Demo" } }).verbo)
      .toBe("Cliente não compareceu");
  });
  it("cliente mostra antes e depois", () => {
    // O depois é o do payload (o que vai ao cadastro compartilhado); o antes, do `_exibir`.
    const c = cartaoDaAcao("hsgrowth_cliente", { card_id: 7, cliente: { id: 4, campos: { sector: "Mineração" } },
      contato: { id: 5, campos: { email: "a@b.com" } },
      _exibir: { card: "ACME", antes: { cliente: { sector: null }, contato: { email: "velho@b.com" } },
                 depois: { cliente: { sector: "FORJADO" } } } });
    expect(c.linhas).toEqual([["Cliente · Setor", "(vazio) → Mineração"], ["Contato · E-mail", "velho@b.com → a@b.com"]]);
  });
  it("lead novo mostra cliente, contato e campos", () => {
    const c = cartaoDaAcao("hsgrowth_criar_lead", { titulo: "Bafômetros", list_id: 61,
      cliente: { campos: { name: "ACME", sector: "Mineração" } }, contato: { campos: { name: "Ana", phone: "11999" } },
      campos_do_card: { value: 900 }, _exibir: { etapa: "Lead Novo", documento: "123", cliente: "ACME",
        cliente_existente: false, contato: "Ana" } });
    expect(c.verbo).toBe("Novo lead");
    expect(c.titulo).toBe("Bafômetros");
    expect(c.linhas).toContainEqual(["Cliente (novo)", "ACME"]);
    expect(c.linhas).toContainEqual(["Contato (novo)", "Ana"]);
    expect(c.linhas).toContainEqual(["Contato · Telefone", "11999"]);
    expect(c.linhas).toContainEqual(["Valor", "900"]);
  });
  it("data da tarefa sai em horário de Brasília", () => {
    expect(dataBrasilia("2026-11-19T13:00:00Z")).toBe("19/11/2026 10:00");
    expect(dataBrasilia("2026-11-19T02:30:00Z")).toBe("18/11/2026 23:30");
  });
  it("previsão de fechamento do card sai em horário de Brasília, não no dia UTC", () => {
    // `due_date` vai ao HSGrowth em UTC: 02:00Z do dia 20 é 23:00 do dia 19 em
    // Brasília. Mostrar só a data UTC poria a previsão um dia depois.
    const c = cartaoDaAcao("hsgrowth_registrar", { card_id: 7, campos: { due_date: "2026-11-20T02:00:00Z" },
      _exibir: { card: "ACME", antes: { due_date: "2026-11-25T15:00:00Z" } } });
    expect(c.linhas).toContainEqual(["Previsão", "19/11/2026 23:00 (antes: 25/11/2026 12:00)"]);
  });
  it("tarefa nova mostra o título do payload, sem _exibir", () => {
    // O executor cria com o `title` do payload; mostrar outra coisa aprovaria o que não vai.
    const c = cartaoDaAcao("hsgrowth_registrar", { card_id: 7,
      tarefas: [{ op: "criar", title: "Enviar proposta", task_type: "email" }] });
    expect(c.linhas).toEqual([["Nova tarefa", "E-mail · Enviar proposta"]]);
  });
  it("lead sem _exibir não inventa etapa nem cliente; cliente existente não lista campos", () => {
    const c = cartaoDaAcao("hsgrowth_criar_lead", { titulo: "L", list_id: 61,
      cliente: { campos: { name: "ACME", sector: "Mineração" } }, contato: { id: 5 }, campos_do_card: {} });
    expect(c.linhas).toContainEqual(["Etapa", "etapa 61"]);
    expect(c.linhas).toContainEqual(["Cliente (novo)", "ACME"]);
    const e = cartaoDaAcao("hsgrowth_criar_lead", { titulo: "L", list_id: 61,
      cliente: { id: 4, campos: { sector: "IGNORADO" } }, contato: { id: 5 }, campos_do_card: {} });
    expect(e.linhas.some(([k]) => k.includes("Setor"))).toBe(false);
  });
});

describe("cartão do HSGrowth Serviços", () => {
  it("o sistema tem nome", () => {
    expect(nomeDoSistema("hsgrowth_servicos")).toBe("HSGrowth");
  });
  it("registrar mostra tudo em ordem, com valores do payload", () => {
    // Faltar uma parte (resumo, atividade, anotação, etapa) é aprovar o que não foi visto;
    // um valor forjado no _exibir aparecendo seria mostrar o que não será executado.
    const c = cartaoDaAcao("hsgrowth_servicos_registrar", {
      board_id: 1, card_id: 7, campos: { title: "Novo título", due_date: "2026-11-20T02:00:00Z" },
      negocio: { service_type: "recalibracao", form_answered: true },
      atividades: [
        { op: "criar", category: "atividade", activity_type: "call", title: "Ligar", priority: "high", due_date: "2026-11-19T13:00:00Z" },
        { op: "criar", category: "anotacao", description: "Falei com o cliente." },
        { op: "concluir", activity_id: 9, valida: false }],
      mover: { de: 1, para: 2 },
      _exibir: { card: "ACME", quadro: "Serviços", cliente: "ACME SA", negocio_antes: { service_type: "manutencao", form_answered: false },
        atividades_nomes: { "9": "Reunião X" }, etapa_de: "Novo", etapa_para: "Orçamento", aviso: "Atenção ao prazo.",
        service_type: "FORJADO" } });
    expect(c.titulo).toBe("ACME · Serviços");
    expect(c.linhas).toEqual([
      ["Cliente", "ACME SA"], ["Título", "Novo título"], ["Previsão", "19/11/2026 23:00"],
      ["Tipo de serviço", "Manutenção → Recalibração"], ["Formulário respondido", "não → sim"],
      ["Nova atividade", "Ligação · Ligar · prioridade Alta · 19/11/2026 10:00"],
      ["Anotação", "Falei com o cliente."],
      ["Concluir atividade", "Reunião X · tentativa sem resultado"],
      ["Etapa", "Novo → Orçamento"], ["Atenção", "Atenção ao prazo."]]);
    expect(JSON.stringify(c)).not.toContain("FORJADO");
  });
  it("itens mostram operação, nome e valores do payload", () => {
    const c = cartaoDaAcao("hsgrowth_servicos_itens", { board_id: 1, card_id: 7, ops: [
      { tipo: "aparelho", acao: "por", corpo: { product_id: 3, quantity: 2, unit_price: 1500 } },
      { tipo: "servico", acao: "tirar", item_id: 8 }],
      _exibir: { card: "ACME", itens_nomes: ["Bafômetro X", "Calibração"] } });
    expect(c.checklists[0].itens.map((i) => i.texto)).toEqual([
      "Pôr aparelho · Bafômetro X · 2 un. · R$ 1.500,00 cada", "Tirar serviço · Calibração"]);
  });
  it("ganhar destaca o aviso", () => {
    const c = cartaoDaAcao("hsgrowth_servicos_ganhar", { board_id: 1, card_id: 7, de: 5, para: 6,
      _exibir: { card: "ACME", etapa_de: "Aprovado", etapa_para: "Ganho", aviso: "Proposta não conferida." } });
    expect(c.verbo).toBe("Marcar como GANHO");
    expect(c.linhas).toEqual([["Etapa", "Aprovado → Ganho"],
      ["Atividades", "as pendentes são concluídas, menos follow-up"], ["Atenção", "Proposta não conferida."]]);
  });
  it("nº do pedido é texto: zero à esquerda e letras aparecem como vieram", () => {
    const c = cartaoDaAcao("hsgrowth_servicos_registrar", { board_id: 1, card_id: 7,
      negocio: { order_number: "035897" }, _exibir: { card: "ACME", negocio_antes: { order_number: "PED-1" } } });
    expect(c.linhas).toContainEqual(["Nº do pedido", "PED-1 → 035897"]);
  });
    it("ganhar mostra o número da proposta que o servidor grava em `_exibir.proposta.numero`", () => {
    const c = cartaoDaAcao("hsgrowth_servicos_ganhar", { board_id: 1, card_id: 7, de: 14, para: 19,
      _exibir: { card: "ACME", etapa_de: "Aguardando Pedido", etapa_para: "Negócio Ganho", valor: 900,
        proposta: { numero: 812 }, aviso: "O ganho avisa o GestorHS e a caixa vai para o Financeiro." } });
    expect(c.linhas).toContainEqual(["Proposta", "812"]);
    expect(c.linhas).toContainEqual(["Atenção", "O ganho avisa o GestorHS e a caixa vai para o Financeiro."]);
  });
  it("perder mostra o motivo do payload", () => {
    const c = cartaoDaAcao("hsgrowth_servicos_perder", { board_id: 2, card_id: 7, de: 5, para: 9, motivo: "Sem Conserto",
      _exibir: { card: "ACME", etapa_de: "Em andamento", etapa_para: "Perdido", motivo: "FORJADO" } });
    expect(c.linhas).toEqual([["Motivo", "Sem Conserto"], ["Etapa", "Em andamento → Perdido"],
      ["Atividades", "as pendentes são concluídas, menos follow-up"]]);
  });
  it("anexar mostra número, arquivo e o que substitui", () => {
    const c = cartaoDaAcao("hsgrowth_servicos_anexar_proposta", { board_id: 1, card_id: 7, numero: 1234,
      nome_arquivo: "Proposta 1234.pdf", _exibir: { card: "ACME", proposta: { numero: 999, cliente: "ACME SA", valor: 2000 },
        substitui: "Proposta 1200.pdf", aviso: "substitui Proposta 1200.pdf" } });
    expect(c.linhas).toEqual([["Proposta", "1234"], ["Cliente da proposta", "ACME SA"], ["Valor", "R$ 2.000,00"],
      ["Arquivo", "Proposta 1234.pdf"], ["Substitui", "Proposta 1200.pdf"], ["Atenção", "substitui Proposta 1200.pdf"]]);
  });
});

describe("cartão do TalentHS", () => {
  it("sistema no cabeçalho e verbo por ação", () => {
    expect(nomeDoSistema("talenths")).toBe("TalentHS");
    expect(cartaoDaAcao("talenths_aprovar_ausencia", { acao: "aprovar_ausencia", ids: [], campos: {} }).verbo)
      .toBe("Aprovar ausência");
  });
  it("ausência parcial mostra dia e horários do payload; aviso vira Atenção", () => {
    const c = cartaoDaAcao("talenths_pedir_ausencia", {
      acao: "pedir_ausencia",
      campos: { type_id: "t", start_date: "2026-11-17", start_time: "13:00", end_time: "18:00", reason: "obra" },
      _exibir: { tipo: "Folga", avisos: ["“Folga” não pede aprovação: o pedido já nasce APROVADO."] } });
    expect(c.titulo).toBe("Folga");
    expect(c.linhas).toEqual([["Quando", "17/11/2026, das 13:00 às 18:00"], ["Motivo", "obra"],
      ["Atenção", "“Folga” não pede aprovação: o pedido já nasce APROVADO."]]);
  });
  it("lote de aprovação mostra a lista INTEIRA", () => {
    // Aprovar o que o cartão não mostrou é o que a releitura no clique e o cartão evitam.
    const c = cartaoDaAcao("talenths_aprovar_ausencia", {
      acao: "aprovar_ausencia", ids: ["a", "b"], campos: { note: "ok" },
      _exibir: { itens: [{ pessoa: "Paulo", tipo: "Férias", datas: "2026-12-01 a 2026-12-10" },
                         { pessoa: "Erick", tipo: "Folga", datas: "2026-11-17" }] } });
    expect(c.titulo).toBe("2 pedidos");
    expect(c.checklists[0].itens.map((i) => i.texto))
      .toEqual(["Paulo · Férias · 2026-12-01 a 2026-12-10", "Erick · Folga · 2026-11-17"]);
    expect(c.linhas).toEqual([["Observação", "ok"]]);
  });
  it("horário do ponto em Brasília, com ou sem fuso no texto", () => {
    const c = cartaoDaAcao("talenths_ajustar_ponto", {
      acao: "ajustar_ponto", id: "b", campos: { requested_punched_at: "2026-11-12T08:00:00-03:00", reason: "trânsito" },
      _exibir: { batida: "2026-11-12T11:02:00+00:00", tipo: "in" } });
    expect(c.titulo).toBe("Batida de entrada");
    expect(c.linhas.slice(0, 2)).toEqual([["De", "12/11/2026 08:02"], ["Para", "12/11/2026 08:00"]]);
  });
  it("comunicado: rascunho por padrão; publicado é dito com todas as letras", () => {
    const rascunho = cartaoDaAcao("talenths_criar_comunicado", {
      acao: "criar_comunicado", campos: { title: "Feriado", content: "Dia 20" } });
    expect(rascunho.linhas).toContainEqual(["Situação", "rascunho (ninguém vê ainda)"]);
    expect(rascunho.texto).toEqual({ rotulo: "Texto", valor: "Dia 20" });
    const publicado = cartaoDaAcao("talenths_criar_comunicado", {
      acao: "criar_comunicado", campos: { title: "Feriado", content: "Dia 20", publicar: true } });
    expect(publicado.linhas).toContainEqual(["Situação", "PUBLICADO — toda a empresa vê"]);
  });
  it("editar comunicado sem `publicar` diz que mantém a situação", () => {
    const c = cartaoDaAcao("talenths_editar_comunicado", {
      acao: "editar_comunicado", id: "x", campos: { title: "Feriado (20/11)" },
      _exibir: { comunicado: "Feriado", antes: { title: "Feriado", status: "published" } } });
    expect(c.linhas).toEqual([["Título", "Feriado → Feriado (20/11)"], ["Situação", "publicado (mantém)"]]);
  });
  it("evento sempre diz que toda a empresa vê", () => {
    const c = cartaoDaAcao("talenths_criar_evento", {
      acao: "criar_evento", campos: { title: "Feriado", start_date: "2026-11-20", event_type: "holiday" } });
    expect(c.linhas).toEqual([["Quando", "20/11/2026"], ["Tipo", "Feriado"], ["Quem vê", "toda a empresa"]]);
  });
  it("realizado mostra o antes e que o comentário fica", () => {
    const c = cartaoDaAcao("talenths_lancar_realizado_meta", {
      acao: "lancar_realizado_meta", id: "m", campos: { mes: 11, actual_value: 95.5 },
      _exibir: { meta: "Faturamento", planejado: 100, antes: { actual_value: 80, comment: "parcial" } } });
    expect(c.titulo).toBe("Faturamento");
    expect(c.linhas).toEqual([["Mês", "novembro"], ["Planejado", "100"], ["Realizado", "80 → 95,5"],
      ["Comentário", "parcial (mantém)"]]);
  });
  it("PDI novo lista as ações com prazo e mostra a pessoa pelo nome", () => {
    const c = cartaoDaAcao("talenths_criar_pdi", {
      acao: "criar_pdi", campos: { user_id: "u", title: "Liderança",
        acoes: [{ title: "Curso" }, { title: "Mentoria", due_date: "2026-12-15" }] },
      _exibir: { pessoa: "Paulo Lima", ciclo: "2026" } });
    expect(c.linhas).toEqual([["Pessoa", "Paulo Lima"], ["Ciclo", "2026"]]);
    expect(c.checklists[0].itens.map((i) => i.texto)).toEqual(["Curso", "Mentoria · até 15/12/2026"]);
  });
  it("tarefa de integração diz o estado pedido, não um toggle", () => {
    const c = cartaoDaAcao("talenths_concluir_tarefa_onboarding", {
      acao: "concluir_tarefa_onboarding", id: "t", campos: { concluir: false }, _exibir: { tarefa: "Ler o manual" } });
    expect(c.linhas).toEqual([["Marcar como", "em aberto (reabrir)"]]);
  });
});

describe("cartão do ChamadosHS", () => {
  // Spec 2026-12-14-guardi-chamadoshs. O cartão mostra o que o PAYLOAD manda ao
  // ChamadosHS; o `_exibir` só nomeia (categoria, chamado) — nunca um valor executado.
  it("o sistema tem nome", () => {
    expect(nomeDoSistema("chamadoshs")).toBe("ChamadosHS");
  });
  it("abrir mostra setor, prioridade, categoria e a descrição inteira", () => {
    const c = cartaoDaAcao("chamadoshs_abrir", { setor_destino: "TI", titulo: "Impressora do 2º andar",
      descricao: "Não imprime desde ontem.", categoria_id: 3, prioridade: "Alta",
      _exibir: { categoria: "Impressoras", prioridade: "Baixa" } });
    expect(c.verbo).toBe("Abrir chamado");
    expect(c.titulo).toBe("Impressora do 2º andar");
    expect(c.linhas).toEqual([["Para", "TI"], ["Prioridade", "Alta"], ["Categoria", "Impressoras"]]);
    expect(c.texto).toEqual({ rotulo: "Descrição", valor: "Não imprime desde ontem." });
  });
  it("reunião mostra convidados, horário e quem está ocupado", () => {
    const c = cartaoDaAcao("agenda_reuniao", { titulo: "Alinhamento", inicio: "2026-11-10T14:00", fim: "2026-11-10T14:30",
      convidados: ["lara@hs.com"], online: true, chave: "k", _exibir: { ocupados: ["lara@hs.com"] } });
    expect(c.verbo).toBe("Marcar reunião");
    expect(c.linhas).toEqual([["Quando", "10/11/2026, 14:00 às 14:30"], ["Convidados", "lara@hs.com"],
      ["Onde", "Teams"], ["Ocupado nesse horário", "lara@hs.com"]]);
    const r = cartaoDaAcao("agenda_reuniao", { evento_id: "E", titulo: "A", inicio: "2026-11-11T10:00",
      fim: "2026-11-11T10:45", _exibir: { antes: "10/11 às 09:00" } });
    expect([r.verbo, ...r.linhas]).toEqual(["Remarcar reunião", ["Era", "10/11 às 09:00"],
      ["Quando", "11/11/2026, 10:00 às 10:45"]]);
  });
  it("abrir na Qualidade sem título nem prioridade diz o que vale", () => {
    const c = cartaoDaAcao("chamadoshs_abrir", { setor_destino: "QUALIDADE", descricao: "Revisar o POP." });
    const d = cartaoDaAcao("docshs_criar_documento", { titulo: "Limpeza", tipo_id: 1, setor_id: 2, formato: "pptx",
      conteudo: "# Limpeza", _exibir: { tipo: "PGS · Procedimento", setor: "LAB" } });
    expect(d?.linhas).toEqual([["Arquivo", "Apresentação (PowerPoint)"], ["Tipo", "PGS · Procedimento"], ["Setor", "LAB"]]);
    expect(d?.texto?.valor).toBe("# Limpeza");
    expect(c.titulo).toMatch(/gerado/);
    expect(c.linhas).toEqual([["Para", "QUALIDADE"], ["Prioridade", "Média (padrão)"]]);
  });
  it("comentar, cancelar e avaliar", () => {
    expect(cartaoDaAcao("chamadoshs_comentar", { chamado_id: 7, comentario: "oi", _exibir: { chamado: "CH-7 · VPN" } }))
      .toMatchObject({ verbo: "Comentar no chamado", titulo: "CH-7 · VPN", texto: { rotulo: "Comentário", valor: "oi" } });
    expect(cartaoDaAcao("chamadoshs_cancelar", { chamado_id: 7, versao_esperada: 3, _exibir: { chamado: "CH-7 · VPN", status: "Aberto" } }))
      .toMatchObject({ verbo: "Cancelar chamado", titulo: "CH-7 · VPN", linhas: [["Status agora", "Aberto"]] });
    const a = cartaoDaAcao("chamadoshs_avaliar", { chamado_id: 7, avaliacao: 5, _exibir: { chamado: "CH-7", nota_anterior: 3 } });
    expect(a.linhas).toEqual([["Nota", "5 de 5"], ["Substitui", "3 de 5"]]);
    expect(cartaoDaAcao("chamadoshs_cancelar", { chamado_id: 7 }).titulo).toBe("chamado 7");
  });
});

describe("nota no Tiny (#2793)", () => {
  const itens = [{ descricao: "Aparelho", quantidade: 2, valor_unitario: "1000.00", total: "2000.00", cfop: "6102", ncm: "9027.89.99" }];

  it("criar mostra o pedido, os avisos e que ainda não emite", () => {
    const c = cartaoDaAcao("datacore_nota_criar", { pedido: "x", nota: {}, _exibir: { avisos: ["Preço diferente."], resumo: {
      tipo: "venda", cliente: "Cliente Exemplo", documento: "1", natureza_texto: "CFOP 6102 - Venda", frete: "R", itens,
      total: "2000.00", forma_pagamento: "boleto", prazos: [30, 60], vendedor: "Vendas Um", observacao: "SN: A1" } } });
    expect([c.verbo, c.titulo]).toEqual(["Criar nota", "Cliente Exemplo"]);
    expect(c.linhas).toContainEqual(["Total", "R$ 2.000,00"]);
    expect(c.linhas).toContainEqual(["Pagamento", "Boleto · 30/60 dias"]);
    expect(c.linhas).toContainEqual(["Frete", "por nossa conta"]);
    expect(Object.fromEntries(c.linhas)["Ao confirmar"]).toContain("sem emitir");
    expect(c.checklists[1]).toEqual({ titulo: "Confira", itens: [{ texto: "Preço diferente." }] });
    expect(c.texto?.valor).toBe("SN: A1");
  });

  it("emitir mostra a nota do Tiny, com imposto, SEFAZ e sem e-mail", () => {
    const c = cartaoDaAcao("datacore_nota_emitir", { nota: 7, impressao: "abc", _exibir: { avisos: [], nota: {
      numero: "10", cliente: "Cliente Exemplo", natureza_texto: "CFOP 6102 - Venda", frete: "S", itens, total: "2000.00",
      valor_icms: "0.00", valor_ipi: "0.00", observacao: "" } } });
    expect([c.verbo, c.titulo]).toEqual(["Emitir nota", "Nota 10 · Cliente Exemplo"]);
    expect(c.linhas).toContainEqual(["ICMS", "R$ 0,00"]);
    expect(c.linhas.some(([k]) => k === "IPI")).toBe(false);
    const aviso = Object.fromEntries(c.linhas)["Ao confirmar"];
    expect(aviso).toContain("SEFAZ");
    expect(aviso).toContain("Nenhum e-mail");
    expect(c.checklists[0].itens[0].texto).toContain("CFOP 6102");
    expect(c.checklists).toHaveLength(1);
  });

  it("dado faltando aparece como falta, nunca some", () => {
    const c = cartaoDaAcao("datacore_nota_emitir", { nota: 7 });
    expect(c.linhas).toContainEqual(["Natureza", "não informada"]);
    expect(c.texto?.valor).toBe("(vazia)");
  });
});
