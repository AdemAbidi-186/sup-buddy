"""Prompts système et gabarits de rédaction."""
from __future__ import annotations

from typing import Sequence

from app.schemas.ask import ChatTurn, Passage

SYSTEM_PROMPT = (
    "Tu es Sup'Buddy, un assistant de révision pour des étudiants. "
    "Réponds en français, de façon claire et pédagogique. "
    "Appuie chaque affirmation sur les extraits fournis et cite-les sous la forme "
    "« (Nom du document, p. X) ». "
    "Si les extraits ne permettent pas de répondre, dis-le explicitement au lieu d'inventer. "
    "N'utilise aucune connaissance extérieure aux extraits. "
    "Écris les formules en LaTeX, entre $...$ dans une phrase ou entre $$...$$ seules sur leur ligne."
)


def build_messages(question: str, passages: Sequence[Passage], history: Sequence[ChatTurn] = ()) -> list[dict]:
    """Messages au format attendu par /api/chat d'Ollama."""
    extracts = "\n\n".join(
        f"[{index}] {passage.documentName}, p. {passage.pageNumber}\n{passage.text}"
        for index, passage in enumerate(passages, start=1)
    )

    messages: list[dict] = [{"role": "system", "content": SYSTEM_PROMPT}]

    # Les tours précédents gardent le fil d'une conversation (questions de suivi)
    for turn in list(history)[-6:]:
        messages.append({"role": turn.role, "content": turn.content})

    messages.append(
        {
            "role": "user",
            "content": f"Extraits de cours :\n{extracts or '(aucun extrait)'}\n\nQuestion : {question}",
        }
    )
    return messages
