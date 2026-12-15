"""Lecture des cours importés : extraction du texte et découpage en passages.

Le fichier arrive tel quel dans le corps de la requête. Rien n'est conservé ici :
l'API NestJS stocke le fichier et les passages.
"""
from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool

from app import llm
from app.generation.classify import classify
from app.rag.chunking import split_text
from app.rag.ingest import SUPPORTED_EXTENSIONS, UnreadableDocument, extract
from app.rag.ocr import OcrUnavailable, read_page, render
from app.schemas.documents import ClassifyRequest, ClassifyResponse, ExtractedPassage, ExtractResponse, OcrResponse

router = APIRouter()
logger = logging.getLogger("uvicorn.error")

# Même limite que l'import côté NestJS
MAX_BYTES = 25 * 1024 * 1024


def _process(data: bytes, extension: str) -> ExtractResponse:
    result = extract(data, extension)
    passages = [ExtractedPassage(page=page, text=chunk) for page, text in result.pages for chunk in split_text(text)]
    return ExtractResponse(pageCount=result.page_count, passages=passages, scannedPages=result.scanned_pages)


async def _body(request: Request) -> bytes:
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "Fichier trop volumineux.")
    return bytes(data)


@router.post("/extract")
async def extract_document(request: Request, extension: str) -> ExtractResponse:
    if extension not in SUPPORTED_EXTENSIONS:
        raise HTTPException(415, "Format non pris en charge.")

    data = await _body(request)
    try:
        # La lecture d'un gros PDF prend quelques secondes : hors de la boucle d'événements
        return await run_in_threadpool(_process, data, extension)
    except UnreadableDocument as error:
        logger.warning("Document illisible (%s) : %r", extension, error.__cause__ or error)
        raise HTTPException(422, str(error)) from error


@router.post("/classify")
async def classify_document(request: ClassifyRequest) -> ClassifyResponse:
    """Propose la matière d'un cours d'après son titre et le début de son texte."""
    if not await llm.is_up():
        raise HTTPException(503, "Ollama n'est pas démarré : le modèle d'IA est indisponible.")
    try:
        return ClassifyResponse(subject=await classify(request))
    except httpx.HTTPError as error:
        logger.warning("Classement impossible : %r", error)
        raise HTTPException(503, llm.explain(error)) from error


@router.post("/ocr")
async def ocr_page(request: Request, page: int = Query(ge=1)) -> OcrResponse:
    """Lit une page scannée d'un PDF (corps brut). Une seule page par appel, pour suivre l'avancement."""
    data = await _body(request)
    try:
        text = await read_page(await run_in_threadpool(render, data, page))
    except UnreadableDocument as error:
        raise HTTPException(422, str(error)) from error
    except OcrUnavailable as error:
        raise HTTPException(503, str(error)) from error
    except httpx.HTTPError as error:
        logger.warning("Page scannée %d non lue : %r", page, error)
        raise HTTPException(504, "La lecture de cette page a échoué.") from error
    return OcrResponse(passages=[ExtractedPassage(page=page, text=chunk) for chunk in split_text(text)])
