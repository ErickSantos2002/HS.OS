# EscritorioHS — escritório virtual (WorkAdventure), 15/10/2026

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

`escritoriohs/` **não é código do HS.OS**: é a config do WorkAdventure em
`escritoriohs.healthsafetytech.com` (EasyPanel, projeto `escritoriohs`, serviço
Compose `wa`) e da mídia — LiveKit + Coturn em rede do host,
`escritoriohs-midia.service`. Operação, segredos e aceite em
`escritoriohs/README.md`; spec e plano em `docs/superpowers/` (2026-10-15).
Sub-projeto A no ar. **B (ligação com o HS.OS) com código na `main` e backend no ar;
falta ligar `ADMIN_API_URL` no `wa`** — estado e próximos passos em
[`docs/ESCRITORIOHS-CONTINUAR.md`](docs/ESCRITORIOHS-CONTINUAR.md). C (agentes no escritório) a seguir.
O mapa (`hs`) é **gerado** por `escritoriohs/mapa/gerar.py` a partir de
`planta.json`; móveis são objetos do editor e, depois de publicados, são do
Erick (`publicados.json` impede o gerador de recriar o que ele apagou).

⚠️ **O firewall que vale é o do hPanel da Hostinger, não o da máquina.** O
`ufw` está inativo; quem bloqueava todo UDP era o painel. E testar porta de
dentro da empresa engana: alguns IPs dela têm regra própria no painel.

⚠️ **`MAP_EDITOR_ALLOWED_USERS` é ignorada quando existe Admin API.** O
sub-projeto B, ao ligar a Admin API, tem que levar a permissão do editor junto
— senão o editor abre para todos, sem erro.

⚠️ **O Coturn mora na VPS dos bancos.** `denied-peer-ip` (inclusive o IP
público do próprio host), `listening-ip`/`relay-ip` e `no-tcp-relay` são o que
impede o relay de virar túnel para dentro; `testes/testar-config.sh` exige cada um.
