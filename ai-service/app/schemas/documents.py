"""Résultat de la lecture d'un cours, renvoyé à l'API NestJS."""
from __future__ import annotations

from pydantic import BaseModel, Field


class ExtractedPassage(BaseModel):
    page: int
    text: str


class ExtractResponse(BaseModel):
    pageCount: int
    passages: list[ExtractedPassage]
    # Pages scannées, à lire ensuite une par une avec /documents/ocr
    scannedPages: list[int]


class OcrResponse(BaseModel):
    # Vide si la page ne contient aucun texte
    passages: list[ExtractedPassage]


class KnownSubject(BaseModel):
    name: str
    # Titres de quelques cours de la matière : ils la décrivent mieux que son nom
    examples: list[str] = Field(default_factory=list, max_length=5)


class ClassifyRequest(BaseModel):
    title: str = Field(max_length=300)
    text: str = Field(default="", max_length=20_000)
    subjects: list[KnownSubject] = Field(default_factory=list, max_length=100)


class ClassifyResponse(BaseModel):
    # Vide si le document ne permet pas de savoir
    subject: str
