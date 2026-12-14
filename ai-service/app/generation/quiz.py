"""Génération de QCM, porté d'ASK (src/study.py) avec une vérification en plus.

Chaque question est relue « à l'aveugle » : le modèle y répond sans connaître la réponse
prévue. La question est écartée s'il en trouve une autre, plusieurs ou aucune.
"""
from __future__ import annotations

import random
import re
from typing import Sequence

from app import ollama
from app.generation.common import RULES, format_passages, formulas_are_quoted, in_batches, is_readable, source_of, tidy
from app.schemas.ask import Passage
from app.schemas.study import GenerateRequest, QuizItem

LETTERS = "ABCD"
MAX_OPTION = 180
# Options qui perdent leur sens une fois mélangées, ou explications qui citent une lettre
_POSITIONAL = re.compile(
    r"\b(toutes? (les|ces) (réponses|options|propositions)|aucune (des|de ces) (réponses|options|propositions)|"
    r"(réponse|option|proposition)s? [A-D]\b|[A-D] et [A-D]\b)",
    re.IGNORECASE,
)


def _quiz_schema(sources: int) -> dict:
    return {
        "type": "object",
        "required": ["questions"],
        "properties": {
            "questions": {
                "type": "array",
                "items": {
                    "type": "object",
                    "required": ["source", "topic", "question", "correct", "wrong", "explanation"],
                    "properties": {
                        "source": {"type": "integer", "enum": list(range(1, sources + 1))},
                        "topic": {"type": "string"},
                        "question": {"type": "string"},
                        "correct": {"type": "string"},
                        "wrong": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 3},
                        "explanation": {"type": "string"},
                    },
                },
            }
        },
    }


_CHECK_SCHEMA = {
    "type": "object",
    "required": ["answers"],
    "properties": {
        "answers": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["number", "correct"],
                "properties": {
                    "number": {"type": "integer"},
                    "correct": {"type": "array", "items": {"type": "string", "enum": list(LETTERS)}},
                },
            },
        }
    },
}


def to_question(item: dict, passages: Sequence[Passage]) -> QuizItem | None:
    """Question vérifiée sur la forme et mélangée, ou None si elle est inutilisable."""
    source = source_of(item, passages)
    question, correct, explanation = (tidy(item.get(k)) for k in ("question", "correct", "explanation"))
    options = [correct, *(tidy(w) for w in item.get("wrong") or [])]
    if not source or len(question) < 10 or not explanation or len(options) != 4:
        return None
    if not all(0 < len(o) <= MAX_OPTION for o in options) or len({o.lower().rstrip(".") for o in options}) != 4:
        return None
    if not is_readable(question, explanation, *options):
        return None
    if not formulas_are_quoted(correct, source.text) or not formulas_are_quoted(explanation, source.text):
        return None
    if any(_POSITIONAL.search(t) for t in (*options, explanation)):
        return None

    random.shuffle(options)
    return QuizItem(
        topic=tidy(item.get("topic"))[:60] or "Général",
        question=question,
        options=options,
        correctAnswerIndex=options.index(correct),
        explanation=explanation,
        documentId=source.documentId,
        documentName=source.documentName,
        pageNumber=source.pageNumber,
    )


async def _keep_confirmed(questions: list[QuizItem], passages: Sequence[Passage]) -> list[QuizItem]:
    """Fait répondre le modèle sans lui donner la réponse prévue, et garde les questions où il tombe d'accord."""
    if not questions:
        return []
    listing = "\n\n".join(
        f"Question {n}. {q.question}\n" + "\n".join(f"{letter}) {o}" for letter, o in zip(LETTERS, q.options))
        for n, q in enumerate(questions, start=1)
    )
    reply = await ollama.ask_json(
        [
            {
                "role": "system",
                "content": "Tu corriges un QCM à partir d'extraits de cours. Pour chaque question : « correct » liste "
                "les lettres de TOUTES les options qui répondent juste d'après les extraits (liste vide si aucune, ou si "
                "les extraits ne permettent pas de trancher).",
            },
            {"role": "user", "content": f"Extraits :\n{format_passages(passages)}\n\n{listing}"},
        ],
        _CHECK_SCHEMA,
        temperature=0,
    )
    answers = {a.get("number"): a.get("correct") for a in (reply or {}).get("answers", [])}
    return [q for n, q in enumerate(questions, start=1) if answers.get(n) == [LETTERS[q.correctAnswerIndex]]]


async def generate_quiz(request: GenerateRequest) -> list[QuizItem]:
    async def make(passages: Sequence[Passage], count: int, asked: list[str]) -> list[QuizItem]:
        system = (
            f"Tu rédiges des QCM d'examen pour des étudiants ingénieurs. Écris {count} questions qui testent la "
            "compréhension : définitions, raisonnement, formules, applications, pas des détails anecdotiques. "
            "Pour chacune : « correct » est la seule bonne réponse, « wrong » contient trois réponses fausses mais "
            "plausibles, qui répondent à la même question, sur la même notion, avec une longueur et un style proches de "
            "la bonne (ne recopie jamais une phrase d'un autre extrait). Chaque réponse est courte (15 mots au plus) et ne "
            "répète pas l'énoncé ; « explanation » dit en une ou deux phrases "
            "pourquoi la réponse est juste ; « topic » nomme la notion en 1 à 4 mots ; « source » est le numéro de "
            "l'extrait utilisé. Varie les extraits. " + RULES
        )
        user = f"Extraits de cours :\n{format_passages(passages)}"
        if request.topic:
            user += f"\n\nLes questions doivent porter sur : {request.topic}"
        if request.knownTopics:
            user += "\n\nNotions déjà suivies, à réutiliser pour « topic » si l'une convient : " + " ; ".join(request.knownTopics)
        if asked:
            user += "\n\nQuestions déjà posées, à ne pas répéter :\n- " + "\n- ".join(asked[-10:])
        reply = await ollama.ask_json(
            [{"role": "system", "content": system}, {"role": "user", "content": user}], _quiz_schema(len(passages)), temperature=0.4
        )
        drafts = (to_question(item, passages) for item in (reply or {}).get("questions", []))
        return await _keep_confirmed([q for q in drafts if q], passages)

    return await in_batches(request.passages, request.count, request.avoid, make, lambda q: q.question)
