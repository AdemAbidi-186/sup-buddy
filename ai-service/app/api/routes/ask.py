"""Questions-réponses sourcées (streaming SSE).

Le service ne relit pas les documents : l'API NestJS lui envoie les passages
retrouvés par sa recherche. Il ne fait que reclasser, rédiger et citer — ce qui
garde une seule source de vérité pour la bibliothèque de cours.
"""
from __future__ import annotations

import json
import re
import time
from typing import AsyncIterator

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app import config, llm, remote, web
from app.generation.answer import NOT_FOUND_MESSAGE, cited, drafted, standalone_question, without_lead
from app.generation.prompts import OUTSIDE_LEAD, build_messages, build_outside
from app.rag.rerank import rerank
from app.schemas.ask import AskOptions, AskRequest, AskResponse, ChatTurn, Passage, Source

router = APIRouter()

NO_ANSWER = "Le modèle de rédaction n'a pas répondu."
NO_VISION = (
    "Le modèle choisi ne lit pas les images. Décrivez la figure par écrit, "
    "ou demandez à l'administration de choisir un modèle qui lit les images (Administration, Système)."
)
NOTHING_ON_WEB = (
    "Vos cours ne traitent pas cette question, et Wikipédia n'a rien donné "
    "(aucun article proche, ou cet ordinateur n'a pas accès à internet)."
)
# « (Wikipédia, Canberra) », « (Wikipédia : Canberra) »
_ARTICLE = re.compile(r"Wikip[ée]dia\s*[,:]\s*([^)\n]+)\)")
# « /web question » : cherche directement sur Wikipédia, sans passer par les cours (comme « /web » dans ASK)
_WEB_PREFIX = "/web"

_SSE_HEADERS = {
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def sse(event: str, data: dict) -> str:
    """Un événement SSE, au format attendu par l'API NestJS."""
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def to_source(passage: Passage) -> Source:
    return Source(
        documentId=passage.documentId,
        documentName=passage.documentName,
        pageNumber=passage.pageNumber,
        highlightedText=passage.text,
    )


def _forced_web(question: str) -> str | None:
    """La question sans « /web », ou None si elle ne commence pas ainsi."""
    head, _, rest = question.strip().partition(" ")
    return rest.strip() if head.lower() == _WEB_PREFIX and rest.strip() else None


async def _outside(
    question: str, history: list[ChatTurn], options: AskOptions, images: list[str], state: dict
) -> AsyncIterator[tuple[str, dict]]:
    """Hors des cours : articles de Wikipédia s'il y en a, sinon culture générale ; le refus si rien n'est permis.

    Avec une image, la question seule (« que montre cette figure ? ») ne dit rien à chercher : pas de recherche,
    comme dans ASK.
    """
    results = []
    if options.webSearch and not images:
        yield "status", {"phase": "searching", "label": "Recherche sur Wikipédia…", "mode": "live"}
        results = await web.search(question)
        if not results and not options.generalKnowledge:
            yield "token", {"text": NOTHING_ON_WEB}
            return
    elif not options.generalKnowledge and not (options.webSearch and images):
        yield "token", {"text": NOT_FOUND_MESSAGE}
        return

    state["kind"] = "general"
    yield "status", {"phase": "writing", "label": _writing(options), "mode": "live"}
    yield "token", {"text": OUTSIDE_LEAD}
    text = ""
    reply = llm.stream_chat(build_outside(question, history, results, options.python, images), think=options.thinking)
    async for fragment in without_lead(reply):
        text += fragment
        yield "token", {"text": fragment}
    # Seuls les articles que la réponse cite sont proposés ; aucun : c'est de la culture générale
    if used := cited_articles(text, results):
        state["kind"] = "web"
        state["web"] = [{"title": r.title, "url": r.url} for r in used]


def cited_articles(text: str, results: list) -> list:
    """Articles nommés dans la réponse, sous la forme « (Wikipédia, Titre) » ou par leur titre complet."""
    named = {re.sub(r"\s+", " ", n).strip().lower() for n in _ARTICLE.findall(text)}
    short = lambda title: re.sub(r"\s*\(.*\)$", "", title).lower()
    return [r for r in results if r.title in text or r.title.lower() in named or short(r.title) in named]


def _writing(options: AskOptions) -> str:
    return "Réflexion, puis rédaction…" if options.thinking else "Rédaction de la réponse…"


async def _events(payload: AskRequest) -> AsyncIterator[tuple[str, dict]]:
    """Étapes de la réponse. Sans aucun mot produit, l'API NestJS répond avec sa recherche locale."""
    started = time.monotonic()
    options, images = payload.options, payload.images
    state: dict = {"kind": "course", "web": []}

    def done() -> tuple[str, dict]:
        return "done", {"mode": "live", "usedMs": int((time.monotonic() - started) * 1000), **state}

    def sources(passages: list[Passage]) -> tuple[str, dict]:
        # Une page découpée en plusieurs passages n'est listée qu'une fois, avec le mieux classé
        pages = {(p.documentId, p.pageNumber): p for p in reversed(passages)}
        unique = [p for p in passages if pages[p.documentId, p.pageNumber] is p]
        return "sources", {"sources": [to_source(p).model_dump() for p in unique], "mode": "live"}

    if images and not await llm.reads_images():
        state["kind"] = "chat"
        yield "token", {"text": NO_VISION}
        yield done()
        return

    text = ""
    # « /web » ne compte que si l'administration permet la recherche sur le web
    web_question = _forced_web(payload.question) if options.webSearch else None
    try:
        if web_question:
            async for event, data in _outside(web_question, payload.history, options, images, state):
                text += data.get("text", "") if event == "token" else ""
                yield event, data
            yield done()
            return

        yield "status", {"phase": "reranking", "label": "Classement des passages…", "mode": "live"}
        question = await standalone_question(payload.question, payload.history) if options.rewriteFollowUps else payload.question
        ranked = await rerank(question, payload.passages, config.API_MAX_PASSAGES if remote.current() else config.MAX_PASSAGES)
        messages = build_messages(payload.question, ranked, payload.history, payload.acronyms, options.python, images)
        yield "status", {"phase": "writing", "label": _writing(options), "mode": "live"}

        async for fragment in drafted(llm.stream_chat(messages, think=options.thinking)):
            if fragment is None:
                yield sources([])
                async for event, data in _outside(question, payload.history, options, images, state):
                    text += data.get("text", "") if event == "token" else ""
                    yield event, data
                break
            if not text:
                yield sources(ranked)
            text += fragment
            yield "token", {"text": fragment}
        else:
            # Ne restent que les pages réellement citées
            if text:
                yield sources(cited(text, ranked))
    except (httpx.HTTPError, ValueError) as error:
        if text:
            yield "error", {"message": "La génération s'est interrompue ; la réponse est partielle."}
        else:
            # L'API prend le relais, et affiche cette raison à l'étudiant
            yield "error", {"message": llm.explain(error) if isinstance(error, httpx.HTTPError) else NO_ANSWER}

    yield done()


@router.post("")
async def ask(payload: AskRequest):
    if not await llm.is_up():
        raise HTTPException(503, "Ollama n'est pas démarré : le modèle de rédaction est indisponible.")

    if payload.stream:
        return StreamingResponse(
            (sse(event, data) async for event, data in _events(payload)),
            media_type="text/event-stream; charset=utf-8",
            headers=_SSE_HEADERS,
        )

    text, sources, reason, final = "", [], NO_ANSWER, {}
    async for event, data in _events(payload):
        if event == "token":
            text += data["text"]
        elif event == "sources":
            sources = data["sources"]
        elif event == "error":
            reason = data["message"]
        elif event == "done":
            final = data
    if not text.strip():
        raise HTTPException(503, reason)
    return AskResponse(content=text.strip(), sources=sources, mode="live", kind=final.get("kind", "course"), web=final.get("web", []))
