"""Outils communs aux générateurs de QCM et de flashcards.

La génération avance par petits lots : chaque lot tient dans le contexte du modèle et
porte sur d'autres passages, ce qui répartit les questions dans tout le cours.
"""
from __future__ import annotations

import logging
import re
import unicodedata
from math import ceil
from typing import Awaitable, Callable, Sequence, TypeVar

from app.schemas.ask import Passage

logger = logging.getLogger("uvicorn.error")
T = TypeVar("T")

BATCH_SIZE = 5
PASSAGES_PER_BATCH = 6
# Lots supplémentaires pour remplacer les éléments écartés
EXTRA_BATCHES = 2

RULES = (
    "Appuie-toi UNIQUEMENT sur les extraits numérotés : n'invente ni fait, ni chiffre, ni formule. "
    "Écris en français. Écris les formules en texte simple avec des caractères Unicode "
    "(n₁, λ², √, ×, ≤), jamais en LaTeX. "
    "Chaque élément doit se comprendre seul : ne parle jamais de « l'extrait », du « texte », du « cours » "
    "ni d'un numéro d'exercice ou de figure. "
    "Ignore les en-têtes, noms d'enseignants, numéros de page, plans de cours et formules illisibles."
)

_REFERS_TO_SOURCE = re.compile(
    r"\b(extraits?|extraites? d|(le|ce|du) (texte|document|passage)|ci-dess(us|ous)|(selon|dans|d['’]après) (le|ce) (cours|tableau)|"
    r"(la|cette) (figure|diapositive)|(exercice|question) (n° ?)?\d+)\b",
    re.IGNORECASE,
)
_LATEX = re.compile(r"\\[a-zA-Z]+|[_^]\{")
# Formule d'un PDF recopiée en désordre : symbole barré, chapeau isolé, somme « X n=1 » ou « N X n=1 »
_GARBLED = re.compile(r"\u0338|[ˆ˜¯]|\b[A-Z] [a-z] ?= ?\d")


def tidy(value: object) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).replace("$", "").strip()
    # Les PDF placent le chapeau avant sa lettre (ˆθ) : on les réunit (θ̂)
    return re.sub(r"ˆ\s?(\w)", "\\1\u0302", text)


def is_readable(*texts: str) -> bool:
    """Faux si un texte renvoie à l'extrait (invisible pour l'étudiant) ou contient une formule mal écrite."""
    return not any(pattern.search(t) for t in texts for pattern in (_REFERS_TO_SOURCE, _LATEX, _GARBLED))


# Mot de la langue : marque la fin d'une formule (« S = η·q en A/W »)
_PROSE = re.compile(r"^[(«]?[a-zà-ÿ]['’\w]+[.,;:)»]*$", re.IGNORECASE)
_FUNCTIONS = {"exp", "log", "ln", "sin", "cos", "tan", "max", "min", "var"}
_RELATION = re.compile(r"[=≈≤≥<>∝]")
_OPERATOR = re.compile(r"√|sqrt|\^|∑|∫")


def _compact(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).replace("−", "-").replace("–", "-").replace("⁄", "/")
    return re.sub(r"[\s·×*_\u0302ˆ]", "", text).lower().rstrip(".,;:)")


def formulas_are_quoted(text: str, source: str) -> bool:
    """Faux si `text` contient une formule absente de `source` telle quelle.

    L'extraction d'un PDF met en désordre les fractions et les exposants ; le modèle
    « répare » alors la formule, parfois mal, et la relecture ne s'en aperçoit pas.
    """
    known = _compact(source)
    words = text.split()

    def is_prose(word: str) -> bool:
        return bool(_PROSE.match(word)) and len(word) > 3 and word.lower().split("(")[0] not in _FUNCTIONS

    for i, word in enumerate(words):
        if not _RELATION.search(word) and not _OPERATOR.search(word):
            continue
        start, end = i, i + 1
        if _RELATION.match(word) and i:
            start = i - 1
        while end < len(words) and not is_prose(words[end]) and words[end] not in ("en", "et", "où", "si", "est", "à"):
            end += 1
        if _compact(" ".join(words[start:end])) not in known:
            return False
    return True


def _words(text: str) -> set[str]:
    plain = unicodedata.normalize("NFD", text.lower())
    plain = "".join(c for c in plain if unicodedata.category(c) != "Mn")
    return {w for w in re.findall(r"\w+", plain) if len(w) > 2 or w.isdigit()}


def is_duplicate(text: str, others: Sequence[str]) -> bool:
    """Vrai si un texte proche (70 % de mots communs) existe déjà."""
    words = _words(text)
    for other in others:
        known = _words(other)
        if words and len(words & known) >= 0.7 * len(words | known):
            return True
    return False


def format_passages(passages: Sequence[Passage]) -> str:
    return "\n\n".join(f"[{i}] {p.text}" for i, p in enumerate(passages, start=1))


def source_of(item: dict, passages: Sequence[Passage]) -> Passage | None:
    number = item.get("source")
    return passages[number - 1] if isinstance(number, int) and 1 <= number <= len(passages) else None


async def in_batches(
    passages: Sequence[Passage],
    count: int,
    avoid: Sequence[str],
    make: Callable[[Sequence[Passage], int, list[str]], Awaitable[list[T]]],
    label: Callable[[T], str],
) -> list[T]:
    """Appelle `make(passages, nombre, déjà posées)` jusqu'à obtenir `count` éléments différents."""
    groups = [passages[i : i + PASSAGES_PER_BATCH] for i in range(0, len(passages), PASSAGES_PER_BATCH)]
    found: list[T] = []
    for step in range(ceil(count / BATCH_SIZE) + EXTRA_BATCHES):
        missing = count - len(found)
        if missing <= 0:
            break
        asked = [*avoid, *map(label, found)]
        # Un élément de plus que nécessaire : certains seront écartés
        items = await make(groups[step % len(groups)], min(BATCH_SIZE, missing + 1), asked)
        kept = 0
        for item in items:
            if not is_duplicate(label(item), [*avoid, *map(label, found)]):
                found.append(item)
                kept += 1
        logger.info("Génération, lot %d : %d élément(s) retenu(s)", step + 1, kept)
    return found[:count]
