"""Hors des cours, comme dans ASK : culture générale ou web, annoncés comme tels ; et les réglages par question."""
import json

import pytest
from fastapi.testclient import TestClient

from app import llm, web
from app.api.routes import ask as route
from app.generation.answer import NOT_FOUND_MESSAGE
from app.generation.prompts import OUTSIDE_LEAD, PYTHON_RULES, WEB_RULE
from app.main import app

client = TestClient(app)
PASSAGES = [{"documentId": "d", "documentName": "opto.pdf", "pageNumber": 3, "text": "La photodiode PIN."}]


@pytest.fixture
def model(monkeypatch):
    """`replies` : une réponse par appel au modèle ; `calls` : messages et options reçus."""
    state = {"replies": [], "calls": [], "results": [], "searched": [], "vision": True}

    async def stream_chat(messages, **options):
        state["calls"].append((messages, options))
        for fragment in state["replies"].pop(0):
            yield fragment

    async def is_up():
        return True

    async def reads_images():
        return state["vision"]

    async def search(query):
        state["searched"].append(query)
        return state["results"]

    async def same(question, passages, limit):
        return list(passages)[:limit]

    monkeypatch.setattr(llm, "stream_chat", stream_chat)
    monkeypatch.setattr(llm, "is_up", is_up)
    monkeypatch.setattr(llm, "reads_images", reads_images)
    monkeypatch.setattr(web, "search", search)
    monkeypatch.setattr(route, "rerank", same)
    return state


def ask(question="Quelle est la capitale de l'Australie ?", **body):
    response = client.post("/ask", json={"question": question, "passages": PASSAGES, **body})
    assert response.status_code == 200
    blocks = [b.split("\n") for b in response.text.strip().split("\n\n")]
    events = [(e.removeprefix("event: "), json.loads(d.removeprefix("data: "))) for e, d in blocks]
    text = "".join(d["text"] for e, d in events if e == "token")
    return text, events[-1][1], events


def test_courses_only_by_default(model):
    model["replies"] = [["HORS_COURS"]]
    text, done, _ = ask()
    assert text == NOT_FOUND_MESSAGE and done["kind"] == "course"


def test_general_knowledge_is_announced(model):
    model["replies"] = [["HORS_COURS"], ["Canberra."]]
    text, done, events = ask(options={"generalKnowledge": True})
    assert text == OUTSIDE_LEAD + "Canberra."
    assert done["kind"] == "general"
    # Aucune page de cours n'accompagne une réponse hors cours
    assert [d["sources"] for e, d in events if e == "sources"] == [[]]
    assert "Résultats web" not in model["calls"][1][0][-1]["content"]


def test_web_results_are_cited_and_listed(model):
    model["replies"] = [["HORS_COURS"], ["Canberra (Wikipédia, Canberra)."]]
    model["results"] = [
        web.WebResult("Canberra", "https://fr.wikipedia.org/wiki/Canberra", "Capitale de l'Australie."),
        web.WebResult("Adélaïde (Australie)", "https://fr.wikipedia.org/wiki/Adélaïde_(Australie)", "Une ville."),
    ]
    text, done, _ = ask(options={"webSearch": True, "generalKnowledge": True})
    assert text.startswith(OUTSIDE_LEAD)
    # L'article non cité n'est pas proposé
    assert done["kind"] == "web" and done["web"] == [{"title": "Canberra", "url": "https://fr.wikipedia.org/wiki/Canberra"}]
    assert "Capitale de l'Australie." in model["calls"][1][0][-1]["content"]


def test_without_web_results_general_knowledge_answers(model):
    model["replies"] = [["HORS_COURS"], ["Canberra."]]
    text, done, _ = ask(options={"webSearch": True, "generalKnowledge": True})
    assert text.startswith(OUTSIDE_LEAD) and done["kind"] == "general"


def test_articles_the_answer_does_not_use_are_not_listed(model):
    model["replies"] = [["HORS_COURS"], ["Les articles ne traitent pas ce sujet. Canberra."]]
    model["results"] = [web.WebResult("Figure de la Terre", "https://fr.wikipedia.org/wiki/Figure_de_la_Terre", "Géodésie.")]
    _, done, _ = ask(options={"webSearch": True, "generalKnowledge": True})
    assert done["kind"] == "general" and done["web"] == []


def test_an_image_question_is_not_searched(model):
    model["replies"] = [["HORS_COURS"], ["Une loi de Laplace."]]
    text, done, _ = ask("Que montre cette figure ?", images=["aGVsbG8="], options={"webSearch": True})
    assert model["searched"] == [] and done["kind"] == "general"
    assert model["calls"][1][0][-1]["images"] == ["aGVsbG8="]


def test_web_only_says_when_nothing_was_found(model):
    model["replies"] = [["HORS_COURS"]]
    text, done, _ = ask(options={"webSearch": True})
    assert "Wikipédia n'a rien donné" in text and done["kind"] == "course"


def test_web_prefix_skips_the_courses_only_when_allowed(model):
    model["replies"] = [["Réponse (Wikipédia, Cuivre)."]]
    model["results"] = [web.WebResult("Cuivre", "https://fr.wikipedia.org/wiki/Cuivre", "Extrait.")]
    text, done, _ = ask("/web prix du cuivre", options={"webSearch": True})
    assert model["searched"] == ["prix du cuivre"] and done["kind"] == "web"
    assert len(model["calls"]) == 1

    model["replies"] = [["HORS_COURS"]]
    ask("/web prix du cuivre")
    assert model["searched"] == ["prix du cuivre"]


def test_course_answers_are_unchanged(model):
    model["replies"] = [["La photodiode PIN (opto.pdf, p. 3)."]]
    text, done, _ = ask("Qu'est-ce qu'une photodiode PIN ?", options={"generalKnowledge": True, "webSearch": True})
    assert text == "La photodiode PIN (opto.pdf, p. 3)." and done["kind"] == "course"
    assert model["searched"] == []


def test_thinking_and_python_follow_the_options(model):
    model["replies"] = [["Réponse (opto.pdf, p. 3)."]]
    ask("Calcule le gain", options={"thinking": True, "python": True})
    messages, options = model["calls"][0]
    assert options["think"] is True
    assert PYTHON_RULES in messages[0]["content"]

    model["replies"] = [["Réponse (opto.pdf, p. 3)."]]
    ask("Calcule le gain")
    messages, options = model["calls"][1]
    assert options["think"] is False and PYTHON_RULES not in messages[0]["content"]


def test_an_image_goes_with_the_question(model):
    model["replies"] = [["La figure montre une densité de Laplace."]]
    ask("Que montre cette figure ?", images=["aGVsbG8="])
    assert model["calls"][0][0][-1]["images"] == ["aGVsbG8="]


def test_a_model_without_vision_says_so(model):
    model["vision"] = False
    text, done, _ = ask("Que montre cette figure ?", images=["aGVsbG8="])
    assert text == route.NO_VISION and done["kind"] == "chat" and model["calls"] == []


def test_wikipedia_articles_keep_the_search_order():
    hits = [{"title": "Canberra"}, {"title": "Capitale"}, {"title": "Page vide"}]
    pages = {
        "2": {"title": "Capitale", "extract": "Une capitale est une ville\noù siègent les pouvoirs."},
        "1": {"title": "Canberra", "extract": "Canberra est la capitale de l'Australie."},
        "3": {"title": "Page vide", "extract": ""},
    }
    assert web.combine(hits, pages, "https://fr.wikipedia.org") == [
        web.WebResult("Canberra", "https://fr.wikipedia.org/wiki/Canberra", "Canberra est la capitale de l'Australie."),
        web.WebResult("Capitale", "https://fr.wikipedia.org/wiki/Capitale", "Une capitale est une ville où siègent les pouvoirs."),
    ]


@pytest.mark.parametrize("reply", [
    [OUTSIDE_LEAD, "Canberra."],
    ["*Vos cours ne traitent pas ", "cette question : voici une réponse hors cours.*\n\n", OUTSIDE_LEAD, "Canberra."],
    ["Vos cours ne traitent pas cette question.\n", "Canberra."],
])
def test_the_announcement_is_never_repeated(model, reply):
    model["replies"] = [["HORS_COURS"], reply]
    text, _, _ = ask(options={"generalKnowledge": True})
    assert text == OUTSIDE_LEAD + "Canberra."


def test_the_announcement_is_not_shown_to_the_model_again(model):
    model["replies"] = [["HORS_COURS"], ["Paris."]]
    history = [
        {"role": "user", "content": "Capitale de l'Australie ?"},
        {"role": "assistant", "content": OUTSIDE_LEAD + "Canberra."},
    ]
    ask("Et celle de la France ?", history=history, options={"generalKnowledge": True, "rewriteFollowUps": False})
    sent = model["calls"][1][0]
    assert sent[2] == {"role": "assistant", "content": "Canberra."}


def test_unrelated_articles_are_to_be_ignored():
    assert "sans rapport : ignore-les" in WEB_RULE


def test_articles_without_the_subject_are_dropped():
    disney = web.WebResult("2017 chez Disney", "https://fr.wikipedia.org/wiki/2017_chez_Disney", "Événements de la Walt Disney Company.")
    transistor = web.WebResult("Transistor à contact ponctuel", "https://fr.wikipedia.org/wiki/x", "Inventé aux Laboratoires Bell.")
    assert web.relevant("search the web and tell me the latest news on NVIDIA", [disney]) == []
    assert web.relevant("Qui a inventé le transistor ?", [disney, transistor]) == [transistor]
    # Accents et majuscules n'empêchent pas la correspondance
    assert web.relevant("Qu'est-ce que la DISPERSION chromatique ?", [web.WebResult("Dispersion chromatique", "u", "…")])


def test_plot_blocks_are_explained_in_both_prompts(model):
    model["replies"] = [["HORS_COURS"], ["Voici."]]
    ask(options={"generalKnowledge": True})
    course_system, outside_system = model["calls"][0][0][0]["content"], model["calls"][1][0][0]["content"]
    assert "```plot" in course_system and "viennent des extraits" in course_system
    assert "```plot" in outside_system and "viennent des extraits" not in outside_system


def test_a_plot_block_does_not_hide_the_subject_from_the_rewrite():
    from app.generation.prompts import build_rewrite
    from app.schemas.ask import ChatTurn
    answer = "```plot\npoints MAQ-8: " + ", ".join(["(2, 2)"] * 60) + "\ntitle: Constellation MAQ-8\n```\nVoici la constellation."
    sent = build_rewrite("can you plot it?", [ChatTurn(role="user", content="La MAQ-8 ?"), ChatTurn(role="assistant", content=answer)])
    assert "[graphique : Constellation MAQ-8]" in sent[1]["content"] and "points MAQ-8" not in sent[1]["content"]


def test_a_question_naming_no_subject_keeps_no_article():
    album = web.WebResult("The Plot in You", "https://fr.wikipedia.org/wiki/x", "Groupe de metalcore.")
    assert web.relevant("can you plot it?", [album]) == []
    assert web.relevant("trace-la", [album]) == []
