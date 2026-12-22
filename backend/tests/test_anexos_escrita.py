"""O agente devolve arquivo à pessoa — sem nunca escrever bytes.

O modelo produz texto: CSV, Markdown. O servidor é quem monta o `.xlsx`, o
`.docx` e o `.pdf`. Pedir ao modelo um binário em base64 é pedir para errar
um caractere em 80 mil e entregar um arquivo que não abre.
"""
import io

import openpyxl
import pytest

from app import anexos_escrita as E


def test_csv_vira_xlsx_com_as_mesmas_celulas():
    dados, mime, nome = E.montar_arquivo("xlsx", "resumo", "Nome;Horas\nAna;8,5\n")
    ws = openpyxl.load_workbook(io.BytesIO(dados)).active
    assert [[c.value for c in l] for l in ws.iter_rows()] == [["Nome", "Horas"], ["Ana", "8,5"]]
    assert nome == "resumo.xlsx" and "spreadsheetml" in mime


def test_csv_sai_com_bom_para_o_excel_abrir_acento_certo():
    dados, mime, nome = E.montar_arquivo("csv", "r.csv", "Nome;Mês\nJoão;Março\n")
    assert dados.startswith(b"\xef\xbb\xbf") and "Março".encode() in dados
    assert nome == "r.csv"


def test_markdown_vira_secoes_de_documento():
    s = E.secoes_de_markdown("# Título\n## Seção\ntexto\n\n**destaque**\n")
    assert [(x.heading, x.text, x.bold) for x in s] == [
        ("H1", "Título", False), ("H2", "Seção", False),
        (None, "texto", False), (None, "destaque", True),
    ]


@pytest.mark.parametrize("formato,assinatura", [("docx", b"PK"), ("pdf", b"%PDF")])
def test_docx_e_pdf_saem_validos(formato, assinatura):
    dados, _, nome = E.montar_arquivo(formato, "relatorio", "# Ponto\ntudo certo")
    assert dados.startswith(assinatura) and nome == f"relatorio.{formato}"


def test_formato_desconhecido_explica_os_aceitos():
    with pytest.raises(ValueError) as e:
        E.montar_arquivo("exe", "x", "y")
    assert "csv" in str(e.value) and "pdf" in str(e.value)


def test_conteudo_vazio_e_recusado():
    with pytest.raises(ValueError):
        E.montar_arquivo("csv", "x", "   ")


def test_conteudo_gigante_e_recusado_antes_de_montar():
    with pytest.raises(ValueError):
        E.montar_arquivo("csv", "x", "a" * (E.LIMITE_CONTEUDO + 1))


def test_xlsx_nao_vira_formula_com_texto_do_agente():
    """`=HYPERLINK(...)` vindo do modelo (ou de dado que ele copiou) não pode
    virar fórmula na planilha da pessoa."""
    dados, _, _ = E.montar_arquivo("xlsx", "x", 'a;b\n=HYPERLINK("http://x","clique");+1\n')
    ws = openpyxl.load_workbook(io.BytesIO(dados)).active
    assert ws["A2"].data_type == "s" and ws["A2"].value.startswith("=HYPERLINK")
    assert ws["B2"].data_type == "s"


def test_nome_gigante_e_recusado():
    with pytest.raises(ValueError):
        E.montar_arquivo("csv", "n" * (E.LIMITE_NOME + 1), "a;b")


def test_pptx_capa_slides_e_topicos():
    """#2800: cada `##` é um slide; slide com tópico demais continua no seguinte,
    em vez de o texto sair pela borda."""
    from pptx import Presentation
    md = "# Integração\nDezembro\n## Segurança\n- use **EPI**\n## Longo\n" + "".join(f"- item {i}\n" for i in range(9))
    dados, mime, nome = E.montar_arquivo("pptx", "integração", md)
    ap = Presentation(io.BytesIO(dados))
    titulos = [s.shapes.title.text_frame.text for s in ap.slides]
    assert titulos == ["Integração", "Segurança", "Longo", "Longo (continuação)"]
    assert ap.slides[1].placeholders[1].text_frame.text == "use EPI"
    assert nome.endswith(".pptx") and "presentationml" in mime


def test_pptx_com_slides_demais_e_recusado():
    with pytest.raises(ValueError, match="limite"):
        E.montar_arquivo("pptx", "x", "## a\n" * 61)


def test_docx_nao_mostra_marcacao_crua():
    import docx
    d = docx.Document(io.BytesIO(E.montar_arquivo("docx", "x", "# T\n- lave **bem** a bancada")[0]))
    p = d.paragraphs[-1]
    assert (p.text, p.style.name) == ("lave bem a bancada", "List Bullet")
    assert [r.text for r in p.runs if r.bold] == ["bem"]
