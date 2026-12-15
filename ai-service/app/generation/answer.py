"""Autour de la réponse du modèle : question de suivi, refus hors cours, pages citées."""
from __future__ import annotations

import re
from typing import AsyncIterator, Sequence

import httpx

from app import llm
from app.generation.prompts import NOT_FOUND, REPEATED_LEAD, build_rewrite
from app.schemas.ask import ChatTurn, Passage

NOT_FOUND_MESSAGE = (
    "Je réponds uniquement à partir de vos cours, et je n'y ai rien trouvé à ce sujet. "
    "Essayez avec les termes du cours, ou vérifiez que « Tous les cours » est sélectionné."
)

_REWRITE_SCHEMA = {
    "type": "object",
    "properties": {"question": {"type": "string", "maxLength": 400}},
    "required": ["question"],
}

# « p. 12 », « p. 12 et 13 », « pages 4, 5 », « pp. 12-14 »
_PAGES = re.compile(r"\bp(?:p|ages?)?\.?\s*(\d+(?:\s*(?:,|et|à|-|–)\s*(?:p\.\s*)?\d+)*)", re.IGNORECASE)


async def standalone_question(question: str, history: Sequence[ChatTurn]) -> str:
    """« Quels sont ses avantages ? » → « Quels sont les avantages de la photodiode PIN ? »

    Sert seulement à choisir les passages ; en cas d'échec, la question d'origine convient.
    """
    if not history:
        return question
    try:
        reply = await llm.ask_json(build_rewrite(question, history), _REWRITE_SCHEMA, 0)
    except httpx.HTTPError:
        return question
    return ((reply or {}).get("question") or "").strip() or question


async def drafted(tokens: AsyncIterator[str]) -> AsyncIterator[str | None]:
    """Laisse passer la réponse, ou renvoie None si le modèle annonce que les cours n'en parlent pas.

    Le début est retenu tant qu'il peut encore s'agir de cette annonce.
    """
    head = ""
    waiting = True
    async for token in tokens:
        if not waiting:
            yield token
            continue
        head += token
        start = head.lstrip(" \n*`#«\"").replace(" ", "_").replace("-", "_")
        if start.startswith(NOT_FOUND):
            yield None
            return
        if not NOT_FOUND.startswith(start):
            waiting = False
            yield head
    if waiting and head.strip():
        yield head


_LEAD_TEXT = "Vos cours ne traitent pas cette question"


async def without_lead(tokens: AsyncIterator[str]) -> AsyncIterator[str]:
    """Retire l'annonce « hors cours » si le modèle la réécrit : le service l'a déjà affichée.

    Seules les premières lignes sont retenues, le temps de savoir s'il s'agit de l'annonce.
    """
    head = ""
    async for token in tokens:
        if head is None:
            yield token
            continue
        head += token
        # Le texte qui suit les annonces a commencé, et n'en est pas une autre
        rest = REPEATED_LEAD.sub("", head.lstrip()).lstrip(" \t\n*")
        if (rest and not _LEAD_TEXT.startswith(rest) and not rest.startswith(_LEAD_TEXT)) or len(head) > 600:
            yield REPEATED_LEAD.sub("", head.lstrip())
            head = None
    if head:
        yield REPEATED_LEAD.sub("", head.lstrip())


def cited(text: str, passages: Sequence[Passage]) -> list[Passage]:
    """Passages dont la page est citée dans la réponse ; tous si le modèle a oublié de citer."""
    pages: set[int] = set()
    for group in _PAGES.findall(text):
        numbers = [int(n) for n in re.findall(r"\d+", group)]
        pages.update(numbers)
        if len(numbers) == 2 and re.search(r"[-–à]", group):
            pages.update(range(numbers[0], min(numbers[1], numbers[0] + 20) + 1))

    found = [p for p in passages if p.pageNumber in pages]
    # Même numéro de page dans deux cours : on garde celui que la réponse nomme
    named = [p for p in found if p.documentName in text]
    return [p for p in found if p in named or not any(n.pageNumber == p.pageNumber for n in named)] or list(passages)
