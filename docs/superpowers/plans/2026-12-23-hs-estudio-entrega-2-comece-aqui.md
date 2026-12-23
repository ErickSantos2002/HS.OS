# HS.Estúdio, entrega 2 — comece aqui

Para a sessão que vai fazer a **tela do Estúdio** (cartão #2801 do TaskHS, prazo da entrega 08/01/2027).
Situação em 23/12/2026, com a 2.58.1 no ar.

## Leia nesta ordem
1. Este arquivo.
2. `docs/claude/estudio.md`: onde está cada peça, como instalar, armadilhas.
3. `docs/superpowers/plans/2026-12-23-hs-estudio.md`: "Global Constraints", "Review Focus" e a seção **Entrega 2**.
4. `docs/superpowers/specs/2026-12-23-hs-estudio-design.md`: o desenho **já aprovado pelo Erick**. Não reabrir.
5. `docs/claude/frontend.md`, antes de mexer na tela.

## O que já existe
| Pronto (entregas 0 e 1) | Ainda não existe |
|---|---|
| VPS só de vídeo e motor (`estudio-video/`) | Menu e página do Estúdio |
| Cora edita pelo chat, com cartões e aviso ao terminar | Lista de vídeos, pastas e lixeira na tela |
| Banco (068): pastas, projetos, looks, turnos, com RLS | Rotas da API para essa tela |
| API: `/estudio/acesso`, `/em-andamento`, `/projetos/{id}/link`, `/ponte` | Envio de arquivo grande |
| Lógica de vídeo da tela (`frontend/src/lib/video/`) | **Cópia de segurança dos vídeos** |

O editor (linha do tempo, ajustes) é a entrega 3. O objetivo do Erick é a área de Estúdio inteira dentro do HS.OS,
como a do DN.OS: ver todos os vídeos criados e editar ali.

## Por onde começar
1. **Prévia da tela antes de programar.** Mostrar ao Erick a lista de vídeos, as pastas, a lixeira, o envio e a versão
   de celular, nas cores do design system e nos temas claro e escuro. Só seguir com a aprovação dele.
2. Detalhar os passos de teste das Tarefas 2.1 a 2.4 no plano, sem mudar o que está decidido lá.
3. Fazer nesta ordem: 2.1 (API) → 2.2 (página) → 2.3 (cópia de segurança) → 2.4 (envio grande).

## De onde vem o código
`~/projetos/dnos-estudio-1.1.1` (só leitura; nunca rodar script do pacote):

| Origem | Serve para |
|---|---|
| `supabase/functions/estudio-projetos/index.ts` (305 linhas) | contrato das rotas da 2.1 |
| `src/pages/EstudioVideoPage.tsx` (1.720), `src/styles/estudio.css` (841) | página; a parte do editor fica para a 3 |
| `src/components/estudio/`: `ListaDeProjetos` (775), `LixeiraDoEstudio`, `AbasDoEstudio`, `JanelaDeAndamento`, `JanelaDeExportar`, `Confirmar`, `AvisoDeExportacoes`, `RotaDoEstudio` | 2.2 |
| `src/lib/estudio-projetos.ts` e teste, `src/hooks/use-acesso-estudio.ts` | 2.2 |

- `estudio-{abas,autor,no-chat,projetos,renovar,resumo}.ts` e `envio-para-estudio.ts` **não foram trazidos** nas
  entregas 0 e 1 (o plano, na Tarefa 0.1, dizia que viriam). Trazer aqui, trocando o Supabase pela API.
- O recorte não tem todos os arquivos que a tela importa. O que faltar sai do pacote completo com
  `scripts/extrair-estudio-dnos.py`, que só lê.
- Diferença em relação ao original vai em `estudio-video/ORIGEM.md`.

## O que a entrega 1 ensinou e a 2 precisa resolver
- **A regra de quem vê já está pronta**: usar `app/estudio/acesso.py`, não escrever outra. O dono sempre vê o próprio
  projeto; pasta "só eu" some até para administrador.
- `PUT /agents/cora/acesso` pode divergir da lista do estúdio. A tela de acesso usa só `PUT /estudio/acesso`.
- `listar` segura a conexão do banco enquanto chama o motor: não repetir isso nas rotas da tela.
- A API tem 2 processos: evento ao vivo pode cair no outro. Conferir o andamento também por consulta.
- Projeto parado há 14 dias perde arquivos sem aviso. A tela avisa antes, e a 2.3 garante a cópia do final.
- Link de vídeo vale 7 dias; a tela pede outro em `GET /estudio/projetos/{id}/link`.
- Lista em cartão no chat precisa de `!list-none !pl-0`.

## Precisa do ok do Erick, a cada vez
Prévia da tela; deploy da API e do front; instalar na VPS de vídeo; migração em produção; escrita no gateway;
credencial nova do R2 para a cópia de segurança (só alcança o prefixo do estúdio; quem cria é ele).
Perguntar de forma objetiva e curta, com a recomendação primeiro.

## Aberto da entrega 1 (não impede a 2)
- [ ] Três vídeos reais curtos com a Cora, com quem aparece de acordo. Depende do Erick. Decide se o
      `deepseek-flash` basta e se o Marketing entra.
- [ ] Memória do gateway em 24/12: `ssh hs-gateway free -m`. Era 2,9 GB usados logo após o reinício e 3,5 GB uma hora
      depois, de 7,9 GB.
- [ ] A reconexão da API ao banco tem teste, mas ainda não passou por um reinício de verdade da VPS.
- A nota no Tiny (#2793) está no ar **desligada**, à espera do Financeiro. Não ligar.

## Material de apoio neste PC (fora do repositório): `~/projetos/hs-estudio/`
- `diario-entregas-0-e-1.md`: cada decisão tomada, com o motivo e o custo, e as pendências pequenas.
- `falar-com-a-cora.py`: manda mensagem à Cora como o Erick, para testar em produção (`msg "texto" [arquivo]`).
- `phoebus-device-fidelity.md`: ficha do aparelho enviada pelo Nicholson. Entra na Tarefa 5.3.

Na produção ficaram três projetos de teste, com vídeo sintético: `teste-de-instalacao-2f1631`, `teste-longo-248f27` e
`teste-longo-3-74fcfc`. Servem para ver a lista com dados reais; apagar pela lixeira quando ela existir.
