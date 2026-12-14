"""Schémas échangés avec l'API NestJS.

Les noms de champs sont identiques côté TypeScript
(`backend/src/rag-client/rag-events.ts`) pour éviter toute traduction.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class Passage(BaseModel):
    documentId: str
    documentName: str
    pageNumber: int
    text: str


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    scope: str = "all"
    passages: list[Passage] = Field(default_factory=list)
    # Par cours (documentId) : sigle → signification, relevées par l'API dans tout le cours
    acronyms: dict[str, dict[str, str]] = Field(default_factory=dict)
    history: list[ChatTurn] = Field(default_factory=list)
    # true : flux SSE ; false : réponse JSON d'un seul bloc
    stream: bool = True


class Source(BaseModel):
    documentId: str
    documentName: str
    pageNumber: int
    highlightedText: str


class AskResponse(BaseModel):
    content: str
    sources: list[Source]
    mode: Literal["live", "mock"]
