"""Génération de flashcards, porté d'ASK (src/study.py) avec une vérification du verso."""
from __future__ import annotations

from typing import Sequence

from app import ollama
from app.generation.common import RULES, format_passages, formulas_are_quoted, in_batches, is_readable, source_of, tidy
from app.schemas.ask import Passage
from app.schemas.study import FlashcardItem, GenerateRequest

# Limites du formulaire de création de carte (API NestJS)
MAX_FRONT = 300
MAX_BACK = 1000


def _cards_schema(sources: int) -> dict:
    return {
        "type": "object",
        "required": ["cards"],
        "properties": {
            "cards": {
                "type": "array",
                "items": {
                    "type": "object",
                    "required": ["source", "front", "back"],
                    "properties": {
                        "source": {"type": "integer", "enum": list(range(1, sources + 1))},
                        "front": {"type": "string"},
                        "back": {"type": "string"},
                    },
                },
            }
        },
    }


_CHECK_SCHEMA = {
    "type": "object",
    "required": ["cards"],
    "properties": {
        "cards": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["number", "correct"],
                "properties": {"number": {"type": "integer"}, "correct": {"type": "boolean"}},
            },
        }
    },
}


def to_card(item: dict, passages: Sequence[Passage]) -> FlashcardItem | None:
    source = source_of(item, passages)
    front, back = tidy(item.get("front")), tidy(item.get("back"))
    if not source or not 2 <= len(front) <= MAX_FRONT or not 2 <= len(back) <= MAX_BACK:
        return None
    if not is_readable(front, back) or not formulas_are_quoted(back, source.text):
        return None
    return FlashcardItem(
        front=front, back=back, documentId=source.documentId, documentName=source.documentName, pageNumber=source.pageNumber
    )


async def _keep_supported(cards: list[FlashcardItem], passages: Sequence[Passage]) -> list[FlashcardItem]:
    if not cards:
        return []
    listing = "\n\n".join(f"Carte {n}\nQuestion : {c.front}\nRéponse : {c.back}" for n, c in enumerate(cards, start=1))
    reply = await ollama.ask_json(
        [
            {
                "role": "system",
                "content": "Tu relis des flashcards à partir d'extraits de cours. Pour chaque carte, « correct » vaut "
                "true seulement si la réponse est exacte, répond précisément à toute la question et est entièrement "
                "confirmée par les extraits. Une réponse vague ou incomplète vaut false.",
            },
            {"role": "user", "content": f"Extraits :\n{format_passages(passages)}\n\n{listing}"},
        ],
        _CHECK_SCHEMA,
        temperature=0,
    )
    supported = {c.get("number") for c in (reply or {}).get("cards", []) if c.get("correct") is True}
    return [c for n, c in enumerate(cards, start=1) if n in supported]


async def generate_flashcards(request: GenerateRequest) -> list[FlashcardItem]:
    async def make(passages: Sequence[Passage], count: int, asked: list[str]) -> list[FlashcardItem]:
        system = (
            f"Tu rédiges des flashcards de révision pour des étudiants ingénieurs. Écris {count} cartes sur les "
            "définitions, formules, propriétés et méthodes importantes. « front » : une question courte et précise. "
            "« back » : une réponse exacte de 1 à 3 phrases. « source » : le numéro de l'extrait utilisé. "
            "Varie les extraits. " + RULES
        )
        user = f"Extraits de cours :\n{format_passages(passages)}"
        if request.topic:
            user += f"\n\nLes cartes doivent porter sur : {request.topic}"
        if asked:
            user += "\n\nCartes déjà créées, à ne pas répéter :\n- " + "\n- ".join(asked[-10:])
        reply = await ollama.ask_json(
            [{"role": "system", "content": system}, {"role": "user", "content": user}], _cards_schema(len(passages)), temperature=0.4
        )
        drafts = (to_card(item, passages) for item in (reply or {}).get("cards", []))
        return await _keep_supported([c for c in drafts if c], passages)

    return await in_batches(request.passages, request.count, request.avoid, make, lambda c: c.front)
