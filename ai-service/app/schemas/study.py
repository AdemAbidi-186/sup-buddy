"""Schémas de génération d'exercices, échangés avec l'API NestJS."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.ask import Passage


class GenerateRequest(BaseModel):
    kind: Literal["quiz", "flashcards"]
    count: int = Field(ge=1, le=12)
    passages: list[Passage] = Field(min_length=1, max_length=60)
    # Notion demandée par l'étudiant
    topic: str = Field(default="", max_length=120)
    # Notions déjà suivies dans la matière, à réutiliser plutôt que d'en créer de proches
    knownTopics: list[str] = Field(default_factory=list, max_length=40)
    # Questions déjà posées, à ne pas répéter
    avoid: list[str] = Field(default_factory=list, max_length=200)


class QuizItem(BaseModel):
    topic: str
    question: str
    options: list[str]
    correctAnswerIndex: int
    explanation: str
    documentId: str
    documentName: str
    pageNumber: int


class FlashcardItem(BaseModel):
    front: str
    back: str
    documentId: str
    documentName: str
    pageNumber: int


class GenerateResponse(BaseModel):
    questions: list[QuizItem] = Field(default_factory=list)
    cards: list[FlashcardItem] = Field(default_factory=list)
