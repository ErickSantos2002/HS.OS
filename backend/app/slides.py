"""Apresentação .pptx a partir de Markdown, no visual da H&S (#2800).

`#` é a capa, cada `##` é um slide e o resto vira tópico. O modelo escreve o
texto; o desenho é daqui, igual para todo agente.
"""
from __future__ import annotations

import io
import re
from pathlib import Path

_LOGO = Path(__file__).parent / "recursos" / "logo-hs.png"
# Tokens do Design System (`frontend/src/design-system/tokens/colors.css`).
_AZUL, _AZUL_ESCURO, _TEXTO = "1F89CA", "0B3047", "334155"
MAX_TOPICOS = 7        # acima disto o slide continua no seguinte
MAX_SLIDES = 60


def slides_de_markdown(md: str, titulo: str) -> tuple[str, list[str], list[tuple[str, list[str]]]]:
    """(título da capa, linhas da capa, [(título, tópicos)])."""
    capa, linhas_da_capa, slides = None, [], []
    for linha in md.splitlines():
        t = linha.strip()
        if not t or re.fullmatch(r"[-*_]{3,}", t):
            continue
        if m := re.match(r"^(#{1,3})\s+(.*)$", t):
            texto = m.group(2).replace("**", "").strip()
            if len(m.group(1)) == 1 and capa is None and not slides:
                capa = texto
            elif len(m.group(1)) == 3 and slides:
                slides[-1][1].append(f"**{texto}**")
            else:
                slides.append((texto, []))
            continue
        t = re.sub(r"^[-*•]\s+", "", t)
        (slides[-1][1] if slides else linhas_da_capa).append(t)
    partidos = []
    for nome, topicos in slides:
        for i in range(0, max(len(topicos), 1), MAX_TOPICOS):
            partidos.append((nome if i == 0 else f"{nome} (continuação)", topicos[i:i + MAX_TOPICOS]))
    return capa or titulo, linhas_da_capa, partidos


def montar_pptx(md: str, titulo: str) -> bytes:
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.text import MSO_ANCHOR
    from pptx.util import Inches, Pt

    capa, linhas, slides = slides_de_markdown(md, titulo)
    if len(slides) > MAX_SLIDES:
        raise ValueError(f"São {len(slides)} slides; o limite é {MAX_SLIDES}. Resuma ou divida em duas apresentações.")
    ap = Presentation()
    ap.slide_width, ap.slide_height = Inches(13.333), Inches(7.5)

    def faixa(s, x, y, w, h, cor):
        f = s.shapes.add_shape(1, Inches(x), Inches(y), Inches(w), Inches(h))
        f.fill.solid()
        f.fill.fore_color.rgb = RGBColor.from_string(cor)
        f.line.fill.background()

    def escrever(forma, paragrafos, tamanho, cor, espaco=0):
        quadro = forma.text_frame
        quadro.word_wrap = True
        for i, texto in enumerate(paragrafos):
            p = quadro.paragraphs[0] if i == 0 else quadro.add_paragraph()
            p.space_after = Pt(espaco)
            for j, pedaco in enumerate(re.split(r"\*\*(.+?)\*\*", texto)):
                if pedaco:
                    r = p.add_run()
                    r.text, r.font.bold = pedaco, bool(j % 2)
                    r.font.size, r.font.name = Pt(tamanho), "Calibri"
                    r.font.color.rgb = RGBColor.from_string(cor)

    def posicionar(forma, x, y, w, h):
        forma.left, forma.top, forma.width, forma.height = Inches(x), Inches(y), Inches(w), Inches(h)
        return forma

    s = ap.slides.add_slide(ap.slide_layouts[0])
    faixa(s, 0, 0, 0.35, 7.5, _AZUL)
    s.shapes.add_picture(str(_LOGO), Inches(1), Inches(0.8), height=Inches(1.1))
    titulo_capa = posicionar(s.shapes.title, 1, 2.6, 11.3, 2)
    titulo_capa.text_frame.vertical_anchor = MSO_ANCHOR.BOTTOM
    escrever(titulo_capa, [f"**{capa}**"], 40 if len(capa) <= 60 else 30, _AZUL_ESCURO)
    sub = posicionar(s.placeholders[1], 1, 4.8, 11.3, 1.8)
    escrever(sub, linhas[:4] or ["Health & Safety"], 20, _TEXTO, 4)

    for nome, topicos in slides:
        s = ap.slides.add_slide(ap.slide_layouts[1])
        faixa(s, 0, 0, 13.333, 0.18, _AZUL)
        s.shapes.add_picture(str(_LOGO), Inches(11.75), Inches(6.75), height=Inches(0.5))
        t = posicionar(s.shapes.title, 0.7, 0.5, 11.9, 1.1)
        t.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
        escrever(t, [f"**{nome}**"], 30 if len(nome) <= 60 else 24, _AZUL_ESCURO)
        corpo = posicionar(s.placeholders[1], 0.7, 1.8, 11.9, 4.8)
        letras = sum(len(x) for x in topicos)
        escrever(corpo, topicos, 22 if letras <= 450 else 18 if letras <= 800 else 14, _TEXTO, 10)
    for s in ap.slides:   # o alinhamento padrão do modelo é centralizado
        for p in s.shapes.title.text_frame.paragraphs:
            p.alignment = 1
    for p in ap.slides[0].placeholders[1].text_frame.paragraphs:
        p.alignment = 1
    b = io.BytesIO()
    ap.save(b)
    return b.getvalue()
