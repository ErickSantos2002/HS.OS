"""Encaminhar (27/11/2026): o formato do anexo copiado.

Os dois lados leem formatos diferentes, e trocar um pelo outro é anexo que
some calado: o canal lê `ChannelAttachment` (`name`/`url`/`size`/`mimeType`),
o campo da conversa com o Guardi lê `MediaAttachment` (`type`/`base64`).
O `base64` vazio é o que faz o `finalizeStaged` deixar o anexo passar como
já-enviado em vez de tentar subir uma imagem a partir de string vazia.
"""
from app.anexos import Anexo
from app.routers import encaminhar as R

PDF = Anexo(id="velho", caminho="canal/c/velho/r.pdf", nome="r.pdf", mime="application/pdf",
            tamanho=10, contexto="canal", channel_id="c", agent_id=None, dono_conversa=None)
IMG = Anexo(id="v2", caminho="canal/c/v2/f.png", nome="f.png", mime="image/png",
            tamanho=5, contexto="canal", channel_id="c", agent_id=None, dono_conversa=None)


def test_item_do_canal_aponta_para_a_copia():
    assert R.item_copiado(PDF, "novo") == {
        "id": "novo", "name": "r.pdf", "url": "", "size": 10, "mimeType": "application/pdf"}


def test_item_para_o_guardi_vai_como_ja_enviado():
    """Imagem vai como `file` (revisão de 27/11/2026): sem `base64`, a prévia de
    imagem do campo desenhava `<img src="">` quebrado. O agente lê pelo
    `ler_anexo` do mesmo jeito."""
    assert R.media_copiada(IMG, "novo") == {
        "type": "file", "id": "novo", "mimeType": "image/png", "base64": "",
        "name": "f.png", "size": 5, "url": ""}
    assert R.media_copiada(PDF, "n")["type"] == "file"


def test_contexto_do_editor_de_video_sai_do_texto():
    """Quem recebe a mensagem encaminhada não lê o endereço que era para a Cora (#2801)."""
    from app.estudio.contexto import sem_contexto
    assert sem_contexto('[dn.estudio · projeto a ("A") · agulha em 0:04.0 do vídeo final]\n\ntira isso') == "tira isso"
    for igual in ("tira isso", "[nota] tira isso", "veja [dn.estudio · projeto a]\n\nx"):
        assert sem_contexto(igual) == igual
    assert sem_contexto(None) == ""
