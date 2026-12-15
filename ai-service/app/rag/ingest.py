"""Lecture des cours importés : PDF, DOCX et PPTX → texte page par page.

Porté d'ASK (src/vectorstore.py et src/ocr.py). Les pages scannées sont seulement
repérées ici : app/rag/ocr.py les lit ensuite, une par une, car c'est lent.
"""
from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field

import docx
import pptx
import pymupdf
from docx.oxml.ns import qn

from app.rag.textfix import fix_accents, fix_private, symbol_fonts

# Part minimale de caractères formant de vrais mots : en dessous, la couche texte
# est celle d'un scan illisible (pages de cours réelles ≥ 0,26 ; scans ≤ 0,22)
MIN_TEXT_QUALITY = 0.25
# Un DOCX/PPTX est une archive : on refuse celles qui gonflent démesurément
MAX_UNZIPPED_BYTES = 300 * 1024 * 1024

_VOWELS = re.compile(r"[aeiouyàâäéèêëîïôöûùüœ]", re.IGNORECASE)
_WATERMARKS = re.compile(r"scanned\s+(?:with|by)\s+camscanner|camscanner", re.IGNORECASE)
_CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f�\ud800-\udfff]")
# Césures recollées et ligatures (ﬁ, ﬂ) séparées : sinon « ﬁbre » est introuvable
_PDF_FLAGS = (pymupdf.TEXTFLAGS_TEXT | pymupdf.TEXT_DEHYPHENATE) & ~pymupdf.TEXT_PRESERVE_LIGATURES


# Équations Word, et copie de secours des zones de texte (déjà lues une première fois)
_MATH_TEXT = "{http://schemas.openxmlformats.org/officeDocument/2006/math}t"
_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"


class UnreadableDocument(Exception):
    """Le fichier ne peut pas être lu ; le message est destiné à l'étudiant."""


@dataclass
class Extraction:
    page_count: int
    # (numéro de page ou de diapositive, texte)
    pages: list[tuple[int, str]] = field(default_factory=list)
    scanned_pages: list[int] = field(default_factory=list)


def clean(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    return _CONTROL.sub("", fix_private(text, is_symbol_font=False)).strip()


# --- Pages scannées ------------------------------------------------------------


def strip_watermarks(text: str) -> str:
    return _WATERMARKS.sub(" ", text)


def text_quality(text: str) -> float:
    """Part des caractères qui appartiennent à de vrais mots ou à des nombres."""
    text = strip_watermarks(text)
    total = sum(1 for ch in text if not ch.isspace())
    if not total:
        return 0.0
    words = re.findall(r"[^\W\d_]+", text)
    good = sum(len(w) for w in words if len(w) >= 3 and _VOWELS.search(w) and not re.search(r"(.)\1\1", w))
    good += sum(ch.isdigit() for ch in text)
    return min(1.0, good / total)


def page_is_scanned(text: str, image_coverage: float) -> bool:
    """Décide d'après la couche texte et la part de la page couverte par des images (0 à 1)."""
    text = strip_watermarks(text)
    chars = sum(1 for ch in text if not ch.isspace())
    if chars < 40:
        return image_coverage >= 0.3
    if image_coverage >= 0.85 and chars < 300:
        return True
    return text_quality(text) < MIN_TEXT_QUALITY


def _image_coverage(page: pymupdf.Page) -> float:
    area = abs(page.rect)
    if not area:
        return 0.0
    return min(1.0, sum(abs(pymupdf.Rect(i["bbox"]) & page.rect) for i in page.get_image_info()) / area)


# --- Lecteurs ------------------------------------------------------------------


def _pdf_blocks(page: pymupdf.Page) -> list[list[list[tuple[str, str]]]]:
    """Blocs de texte, dans l'ordre de la mise en page : bloc → lignes → (police, texte)."""
    blocks = page.get_text("dict", flags=_PDF_FLAGS)["blocks"]
    return [[[(s["font"], s["text"]) for s in line["spans"]] for line in b["lines"]] for b in blocks if b["type"] == 0]


def _read_pdf(data: bytes) -> Extraction:
    with pymupdf.open(stream=data, filetype="pdf") as pdf:
        if pdf.needs_pass:
            raise UnreadableDocument("Ce PDF est protégé par un mot de passe : importez une version non protégée.")
        result = Extraction(page_count=pdf.page_count)
        pages = [(_pdf_blocks(page), _image_coverage(page)) for page in pdf]
        symbols = symbol_fonts(span for blocks, _ in pages for block in blocks for line in block for span in line)

        for number, (blocks, coverage) in enumerate(pages, start=1):
            texts = (
                "\n".join("".join(fix_private(text, font in symbols) for font, text in line) for line in block)
                for block in blocks
            )
            text = "\n\n".join(t for t in (clean(fix_accents(t)) for t in texts) if t)
            if page_is_scanned(text, coverage):
                result.scanned_pages.append(number)
            elif text:
                result.pages.append((number, text))
        return result


def _check_archive(data: bytes) -> None:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if sum(info.file_size for info in archive.infolist()) > MAX_UNZIPPED_BYTES:
            raise UnreadableDocument("Ce fichier est trop volumineux une fois décompressé.")


def _walk(node):
    """Tous les éléments dans l'ordre du document, sans les copies de secours."""
    for child in node:
        if child.tag != _FALLBACK:
            yield child
            yield from _walk(child)


def _read_docx(data: bytes) -> Extraction:
    """Texte dans l'ordre du document, tableaux compris.

    Un DOCX ne contient pas de vraies pages : on suit les sauts que Word a notés à
    son dernier affichage, sinon les sauts de page insérés à la main.
    """
    _check_archive(data)
    body = docx.Document(io.BytesIO(data)).element.body
    rendered = next(body.iter(qn("w:lastRenderedPageBreak")), None) is not None
    pages: list[list[str]] = [[]]

    for node in _walk(body):
        if node.tag in (qn("w:t"), _MATH_TEXT):
            pages[-1].append(node.text or "")
        elif node.tag == qn("w:tab"):
            pages[-1].append(" ")
        elif node.tag == qn("w:tc"):
            pages[-1].append(" | ")
        elif node.tag == qn("w:p"):
            # Dans un tableau, les cellules d'une ligne restent sur la même ligne
            pages[-1].append(" " if node.getparent().tag == qn("w:tc") else "\n")
        elif node.tag == qn("w:tr"):
            pages[-1].append("\n")
        elif node.tag == qn("w:lastRenderedPageBreak"):
            pages.append([])
        elif node.tag == qn("w:br"):
            if node.get(qn("w:type")) == "page" and not rendered:
                pages.append([])
            else:
                pages[-1].append("\n")

    texts = [clean("".join(parts)) for parts in pages]
    return Extraction(len(texts), [(i, t) for i, t in enumerate(texts, start=1) if t])


def _shape_texts(shapes) -> list[str]:
    texts: list[str] = []
    for shape in shapes:
        if hasattr(shape, "shapes"):  # groupe de formes
            texts.extend(_shape_texts(shape.shapes))
        elif getattr(shape, "has_table", False) and shape.has_table:
            texts.extend(" | ".join(c.text.strip() for c in row.cells if c.text.strip()) for row in shape.table.rows)
        elif shape.has_text_frame:
            texts.append(shape.text_frame.text)
    return [t for t in map(clean, texts) if t]


def _read_pptx(data: bytes) -> Extraction:
    _check_archive(data)
    slides = list(pptx.Presentation(io.BytesIO(data)).slides)
    texts = ["\n\n".join(_shape_texts(slide.shapes)) for slide in slides]
    return Extraction(len(slides), [(i, t) for i, t in enumerate(texts, start=1) if t])


_READERS = {".pdf": _read_pdf, ".docx": _read_docx, ".pptx": _read_pptx}
SUPPORTED_EXTENSIONS = frozenset(_READERS)


def extract(data: bytes, extension: str) -> Extraction:
    """Lit un document ; lève UnreadableDocument avec un message clair en cas d'échec."""
    try:
        return _READERS[extension](data)
    except UnreadableDocument:
        raise
    except Exception as error:  # noqa: BLE001 — chaque bibliothèque a ses propres exceptions
        raise UnreadableDocument("Ce fichier est endommagé ou n'est pas au format annoncé.") from error
