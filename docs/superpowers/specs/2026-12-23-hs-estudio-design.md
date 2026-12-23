# HS.Estúdio: criação e edição de vídeo no HS.OS (desenho)

TaskHS #2801. **Estado: aprovado pelo Erick em 23/12/2026, com a troca da VPS
(decisão 8).** Plano: `docs/superpowers/plans/2026-12-23-hs-estudio.md`.

## Por quê
O Marketing faz vídeo no Grok e no Google Flow, fora dos sistemas da HS. O dn.os tem um estúdio completo
(dn.estudio, pacote DN.OS 1.1.1): a pessoa manda o vídeo, uma agente corta, legenda, propõe o visual e
entrega; quem quiser ajusta à mão no editor. O Erick quer o mesmo na HS.

Não há pedido escrito do Marketing. O que eles mais usam só será conhecido com o estúdio no ar; por isso as
entregas são pequenas e cada uma já serve para algo.

## Decisões do Erick (23/12/2026)
1. **Tudo o que o dn.estudio faz, o HS.Estúdio faz.** O recorte é a ordem, não o que fica de fora.
2. **Sem Supabase.** Banco, login e arquivos são os do HS.OS.
3. **Dentro do HS.OS**, com o repositório **público** como está. Foi avisado de que o pacote não traz licença
   escrita da dn.ia para esse código e de que a recomendação era fechar o repositório.
4. **Acesso por lista de pessoas**; administrador sempre entra. Começa com Erick, Nicholson e Marketing.
5. **Higgsfield Plus mensal**, conta da empresa, um mês em paralelo com Grok e Flow antes de cancelar algum.
6. **Quem pede aprova o próprio gasto de créditos, sem limite por pessoa**, até o saldo da conta acabar.
7. **Ele compra a VPS** quando for avisado.
8. **Começar numa KVM 2 e depois mudar para a KVM 4** (decisão do Nicholson), para saber na prática se a
   menor é mesmo insuficiente. O que medir e quando trocar: seção "KVM 2 primeiro".

## Decisões minhas (podem ser corrigidas)
- **A Cora monta os vídeos.** Já está cadastrada e pausada à espera disto.
- **KVM 2 no plano mensal** enquanto dura o teste: a Hostinger não diz o que faz com o período já pago na troca.
- **Modelo da Cora:** `deepseek-flash`, que lê imagem. Se a direção visual ficar fraca, Claude Sonnet.
- **Portar fiel, melhorar depois.** Muda só o que é marca, login, banco, arquivo e aviso.
- **Fora do celular na primeira versão:** o editor é de computador, como no dn.os. Os cartões do chat
  funcionam no celular.

## Objetivos e limites
**Pronto quando** uma pessoa do Marketing, sem ajuda, manda um vídeo gravado, aprova corte e visual, ajusta
algo no editor e baixa o final com a marca da H&S; e quando cada linha da tabela de paridade foi conferida
num vídeo real.

**Não entra:** publicar em rede social, vídeo longo com várias câmeras, app de celular do editor, vários
vídeos processados ao mesmo tempo.

**Seria fracasso mesmo funcionando:** derrubar ou deixar lento o chat, o gateway ou os bancos; gastar crédito
sem alguém aprovar; vídeo da H&S sair com logo, cor ou nome da dn.ia; perder projeto por falta de cópia.

## Abordagens
| | A favor | Contra |
|---|---|---|
| **A. Tela no HS.OS, motor em VPS própria (escolhida)** | Como o dn.os funciona; mesmo login, pessoas e chat; tela e motor usam o mesmo código | O repositório cresce uns 8 MB de fonte |
| B. Sistema separado | HS.OS não cresce | Refazer login, pessoas e pastas; o chat ainda precisa de código |
| C. Só pelo chat, sem editor | Pronto antes | Não atende à decisão 1. Virou a primeira entrega |

## O que foi medido
- O front do estúdio tem **cerca de 22 mil linhas**, não 89 mil: a conta anterior somava as 57 mil do motor
  já empacotado. À parte, ~215 mil de cenas prontas, na maior parte cópia do Remocn (MIT).
- `C:/Users/erick/projetos/dnos-estudio-1.1.1` não traz 26 arquivos que a tela importa (ex.:
  `use-projeto-de-video`, `biblioteca-marca`). Os 26 estão no `historico.pack` do pacote completo.
- **`scripts/build-video-lib.mjs` não veio em lugar nenhum.** É o que gera `lib/video.mjs` e `lib/camadas.js`
  a partir de `src/lib/video`. Precisa ser reescrito; sem ele, nenhuma troca de marca chega ao vídeo final.
- Render final de 42 s: ~1 min com 4 núcleos, 4 min com 1; ~600 MB. Análise de vídeo de 12 min passa de 2 GB.
- O serviço chama o dn.os em cinco ações: `assinar`, `estudio_pronto`, `estudio_trabalhando`,
  `estudio_intencao` e `ferramenta_pode`. A `assinar` não é portada: a API abre o anexo antes de repassar o
  pedido, porque é ela que sabe se a pessoa pode vê-lo.

## Arquitetura

```
navegador ──(login HS.OS)──► API HS.OS ──(chave do estúdio)──► serviço do estúdio (VPS de vídeo)
    └────(link assinado, 7 dias: enviar, assistir, salvar, exportar)──────────►┘   │
Cora no gateway ──MCP hsos-estudio-cora──► API HS.OS ──(turno conferido)──────────►┤
Cora no gateway ──MCP hsos-higgsfield-cora──► API HS.OS ──(trava)──► Higgsfield    │
API HS.OS ◄──────────────(ponte: 4 ações, segredo próprio)─────────────────────────┘
```

### 1. VPS de vídeo
- Ubuntu 24.04 limpo, data center no Brasil se houver. Endereço `hsestudio.healthsafetytech.com` com HTTPS.
- Instalador **nosso**, escrito a partir da leitura do `instalar.sh` da dn.ia; o deles nunca é executado.
  Binários baixados têm versão fixa e soma conferida.
- Serviço com usuário sem privilégio, escutando só no loopback, atrás de um proxy. Firewall: 22, 80 e 443.
- **Nada da HS mora nela** além dos vídeos: sem banco, sem chave de outro sistema. Só a chave do estúdio, o
  segredo da ponte e a credencial restrita da cópia de segurança.
- Uma fila, um trabalho pesado por vez. Modelo de fala `medium`; na KVM 2, cai para `small` se a memória não der.
- Atualizar o motor é passo próprio, separado do deploy do HS.OS (como as skills e o gateway).

#### KVM 2 primeiro
2 núcleos, 8 GB e 100 GB, só de vídeo. O que esperar, a confirmar na entrega 0:

| | KVM 2 | KVM 4 |
|---|---|---|
| Final de 42 s | entre 1 e 4 min (medido com 4 e com 1 núcleo) | ~1 min |
| Análise de vídeo de 12 min | passa de 2 GB; cabe, com pouca folga | folgada |
| Disco | 100 GB: poucos brutos grandes ao mesmo tempo | 200 GB |

Ajustes na KVM 2: 2 threads e 2 navegadores por render; teto de 6 GB para o serviço, para sobrar memória ao
sistema; 4 GB de swap, que aqui só serve ao vídeo. Nada disso fica fixo no código: são opções do instalador.

**O mesmo roteiro de medição** roda na entrega 0, na entrega 3 e depois da troca: vídeo de 1 min e de 12 min,
tempo de análise e de final, pico de memória, espera na fila e disco. **Trocar para a KVM 4 quando qualquer um
acontecer:**
- o final de um vídeo de 1 min passa de 5 min, ou a análise de 12 min passa de 20 min;
- um trabalho morre por falta de memória mesmo com o modelo de fala `small`;
- alguém espera mais de 10 min na fila em 3 dias da mesma semana;
- envio recusado por disco, com a limpeza em dia.

Sem nenhum deles até 01/02/2027, os números vão ao Erick e ao Nicholson, que decidem se a troca ainda vale.
Se a KVM 2 não terminar o vídeo de teste da entrega 0, a troca é antecipada, com aviso.

A troca é feita no painel da Hostinger: arquivos e configurações ficam, em até 10 minutos, segundo a ajuda
deles. A página não fala de IP, reinício, crédito do período pago nem volta ao plano menor. Por isso: snapshot
antes, fila vazia, conferir IP e serviço depois, e rodar de novo o instalador com as opções da KVM 4.

### 2. Código no repositório
| De (dn.os) | Para (HS.OS) |
|---|---|
| `src/lib/video/`, `src/lib/estudio-*.ts` | `frontend/src/lib/video/`, `frontend/src/lib/` |
| `src/components/estudio/`, páginas e `estudio.css` | `frontend/src/` nas mesmas pastas |
| `vps/estudio-video/` | `estudio-video/` na raiz |
| `supabase/functions/estudio-projetos` | `backend/app/routers/estudio.py` |
| ações do `executor-bridge` | `backend/app/routers/estudio_ponte.py` |
| migrações do estúdio | `backend/migrations/` a partir da `068` |
| skills `dnos-estudio-*`, `dnos-higgsfield` | `backend/skills/` com nome `hsos-` |

- Rota `/estudio` carregada só quando aberta; as cenas prontas, só quando usadas. O pacote inicial do HS.OS
  não pode crescer mais que 20 KB (compactado), com teste.
- O serviço da dn.ia recebe o mínimo de mudança: endereço da ponte, links do HS.OS e marca. Cada mudança
  fica listada em `estudio-video/ORIGEM.md`, para comparar com uma versão futura do pacote.
- Licenças do Remocn, das fontes e dos sons (Kenney e músicas CC0) vão junto.

### 3. Acesso e banco
- Lista em `app_settings` (`estudio_acesso`), editada só por administrador. A regra é uma função no banco
  usada por todas as rotas; esconder o menu não basta.
- Tabelas `estudio_pastas`, `estudio_projetos` e `estudio_looks`, com as regras do dn.os: pasta de todos, só
  minha ou de algumas pessoas; até 3 níveis; **pasta "só eu" some até para administrador**.
- O projeto mora na VPS de vídeo; o banco guarda só a organização. A lista vem do serviço, e a API tira o
  que a pessoa não pode ver.
- Quem está na lista vê a Cora; quem sai, deixa de ver. A mesma ação ajusta os dois.
- O link assinado vale 7 dias para quem o tiver, inclusive depois de a pessoa sair da lista. É assim no
  dn.os. Trocar a chave do estúdio invalida todos.

### 4. Cora
- Ganha **escopo, conferência e textos próprios**. O botão de ligar de hoje (`dnos_ciclo.ligar`) aplica a
  todos o mesmo escopo, com `web_search` e sem nenhum outro MCP: usado como está, tiraria o estúdio dela e
  devolveria a internet. Pausar e religar precisa manter o escopo dela, com teste.
- **Perde o `web_search`** ao ganhar o estúdio e o Higgsfield, regra já escrita em
  `backend/app/agentes/dnos/__init__.py`. Segue sem banco, e-mail ou sistemas da HS.
- O gateway não fala com a VPS de vídeo. Fala com `/mcp/estudio/cora/<assinatura>` na API, que confere o
  **crachá do turno**, põe o `turn_id` certo e repassa. A Cora não escolhe em nome de quem age. Sem turno de
  pessoa aberto, a chamada é recusada.
- O plugin do crachá no gateway hoje carimba só e-mail, bot, recado e plano (`ALVO` em
  `vps-gateway/plugin-cracha/index.js`). Incluir os dois servidores da Cora é passo da entrega 1, com
  autorização do Erick por ser mudança no gateway.
- **O turno automático** (a análise acabou e a ponte acorda a Cora) age pela pessoa que mandou o vídeo, só
  naquele projeto e só para ler, montar o corte, revisar e mostrar o cartão. Não gera final, não apaga e
  **nunca gasta crédito**. É tipo próprio de turno, reconhecido pelo servidor, não uma exceção do crachá.
- A pessoa só alcança pela Cora projetos que veria na tela.
- Dois servidores MCP novos no gateway (`hsos-estudio-cora`, `hsos-higgsfield-cora`), os dois apontando para a API do HS.OS, negados aos demais agentes. Como
  cada sessão conecta todos os servidores, a memória do gateway é medida antes e depois.
- As regras longas são uma skill; no `AGENTS.md` dela vai só o ponteiro.

### 5. Chat
- O bloco `estudio-video` vira cartão: montagem, proposta, dois ganchos, amostra e final, com os botões de
  aprovar e pedir ajuste. O botão manda a mensagem da pessoa, como as opções de hoje.
- Vídeo de até 100 MB segue como anexo comum. Acima disso, e até 8 GB, quem está na lista envia direto para a
  VPS de vídeo, com retomada se a internet cair.
- Quando a análise termina, a ponte acorda a Cora na mesma conversa. O aviso não se repete e espera se ela
  estiver no meio de outra resposta.

### 6. Marca
- Nome na tela: **HS.Estúdio**. Os ids internos da dn.ia podem ficar, documentados em `rebrand.md`; o que a
  pessoa ou o vídeo mostram, não.
- Presets, letras, cores, fundos, logo e telas simuladas passam para a H&S, a partir do design system. Saem os
  avatares, nomes e cenas próprias da dn.ia, trocados pelos equivalentes com os agentes da HS.
- A tela segue o design system; a área do editor fica sempre escura, como em todo editor de vídeo. **Prévia
  aprovada pelo Erick antes de publicar.**

### 7. Higgsfield
- Login da conta da empresa feito pelo Erick. A chave não passa por aqui.
- Antes de gerar: ideia, formato e custo em créditos; espera o sim. **A trava é do servidor**: a chamada de
  geração passa pela API do HS.OS, que exige a aprovação daquele pedido, vale uma vez e registra pessoa,
  modelo e créditos. O login OAuth pela API é testado **antes** de contratar o Plus. Se não
  servir, a entrega para e volta ao Erick; não se abre a geração sem trava.
- Aprova quem pediu. O cartão mostra o custo e o saldo que sobra. Não há compra automática de créditos.
- Uma tela de uso do mês, por pessoa, responde se vale cancelar Grok e Flow.
- O texto nunca vai na imagem gerada: entra pelo estúdio, editável.

### 8. Cópia de segurança e disco
- Projeto parado há 14 dias perde na VPS os originais, as cópias leves **e os vídeos gerados**, como no dn.os.
  Fica a receita. A tela avisa antes.
- **O final continua baixável** depois disso: a API entrega a cópia do R2, até alguém apagar o projeto de vez.
- Toda noite, receitas dos projetos, bibliotecas e finais vão para um lugar próprio no R2, com credencial que
  só alcança esse lugar. Originais não vão: podem ter 8 GB cada. **Restauração testada antes de abrir ao Marketing:**
  numa pasta vazia voltam a lista, a receita, as bibliotecas e os finais. Editar de novo um projeto cujos
  originais saíram exige reenviar os originais.
- Envio recusado, com explicação, quando o arquivo deixaria menos de 15 GB livres (o serviço já faz essa conta).

### 9. Quando algo falha
| Falha | O que acontece |
|---|---|
| VPS de vídeo fora | O HS.OS segue normal; a tela do estúdio diz que está fora; a Cora avisa e não tenta outro caminho |
| Falta de memória no render | Morre só aquele trabalho; o serviço continua e o projeto fica intacto |
| HS.OS fora durante um render | O vídeo termina e a tela mostra. O aviso da análise fica numa fila em disco até ser entregue ou completar 24 h; no original são ~30 min em memória |
| Regra de acesso não responde | Recusa. No dn.os, segue; aqui, não |
| Duas pessoas no mesmo vídeo | A segunda gravação é recusada e a tela pede para recarregar |

## Paridade com o dn.estudio
| Função | Entrega |
|---|---|
| Análise, corte, legenda, revisão dos cortes, amostra e final, pelo chat | 1 |
| Lista, envio grande, pastas, lixeira, acesso, exportar | 2 |
| Editor: prévia, linha do tempo, legenda, áudio, cor, transições, histórico, exportar trecho | 3 |
| Marca da H&S, 12 estilos, presets, efeitos, catálogo de animações, vídeo só de motion, vídeo de produto | 4 |
| Higgsfield: imagem, vídeo, áudio e dublagem, direto no projeto | 5 |
| Biblioteca da marca, B-roll, músicas, vozes, regras de edição, vídeos aprovados, copiar estilo, ganchos, versões, anúncio estático, conectar um Claude | 6 |

Antes da entrega 4 os vídeos saem com legenda e cor neutras: nada da dn.ia aparece.

## Entregas
| | O que fica utilizável | Depende do Erick | Prazo proposto |
|---|---|---|---|
| **0** | Código copiado, script de empacotar refeito, motor instalado e medido na VPS nova | Comprar a VPS; apontar o endereço | 29/12/2026 |
| **1** | Erick e Nicholson editam um vídeo pelo chat com a Cora | Autorizar escrita no gateway e deploy | 05/01/2027 |
| **2** | Tela do estúdio, com cópia de segurança e restauração testada | Aprovar prévia; deploy | 08/01/2027 |
| **3** | Editor completo; **Marketing começa a usar** | Aprovar prévia; deploy | 14/01/2027 |
| **4** | Vídeos com a cara da H&S e catálogo inteiro | Aprovar a identidade em vídeo | 20/01/2027 |
| **5** | Higgsfield dentro do estúdio | Contratar o Plus e entrar na conta | 25/01/2027 |
| **6** | Restante da paridade e manual | Conferência final com o Marketing | 01/02/2027 |

Cada entrega vai para produção e é conferida antes da seguinte. Os prazos contam com aprovação no mesmo dia;
a escrita do código não é o gargalo.

## Custo
| Item | Valor | Quando |
|---|---|---|
| VPS KVM 2, plano mensal (recomendado para o teste) | R$ 59,99 no 1º mês; depois R$ 108,99 | Entrega 0 |
| VPS KVM 2, plano anual | R$ 599,88 no 1º ano | alternativa |
| VPS KVM 4, plano anual | R$ 839,88 no 1º ano; renova a R$ 1.919,88 | na troca; conferir o valor na tela |
| VPS KVM 4, plano mensal | R$ 109,99 no 1º mês; depois R$ 196,99 | alternativa |
| Higgsfield Plus | US$ 59 por mês, 1.200 créditos, sem acumular | Entrega 5 |
| DeepSeek (Cora) | US$ 0,15 a 0,30 por milhão de tokens de entrada, 0,60 a 1,20 de saída | por uso |
| Claude Sonnet 5.6 (plano B) | US$ 2 e US$ 10 por milhão | só se preciso |

- VPS: catálogo da Hostinger em 23/12/2026, sem imposto. O desconto é só do primeiro período contratado,
  e pode não valer numa troca de plano.
- Higgsfield: guia no site deles, de dezembro de 2026; a página oficial de preços não abriu para leitura.
  **Conferir na hora de contratar.** 8 s no Veo 3.1 custam 80 créditos; 5 s no Seedance 2.5, 35. O uso por
  agente sempre gasta créditos, mesmo em modelo "ilimitado" no site.

## Riscos
| Risco | Resposta |
|---|---|
| Código da dn.ia em repositório público, sem licença conhecida | Decisão do Erick, informado. Se a dn.ia objetar, fechar o repositório; o histórico já terá sido público |
| O script de empacotar refeito não reproduz o motor | Primeira tarefa da entrega 0: comparar quadros gerados pelo `lib/` original e pelo nosso |
| DeepSeek não dirigir bem por imagem, ou o gateway não passar imagem de ferramenta | Testar na entrega 1 com três vídeos; plano B é o Sonnet |
| KVM 2 lenta ou sem memória | Opções do instalador e critérios de troca acima; o projeto e a fila sobrevivem a um trabalho que morre |
| Memória do gateway já cresce por dia | Medir antes e depois de ligar a Cora; se piorar, pausar pelo botão |
| Vídeo com rosto ou voz de pessoa | Voz só entra com autorização dela, como no dn.os; Higgsfield não recebe rosto sem pedido expresso |

## Claude conectado por uma pessoa (entrega 6)
No dn.os ele fala direto com o serviço, que não conhece as pastas: com o id, abriria vídeo de pasta "só eu" de
outra pessoa. Aqui passa pela API do HS.OS, com a mesma lista de acesso e a mesma regra de pasta da tela.

## Testes
- Backend: acesso (dentro e fora da lista), pasta invisível em toda rota, turno, ponte, trava de crédito.
- Front: os testes que vieram com o pacote, adaptados; E2E com o serviço falso.
- Motor: um vídeo curto e sem pessoa real, gerado por script, do começo ao fim; busca por marca da dn.ia nas
  saídas de texto e revisão visual dos quadros.
- Em produção, por entrega: um vídeo real inteiro. Vídeos de teste nunca entram no repositório.

## Fica para quem constrói
Forma interna dos módulos, ordem das migrações, proxy da VPS, formato dos registros de crédito, divisão dos
testes. Tudo o que muda dinheiro, acesso, gateway, VPS ou aparência volta ao Erick.
