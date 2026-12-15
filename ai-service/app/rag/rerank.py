"""Reclassement des passages retrouvés par l'API NestJS.

Deux stratégies, dans cet ordre :
1. similarité des embeddings (bge-m3 via Ollama) si le modèle est disponible ;
2. recouvrement lexical normalisé, sinon — déterministe et sans dépendance. Un fournisseur en ligne
   s'en contente : il reçoit plus de passages et trie lui-même.
"""
from __future__ import annotations

import math
import re
import unicodedata
from typing import Sequence

from app import remote
from app.ollama import embed
from app.schemas.ask import Passage

_WORD = re.compile(r"[a-z0-9]+")

_STOP_WORDS = {
    "le", "la", "les", "un", "une", "des", "de", "du", "et", "ou", "en", "au", "aux",
    "a", "est", "sont", "que", "qui", "quoi", "quel", "quelle", "quels", "quelles",
    "comment", "pourquoi", "quand", "dont", "dans", "sur", "sous", "pour", "par",
    "avec", "sans", "entre", "vers", "selon", "ce", "cet", "cette", "ces", "se",
    "son", "sa", "ses", "leur", "leurs", "on", "il", "elle", "ils", "elles", "je",
    "tu", "nous", "vous", "me", "te", "moi", "lui", "eux", "ne", "pas", "plus",
    "mais", "donc", "car", "alors", "ainsi", "aussi", "tres", "bien", "tout",
    "tous", "toute", "toutes", "peut", "faut", "faire", "fait", "avoir", "cela",
    "ca", "cours", "expliquer", "explique", "donner", "donne", "calculer", "calcule",
}


def _normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in decomposed if unicodedata.category(c) != "Mn")


def tokens(text: str) -> set[str]:
    return {w for w in _WORD.findall(_normalize(text)) if len(w) > 1 and w not in _STOP_WORDS}


def lexical_score(question: str, text: str) -> float:
    """Part des mots de la question présents dans le passage, pondérée par la couverture."""
    asked = tokens(question)
    if not asked:
        return 0.0
    found = asked & tokens(text)
    # Un passage qui contient presque toute la question est préféré à un passage
    # qui répète un seul mot rare.
    return len(found) / math.sqrt(len(asked)) * (1 + len(found) / len(asked))


def _cosine(a: Sequence[float], b: Sequence[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return dot / norm if norm else 0.0


async def rerank(question: str, passages: Sequence[Passage], limit: int) -> list[Passage]:
    """Renvoie les `limit` passages les plus pertinents, du plus au moins pertinent."""
    if not passages:
        return []

    vectors = None if remote.current() else await embed([question, *(p.text for p in passages)])

    if vectors and len(vectors) == len(passages) + 1:
        question_vector = vectors[0]
        scores = [_cosine(question_vector, vector) for vector in vectors[1:]]
    else:
        scores = [lexical_score(question, p.text) for p in passages]

    order = sorted(range(len(passages)), key=lambda i: scores[i], reverse=True)
    return [passages[i] for i in order[:limit]]
