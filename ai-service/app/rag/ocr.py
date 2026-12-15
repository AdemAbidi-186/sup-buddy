"""Lecture des pages scannées par le modèle, qui sait aussi lire les images.

Même modèle que pour les réponses : rien de plus à installer, et Ollama n'a pas à en
charger un autre. Sur nos cours, imprimés comme manuscrits, une page prend 8 à 16 s.
"""
from __future__ import annotations

import base64
import re
from contextlib import aclosing

import httpx
import pymupdf

from app import config, llm
from app.rag.ingest import UnreadableDocument, clean, strip_watermarks

# Environ une page A4 à 150 points par pouce : l'image tient alors dans NUM_CTX avec la réponse
MAX_PIXELS = 2_150_000
MAX_DPI = 200
MAX_TOKENS = 1600
# Le premier appel charge le modèle, puis lit l'image avant d'écrire un mot
TIMEOUT = httpx.Timeout(180.0, connect=5.0)
# Au-delà, ce n'est plus la page qui se répète mais le modèle qui tourne en rond
MAX_REPEATS = 3

PROMPT = (
    "Transcris tout le texte de cette page exactement comme il est écrit, dans sa langue d'origine. "
    "Garde les retours à la ligne, la numérotation et les formules (en texte simple, sans LaTeX). "
    "Ne traduis pas, ne résume pas, ne commente pas, ne décris pas les images. "
    "Écris [illisible] pour un mot que tu ne peux pas lire. Si la page n'a aucun texte, réponds [vide]. "
    "Réponds uniquement avec la transcription."
)

# Motif court répété sans fin, sur un gribouillis illisible (« kₛₛₛₛ… »)
_LOOP = re.compile(r"(.{1,20}?)\1{15,}", re.DOTALL)
_FENCE = re.compile(r"^```\w*\n?|\n?```$")
_EMPTY = re.compile(r"\[(?:vide|illisible)\]", re.IGNORECASE)


class OcrUnavailable(Exception):
    """Aucune page ne peut être lue pour l'instant ; le message est destiné à l'étudiant."""


def render(data: bytes, number: int) -> bytes:
    """Image JPEG d'une page, assez fine pour l'écriture manuscrite."""
    try:
        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            page = pdf[number - 1]
            area = max(1.0, abs(page.rect)) / 72**2
            dpi = min(MAX_DPI, int((MAX_PIXELS / area) ** 0.5))
            return page.get_pixmap(dpi=max(dpi, 20)).tobytes("jpeg")
    except Exception as error:  # noqa: BLE001 — page absente ou fichier abîmé
        raise UnreadableDocument("Cette page ne peut pas être affichée.") from error


def is_looping(text: str) -> bool:
    """Vrai si la fin du texte répète le même motif. Les pointillés d'un formulaire n'en sont pas un."""
    loop = re.search(_LOOP.pattern + r"\Z", text[-400:], re.DOTALL)
    return bool(loop and re.search(r"\w", loop[1]))


def clean_transcript(text: str) -> str:
    """Texte seul : sans balises, filigrane d'application de scan, ni boucle du modèle."""
    text = clean(strip_watermarks(_FENCE.sub("", text.strip())))
    lines: list[str] = []
    repeats = 0
    for line in (l.strip() for l in text.split("\n")):
        repeats = repeats + 1 if line and lines and line == lines[-1] else 0
        if repeats < MAX_REPEATS:
            lines.append(line)
    text = _LOOP.sub(lambda m: m[1] if re.search(r"\w", m[1]) else m[0], "\n".join(lines))
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    # Rien d'autre que des marqueurs : la page n'a pas de texte utile
    return text if re.search(r"\w", _EMPTY.sub("", text)) else ""


async def read_page(image: bytes) -> str:
    message = {"role": "user", "content": PROMPT, "images": [base64.b64encode(image).decode("ascii")]}
    text = ""
    try:
        reply = llm.stream_chat([message], timeout=TIMEOUT, temperature=0, max_tokens=MAX_TOKENS, local_model=config.OCR_MODEL)
        async with aclosing(reply) as tokens:
            async for token in tokens:
                text += token
                if is_looping(text):
                    break
    except (httpx.ConnectError, httpx.HTTPStatusError) as error:
        refused = isinstance(error, httpx.HTTPStatusError) and error.response.status_code in (400, 422, 500)
        # Ollama répond 500 (ou 400) quand on donne une image à un modèle qui n'en lit pas
        reason = "Le modèle d'IA choisi ne sait pas lire les images." if refused else llm.explain(error)
        raise OcrUnavailable(reason) from error
    return clean_transcript(text)
