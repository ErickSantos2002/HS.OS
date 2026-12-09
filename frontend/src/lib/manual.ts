/**
 * Manual do HS.OS por departamento — item 4.8 do cartão 2880 (PK-40, cartão 2830).
 * Spec: docs/superpowers/specs/2026-12-09-manual-por-departamento-design.md
 *
 * ⚠️ **Todo pedido daqui tem que caber no que o Guardi FAZ.** O conteúdo saiu
 * do catálogo da tela "Capacidade" (`backend/app/capacidade_assuntos.py`), que
 * é o que existe de verdade em cada sistema. Pedido pronto que o Guardi não
 * consegue cumprir ensina a pessoa a desistir dele — o contrário do que o
 * manual quer. Ao tirar uma consulta ou ação do Guardi, tire o pedido daqui.
 *
 * ⚠️ **O que cada pessoa alcança depende do login dela em cada sistema.** O
 * manual não promete: aponta para a "Capacidade", que pergunta a cada sistema.
 *
 * `[entre colchetes]` é o que a pessoa troca antes de mandar — a tela destaca.
 */

export type Sistema =
  | "TaskHS" | "TalentHS" | "DocsHS" | "GestorHS" | "HSGrowth" | "DataCore"
  | "E-mail" | "Outlook" | "Lembretes" | "Memória";

export interface PedidoPronto {
  texto: string;
  /** Sem sistema: pedido geral, sobre o próprio Guardi. */
  sistema?: Sistema;
  /** Escrita em outro sistema: sai um cartão para confirmar antes. */
  confirma?: boolean;
}

export interface Setor {
  chave: string;
  nome: string;
  /** `profiles.departamento` que caem aqui, já normalizados (`normalizarSetor`). */
  departamentos: string[];
  resumo: string;
  pedidos: PedidoPronto[];
}

export interface DiaDaSemana {
  dia: string;
  titulo: string;
  texto: string;
  pedido?: PedidoPronto;
}

export const PRIMEIRA_SEMANA: DiaDaSemana[] = [
  {
    dia: "Dia 1",
    titulo: "Apresente-se e veja o que ele alcança",
    texto:
      "O Guardi é o seu agente pessoal: atende só você e entra nos sistemas da HS com o seu login, " +
      "nem mais nem menos do que você pode. Abra a conversa com ele e toque em \"Capacidade\" " +
      "(ao lado de \"Conversas anteriores\") para ver, sistema por sistema, o que ele consegue fazer por você.",
    pedido: { texto: "Oi! Eu trabalho no [seu setor]. O que você consegue fazer por mim no dia a dia?" },
  },
  {
    dia: "Dia 2",
    titulo: "Ensine o seu jeito",
    texto:
      "Peça para ele lembrar de preferências: como você assina, os clientes que atende, o formato " +
      "de resumo que prefere. Ele guarda na hora. Você vê e apaga o que ele lembra em " +
      "Configurações → Meu Perfil.",
    pedido: { texto: "Lembra que eu assino como [Seu Nome] | [Setor] e que prefiro resumos em tópicos curtos.", sistema: "Memória" },
  },
  {
    dia: "Dia 3",
    titulo: "Crie um lembrete de rotina",
    texto:
      "Ele avisa na hora marcada, uma vez ou toda semana, e pode já trazer o que você precisa " +
      "conferir. Os lembretes ficam na página Agenda.",
    pedido: { texto: "Me lembra toda segunda às 9h de conferir [o que você confere toda semana].", sistema: "Lembretes" },
  },
  {
    dia: "Dia 4",
    titulo: "Peça uma ação e aprove",
    texto:
      "O Guardi nunca grava nada sozinho em outro sistema. Quando o pedido muda alguma coisa — criar " +
      "tarefa, pedir folga, marcar um negócio como ganho —, ele mostra um cartão com o que vai fazer, " +
      "e só executa quando você confirma.",
    pedido: { texto: "Cria uma tarefa no TaskHS para eu [o que precisa ser feito] até [sexta].", sistema: "TaskHS", confirma: true },
  },
  {
    dia: "Dia 5",
    titulo: "Mande arquivo, foto ou áudio",
    texto:
      "Planilha, PDF, foto de uma etiqueta ou um áudio: anexe no campo da conversa e diga o que quer. " +
      "Com o e-mail conectado, ele também lê a sua caixa e prepara respostas — que você confere antes de sair.",
    pedido: { texto: "Quais e-mails não lidos eu tenho? Resume os que precisam de resposta hoje.", sistema: "E-mail" },
  },
];

export const DICAS: string[] = [
  "Seja específico: cliente, período, número da OS ou do card. \"As notas da Vale de novembro\" rende mais que \"as notas\".",
  "Pode falar por áudio — ele entende.",
  "Ele não inventa: se não achar o dado ou não tiver acesso, diz. Desconfie de número sem fonte e pergunte de onde veio.",
  "Não peça para ele guardar senha. Senha mora no FortiPAM.",
];

export const PARA_TODOS: PedidoPronto[] = [
  { texto: "Quais tarefas minhas vencem esta semana?", sistema: "TaskHS" },
  { texto: "Tenho algum card parado ou atrasado?", sistema: "TaskHS" },
  { texto: "Quero tirar folga no dia [data]. Pode pedir para mim?", sistema: "TalentHS", confirma: true },
  { texto: "Como ficou o meu ponto na semana passada?", sistema: "TalentHS" },
  { texto: "Quem está de férias ou ausente esta semana?", sistema: "TalentHS" },
  { texto: "Tenho leitura, treinamento ou assinatura pendente no DocsHS?", sistema: "DocsHS" },
  { texto: "O que eu tenho amanhã na agenda?", sistema: "Outlook" },
];

export const SETORES: Setor[] = [
  {
    chave: "vendas",
    nome: "Comercial — Vendas",
    departamentos: ["COMERCIAL-VENDAS"],
    resumo: "Funil de vendas no HSGrowth, histórico de compra no DataCore e propostas no GestorHS.",
    pedidos: [
      { texto: "Quais são os meus negócios abertos no HSGrowth e em que etapa está cada um?", sistema: "HSGrowth" },
      { texto: "Acabei de falar com a [empresa]: registra no card que pediram proposta de [quantidade] aparelhos e cria uma tarefa de retorno para [quinta].", sistema: "HSGrowth", confirma: true },
      { texto: "Quais tarefas e reuniões eu tenho atrasadas no HSGrowth?", sistema: "HSGrowth" },
      { texto: "Marca o card da [empresa] como ganho.", sistema: "HSGrowth", confirma: true },
      { texto: "Quanto a [empresa] comprou da gente este ano, e quais notas saíram?", sistema: "DataCore" },
      { texto: "Monta no GestorHS uma proposta para a [empresa] com [quantidade] [modelo].", sistema: "GestorHS", confirma: true },
      { texto: "Puxa os dados da Receita do CNPJ [número].", sistema: "HSGrowth" },
    ],
  },
  {
    chave: "servicos",
    nome: "Comercial — Serviços",
    departamentos: ["COMERCIAL-SERVICOS"],
    resumo: "Funil de Serviços e Cobrança no HSGrowth e a frota de aparelhos dos clientes no GestorHS.",
    pedidos: [
      { texto: "Quais cards de Serviços estão parados?", sistema: "HSGrowth" },
      { texto: "Quais atividades pendentes eu tenho no funil de Serviços?", sistema: "HSGrowth" },
      { texto: "Procura o card do aparelho de série [número].", sistema: "HSGrowth" },
      { texto: "Registra no card da [empresa] que o cliente aprovou a calibração e passa para a próxima etapa.", sistema: "HSGrowth", confirma: true },
      { texto: "Anexa no card da [empresa] a proposta [número] do GestorHS.", sistema: "HSGrowth", confirma: true },
      { texto: "Quais aparelhos da [empresa] vencem a calibração nos próximos 60 dias?", sistema: "GestorHS" },
      { texto: "Quem é o contato da [empresa]?", sistema: "HSGrowth" },
    ],
  },
  {
    chave: "sdr",
    nome: "Comercial — SDR",
    departamentos: ["COMERCIAL-SDR"],
    resumo: "Leads, reuniões e tarefas no HSGrowth.",
    pedidos: [
      { texto: "Cria um lead novo: [empresa], CNPJ [número], contato [nome], telefone [número].", sistema: "HSGrowth", confirma: true },
      { texto: "Completa o cliente e o contato do card da [empresa] com os dados da Receita.", sistema: "HSGrowth", confirma: true },
      { texto: "Quais reuniões eu tenho esta semana?", sistema: "HSGrowth" },
      { texto: "A reunião com a [empresa] não aconteceu: marca no-show.", sistema: "HSGrowth", confirma: true },
      { texto: "Quais das minhas tarefas no HSGrowth estão atrasadas?", sistema: "HSGrowth" },
    ],
  },
  {
    chave: "expedicao",
    nome: "Expedição",
    departamentos: ["EXPEDICAO"],
    resumo: "Recebimento, caixas e rastreio no GestorHS.",
    pedidos: [
      { texto: "Quais caixas estão em cada fase agora?", sistema: "GestorHS" },
      { texto: "Chegaram [quantidade] aparelhos da [empresa], séries [números]: recebe no GestorHS.", sistema: "GestorHS", confirma: true },
      { texto: "Avança a caixa [número] para a próxima fase.", sistema: "GestorHS", confirma: true },
      { texto: "Finaliza a caixa [número] com o rastreio [código].", sistema: "GestorHS", confirma: true },
      { texto: "Em que fase está a OS [número], e em qual caixa?", sistema: "GestorHS" },
    ],
  },
  {
    chave: "laboratorio",
    nome: "Laboratório",
    departamentos: ["LABORATORIO"],
    resumo: "OS, certificados e histórico dos aparelhos no GestorHS; procedimentos no DocsHS.",
    pedidos: [
      { texto: "Quais OS estão na fase de calibração agora?", sistema: "GestorHS" },
      { texto: "Gera o certificado de calibração da OS [número].", sistema: "GestorHS", confirma: true },
      { texto: "Mostra os certificados do aparelho de série [número].", sistema: "GestorHS" },
      { texto: "Qual o histórico do aparelho de série [número]?", sistema: "GestorHS" },
      { texto: "Qual a revisão vigente do procedimento de [assunto]?", sistema: "DocsHS" },
    ],
  },
  {
    chave: "qualidade",
    nome: "Qualidade",
    departamentos: ["QUALIDADE"],
    resumo: "Lista Mestra, leituras e treinamentos no DocsHS.",
    pedidos: [
      { texto: "Procura na Lista Mestra o procedimento de [assunto]: qual a revisão vigente e quando vence?", sistema: "DocsHS" },
      { texto: "Quem ainda não leu a revisão nova do [código do documento]?", sistema: "DocsHS" },
      { texto: "Quais documentos vencem nos próximos 30 dias?", sistema: "DocsHS" },
      { texto: "Como está o plano anual de treinamento?", sistema: "DocsHS" },
      { texto: "Quais treinamentos foram encerrados este mês?", sistema: "DocsHS" },
      { texto: "Quais normas temos cadastradas sobre [assunto]?", sistema: "DocsHS" },
    ],
  },
  {
    chave: "suporte",
    nome: "Suporte técnico ao cliente",
    departamentos: ["SUPORTE TECNICO AO CLIENTE"],
    resumo: "Aparelhos, OS e certificados no GestorHS; contatos no HSGrowth.",
    pedidos: [
      { texto: "Me mostra a ficha do aparelho de série [número] e as OS dele.", sistema: "GestorHS" },
      { texto: "Quantos aparelhos a [empresa] tem, por modelo?", sistema: "GestorHS" },
      { texto: "Quais aparelhos da [empresa] estão com a calibração vencida?", sistema: "GestorHS" },
      { texto: "Em que fase está a OS do aparelho [série]? Já foi despachado?", sistema: "GestorHS" },
      { texto: "Cadastra o aparelho de série [número], modelo [modelo], na frota da [empresa].", sistema: "GestorHS", confirma: true },
      { texto: "Quem é o contato da [empresa]?", sistema: "HSGrowth" },
    ],
  },
  {
    chave: "financeiro",
    nome: "Financeiro",
    departamentos: ["FINANCEIRO"],
    resumo: "Contas a receber e a pagar, inadimplência e compras no DataCore.",
    pedidos: [
      { texto: "Qual o resumo do contas a receber desta semana?", sistema: "DataCore" },
      { texto: "Quais empresas estão em atraso, e há quanto tempo?", sistema: "DataCore" },
      { texto: "Mostra os títulos em aberto da [empresa].", sistema: "DataCore" },
      { texto: "Como está a taxa de inadimplência mês a mês?", sistema: "DataCore" },
      { texto: "Quais contas a pagar vencem até [sexta]?", sistema: "DataCore" },
      { texto: "Quanto compramos este mês?", sistema: "DataCore" },
    ],
  },
  {
    chave: "rh",
    nome: "Recursos Humanos",
    departamentos: ["RECURSOS HUMANOS"],
    resumo: "Ausências, ponto, comunicados, integração e avaliação no TalentHS.",
    pedidos: [
      { texto: "Quais pedidos de ausência estão pendentes?", sistema: "TalentHS" },
      { texto: "Aprova a folga do [nome] do dia [data].", sistema: "TalentHS", confirma: true },
      { texto: "Quais ajustes de ponto estão pendentes?", sistema: "TalentHS" },
      { texto: "Quem faz aniversário ou tempo de casa este mês?", sistema: "TalentHS" },
      { texto: "Escreve um comunicado sobre [assunto] para publicar no TalentHS.", sistema: "TalentHS", confirma: true },
      { texto: "Abre a integração do [nome], que entra em [data].", sistema: "TalentHS", confirma: true },
      { texto: "No ciclo de avaliação atual, quem já avaliou e quem falta?", sistema: "TalentHS" },
    ],
  },
  {
    chave: "marketing",
    nome: "Marketing",
    departamentos: ["MARKETING"],
    resumo: "Números de venda por produto no DataCore, tarefas no TaskHS e rascunhos de e-mail.",
    pedidos: [
      { texto: "Qual o resultado por produto neste trimestre?", sistema: "DataCore" },
      { texto: "Cria no TaskHS a tarefa [campanha de dezembro] com um checklist por semana.", sistema: "TaskHS", confirma: true },
      { texto: "Prepara um e-mail para [nome] com o resumo da campanha [nome da campanha].", sistema: "E-mail", confirma: true },
      { texto: "Me lembra toda sexta às 16h de fechar o relatório da semana.", sistema: "Lembretes" },
    ],
  },
  {
    chave: "ti",
    nome: "TI",
    departamentos: ["TI"],
    resumo: "Quadros, cards e checklists no TaskHS.",
    pedidos: [
      { texto: "Quais cards estão parados ou atrasados no quadro [nome do quadro]?", sistema: "TaskHS" },
      { texto: "Cria um card na lista [lista] com o checklist: [item 1], [item 2], [item 3].", sistema: "TaskHS", confirma: true },
      { texto: "Move o card [título] para [Concluído].", sistema: "TaskHS", confirma: true },
      { texto: "Põe o [nome] no card [título].", sistema: "TaskHS", confirma: true },
      { texto: "Comenta no card [título] que [o deploy foi feito].", sistema: "TaskHS", confirma: true },
    ],
  },
  {
    chave: "diretoria",
    nome: "Diretoria",
    departamentos: ["DIRETORIA"],
    resumo: "Faturamento, resultado por produto e inadimplência no DataCore; metas no TalentHS.",
    pedidos: [
      { texto: "Qual o faturamento do mês até agora, comparado ao mês passado?", sistema: "DataCore" },
      { texto: "Mostra o faturamento mês a mês deste ano.", sistema: "DataCore" },
      { texto: "Qual o resultado por produto neste trimestre?", sistema: "DataCore" },
      { texto: "Como está a inadimplência hoje?", sistema: "DataCore" },
      { texto: "Como estão as metas deste ciclo?", sistema: "TalentHS" },
    ],
  },
];

/** Maiúsculas, sem acento e com espaços únicos — "Comercial-Serviços" → "COMERCIAL-SERVICOS". */
export function normalizarSetor(departamento: string | null | undefined): string {
  return (departamento ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/\s+/g, " ").trim();
}

export function setorDaPessoa(departamento: string | null | undefined): Setor | null {
  const n = normalizarSetor(departamento);
  if (!n) return null;
  return SETORES.find((s) => s.departamentos.includes(n)) ?? null;
}

/** Setor da pessoa primeiro, os outros na ordem do manual. */
export function setoresEmOrdem(departamento: string | null | undefined): Setor[] {
  const meu = setorDaPessoa(departamento);
  return meu ? [meu, ...SETORES.filter((s) => s !== meu)] : SETORES;
}

/** Quebra o texto em pedaços, marcando o que está `[entre colchetes]`. */
export function trechosDoPedido(texto: string): { texto: string; trocar: boolean }[] {
  const saida: { texto: string; trocar: boolean }[] = [];
  const re = /\[([^\]]+)\]/g;
  let ultimo = 0;
  for (let m = re.exec(texto); m; m = re.exec(texto)) {
    if (m.index > ultimo) saida.push({ texto: texto.slice(ultimo, m.index), trocar: false });
    saida.push({ texto: m[1], trocar: true });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) saida.push({ texto: texto.slice(ultimo), trocar: false });
  return saida;
}
