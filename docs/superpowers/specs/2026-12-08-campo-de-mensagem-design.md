# Campo de mensagem — gravação no campo e menu "+" (design)

08/12/2026. Cartão TaskHS 2880 (Mega atualização do frontend), itens 1.1–1.3, e
cartão 2791 (ajustar o envio de áudio). Origem: pacote 1.1.0 do DN.OS
(`GravacaoNoCampo`, 21/11) — portado, não copiado: os nossos três campos são
diferentes dos deles.

## O que muda

| Onde | Hoje | Depois |
|---|---|---|
| Chat com agente (`ChatPage`, computador e navegador do celular) | microfone cobre a tela com a bola grande e 3 botões | gravação **dentro do campo**: ✕ descarta · bolinha + tempo + onda · ■ para e põe o texto no campo · ↑ transcreve e envia. Depois, "Transcrevendo…" no próprio campo |
| Chat com agente — ferramentas | clipe + pasta soltos | botão **+** com Anexar arquivo · Foto · Câmera (só celular) · Pasta do computador (só onde o navegador deixa) |
| Chat com agente — altura | cresce até 120 px (~6 linhas) | cresce até **3 linhas** e rola (vale também para a thread) |
| Canal no computador (`ChannelChat`) | barra vermelha "Gravando…" | a mesma gravação no campo, **sem o ■** (no canal o áudio vai como áudio, com player; não há texto para revisar) |
| App do celular (`celular/Composer`) | segurar para gravar, deslizar cancela | **não muda** — já é o gesto do WhatsApp |

## Áudio inteiro × em pedaços (pergunta do Normandia, dn.ia)

Fica inteiro. No DN.OS a transcrição de reserva roda num Whisper **local na
VPS** (o pacote mostra o teto de memória dele subindo de 3 GB para 4,5 GB): lá,
transcrever o arquivo de uma vez pesa. Aqui quem transcreve é a OpenAI
(`/ia/transcrever` só repassa); um minuto de webm/opus tem 0,5–1 MB. Pedaços
exigiriam reiniciar o `MediaRecorder` a cada trecho (só o primeiro pedaço do
webm tem cabeçalho) e cortariam palavras na emenda.

O que entra no lugar: **teto**. O servidor recusa acima de 25 MB (o limite da
própria OpenAI) com 413 e mensagem que diz o que fazer, e a tela para sozinha
aos 10 minutos de gravação — no agente, transcreve para o campo; no canal, envia.

## Fora daqui

Agente responder por áudio, mandar áudio (player) ao agente, menu "/" de
skills — itens próprios do cartão 2880.
