"""Lecture des cours : les fichiers sont fabriqués par les tests, aucun cours réel n'est versionné."""
import io

import docx
import pptx
import pymupdf
import pytest
from docx.enum.text import WD_BREAK
from fastapi.testclient import TestClient
from pptx.util import Inches

from app.main import app
from app.rag.chunking import split_text
from app.rag.ingest import UnreadableDocument, extract, page_is_scanned
from app.rag.textfix import fix_accents, fix_private, symbol_fonts

client = TestClient(app)
PARAGRAPH = "Une fibre optique guide la lumière par réflexion totale interne."


def make_pdf(*pages: str, **save) -> bytes:
    pdf = pymupdf.open()
    for text in pages:
        pdf.new_page().insert_text((72, 72), text)
    return pdf.tobytes(**save)


def saved(document) -> bytes:
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


# --- Lecteurs ---


def test_pdf_keeps_real_page_numbers_and_skips_blank_pages():
    result = extract(make_pdf(PARAGRAPH, "", "Le laser émet par émission stimulée dans une cavité."), ".pdf")
    assert result.page_count == 3
    assert [number for number, _ in result.pages] == [1, 3]
    assert "réflexion totale" in result.pages[0][1]
    assert result.scanned_pages == []


def test_pdf_reports_scanned_pages():
    pdf = pymupdf.open()
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 60, 80))
    pixmap.clear_with(200)
    page = pdf.new_page()
    page.insert_image(page.rect, pixmap=pixmap, keep_proportion=False)
    result = extract(pdf.tobytes(), ".pdf")
    assert result.scanned_pages == [1]
    assert result.pages == []


def test_password_protected_pdf_is_explained():
    locked = make_pdf(PARAGRAPH, encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="secret", owner_pw="secret")
    with pytest.raises(UnreadableDocument, match="mot de passe"):
        extract(locked, ".pdf")


def test_docx_follows_page_breaks_and_reads_tables_in_order():
    document = docx.Document()
    document.add_paragraph("Bilan de l'entreprise")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Actif"
    table.cell(0, 1).text = "Passif"
    document.add_paragraph("Conclusion").add_run().add_break(WD_BREAK.PAGE)
    document.add_paragraph("Deuxième page")
    result = extract(saved(document), ".docx")

    assert [number for number, _ in result.pages] == [1, 2]
    first = result.pages[0][1]
    assert first.index("Bilan") < first.index("Actif") < first.index("Passif") < first.index("Conclusion")
    assert result.pages[1][1] == "Deuxième page"


def test_pptx_uses_slide_numbers():
    deck = pptx.Presentation()
    for text in ("Introduction", "Modulation BPSK"):
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        slide.shapes.add_textbox(Inches(1), Inches(1), Inches(4), Inches(1)).text_frame.text = text
    assert extract(saved(deck), ".pptx").pages == [(1, "Introduction"), (2, "Modulation BPSK")]


# --- Réparation du texte ---


def test_latex_accents_are_recomposed():
    assert fix_accents("R´ef´erences non lin´eaires, d’o`u le crit`ere") == "Références non linéaires, d’où le critère"
    assert fix_accents("connaˆıtre, fran¸cais, reçu") == "connaître, français, reçu"
    assert fix_accents("la variable `a` du code") == "la variable `a` du code"


def test_symbol_font_becomes_greek_but_bullets_do_not():
    spans = [("F9", ""), ("F3", ""), ("SymbolMT", ""), ("Wingdings", "")]
    assert symbol_fonts(spans) == {"F9", "SymbolMT"}
    assert fix_private("5 m", True) == "5 μm"
    assert fix_private(" Laser", False).strip() == "Laser"


def test_scan_detection():
    assert page_is_scanned("", 0.9)
    assert not page_is_scanned("", 0.0)  # page blanche
    assert page_is_scanned("l1|~ ;:. " * 20, 0.0)  # couche texte illisible
    assert not page_is_scanned(PARAGRAPH * 3, 0.2)


# --- Découpage ---


def test_chunks_are_bounded_and_lose_no_word():
    text = "\n\n".join(f"Phrase numéro {i} du cours d'optique." for i in range(200))
    chunks = split_text(text)
    assert len(chunks) > 5
    assert all(len(chunk) <= 800 for chunk in chunks)
    assert all(any(f"numéro {i} du" in chunk for chunk in chunks) for i in range(200))


def test_chunks_overlap_and_handle_endless_words():
    first, second = split_text(" ".join(f"mot{i}" for i in range(200)))[:2]
    assert second.split()[0] in first.split()
    assert [len(chunk) for chunk in split_text("x" * 2000)] == [800, 800, 400]
    assert split_text("  \n ") == []


# --- Endpoint ---


def test_extract_endpoint():
    response = client.post("/documents/extract?extension=.pdf", content=make_pdf(PARAGRAPH))
    assert response.status_code == 200
    assert response.json() == {"pageCount": 1, "passages": [{"page": 1, "text": PARAGRAPH}], "scannedPages": []}


def test_extract_endpoint_explains_failures():
    damaged = client.post("/documents/extract?extension=.docx", content=b"pas une archive")
    assert damaged.status_code == 422
    assert "endommagé" in damaged.json()["detail"]
    assert client.post("/documents/extract?extension=.exe", content=b"x").status_code == 415
    assert client.post("/documents/extract?extension=.pdf", content=b"x" * (25 * 1024 * 1024 + 1)).status_code == 413
