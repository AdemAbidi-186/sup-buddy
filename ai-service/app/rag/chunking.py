"""Découpage des pages en passages (mêmes réglages qu'ASK : 800 caractères, recouvrement de 150)."""
from __future__ import annotations

import re

CHUNK_SIZE = 800
CHUNK_OVERLAP = 150

# Du plus naturel au plus brutal : paragraphe, ligne, phrase, mot
_SEPARATORS = (re.compile(r"\n\s*\n"), re.compile(r"\n"), re.compile(r"(?<=[.!?;])\s+"), re.compile(r"\s+"))


def _pieces(text: str, size: int, level: int = 0) -> list[str]:
    """Morceaux d'au plus `size` caractères, coupés au séparateur le plus naturel possible."""
    text = text.strip()
    if len(text) <= size:
        return [text] if text else []
    if level == len(_SEPARATORS):
        return [text[i : i + size] for i in range(0, len(text), size)]
    return [piece for part in _SEPARATORS[level].split(text) for piece in _pieces(part, size, level + 1)]


def _tail(text: str, overlap: int) -> str:
    """Fin du passage précédent, sans couper de mot, pour garder le fil entre deux passages."""
    if len(text) <= overlap:
        return text
    _, _, tail = text[-overlap:].partition(" ")
    return tail


def split_text(text: str, size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Regroupe les morceaux en passages d'au plus `size` caractères."""
    chunks: list[str] = []
    current = ""
    for piece in _pieces(text, size):
        piece = re.sub(r"\s+", " ", piece)
        if not current:
            current = piece
        elif len(current) + 1 + len(piece) <= size:
            current = f"{current} {piece}"
        else:
            chunks.append(current)
            tail = _tail(current, overlap)
            current = f"{tail} {piece}" if tail and len(tail) + 1 + len(piece) <= size else piece
    if current:
        chunks.append(current)
    return chunks
