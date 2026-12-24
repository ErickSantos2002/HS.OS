/**
 * Histórico de versões do HS.OS, em linguagem de quem USA o sistema.
 *
 * ⚠️ **Toda mudança no sistema termina com uma entrada aqui** (regra no
 * `CLAUDE.md`). Versão nova vai **no topo** — é o topo que vira a versão do
 * rodapé e que faz o "O que há de novo?" abrir sozinho para todo mundo. Uma
 * entrada no fim da lista não aparece para ninguém (teste em
 * `src/test/novidades.test.ts`).
 *
 * Semver: correção → patch (2.2.x); novidade ou melhoria → minor (2.x.0);
 * mudança que muda o jeito de usar o sistema → major.
 *
 * As versões até 2.1.0 foram montadas em 10/11/2026 a partir do histórico do
 * git, por marcos — o sistema nasceu em 04/08/2026 sem changelog.
 */

export type TipoMudanca = "novidade" | "melhoria" | "correcao";

export interface Mudanca {
  kind: TipoMudanca;
  text: string;
}

export interface ChangelogVersion {
  version: string;
  /** ISO `AAAA-MM-DD`. */
  date: string;
  changes: Mudanca[];
}

export const CHANGELOG: ChangelogVersion[] = [
  {
    version: "2.63.1",
    date: "2026-12-24",
    changes: [
      { kind: "correcao", text: "HS.Estúdio: em vídeo só de animação, uma cena emenda na outra sem tela vazia, e a última fica até o fim." },
      { kind: "correcao", text: "HS.Estúdio: seis animações de texto não apagam mais a frase antes da hora." },
      { kind: "melhoria", text: "HS.Estúdio: a Cora é avisada quando o tempo corta a animação ou o texto é comprido demais para ela." },
    ],
  },
  {
    version: "2.63.0",
    date: "2026-12-24",
    changes: [
      { kind: "novidade", text: "HS.Estúdio: três abas novas no editor. Presets troca cor, transição e barra de uma vez; Motion traz cenas animadas; Animações traz 192 animações prontas, com exemplos de segurança do trabalho." },
      { kind: "novidade", text: "HS.Estúdio: salve o visual do seu vídeo como preset, ou uma cena como modelo, e a equipe toda (e a Cora) pode usar nos próximos." },
      { kind: "melhoria", text: "HS.Estúdio: vídeo só de animação usa o quadro inteiro nas animações prontas, sem moldura vazia." },
      { kind: "correcao", text: "HS.Estúdio: se uma animação der erro, só ela some; o resto do vídeo sai normalmente." },
    ],
  },
  {
    version: "2.62.0",
    date: "2026-12-24",
    changes: [
      { kind: "novidade", text: "HS.Estúdio: legendas, fundos e logo com a cara da H&S, em versão escura e clara." },
      { kind: "melhoria", text: "HS.Estúdio: efeitos e animações já vêm com a nossa letra, as nossas cores e exemplos de segurança do trabalho." },
    ],
  },
  {
    version: "2.61.0",
    date: "2026-12-24",
    changes: [
      { kind: "novidade", text: "HS.Estúdio: botão \"Como usar\" com o passo a passo, pedidos que funcionam e o que conferir antes de publicar." },
      { kind: "melhoria", text: "HS.Estúdio: se uma frase do meio da fala ficar de fora do corte, o cartão avisa antes de você aprovar." },
      { kind: "correcao", text: "HS.Estúdio: título de abertura, gráfico e convite não saem mais do quadro em vídeo deitado, quadrado ou com título longo." },
      { kind: "correcao", text: "HS.Estúdio: pedir algo sobre um vídeo enquanto a Cora termina outro não dá mais \"não achei esse vídeo\"." },
      { kind: "correcao", text: "HS.Estúdio: arquivo com defeito agora diz o motivo em português, com o nome do arquivo." },
    ],
  },
  {
    version: "2.60.2",
    date: "2026-12-24",
    changes: [
      { kind: "correcao", text: "HS.Estúdio: ao mudar um trecho, a Cora passa a saber como ele estava antes e conta certo o que mudou." },
    ],
  },
  {
    version: "2.60.1",
    date: "2026-12-24",
    changes: [
      { kind: "correcao", text: "HS.Estúdio: a Cora passa a enxergar a aproximação, a velocidade e a transição de cada trecho, e não pede mais confirmação por um corte que você já desfez." },
      { kind: "correcao", text: "HS.Estúdio: o botão Baixar vídeo não fica mais cortado na janela de vídeo pronto." },
    ],
  },
  {
    version: "2.60.0",
    date: "2026-12-24",
    changes: [
      { kind: "novidade", text: "Editor de vídeo no HS.Estúdio, no computador: corte, ajuste a legenda, ponha efeitos, transições, música e cor, e veja o resultado na hora. Abra pelo botão Editar do vídeo ou do cartão na conversa." },
      { kind: "novidade", text: "Cora ao lado do vídeo: peça a mudança sem sair do editor. Ela sabe em que ponto você está, e a moldura acende enquanto ela mexe." },
      { kind: "novidade", text: "O editor salva sozinho. Se você e outra pessoa (ou a Cora) mexerem no mesmo vídeo ao mesmo tempo, as mudanças se juntam; se alguma não couber, ele avisa. Se a máquina de vídeo cair, seus ajustes ficam guardados no navegador e voltam quando você abrir o vídeo de novo." },
    ],
  },
  {
    version: "2.59.0",
    date: "2026-12-23",
    changes: [
      { kind: "novidade", text: "Tela do HS.Estúdio, para quem usa a Cora: todos os vídeos num lugar só, com capa, histórico, pastas da equipe ou só suas, exportar e baixar o final." },
      { kind: "novidade", text: "Vídeo de até 8 GB vai pela tela do Estúdio ou pela conversa com a Cora. Se a internet cair ou a aba fechar, escolha o mesmo arquivo e o envio continua de onde parou." },
      { kind: "novidade", text: "Vídeo apagado do Estúdio fica 15 dias na lixeira e dá para restaurar." },
      { kind: "melhoria", text: "Os vídeos finais ganharam cópia de segurança e continuam disponíveis para baixar mesmo depois da limpeza dos arquivos pesados." },
    ],
  },
  {
    version: "2.58.1",
    date: "2026-12-23",
    changes: [
      { kind: "melhoria", text: "A Cora avisa na conversa quando o vídeo final ou a amostra termina, mesmo que você tenha fechado a tela." },
      { kind: "correcao", text: "Depois de um reinício do servidor, o HS.OS volta a funcionar sozinho assim que o banco de dados responde." },
    ],
  },
  {
    version: "2.58.0",
    date: "2026-12-23",
    changes: [
      { kind: "novidade", text: "Cora, a editora de vídeo: para quem tem acesso ao HS.Estúdio, dá para mandar um vídeo na conversa com ela e receber a edição em etapas (corte, visual e som). Em cada etapa chega um cartão com o vídeo e os botões para aprovar ou pedir ajuste, no computador e no celular." },
      { kind: "novidade", text: "Enquanto um vídeo é editado, a conversa com a Cora mostra o que está sendo feito e quanto falta." },
    ],
  },
  {
    version: "2.57.1",
    date: "2026-12-23",
    changes: [
      {
        kind: "correcao",
        text: "As páginas que os agentes montam na conversa saem nas cores da H&S, com fundo claro. Antes ainda usavam o azul e o fundo preto do visual antigo.",
      },
    ],
  },
  {
    version: "2.57.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "melhoria",
        text: "Horários, selos e avisos ficaram maiores e mais fáceis de ler em todas as telas, no tema claro e no escuro.",
      },
      {
        kind: "melhoria",
        text: "As telas por dentro (conversa, agentes, agenda, usuários, configurações) usam as cores da H&S, sem brilhos nem bolinhas piscando.",
      },
    ],
  },
  {
    version: "2.56.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "melhoria",
        text: "Menu, tela de entrada, botões, janelas, avisos e gráficos seguem agora o visual dos outros sistemas da H&S, no computador e no celular.",
      },
      {
        kind: "correcao",
        text: "No tema claro, o painel \"Sobre o agente\" abria com fundo preto e texto escuro. No celular, o aviso de notificações deixou de espremer o texto.",
      },
    ],
  },
  {
    version: "2.55.1",
    date: "2026-12-22",
    changes: [
      {
        kind: "correcao",
        text: "Com a conversa aberta no computador, o celular não toca mais a cada mensagem que você já está lendo. E, ao abrir uma conversa, o aviso dela some dos seus outros aparelhos (no iPhone, a Apple não permite apagar o aviso que já chegou).",
      },
    ],
  },
  {
    version: "2.55.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "novidade",
        text: "Dez agentes novos para a diretoria: Kira (marketing), Noah (qualidade), Tina (compliance), Bia (atendimento), Malu (sucesso do cliente), Otto (compras), Gael (parcerias), Íris (comunidade), Nara (eventos) e Ravi (produto). Eles pesquisam na internet e preparam textos, planos e listas, mas não leem os sistemas da empresa.",
      },
      {
        kind: "novidade",
        text: "Mais nove agentes ficam cadastrados e pausados, porque o time atual já cobre o trabalho deles ou porque dependem do estúdio de vídeo. O administrador ativa ou pausa cada um pela ficha do agente.",
      },
    ],
  },
  {
    version: "2.54.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi agora pesquisa na internet: pergunte sobre feriado, norma, notícia ou preço de mercado e ele responde com a fonte. O texto da pesquisa sai da empresa, então não peça para pesquisar dado de cliente, valor de proposta ou informação interna.",
      },
    ],
  },
  {
    version: "2.53.1",
    date: "2026-12-22",
    changes: [
      {
        kind: "correcao",
        text: "Quando um agente consulta outro, o bloco da conversa mostra a resposta também nos casos em que a primeira tentativa falhou, sem repetir a pergunta.",
      },
      {
        kind: "correcao",
        text: "A memória do Guardi não grava mais a data repetida no começo da anotação.",
      },
      {
        kind: "correcao",
        text: "Avisos nas páginas e nas respostas dos agentes mostram o negrito em vez dos asteriscos.",
      },
    ],
  },
  {
    version: "2.53.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi acha um horário livre em comum com os colegas e marca ou remarca reunião no Outlook, com convidados e link do Teams. O convite só sai depois que você confirma no cartão. Depende de uma liberação da TI na Microsoft; até lá, ele avisa.",
      },
      {
        kind: "correcao",
        text: "Documento em Word gerado pelos agentes sai com lista e negrito de verdade, sem asteriscos no texto.",
      },
      {
        kind: "novidade",
        text: "A Qualidade pode pedir ao Guardi para criar um documento ou uma apresentação no DocsHS. Depois do cartão confirmado, ele nasce lá como rascunho, com o código da série.",
      },
      {
        kind: "novidade",
        text: "Os agentes montam apresentação em PowerPoint no visual da H&S: peça \"faz os slides\" e o arquivo chega na conversa.",
      },
      {
        kind: "novidade",
        text: "Analytics ganhou a aba Registro: quem mudou o acesso a um agente, o papel de uma pessoa, uma rotina, uma skill ou um conector, com o antes e o depois.",
      },
      {
        kind: "novidade",
        text: "Analytics ganhou a aba Consumo: gasto por setor, pessoa e tipo de uso, quem mais cresceu e um teto do mês com aviso aos administradores.",
      },
      {
        kind: "melhoria",
        text: "As páginas que os agentes publicam em link agora saem no padrão visual da H&S, com os mesmos gráficos, tabelas e indicadores da conversa, e relatório longo não se perde mais no meio.",
      },
      {
        kind: "novidade",
        text: "Quando um agente consulta outro para responder, a resposta traz um bloco \"Nina → Midas\" com a pergunta e o que o outro respondeu. Fica fechado: clique para conferir.",
      },
      {
        kind: "novidade",
        text: "O Guardi ganhou um baú de anotações. Diga \"anota a placa do carro\" e depois pergunte por ela. As anotações ficam em Configurações → Perfil, e senha ele não guarda.",
      },
      {
        kind: "novidade",
        text: "O Guardi lê a transcrição das suas reuniões do HSGrowth. Peça \"resume a reunião com a Vale\" e ele traz as decisões, os próximos passos e oferece criar as tarefas.",
      },
      {
        kind: "novidade",
        text: "Na ficha do agente, o administrador pode pedir uma proposta ao próprio agente: ele escreve o que faz e quando chamá-lo, e você confere antes de salvar. A ficha também mostra quem mudou o quê e quando.",
      },
      {
        kind: "novidade",
        text: "O Analytics ganhou a aba Velocidade, para administradores: quanto cada agente e cada modelo demora para responder e onde o tempo foi gasto.",
      },
      {
        kind: "novidade",
        text: "Em Configurações → Perfil, o quadro \"Sobre você\" diz ao seu Guardi como chamar você, qual é a sua carteira e como prefere as respostas. Ali também dá para escolher a hora do resumo da manhã e um horário sem notificações.",
      },
      {
        kind: "melhoria",
        text: "Peça ao seu Guardi \"olha meu e-mail\" e ele separa em três grupos: o que precisa de você, o que é só para saber e o que pode ignorar, uma linha por e-mail.",
      },
      {
        kind: "novidade",
        text: "Documento excluído da Base de Conhecimento vai para a lixeira e pode ser restaurado por 30 dias, mesmo quando o espaço inteiro foi excluído.",
      },
      {
        kind: "melhoria",
        text: "No iPhone, a notificação deixa de tocar quando você já está com aquela conversa aberta na tela.",
      },
      {
        kind: "novidade",
        text: "A memória do seu Guardi mostra quanto já foi usado, e agora dá para editar cada anotação, baixar uma cópia e restaurar depois. Fica em Configurações → Perfil.",
      },
      {
        kind: "melhoria",
        text: "O Guardi corrige, junta e esquece anotações quando você pede (\"esquece que eu prefiro sexta\"), não repete o que já sabe e avisa antes de a memória encher. Cabe mais também.",
      },
      {
        kind: "novidade",
        text: "\"Conversas anteriores\" virou \"Histórico\" e ganhou a aba Pedidos: tudo o que você já pediu ao agente, por dia, com o começo da resposta. Clicar abre a conversa naquele ponto.",
      },
      {
        kind: "melhoria",
        text: "A tela de Agentes mostra quem está trabalhando agora e há quanto tempo, e quem está parado desde quando. Quem trabalha vem primeiro.",
      },
      {
        kind: "correcao",
        text: "Agente que ficava mais de 30 dias sem uso recusava a mensagem até você começar uma conversa nova. Agora a conversa volta sozinha, com a memória dele.",
      },
      {
        kind: "correcao",
        text: "Quando o agente não responde, o aviso diz se algo pode já ter sido feito e o que fazer.",
      },
      {
        kind: "correcao",
        text: "Analytics: o consumo dos agentes agora é medido por inteiro, com o que veio do cache, e o custo segue a tabela pública do provedor, inclusive o horário de pico. Os últimos 40 dias são recalculados.",
      },
      {
        kind: "melhoria",
        text: "O custo de IA aparece em reais em todas as telas. A cotação do dólar é definida pelo administrador em Configurações → Servidor.",
      },
      {
        kind: "correcao",
        text: "Analytics: os números do eixo dos gráficos apareciam cortados à esquerda. Agora saem curtos, como \"2 mi\".",
      },
    ],
  },
  {
    version: "2.52.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "novidade",
        text: "Pediu várias coisas de uma vez ao Guardi? Agora vem um cartão só, com a lista do que ele vai fazer. Desmarque o que não quiser, confirme o resto com um toque e veja o resultado de cada uma.",
      },
    ],
  },
  {
    version: "2.51.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "novidade",
        text: "Mudou de ideia sobre um cartão do Guardi? Responda \"não precisa\" ou \"cancela\" e o cartão é cancelado na hora. Para confirmar, continua sendo só pelo botão.",
      },
      {
        kind: "novidade",
        text: "O Guardi consegue tirar um item do checklist de uma tarefa, trocar o texto dele e acrescentar algo no fim da descrição sem apagar o que já estava lá.",
      },
      {
        kind: "correcao",
        text: "Quando você pergunta quantas tarefas tem, o Guardi recebe o total já somado, por lista. Antes ele contava uma a uma e podia errar.",
      },
      {
        kind: "correcao",
        text: "Quando o servidor está fora do ar, a tela de login diz só isso e oferece tentar de novo. Antes mostrava um aviso de \"Instalação incompleta\" que não fazia sentido aqui.",
      },
      {
        kind: "correcao",
        text: "Pedir um gráfico ao Guardi mostra o gráfico na conversa. Antes podia aparecer um bloco de código no lugar dele.",
      },
    ],
  },
  {
    version: "2.50.0",
    date: "2026-12-22",
    changes: [
      {
        kind: "melhoria",
        text: "O Guardi responde mais curto e mais simples: a resposta vem logo na primeira frase, sem relatório em volta. Quer detalhe? É só pedir. E se você sempre preferir detalhado, diga isso a ele.",
      },
    ],
  },
  {
    version: "2.49.3",
    date: "2026-12-22",
    changes: [
      {
        kind: "correcao",
        text: "Desativar uma pessoa agora desliga também o Guardi dela. A memória fica guardada, e reativar a conta traz o Guardi de volta como estava.",
      },
      {
        kind: "correcao",
        text: "Excluir uma pessoa que tem Guardi funciona, e quando não é possível a tela explica o motivo.",
      },
      {
        kind: "correcao",
        text: "Agente criado com nome composto não fica mais perdido, e um agente que registra de novo uma integração não desfaz a configuração feita pelo administrador.",
      },
    ],
  },
  {
    version: "2.49.2",
    date: "2026-12-22",
    changes: [
      {
        kind: "correcao",
        text: "O vigia do Radar não manda mais no aviso diário publicação sem data comprovada, e o resumo de segunda confere todos os avisos da semana antes de fechar.",
      },
    ],
  },
  {
    version: "2.49.1",
    date: "2026-12-22",
    changes: [
      {
        kind: "correcao",
        text: "O HS.OS conversa com os agentes de forma mais leve nos bastidores: reduz as esperas longas e o sumiço da lista de agentes que aconteceram entre 16 e 18/12.",
      },
    ],
  },
  {
    version: "2.49.0",
    date: "2026-12-17",
    changes: [
      {
        kind: "novidade",
        text: "O Midas passa a ler os bancos: saldo real, a semana e o mês pelo dinheiro que entrou e saiu, comparação do caixa com o que está lançado no Tiny, saídas fora do padrão, dívida, aplicações, cartões e custo do banco.",
      },
      {
        kind: "novidade",
        text: "Pergunte ao Midas \"quem eu cobro hoje?\", \"o que falta lançar no Tiny?\" ou \"o que falta baixar?\" — ele responde com as mesmas listas da tela do Financeiro no DataCore.",
      },
      {
        kind: "melhoria",
        text: "O resumo financeiro da manhã do Midas virou um painel: o que pede atenção, o saldo nos bancos e se o caixa aguenta as próximas semanas, o que entrou e saiu ontem, quem cobrar hoje, dívida, cartões e aplicações, e o faturamento contra a meta. Na segunda, a semana pelo banco; no fechamento, o mês pelo caixa comparado com o lançado.",
      },
      {
        kind: "melhoria",
        text: "As pendências do Financeiro que chegam pelo Guardi trazem agora, com os números da tela do DataCore, o que falta lançar no Tiny, o que já foi pago no banco e falta baixar, e a fila de cobrança do dia.",
      },
      {
        kind: "novidade",
        text: "O seu Guardi passa a responder \"o que falta lançar no Tiny?\", \"o que falta baixar?\", \"quem eu cobro hoje?\" e como está a conciliação do banco com o Tiny, para quem tem acesso ao Financeiro no DataCore. A nova área \"Banco e caixa\" aparece na tela Capacidade.",
      },
      {
        kind: "correcao",
        text: "A lista de agentes não some mais quando a conexão com os agentes oscila: a tela mostra a última lista conhecida em vez de ficar vazia esperando.",
      },
      {
        kind: "correcao",
        text: "A planilha de inadimplência que o Midas gera volta a mostrar o grupo de cada CNPJ, agora que a cobrança é por CNPJ.",
      },
    ],
  },
  {
    version: "2.48.4",
    date: "2026-12-17",
    changes: [
      {
        kind: "correcao",
        text: "As pendências do Financeiro que o Midas repassa pelo Guardi não deixam mais de chegar quando a tabela de títulos vencidos traz o valor em aberto de cada um.",
      },
    ],
  },
  {
    version: "2.48.3",
    date: "2026-12-16",
    changes: [
      {
        kind: "correcao",
        text: "Conversa interna entre agentes e sinais técnicos do sistema (como \"HEARTBEAT_OK\") nunca aparecem como resposta na sua conversa.",
      },
      {
        kind: "melhoria",
        text: "Quando uma resposta se perde e o sistema desiste de buscá-la, o caso passa a aparecer na aba Erros do Analytics, em vez de sumir sem rastro.",
      },
    ],
  },
  {
    version: "2.48.2",
    date: "2026-12-16",
    changes: [
      {
        kind: "correcao",
        text: "Em conversas longas, o assistente às vezes respondia e a tela mostrava \"O agente terminou sem produzir texto\" — a resposta só aparecia ao reabrir a conversa. Agora ela chega na hora.",
      },
    ],
  },
  {
    version: "2.48.1",
    date: "2026-12-15",
    changes: [
      {
        kind: "correcao",
        text: "O resumo semanal do Radar passa a incluir o que ele já avisou durante a semana, em vez de deixar de fora. E publicação sem data exata dentro do período (como um vídeo marcado só como \"há 1 mês\") não entra mais como novidade.",
      },
    ],
  },
  {
    version: "2.48.0",
    date: "2026-12-14",
    changes: [
      {
        kind: "novidade",
        text: "O seu Guardi abre chamados no ChamadosHS para você, para a TI ou para a Qualidade: é só contar o problema na conversa e confirmar no cartão. Ele também diz como estão os chamados que você abriu, mostra os comentários do atendimento e prepara comentário, cancelamento e avaliação, sempre com a sua confirmação.",
      },
    ],
  },
  {
    version: "2.47.1",
    date: "2026-12-12",
    changes: [
      {
        kind: "correcao",
        text: "O \"O que há de novo?\" agora abre na frente de tudo. Antes, um lembrete ou a pesquisa de feedback aparecia por cima dele e a tela parecia travada até fechar a janela escondida atrás.",
      },
    ],
  },
  {
    version: "2.47.0",
    date: "2026-12-09",
    changes: [
      {
        kind: "novidade",
        text: "A Nina agora lê os e-mails do Nicholson: ela lista e abre os mais recentes para resumir e analisar, sempre na conversa dele. Só leitura — responder continua passando pelo Plano de envio.",
      },
    ],
  },
  {
    version: "2.46.0",
    date: "2026-12-09",
    changes: [
      {
        kind: "novidade",
        text: "A Nina agora prepara um Plano de envio a pedido do Nicholson: recados pelo Guardi, e-mails da caixa dele e canais, tudo num cartão só — nada sai antes do clique em Enviar tudo.",
      },
    ],
  },
  {
    version: "2.45.2",
    date: "2026-12-09",
    changes: [
      {
        kind: "correcao",
        text: "A avaliação do Guardi, aberta pelo \"Responder agora\" da conversa, aparecia cortada no rodapé da tela. Agora abre inteira, no meio.",
      },
    ],
  },
  {
    version: "2.45.1",
    date: "2026-12-09",
    changes: [
      {
        kind: "correcao",
        text: "Em Analytics, a lista de quem conversou com qual agente voltou a carregar — dava erro desde agosto.",
      },
    ],
  },
  {
    version: "2.45.0",
    date: "2026-12-09",
    changes: [
      {
        kind: "melhoria",
        text: "O HS.OS ficou com a cara dos outros sistemas da Health & Safety: o azul, a letra e as cores da casa, sem o efeito de vidro e os brilhos que vinham do sistema de origem. Textos secundários (abas, etiquetas, legendas) ficaram um pouco mais escuros, para ler melhor.",
      },
      {
        kind: "melhoria",
        text: "O sistema agora abre no tema claro. Quem já tinha escolhido o escuro continua nele; para trocar, use o botão de sol/lua no alto da tela ou Configurações → Tema da interface.",
      },
    ],
  },
  {
    version: "2.44.0",
    date: "2026-12-09",
    changes: [
      {
        kind: "melhoria",
        text: "Conectores sem logo próprio (como os de banco de dados) ganharam um ícone neutro — antes apareciam com a marca da empresa de onde o sistema veio. E saiu da lista o \"Nexus CRM\", que era um produto dela, não um sistema nosso.",
      },
    ],
  },
  {
    version: "2.43.1",
    date: "2026-12-09",
    changes: [
      {
        kind: "correcao",
        text: "Na tela de login, os campos de e-mail e senha agora são reconhecidos pelo gerenciador de senhas do navegador e por leitores de tela.",
      },
    ],
  },
  {
    version: "2.43.0",
    date: "2026-12-09",
    changes: [
      {
        kind: "melhoria",
        text: "Menu mais limpo: saíram Tasks, Arenas, Automações e a aba ClawHub das Skills — telas que nunca foram usadas aqui. As rotinas dos agentes continuam nos agendamentos de cada agente. Quem abrir um endereço antigo cai no chat.",
      },
      {
        kind: "melhoria",
        text: "No celular do administrador, a aba Automações virou Pendências.",
      },
    ],
  },
  {
    version: "2.42.0",
    date: "2026-12-09",
    changes: [
      {
        kind: "novidade",
        text: "Manual do HS.OS em Configurações → Manual: uma primeira semana para pegar o jeito do Guardi e pedidos prontos por setor (Vendas, Serviços, SDR, Expedição, Laboratório, Qualidade, Suporte, Financeiro, RH, Marketing, TI, Diretoria), com o seu setor primeiro. \"Levar ao Guardi\" põe o pedido no campo da conversa para você ajustar e mandar.",
      },
      {
        kind: "melhoria",
        text: "A Documentação técnica herdada saiu da vista dos colaboradores — ela descrevia peças que não existem mais. Fica para o administrador, em Sistema.",
      },
    ],
  },
  {
    version: "2.41.0",
    date: "2026-12-09",
    changes: [
      {
        kind: "novidade",
        text: "Analytics ganhou a aba Erros (só administrador): o que terminou em erro para alguém — com qual agente, em qual recurso (conversa, canal, varredura, briefing, ação aprovada) e quando, o que mais se repete e quem foi afetado. O texto das conversas não aparece.",
      },
      {
        kind: "novidade",
        text: "Toda segunda às 8h os administradores recebem o resumo de erros da semana anterior.",
      },
    ],
  },
  {
    version: "2.40.1",
    date: "2026-12-08",
    changes: [
      {
        kind: "correcao",
        text: "\"O que há de novo?\" e \"Encaminhar\" voltaram a rolar — a lista crescia além da janela e ficava cortada.",
      },
      {
        kind: "melhoria",
        text: "A busca do Encaminhar acha com partes do nome em qualquer ordem (\"luna edu\"), sem acento e pelo setor (\"comercial\"); quem começa com o que você digitou vem primeiro, os marcados ficam à vista no topo e há um botão para limpar a busca.",
      },
    ],
  },
  {
    version: "2.40.0",
    date: "2026-12-08",
    changes: [
      {
        kind: "melhoria",
        text: "A ficha de cada agente agora é em abas — Perfil, Atividade, Configurações e Arquivos — e o Perfil ganhou Responsabilidades, Quando chamar e Quando não chamar, para quem chega saber a quem pedir o quê.",
      },
      {
        kind: "novidade",
        text: "Organograma (no menu \"Mais\"): a empresa por setor, cada pessoa com o seu Guardi e os especialistas IA. Monta sozinho a partir do departamento de cada um e dá para baixar como imagem.",
      },
      {
        kind: "novidade",
        text: "Cada agente tem a sua cor, tirada da própria foto: o nome e a borda da resposta dele aparecem nela, na conversa, nos canais e nas threads. Trocou a foto, a cor acompanha.",
      },
      {
        kind: "melhoria",
        text: "As abas das Configurações estão agrupadas em Você, Empresa e Sistema, e cada uma tem uma linha dizendo o que guarda. \"Gateway\" virou \"Servidor\".",
      },
      {
        kind: "melhoria",
        text: "O menu lateral ficou só com o que se usa no dia a dia. O resto está em \"Mais\", que acende quando a página aberta está lá dentro.",
      },
      {
        kind: "novidade",
        text: "\"Sistemas HS\" no menu abre a lista dos outros sistemas da empresa (TaskHS, GrowthHS, DataCoreHS, GestorHS e os demais), cada um em aba nova.",
      },
      {
        kind: "correcao",
        text: "A mensagem que você acabou de enviar não volta mais para o campo de texto.",
      },
      {
        kind: "correcao",
        text: "A foto de um agente não aparece mais trocada pela de outro até recarregar a página, e fica igual na lista e nas conversas.",
      },
      {
        kind: "correcao",
        text: "Ao digitar @, quem começa com o que você digitou aparece primeiro — \"@Ma\" e Enter menciona a Malu, não outra pessoa.",
      },
      {
        kind: "correcao",
        text: "Ao trocar de conversa direta, o topo não mostra mais por um instante a pessoa da conversa anterior.",
      },
      {
        kind: "melhoria",
        text: "Fotos de perfil novas sobem em tamanho menor e carregam mais rápido nas listas.",
      },
      {
        kind: "melhoria",
        text: "Gravar áudio agora acontece dentro do campo de mensagem, com a conversa à vista: ✕ descarta, ■ para e deixa o texto no campo para você revisar, ↑ envia direto. Nos canais o áudio continua indo como áudio.",
      },
      {
        kind: "melhoria",
        text: "O clipe virou um botão +, com Anexar arquivo, Foto, Câmera (no celular) e Pasta do computador. O campo cresce até 3 linhas e depois rola, para não cobrir a conversa.",
      },
      {
        kind: "novidade",
        text: "Na conversa com um especialista (Midas, Atlas, Flow…), digite / para ver as skills dele e escolher uma: a pergunta vai pedindo que ele use aquela skill, para a resposta sair pela régua certa.",
      },
      {
        kind: "novidade",
        text: "Gráficos e números em destaque direto na conversa: o agente pode responder com gráfico de barras, linha, pizza, funil ou cartões de indicadores, desenhados nas cores do sistema — sem precisar abrir um artefato. Dá para ampliar, copiar e baixar a imagem.",
      },
      {
        kind: "novidade",
        text: "Diagramas (fluxogramas, sequências, cronogramas) aparecem desenhados na conversa quando o agente os escreve, e avisos importantes vêm em destaque colorido.",
      },
      {
        kind: "melhoria",
        text: "Mensagem com várias imagens mostra uma faixa que desliza para o lado, com contador; tocar abre a galeria em tela cheia, com setas, miniaturas e Baixar.",
      },
      {
        kind: "melhoria",
        text: "Enquanto o agente trabalha, a faixa mostra o que ele está fazendo de verdade — \"Consultando o DataCore ×3\", \"Abrindo a skill caixa-projetado\", há quanto tempo — em vez das etapas genéricas que apareciam sempre iguais. No celular, a bolha de \"pensando\" diz a mesma coisa.",
      },
      {
        kind: "melhoria",
        text: "Ao lado da hora de cada resposta aparece quanto o agente levou para responder (\"10:42 · em 36 s\").",
      },
      {
        kind: "novidade",
        text: "Quando o agente pergunta algo com poucas alternativas (\"qual dos três clientes?\"), as opções aparecem como botões: é só tocar para responder.",
      },
      {
        kind: "melhoria",
        text: "Quando o agente manda o link de um documento da Base de conhecimento, a conversa mostra um cartão com o título e o começo do texto; tocar abre o documento.",
      },
      {
        kind: "melhoria",
        text: "Cartões de ação e de e-mail que já foram decididos aparecem como uma linha só na conversa (\"TaskHS · Ligar para a Acme — ✓ Feito\"); tocar abre o cartão inteiro. A conversa com o Guardi fica bem mais limpa.",
      },
      {
        kind: "melhoria",
        text: "As notificações no celular mostram a foto de quem mandou — da pessoa ou do agente — em vez do ícone do sistema.",
      },
    ],
  },
  {
    version: "2.39.0",
    date: "2026-12-08",
    changes: [
      {
        kind: "melhoria",
        text: "A avaliação do HS.OS e do Guardi agora tem cinco perguntas curtas, cada uma de 1 a 5, e um campo \"O que mais melhoraria?\". Assim dá para saber o que está bom e o que precisa melhorar em cada ponto, não só uma nota geral.",
      },
      {
        kind: "melhoria",
        text: "O aviso do prazo da avaliação agora diz a hora em que o bloqueio começa.",
      },
    ],
  },
  {
    version: "2.38.0",
    date: "2026-12-08",
    changes: [
      {
        kind: "novidade",
        text: "Avaliação do HS.OS e do Guardi: uma nota de 0 a 10 e um comentário sobre cada um. Você terá 2 dias para responder; depois disso, o HS.OS (e a conversa com o seu Guardi) só volta a funcionar com a avaliação respondida. Os lembretes do Guardi continuam chegando normalmente.",
      },
    ],
  },
  {
    version: "2.37.1",
    date: "2026-12-08",
    changes: [
      {
        kind: "correcao",
        text: "Na edição de um agente, escolher \"Padrão do Gateway\" no modelo agora desfixa de verdade: o agente passa a usar o modelo padrão e acompanha quando ele mudar. Antes a tela dizia \"Agente atualizado\" e o modelo continuava fixo.",
      },
    ],
  },
  {
    version: "2.37.0",
    date: "2026-12-08",
    changes: [
      {
        kind: "novidade",
        text: "Recado pelo Guardi: peça a um agente especialista (Midas, Nina, Radar e os outros) para mandar algo a colegas, e ele prepara o recado. Aparece um cartão com os destinatários e o texto exato; só sai quando você clica em Enviar. Cada pessoa recebe pelo próprio Guardi, com notificação, e, se você marcar \"Pedir resposta\", ela responde por um botão e a resposta volta para a sua conversa com o agente.",
      },
    ],
  },
  {
    version: "2.36.1",
    date: "2026-12-08",
    changes: [
      {
        kind: "correcao",
        text: "Ao abrir uma conversa enquanto o agente ainda trabalha, não aparecem mais bolhas soltas como \"Vou ler os documentos…\" antes da resposta. Também deixou de aparecer um aviso de falha quando a varredura automática simplesmente não tinha novidade.",
      },
    ],
  },
  {
    version: "2.36.0",
    date: "2026-12-08",
    changes: [
      {
        kind: "melhoria",
        text: "Nos horários de mais uso, a resposta dos agentes não fica mais minutos sem começar: o sistema parou de pedir a lista de agentes ao servidor a cada tela aberta.",
      },
    ],
  },
  {
    version: "2.35.0",
    date: "2026-12-08",
    changes: [
      {
        kind: "novidade",
        text: "O Radar passou a acompanhar o mercado de bafômetros sozinho para o Nicholson: todo dia útil às 07:30 ele olha normas, concorrentes e grandes clientes, mas só escreve quando algo pede ação. Toda segunda chega o resumo da semana.",
      },
    ],
  },
  {
    version: "2.34.1",
    date: "2026-12-08",
    changes: [
      {
        kind: "correcao",
        text: "Seu Guardi parou de mandar a frase em inglês \"The tool run finished, but no final summary was produced\" depois da conferência da tarde e da varredura da manhã. Quando não há nada novo, ele volta a ficar em silêncio.",
      },
    ],
  },
  {
    version: "2.34.0",
    date: "2026-12-07",
    changes: [
      {
        kind: "melhoria",
        text: "Ao trocar o nome do seu Guardi, nomes que se confundem com alguém da empresa ou com outro agente (como \"Nina\") são recusados, para ninguém ficar em dúvida sobre quem está falando. O seu próprio nome continua valendo.",
      },
      {
        kind: "melhoria",
        text: "Quando um agente não consegue responder, ele agora diz o motivo em português — falta de crédito no provedor de IA, limite de uso, demora demais ou conexão perdida — em vez de uma mensagem genérica em inglês. Se a falha precisar de alguém agir, como o crédito acabar, o administrador é avisado na hora.",
      },
      {
        kind: "correcao",
        text: "Clicar numa resposta que cita um anexo agora leva ao anexo certo, mesmo quando há vários arquivos com o mesmo nome — antes a tela voltava para a mensagem mais recente.",
      },
      {
        kind: "correcao",
        text: "No celular, tocar na citação de uma resposta leva até a mensagem citada, no canal e na thread. Antes a citação não respondia ao toque.",
      },
    ],
  },
  {
    version: "2.33.0",
    date: "2026-12-04",
    changes: [
      {
        kind: "novidade",
        text: "Chegou o Radar, o agente de inteligência de mercado: pesquisa concorrentes, tendências do setor e o mercado na internet e responde sempre dizendo de onde tirou cada informação. Por enquanto atende a diretoria.",
      },
    ],
  },
  {
    version: "2.32.0",
    date: "2026-12-04",
    changes: [
      {
        kind: "melhoria",
        text: "Os agentes passaram para a versão estável mais nova da plataforma que os roda. Nada muda no jeito de conversar com eles; é a base para novidades como busca na internet e novos especialistas.",
      },
    ],
  },
  {
    version: "2.31.6",
    date: "2026-12-04",
    changes: [
      {
        kind: "correcao",
        text: "Quem pede ao Guardi para não receber mais a varredura do dia agora sai dela de verdade, e o quadro da equipe mostra que foi a própria pessoa quem pediu, com a data. Antes ela aparecia todo dia como \"o Guardi não registrou\", como se fosse uma falha.",
      },
    ],
  },
  {
    version: "2.31.5",
    date: "2026-12-04",
    changes: [
      {
        kind: "correcao",
        text: "Quando o Guardi entrega a varredura do dia mas esquece de registrá-la, o sistema agora pede o registro a ele na hora. Antes a pessoa aparecia no quadro da equipe como \"o Guardi não registrou\", mesmo tendo recebido a varredura normalmente.",
      },
    ],
  },
  {
    version: "2.31.4",
    date: "2026-11-30",
    changes: [
      {
        kind: "correcao",
        text: "\"Editar canal\" agora abre com o nome, a descrição e o tipo do canal em que você está. Antes podia trazer os dados de outra conversa aberta antes, e salvar assim renomeava o canal.",
      },
    ],
  },
  {
    version: "2.31.3",
    date: "2026-11-30",
    changes: [
      {
        kind: "correcao",
        text: "Responder citando agora guarda qual mensagem foi citada: clicar na citação leva exatamente a ela, mesmo quando há outras imagens parecidas da mesma pessoa na conversa. Vale para as citações feitas a partir de agora.",
      },
    ],
  },
  {
    version: "2.31.2",
    date: "2026-11-30",
    changes: [
      {
        kind: "correcao",
        text: "A citação de uma imagem ou arquivo agora leva à mensagem certa, mesmo com outros anexos depois dela na conversa: confere quem enviou e, nas citações novas, o nome do arquivo.",
      },
    ],
  },
  {
    version: "2.31.1",
    date: "2026-11-30",
    changes: [
      {
        kind: "correcao",
        text: "Clicar na citação de uma mensagem que só tinha anexo (imagem, arquivo) agora leva até ela, em vez de dizer que ela não está mais na conversa.",
      },
    ],
  },
  {
    version: "2.31.0",
    date: "2026-11-30",
    changes: [
      {
        kind: "novidade",
        text: "Nova tela Pendências (administrador): a fila do que os agentes trouxeram, com quem pediu, o agente, o pedido e o status. Filtra por abertas, respondidas e resolvidas e por agente. Dá para marcar \"Em andamento\", responder (a resposta volta a quem pediu) ou resolver informando o motivo.",
      },
    ],
  },
  {
    version: "2.30.0",
    date: "2026-11-30",
    changes: [
      {
        kind: "novidade",
        text: "Quando um agente leva um pedido ao administrador, a mensagem agora traz o botão \"Responder a <nome>\": a resposta chega na conversa de quem pediu com aquele agente, com notificação, e o agente retoma o trabalho se ela destravar algo. Também dá para marcar o pedido como resolvido.",
      },
    ],
  },
  {
    version: "2.29.0",
    date: "2026-11-30",
    changes: [
      {
        kind: "novidade",
        text: "Quem está no Financeiro passa a receber do Midas, pelo próprio Guardi, as pendências do setor todo dia útil de manhã: contas a pagar sem baixa, vencidos novos a conferir e cobranças fora do padrão. Dá para responder ao Guardi pedindo o detalhe.",
      },
    ],
  },
  {
    version: "2.28.1",
    date: "2026-11-30",
    changes: [
      {
        kind: "correcao",
        text: "Canal silenciado não soma mais no número da aba do navegador nem no ícone do app. O contador continua aparecendo ao lado do canal na lista, e menção a você ou @todos seguem contando.",
      },
    ],
  },
  {
    version: "2.28.0",
    date: "2026-11-27",
    changes: [
      {
        kind: "correcao",
        text: "O assistente pessoal não lista mais, entre as suas tarefas do CRM, as de negócios já ganhos ou perdidos — só as de cards em aberto.",
      },
      {
        kind: "novidade",
        text: "Limpar conversa: no menu da conversa (a setinha ao lado do nome, ou segurando no celular), apague de uma vez todas as mensagens de uma conversa ou grupo — só para você; quem está do outro lado continua vendo. Dá para desfazer logo em seguida.",
      },
      {
        kind: "novidade",
        text: "Encaminhar mensagem, como no WhatsApp: na seta da mensagem (ou segurando a bolha no celular), escolha até 10 colegas ou grupos de uma vez — os anexos vão junto e abrem para quem recebe, com o selo \"Encaminhada\". Dá para encaminhar também as respostas dos agentes.",
      },
      {
        kind: "novidade",
        text: "Encaminhar para o seu assistente pessoal abre a conversa com ele já com a mensagem e os anexos no campo: é só dizer o que você quer com aquilo e enviar.",
      },
    ],
  },
  {
    version: "2.27.0",
    date: "2026-11-26",
    changes: [
      {
        kind: "novidade",
        text: "Quando o RH aprova ou recusa seu pedido de ausência no TalentHS, seu assistente pessoal avisa na hora — com o motivo, quando o pedido for recusado.",
      },
    ],
  },
  {
    version: "2.26.0",
    date: "2026-11-26",
    changes: [
      {
        kind: "melhoria",
        text: "O assistente pessoal passa a enxergar as etiquetas dos cards do TaskHS: mostra as etiquetas de cada card e consegue contar os cards de uma etiqueta num quadro, com há quanto tempo cada um está parado.",
      },
    ],
  },
  {
    version: "2.25.1",
    date: "2026-11-26",
    changes: [
      {
        kind: "correcao",
        text: "Ao pedir uma ausência pelo assistente pessoal, ele passa a perguntar o motivo (o TalentHS exige pelo menos 20 caracteres) antes de montar o cartão — antes o cartão saía sem motivo e dava erro ao confirmar.",
      },
    ],
  },
  {
    version: "2.25.0",
    date: "2026-11-26",
    changes: [
      {
        kind: "melhoria",
        text: "O aviso de pedido de ausência agora vem num cartão só, com os botões Recusar e Aprovar — antes eram dois cartões, cada um com Cancelar e Confirmar.",
      },
    ],
  },
  {
    version: "2.24.1",
    date: "2026-11-26",
    changes: [
      {
        kind: "correcao",
        text: "O aviso de pedido de ausência para o RH passa a chegar de fato — na primeira versão o TalentHS recusava a consulta dos pedidos e nada era avisado.",
      },
    ],
  },
  {
    version: "2.24.0",
    date: "2026-11-26",
    changes: [
      {
        kind: "novidade",
        text: "Pedido de ausência feito no TalentHS agora chega para o RH na conversa com o assistente pessoal, com os botões Aprovar e Recusar ali mesmo — sem precisar abrir o TalentHS para descobrir que tem pedido esperando.",
      },
    ],
  },
  {
    version: "2.23.1",
    date: "2026-11-26",
    changes: [
      {
        kind: "correcao",
        text: "O seu assistente pessoal passa a saber com certeza quem está falando com ele: o e-mail e os sistemas não ficam mais bloqueados quando um administrador conversa com ele ao mesmo tempo, e continuam fechados para qualquer outra pessoa.",
      },
    ],
  },
  {
    version: "2.23.0",
    date: "2026-11-26",
    changes: [
      {
        kind: "novidade",
        text: "Administradores passam a ser avisados no chat e no sininho quando a cópia de segurança diária do sistema ou dos agentes falha ou deixa de acontecer.",
      },
    ],
  },
  {
    version: "2.22.5",
    date: "2026-11-26",
    changes: [
      {
        kind: "correcao",
        text: "Nos horários de pico da manhã, alguns agentes ficavam até um minuto sem acesso a anexos, e-mail ou bancos de dados e respondiam como se a ferramenta não existisse. Agora eles esperam a ferramenta carregar.",
      },
    ],
  },
  {
    version: "2.22.4",
    date: "2026-11-25",
    changes: [
      {
        kind: "correcao",
        text: "Mais proteção no login: depois de 5 senhas erradas seguidas, o login por senha daquele e-mail espera 15 minutos (o \"Entrar com Microsoft\" continua funcionando). Contas de administrador entram só pelo \"Entrar com Microsoft\".",
      },
    ],
  },
  {
    version: "2.22.3",
    date: "2026-11-25",
    changes: [
      {
        kind: "correcao",
        text: "Painéis ao vivo só mostram dados para quem os criou. Abrir o painel de outra pessoa mostra o desenho, mas não lê as suas conversas nem usa as suas integrações — e o painel não consegue mais enviar nada para fora do HS.OS.",
      },
    ],
  },
  {
    version: "2.22.2",
    date: "2026-11-24",
    changes: [
      {
        kind: "correcao",
        text: "Os agentes não ficam mais minutos em \"Iniciando…\" nos horários de pico (começo da manhã e da tarde). O servidor dos agentes ficava sem memória quando muita gente conversava ao mesmo tempo, e isso foi resolvido.",
      },
      {
        kind: "correcao",
        text: "Arquivos da Base de Conhecimento ficaram mais seguros: SVG e XML agora são baixados em vez de abertos numa aba, links de arquivo que poderiam executar código são recusados, e a prévia de HTML só abre arquivos do próprio sistema.",
      },
    ],
  },
  {
    version: "2.22.1",
    date: "2026-11-23",
    changes: [
      {
        kind: "correcao",
        text: "A situação financeira das 8h do Midas confere os alertas do dia toda manhã, em vez de repetir um alerta de dias anteriores. Ele não lembra mais a conversa da véspera, mas o histórico continua na tela.",
      },
    ],
  },
  {
    version: "2.22.0",
    date: "2026-11-23",
    changes: [
      {
        kind: "melhoria",
        text: "Conversa silenciada não entra mais no número das abas Pessoas, Agentes e Canais, no computador e no celular. Ela continua mostrando as próprias não lidas na lista.",
      },
    ],
  },
  {
    version: "2.21.1",
    date: "2026-11-23",
    changes: [
      {
        kind: "correcao",
        text: "O resumo de pendências do seu Guardi não diz mais que \"não conseguiu ler o GestorHS\": as OS de lá não têm responsável, então ele deixou de contar \"suas OS\" no resumo. Continua consultando o GestorHS sempre que você pedir.",
      },
      {
        kind: "correcao",
        text: "Quem usa o HSGrowth de Serviços passa a ver no resumo as próprias atividades pendentes e cards parados, em vez de \"não consegui ler o HSGrowth\".",
      },
    ],
  },
  {
    version: "2.21.0",
    date: "2026-11-19",
    changes: [
      {
        kind: "novidade",
        text: "O Midas responde quanto a empresa precisa faturar por mês para empatar, quanto da receita depende dos maiores clientes, o prazo médio de recebimento, o estoque parado e a dívida por ano.",
      },
      {
        kind: "melhoria",
        text: "O resumo das 8h avisa quando uma locação faturada todo mês ainda não foi emitida, e separa o cliente que costuma pagar atrasado do atraso fora do padrão.",
      },
    ],
  },
  {
    version: "2.20.0",
    date: "2026-11-19",
    changes: [
      {
        kind: "novidade",
        text: "O Midas mostra o que dá dinheiro: receita, custo e margem por linha (aparelho, consumível, acessório, calibração, plataforma, locação) e por produto.",
      },
      {
        kind: "novidade",
        text: "Todo mês, no primeiro dia útil a partir do dia 25, o resumo das 8h traz o fechamento do mês anterior: o resultado comparado com o mês anterior e com o mesmo mês do ano passado, e as maiores variações.",
      },
    ],
  },
  {
    version: "2.19.0",
    date: "2026-11-19",
    changes: [
      {
        kind: "novidade",
        text: "O Midas responde o resultado do mês: lucro ou prejuízo já descontado o custo da mercadoria, margem e quanto sobrou depois de pagar o banco, dizendo quando o mês ainda não fechou.",
      },
      {
        kind: "novidade",
        text: "O Midas projeta o caixa das próximas 13 semanas e diz quanto é preciso ter em conta para não ficar no vermelho, e em que semana está o aperto.",
      },
      {
        kind: "novidade",
        text: "O resumo financeiro das 8h abre com o que pede atenção: aperto de caixa, cliente que passou a ser inadimplente, importação grande lançada e mês que fechou em prejuízo.",
      },
    ],
  },
  {
    version: "2.18.1",
    date: "2026-11-19",
    changes: [
      {
        kind: "correcao",
        text: "O Guardi passa a enxergar no HSGrowth todos os cards em que você é SDR, não só os em que é o responsável, e conta os cards de cada etapa do funil sem cortar a lista no meio.",
      },
    ],
  },
  {
    version: "2.18.0",
    date: "2026-11-19",
    changes: [
      {
        kind: "melhoria",
        text: "O Midas manda a situação financeira da empresa todo dia útil às 8h, direto na conversa: o que entra e sai na semana, vencidos novos e o faturamento do trimestre contra a meta. Na segunda, também o calendário do Financeiro.",
      },
    ],
  },
  {
    version: "2.17.0",
    date: "2026-11-18",
    changes: [
      {
        kind: "novidade",
        text: "Midas, o assistente financeiro do Nicholson, substitui a Iris: faturamento, contas a receber e a pagar, custos e calendário do Financeiro, com um resumo semanal toda segunda-feira.",
      },
      {
        kind: "melhoria",
        text: "As listas de inadimplência e de compradores não geram mais link público — ficam em Documentos, privadas.",
      },
    ],
  },
  {
    version: "2.16.0",
    date: "2026-11-18",
    changes: [
      {
        kind: "novidade",
        text: "Agora dá para marcar uma conversa como não lida pela lista — segure a conversa no celular, ou use o ⋮ / clique direito no computador. Ela fica com uma bolinha sem número até você abrir de novo, para lembrar de voltar nela.",
      },
      {
        kind: "melhoria",
        text: "O \"Marcar como não lida\" saiu do menu de cada mensagem: ele sumia sozinho com a conversa aberta. Use o da lista de conversas.",
      },
    ],
  },
  {
    version: "2.15.2",
    date: "2026-11-18",
    changes: [
      {
        kind: "correcao",
        text: "O resumo de pendências do seu Guardi não diz mais que um sistema \"falhou\" quando ele simplesmente não está ligado para você (como o CRM para quem não é de vendas, ou o e-mail ainda não conectado). O quadro da equipe deixa de mostrar esses falsos alarmes.",
      },
    ],
  },
  {
    version: "2.15.1",
    date: "2026-11-16",
    changes: [
      {
        kind: "correcao",
        text: "Mensagem que seu Guardi ou outro agente manda sem você estar na tela (como o cardápio do dia) agora aparece como não lida quando você abre o sistema.",
      },
      {
        kind: "correcao",
        text: "A conferência da tarde não repete mais o cardápio quando a varredura da manhã foi refeita: ela compara com a última conferência do dia.",
      },
    ],
  },
  {
    version: "2.15.0",
    date: "2026-11-16",
    changes: [
      {
        kind: "novidade",
        text: "À tarde seu Guardi confere de novo as suas pendências e só te avisa se apareceu algo novo desde a manhã.",
      },
    ],
  },
  {
    version: "2.14.2",
    date: "2026-11-16",
    changes: [
      {
        kind: "correcao",
        text: "O quadro da equipe que a Nina monta traz todas as pessoas e não trata como problema um sistema que simplesmente não está ligado ao Guardi.",
      },
      {
        kind: "correcao",
        text: "O resumo do seu Guardi passa a cobrir todos os sistemas ligados a ele — se algum não puder ser lido, ele diz qual.",
      },
    ],
  },
  {
    version: "2.14.1",
    date: "2026-11-16",
    changes: [
      {
        kind: "correcao",
        text: "O resumo do seu Guardi fala só do que é seu (não do sistema inteiro) e termina com uma única sugestão do que ele pode preparar.",
      },
    ],
  },
  {
    version: "2.14.0",
    date: "2026-11-16",
    changes: [
      {
        kind: "novidade",
        text: "Seu Guardi agora te manda de manhã o que você tem pendente (TaskHS, CRM, GestorHS e e-mail) e, à tarde, só avisa se surgiu algo novo.",
      },
      {
        kind: "novidade",
        text: "A Nina passou a reunir as pendências da equipe e pode pedir a um Guardi que confira de novo — você vê na sua conversa quando isso acontece.",
      },
    ],
  },
  {
    version: "2.13.0",
    date: "2026-11-13",
    changes: [
      {
        kind: "melhoria",
        text: "O lembrete agora toca como alarme: repete enquanto estiver esperando sua resposta, mesmo com o HS.OS em segundo plano, e o nome da aba pisca \"⏰ LEMBRETE\". Para calar sem dispensar, use \"Silenciar alarme\".",
      },
    ],
  },
  {
    version: "2.12.0",
    date: "2026-11-13",
    changes: [
      {
        kind: "melhoria",
        text: "Lembrete agora chama atenção de verdade: a notificação fica na tela até você escolher \"Adiar 10 min\" ou \"Feito\" (dá para clicar ali mesmo, sem abrir o HS.OS), e com o HS.OS aberto aparece uma janela no centro, com som. Se você não responder em 5 minutos, ele avisa de novo — uma vez só. Na Agenda, cada lembrete mostra o que você fez: \"Feito às 14:05\", \"Adiado para 14:10\".",
      },
      {
        kind: "melhoria",
        text: "A tela \"Capacidade\" do Guardi ficou organizada por assunto: em vez de uma lista longa e técnica, cada sistema mostra blocos coloridos como Férias e ausências, Ponto ou Metas e PDI, cada um dizendo em poucas palavras o que o Guardi vê, o que ele faz por você e uma frase para experimentar. Passos internos, que só o Guardi usa, saíram da tela.",
      },
    ],
  },
  {
    version: "2.11.0",
    date: "2026-11-13",
    changes: [
      {
        kind: "novidade",
        text: "Botão \"Capacidade\" na conversa com o seu Guardi (no celular, no ⋮): mostra os sistemas que ele alcança e, em cada um, o que ele consegue consultar e fazer com o SEU login — com exemplos do que dizer. Sistema que ainda não informa isso aparece avisando, sem prometer nada.",
      },
      {
        kind: "novidade",
        text: "O Guardi agora consulta o TalentHS como você: férias e ausências, ponto, metas, PDI, avaliação, feedbacks, cursos e trilhas, benefícios, comunicados e aniversários. Ele vê só o que o seu login lá vê — e o RH, o que o RH vê.",
      },
      {
        kind: "novidade",
        text: "O Guardi agora faz coisas no TalentHS por você: pedir ou cancelar uma ausência, pedir ajuste de ponto, lançar a batida esquecida, responder feedback, entrar ou sair de workshop. Para o RH, também aprovar ausências e ponto (várias de uma vez), escrever comunicado, pôr evento no calendário, montar PDI, lançar o realizado da meta e registrar curso. Nada acontece sem você confirmar no cartão — e, se algo mudou no TalentHS desde então, ele não grava e avisa.",
      },
      {
        kind: "correcao",
        text: "O Guardi passa a falar os horários de cards, e-mails e tarefas no horário de Brasília — antes vinham três horas adiantados.",
      },
      {
        kind: "correcao",
        text: "O Guardi agora sabe quando você confirma ou descarta um cartão dele, e para de perguntar de novo sobre o que você já decidiu.",
      },
      {
        kind: "melhoria",
        text: "O Guardi ficou mais parceiro: depois de responder, oferece o próximo passo que ele mesmo pode dar, reconhece o que você concluiu e, quando algo trava, ajuda a achar o menor passo de hoje. Pergunta rápida continua com resposta rápida.",
      },
      {
        kind: "melhoria",
        text: "O Guardi agora encontra os cards parados do TaskHS pela mesma régua do Dashboard: mais de 72 h úteis desde a criação, ou travados há mais de 24 h úteis na mesma lista, por setor. Basta perguntar \"quais cards estão atrasados?\" — vale para quem é administrador ou coordenador no TaskHS.",
      },
      {
        kind: "melhoria",
        text: "No app do celular, Pessoas, Agentes e Canais mostram quantas mensagens não lidas há em cada um — dá para ver sem trocar de aba.",
      },
      {
        kind: "novidade",
        text: "GIFs no celular: o botão GIF ao lado do clipe, nos canais e nas conversas com pessoas.",
      },
      {
        kind: "melhoria",
        text: "O app do celular agora mostra a foto das pessoas na lista de conversas e nas silenciadas, como no computador. Foto que não carrega volta para a inicial.",
      },
    ],
  },
  {
    version: "2.10.1",
    date: "2026-11-13",
    changes: [
      {
        kind: "correcao",
        text: "Digitar nas conversas ficou leve de novo: em conversas longas as letras demoravam a aparecer.",
      },
      {
        kind: "correcao",
        text: "No celular, digitar nas conversas também ficou leve.",
      },
    ],
  },
  {
    version: "2.10.0",
    date: "2026-11-12",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi de Serviços agora trabalha no CRM: consulta os quadros de Serviços e Cobrança e prepara o registro do contato, a mudança de etapa e o anexo da proposta para você confirmar.",
      },
    ],
  },
  {
    version: "2.9.0",
    date: "2026-11-12",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi dos vendedores agora trabalha no CRM: consulta o funil e prepara lead, notas, tarefas e mudança de etapa para você confirmar.",
      },
    ],
  },
  {
    version: "2.8.0",
    date: "2026-11-12",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi agora monta e altera propostas no GestorHS: você conta o que o cliente pediu, ele preenche pelo padrão da casa e avisa o que ficou diferente ou faltando — sempre com a sua confirmação.",
      },
    ],
  },
  {
    version: "2.7.0",
    date: "2026-11-12",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi agora ajuda o laboratório: você fala os números da calibração e ele prepara o certificado para você conferir e confirmar — a média ele calcula sozinho.",
      },
    ],
  },
  {
    version: "2.6.0",
    date: "2026-11-12",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi agora ajuda a Expedição no GestorHS: recebe os aparelhos de uma caixa (abrindo as OS de uma vez), avança e fecha caixa com o rastreio, e cadastra aparelho novo — sempre com a sua confirmação.",
      },
    ],
  },
  {
    version: "2.5.1",
    date: "2026-11-11",
    changes: [
      {
        kind: "melhoria",
        text: "Pediu ao Guardi o certificado ou a proposta de uma OS? Ele agora entrega o link direto do PDF, o mesmo que vai para o TaskHS.",
      },
    ],
  },
  {
    version: "2.5.0",
    date: "2026-11-11",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi agora consulta o GestorHS: aparelhos de um cliente, OS aberta, em que caixa está, certificados e propostas — com a mesma permissão que você tem lá.",
      },
    ],
  },
  {
    version: "2.4.1",
    date: "2026-11-11",
    changes: [
      {
        kind: "correcao",
        text: "Dá para tirar reação de novo: clicar na sua reação agora a remove, no computador e no celular. Antes ela sumia e voltava em seguida.",
      },
      {
        kind: "correcao",
        text: "Documento escrito por agente mostra o nome do agente como autor em mais casos, em vez do identificador interno.",
      },
    ],
  },
  {
    version: "2.4.0",
    date: "2026-11-11",
    changes: [
      {
        kind: "novidade",
        text: "O Guardi agora consulta o DocsHS: documentos, leituras e treinamentos, com o seu acesso de lá. Ele procura por código ou título, diz a revisão vigente e o vencimento e manda o link para abrir. Só leitura: confirmar leitura e responder treinamento continuam com você.",
      },
    ],
  },
  {
    version: "2.3.1",
    date: "2026-11-11",
    changes: [
      {
        kind: "correcao",
        text: "Guardi no DataCoreHS: o estoque inteiro agora é lido, página a página. Antes ele parava por volta do 45º produto.",
      },
    ],
  },
  {
    version: "2.3.0",
    date: "2026-11-11",
    changes: [
      {
        kind: "novidade",
        text: "Guardi no DataCoreHS: pergunte sobre clientes, estoque, vendas, notas, notas de entrada, contas e inadimplência. Ele vê exatamente o que o seu login no DataCore permite.",
      },
      {
        kind: "melhoria",
        text: "Iris: inadimplência com os mesmos números da tela do DataCoreHS (até 30 dias é atraso, depois inadimplência), e a lista de inadimplentes em planilha nos Documentos.",
      },
    ],
  },
  {
    version: "2.2.0",
    date: "2026-11-10",
    changes: [
      {
        kind: "novidade",
        text: "\"O que há de novo?\": clique na versão, no rodapé do menu, para ver o que mudou no HS.OS. Quando sai versão nova, a janela abre sozinha uma vez.",
      },
      {
        kind: "novidade",
        text: "Responder uma mensagem, como no WhatsApp: pela seta da mensagem, escolha \"Responder\". A mensagem citada aparece em cima da sua resposta; no computador, clicar nela leva até a original.",
      },
      {
        kind: "novidade",
        text: "Conversa com você mesmo, fixa no topo das conversas: anote, guarde links e arquivos, como no Teams. Só você vê.",
      },
      {
        kind: "correcao",
        text: "Segurança: os agentes deixaram de ter acesso às conversas entre pessoas.",
      },
      {
        kind: "correcao",
        text: "Mensagem editada ou apagada aparece atualizada na hora para todos, sem precisar sair e voltar na conversa.",
      },
      {
        kind: "correcao",
        text: "Guardi: a primeira mensagem da conversa não leva mais as instruções de painéis HTML, que ele confundia com uma tentativa de mudar o comportamento dele.",
      },
      {
        kind: "correcao",
        text: "Conversa com agente: saiu a escolha de modelo, que não funcionava (a resposta vinha sempre do DeepSeek, mesmo com outro escolhido). O cabeçalho mostra o modelo em uso: DeepSeek.",
      },
      {
        kind: "melhoria",
        text: "Guardi no TaskHS: quando não há tarefa aberta, ele diz quantas estão em listas marcadas como \"de concluído\" no quadro, em vez de achar que a busca falhou.",
      },
      {
        kind: "melhoria",
        text: "O \"Responder em thread\" saiu para dar lugar ao Responder. As threads que já existiam continuam abrindo pelo \"respostas\" embaixo da mensagem.",
      },
    ],
  },
  {
    version: "2.1.0",
    date: "2026-11-09",
    changes: [
      {
        kind: "novidade",
        text: "Agenda e lembretes: peça ao seu Guardi \"me lembra amanhã às 9h\" e ele avisa na hora, inclusive em lembretes que se repetem. Tudo aparece na nova página Agenda.",
      },
      {
        kind: "novidade",
        text: "Os bots pessoais agora se chamam Guardi.",
      },
      {
        kind: "melhoria",
        text: "Guardi no TaskHS: põe e tira pessoas de uma tarefa e acrescenta itens a um checklist que já existe — sempre pedindo sua confirmação.",
      },
      {
        kind: "melhoria",
        text: "Guardi lê imagens e anexos que você manda na conversa e marca e-mails como lidos.",
      },
      {
        kind: "melhoria",
        text: "Calendário do Outlook disponível para o Guardi sem precisar reconectar o e-mail.",
      },
    ],
  },
  {
    version: "2.0.0",
    date: "2026-11-06",
    changes: [
      {
        kind: "novidade",
        text: "Cada colaborador ganha o seu agente pessoal, que conhece o time da empresa e guarda o que você pedir para lembrar.",
      },
      {
        kind: "novidade",
        text: "\"Meu bot\" no Perfil: escolha o nome e a foto do seu agente.",
      },
      {
        kind: "novidade",
        text: "Em piloto: o agente pessoal lê e prepara e-mails no Outlook e cria e atualiza tarefas no TaskHS. Nada sai sem você aprovar no cartão.",
      },
      {
        kind: "novidade",
        text: "Assinatura de e-mail com imagens, já preenchida com o padrão da empresa e editável no Perfil.",
      },
    ],
  },
  {
    version: "1.9.0",
    date: "2026-11-03",
    changes: [
      {
        kind: "novidade",
        text: "HS.OS no celular: instale como aplicativo, com tela própria para conversas e canais.",
      },
      {
        kind: "novidade",
        text: "Notificações no celular mesmo com o app fechado, com resposta rápida pela notificação. Menções com @Nome e @todos.",
      },
      {
        kind: "novidade",
        text: "A resposta do agente chega mesmo que você feche o app depois de perguntar.",
      },
      {
        kind: "melhoria",
        text: "Silenciar um canal: sem som e sem notificação, mas as não lidas continuam contando.",
      },
    ],
  },
  {
    version: "1.8.0",
    date: "2026-10-30",
    changes: [
      {
        kind: "novidade",
        text: "Canal de avisos e \"Apagar para mim\" nas mensagens.",
      },
      {
        kind: "novidade",
        text: "Relatório de ponto do Bruce com a régua do RH, incluindo o Cálculo Diário do FLASH.",
      },
      {
        kind: "melhoria",
        text: "Lateral das conversas no estilo do WhatsApp, mensagens seguidas agrupadas e Esc fecha a conversa.",
      },
      {
        kind: "melhoria",
        text: "Foto de perfil com ajuste de corte, salva na hora e atualizada nas mensagens.",
      },
      {
        kind: "melhoria",
        text: "War Room na TV mostra quem está no HS.OS e mantém a tela acesa.",
      },
      {
        kind: "correcao",
        text: "Conta desativada não entra mais e sai dos canais e das conversas diretas.",
      },
    ],
  },
  {
    version: "1.7.0",
    date: "2026-10-16",
    changes: [
      {
        kind: "novidade",
        text: "Vistos por mensagem, como no WhatsApp: ✓ enviada, ✓✓ entregue, ✓✓ azul lida.",
      },
      {
        kind: "novidade",
        text: "Conversas anteriores com o agente: volte a uma conversa encerrada para consultar ou citar um trecho.",
      },
      {
        kind: "novidade",
        text: "Arquivos da conversa com o agente reunidos num painel.",
      },
      {
        kind: "novidade",
        text: "EscritorioHS: o escritório virtual da empresa, ligado ao HS.OS.",
      },
      {
        kind: "melhoria",
        text: "War Room em tela cheia para a TV, organizada por setor.",
      },
    ],
  },
  {
    version: "1.6.0",
    date: "2026-10-13",
    changes: [
      {
        kind: "novidade",
        text: "Entrar com a conta Microsoft da empresa.",
      },
      {
        kind: "novidade",
        text: "Resumo em áudio: o agente fala um resumo embaixo de cada resposta. Dá para desligar no Perfil.",
      },
      {
        kind: "novidade",
        text: "Grave um áudio e mande direto ao agente.",
      },
      {
        kind: "novidade",
        text: "O agente lê os anexos que você manda e devolve planilha, Word ou PDF na conversa.",
      },
      {
        kind: "melhoria",
        text: "Anexos privados, de até 100 MB: só quem participa da conversa abre.",
      },
      {
        kind: "melhoria",
        text: "Mensagens no estilo do WhatsApp: seta de opções e reações ao lado da bolha.",
      },
    ],
  },
  {
    version: "1.5.0",
    date: "2026-10-01",
    changes: [
      {
        kind: "novidade",
        text: "Lista de compradores de um produto, com planilha e link, montada pela Iris sem erro de soma.",
      },
      {
        kind: "melhoria",
        text: "Faturamento dos agentes passa a usar a mesma régua do painel do DataCoreHS.",
      },
      {
        kind: "correcao",
        text: "O chat com os agentes, que tinha parado de responder, voltou. Erros do servidor mostram uma referência curta em vez de \"não foi possível falar com o servidor\".",
      },
      {
        kind: "correcao",
        text: "A resposta do agente não sai mais colada com a anterior nem cortada no meio.",
      },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-09-03",
    changes: [
      {
        kind: "novidade",
        text: "Conversas diretas entre pessoas e canais com agentes.",
      },
      {
        kind: "novidade",
        text: "War Room de volta: o mapa ao vivo de quem está conversando com quem.",
      },
      {
        kind: "correcao",
        text: "As mensagens novas chegam na hora ao voltar para a aba, sem precisar recarregar.",
      },
      {
        kind: "correcao",
        text: "\"Parar\" interrompe o agente de verdade, não só a tela.",
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-08-21",
    changes: [
      {
        kind: "novidade",
        text: "Agendamentos criados no painel do agente passam a rodar de verdade.",
      },
      {
        kind: "novidade",
        text: "Briefings da manhã em dias úteis: Operação, Faturamento, Vendedores, SDR e Serviços.",
      },
      {
        kind: "novidade",
        text: "Base de conhecimento: o agente guarda e relê documentos.",
      },
      {
        kind: "correcao",
        text: "Conversas longas não travam mais o agente por excesso de contexto.",
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-08-14",
    changes: [
      {
        kind: "novidade",
        text: "Bancos de dados como conectores: cada agente enxerga só o banco do seu assunto.",
      },
      {
        kind: "novidade",
        text: "Os agentes conversam entre si: a Nina distribui a pergunta para o especialista.",
      },
      {
        kind: "melhoria",
        text: "Mapa da frota de agentes aberto a todos, para consulta.",
      },
      {
        kind: "melhoria",
        text: "Senhas definidas pelo administrador, em conjunto com o FortiPAM.",
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-08-10",
    changes: [
      {
        kind: "melhoria",
        text: "O HS.OS passa a rodar inteiro nos servidores da Health & Safety: conversas, canais, tarefas, arquivos e automações.",
      },
      {
        kind: "melhoria",
        text: "Atualização em tempo real das telas pelo nosso próprio servidor.",
      },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-08-05",
    changes: [
      {
        kind: "novidade",
        text: "Nasce o HS.OS: a central dos agentes de IA da Health & Safety, com login próprio e conversa com os agentes.",
      },
    ],
  },
];

export const VERSAO_ATUAL: string = CHANGELOG[0].version;
