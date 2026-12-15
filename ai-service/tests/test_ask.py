"""Réponses de l'assistant : le modèle est remplacé par des réponses écrites à l'avance."""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import llm
from app.api.routes import ask as route
from app.generation.answer import NOT_FOUND_MESSAGE, cited
from app.generation.prompts import build_messages
from app.main import app
from app.rag.rerank import rerank
from app.schemas.ask import ChatTurn, Passage

client = TestClient(app)


def passage(page: int, name: str = "opto.pdf", text: str = "Texte.") -> Passage:
    return Passage(documentId=name, documentName=name, pageNumber=page, text=text)


@pytest.fixture
def model(monkeypatch):
    """`reply` : fragments diffusés (une exception y simule une panne) ; `rewritten` : question réécrite."""
    state = {"up": True, "reply": [], "rewritten": None, "sent": None, "ranked_with": None}

    async def is_up():
        return state["up"]

    async def stream_chat(messages, **_):
        state["sent"] = messages
        for fragment in state["reply"]:
            if isinstance(fragment, Exception):
                raise fragment
            yield fragment

    async def ask_json(messages, schema, temperature):
        return state["rewritten"] and {"question": state["rewritten"]}

    async def fake_rerank(question, passages, limit):
        state["ranked_with"] = question
        return list(passages)[:limit]

    monkeypatch.setattr(llm, "is_up", is_up)
    monkeypatch.setattr(llm, "stream_chat", stream_chat)
    monkeypatch.setattr(llm, "ask_json", ask_json)
    monkeypatch.setattr(route, "rerank", fake_rerank)
    return state


def ask(**body) -> list[tuple[str, dict]]:
    payload = {"question": "Qu'est-ce qu'une APD ?", "passages": [passage(n).model_dump() for n in (33, 34)], **body}
    response = client.post("/ask", json=payload)
    assert response.status_code == 200
    blocks = [b.split("\n") for b in response.text.strip().split("\n\n")]
    return [(event.removeprefix("event: "), json.loads(data.removeprefix("data: "))) for event, data in blocks]


def text_of(events) -> str:
    return "".join(data["text"] for event, data in events if event == "token")


def pages_of(events) -> list[int]:
    return [s["pageNumber"] for s in [data for event, data in events if event == "sources"][-1]["sources"]]


def test_only_cited_pages_stay_as_sources(model):
    model["reply"] = ["Une photodiode ", "à gain interne (opto.pdf, p. 34)."]
    events = ask()
    assert text_of(events) == "Une photodiode à gain interne (opto.pdf, p. 34)."
    assert pages_of(events) == [34]
    assert events[-1][0] == "done"


@pytest.mark.parametrize("reply", [["HORS_COURS"], ["HO", "RS", "_COURS", " La capitale est Canberra."], ["**HORS COURS**"]])
def test_off_topic_shows_neither_the_marker_nor_sources(model, reply):
    model["reply"] = reply
    events = ask()
    assert text_of(events) == NOT_FOUND_MESSAGE
    assert pages_of(events) == []


def test_a_page_is_listed_once(model):
    model["reply"] = ["Oui (p. 9)."]
    passages = [passage(9, text="Premier."), passage(4), passage(9, text="Second.")]
    events = ask(passages=[p.model_dump() for p in passages])
    last = [data for event, data in events if event == "sources"][-1]["sources"]
    assert [s["highlightedText"] for s in last] == ["Premier."]


def test_a_beginning_that_looks_like_the_marker_is_not_lost(model):
    model["reply"] = ["H", "O", "mojonction (p. 33)."]
    assert text_of(ask()) == "HOmojonction (p. 33)."
    model["reply"] = ["HO"]
    assert text_of(ask()) == "HO"


def test_failure_after_the_first_word_keeps_the_text(model):
    model["reply"] = ["Début", httpx.ReadTimeout("silence")]
    events = ask()
    assert text_of(events) == "Début"
    assert "error" in [event for event, _ in events]


def test_without_model_the_api_is_left_to_answer(model):
    model["reply"] = [httpx.ConnectError("panne")]
    assert text_of(ask()) == ""
    body = {"question": "APD ?", "stream": False}
    assert client.post("/ask", json=body).status_code == 503
    model["up"] = False
    assert client.post("/ask", json={"question": "APD ?"}).status_code == 503


def test_follow_up_is_searched_with_its_subject(model):
    history = [{"role": "user", "content": "Qu'est-ce qu'une photodiode PIN ?"}, {"role": "assistant", "content": "Une photodiode."}]
    model.update(reply=["Oui (p. 33)."], rewritten="Quels sont les avantages de la photodiode PIN ?")
    ask(question="Quels sont ses avantages ?", history=history)
    assert model["ranked_with"] == "Quels sont les avantages de la photodiode PIN ?"
    assert "Question : Quels sont ses avantages ?" in model["sent"][-1]["content"]

    # Réécriture impossible : la question d'origine sert telle quelle
    model["rewritten"] = None
    ask(question="Quels sont ses avantages ?", history=history)
    assert model["ranked_with"] == "Quels sont ses avantages ?"


def test_history_is_shortened_and_loses_its_citations():
    history = [ChatTurn(role="assistant", content="Le débit est fixe (4-UMTS (ayedi).pdf, p. 45). " + "x" * 2000)]
    turn = build_messages("Et le binning ?", [passage(18)], history)[1]["content"]
    assert turn.startswith("Le débit est fixe. x")
    assert len(turn) < 700


def test_acronyms_are_explained_or_declared_unknown():
    passages = [passage(5, text="FR < 0 => AC < PC")]
    acronyms = {"opto.pdf": {"FR": "fonds de roulement", "TN": "trésorerie nette"}, "autre.pdf": {"PC": "faux sens"}}
    content = build_messages("Et si FR est négatif ?", passages, (), acronyms)[-1]["content"]
    assert "Sigles définis par le cours : FR = fonds de roulement\n" in content
    assert "sans les développer : AC, PC\n" in content
    # Un sigle de la seule question n’est pas présenté comme employé par le cours
    assert "MIMO" not in build_messages("Et le MIMO ?", passages, (), acronyms)[-1]["content"].split("Question")[0]


def test_citation_forms():
    passages = [passage(n) for n in (3, 4, 5, 9)]

    def pages(text):
        return [p.pageNumber for p in cited(text, passages)]

    assert pages("Voir p. 3 et 5.") == [3, 5]
    assert pages("Voir pages 3-5.") == [3, 4, 5]
    assert pages("Voir (opto.pdf, p.9)") == [9]
    # Sans citation, mieux vaut montrer les passages utilisés que rien
    assert pages("Aucune page ici.") == [3, 4, 5, 9]


def test_same_page_in_two_courses_keeps_the_named_one():
    passages = [passage(7, "opto.pdf"), passage(7, "stat.pdf")]
    assert [p.documentName for p in cited("Le biais est nul (stat.pdf, p. 7).", passages)] == ["stat.pdf"]


@pytest.mark.anyio
async def test_rerank_without_embeddings_uses_shared_words(monkeypatch):
    async def no_vectors(texts):
        return None

    monkeypatch.setattr("app.rag.rerank.embed", no_vectors)
    passages = [passage(1, text="Le bruit thermique."), passage(2, text="La photodiode à avalanche a un gain interne.")]
    best = await rerank("Quel est le gain d'une photodiode à avalanche ?", passages, 1)
    assert [p.pageNumber for p in best] == [2]


@pytest.fixture
def anyio_backend():
    return "asyncio"
