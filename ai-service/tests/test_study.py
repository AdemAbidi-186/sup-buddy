"""Génération d'exercices : le modèle est remplacé par des réponses écrites à l'avance."""
import httpx
import pytest
from fastapi.testclient import TestClient

from app import ollama
from app.generation.common import formulas_are_quoted, is_duplicate, is_readable, tidy
from app.generation.flashcards import to_card
from app.generation.quiz import LETTERS, to_question
from app.main import app
from app.schemas.ask import Passage

client = TestClient(app)
PASSAGES = [Passage(documentId=f"d{n}", documentName=f"cours{n}.pdf", pageNumber=10 + n, text=f"Passage {n}.") for n in (1, 2)]


def draft(**changes) -> dict:
    item = {
        "source": 2,
        "topic": "Fibre optique",
        "question": "Comment une fibre guide-t-elle la lumière ?",
        "correct": "Par réflexion totale interne",
        "wrong": ["Par diffraction", "Par absorption", "Par effet Joule"],
        "explanation": "L'indice du cœur dépasse celui de la gaine.",
    }
    return {**item, **changes}


@pytest.fixture
def model(monkeypatch):
    """Réponses successives du modèle ; une fonction reçoit les messages envoyés."""
    replies: list = []
    calls: list = []

    async def up():
        return True

    async def ask_json(messages, schema, temperature):
        calls.append(messages)
        reply = replies.pop(0) if replies else None
        if isinstance(reply, Exception):
            raise reply
        return reply(messages[-1]["content"]) if callable(reply) else reply

    monkeypatch.setattr(ollama, "is_up", up)
    monkeypatch.setattr(ollama, "ask_json", ask_json)
    return replies, calls


def answer_with(*texts: str):
    """Relecteur qui choisit, pour chaque question, l'option dont le texte est donné."""

    def reply(prompt: str) -> dict:
        blocks = prompt.split("\nQuestion ")[1:]
        answers = []
        for number, (block, text) in enumerate(zip(blocks, texts), start=1):
            found = [x for x in LETTERS if f"{x}) {text}" in block]
            answers.append({"number": number, "correct": found})
        return {"answers": answers}

    return reply


def generate(**changes):
    body = {"kind": "quiz", "count": 1, "passages": [p.model_dump() for p in PASSAGES], **changes}
    return client.post("/study/generate", json=body)


# --- Contrôle de forme ---


def test_question_keeps_its_answer_and_source_after_shuffling():
    for _ in range(20):
        question = to_question(draft(), PASSAGES)
        assert question.options[question.correctAnswerIndex] == "Par réflexion totale interne"
        assert (question.documentId, question.documentName, question.pageNumber) == ("d2", "cours2.pdf", 12)


@pytest.mark.parametrize(
    "changes",
    [
        {"source": 3},
        {"source": None},
        {"wrong": ["Par diffraction", "Par absorption"]},
        {"wrong": ["Par diffraction", "par diffraction.", "Par absorption"]},
        {"wrong": ["Par diffraction", "Par absorption", "par réflexion totale interne."]},
        {"wrong": ["Par diffraction", "Par absorption", "Toutes ces réponses"]},
        {"wrong": ["Par diffraction", "Par absorption", "x" * 200]},
        {"explanation": ""},
        {"explanation": "La réponse B est la bonne."},
        {"explanation": "Le texte précise que l'indice du cœur est plus grand."},
        {"question": "D'après l'extrait, comment la lumière est-elle guidée ?"},
        {"correct": "N X n=1 E(∂ln(PXn,θ) ∂θi)"},
        {"question": r"Que vaut \frac{n_1}{n_2} dans une fibre ?"},
    ],
)
def test_unusable_questions_are_dropped(changes):
    assert to_question(draft(**changes), PASSAGES) is None


def test_ordinary_vocabulary_is_not_mistaken_for_a_reference():
    assert is_readable("Quel contexte impose le mode TDD ?", "Les données extraites alimentent un entrepôt.")


@pytest.mark.parametrize(
    "text, expected",
    [
        ("S = η·q·λ/(h·c) en A/W", True),
        ("La sensibilité vaut S = η × q × λ / (h × c).", True),
        ("On prend η = 0,8 pour ce calcul.", True),
        ("M = (V/Vbr − 1)^(−n)", False),
        ("Iph + sqrt(<i²>)", False),
        ("La capacité diminue quand la largeur augmente.", True),
    ],
)
def test_formulas_must_appear_in_the_cited_passage(text, expected):
    source = "La sensibilité vaut S = η·q·λ/(h·c) en A/W. Pour η = 0,8 à 1550 nm. M 1 V Vbr n 1 − = ( )"
    assert formulas_are_quoted(text, source) is expected


def test_card_needs_both_sides_and_a_source():
    assert to_card({"source": 1, "front": "Qu'est-ce que le gap ?", "back": "Une énergie."}, PASSAGES).pageNumber == 11
    assert to_card({"source": 1, "front": "Gap ?", "back": " "}, PASSAGES) is None
    assert to_card({"source": 9, "front": "Gap ?", "back": "Une énergie."}, PASSAGES) is None


def test_near_identical_questions_are_duplicates():
    asked = ["Quelle est la définition de l'ouverture numérique ?"]
    assert is_duplicate("Quelle est la définition de l’ouverture numérique", asked)
    assert not is_duplicate("Quelle est la formule de l'angle d'acceptance ?", asked)


def test_detached_hats_are_put_back_on_their_letter():
    assert tidy("L'estimateur ˆθ") == "L'estimateur θ\u0302"


# --- Route ---


@pytest.mark.parametrize("change", [{"correct": list(LETTERS[:2])}, {"correct": []}])
def test_ambiguous_questions_are_dropped(model, change):
    replies, _ = model

    def judge(prompt: str) -> dict:
        reply = answer_with("Par réflexion totale interne")(prompt)
        reply["answers"][0].update(change)
        return reply

    replies += [{"questions": [draft()]}, judge]
    assert generate().status_code == 422


def test_only_questions_confirmed_by_the_second_reading_are_returned(model):
    replies, calls = model
    other = draft(question="Quel matériau compose le cœur de la fibre ?", correct="La silice", wrong=["Le cuivre", "Le fer", "Le zinc"])
    replies += [{"questions": [draft(), other]}, answer_with("Par réflexion totale interne", "Le cuivre")]

    questions = generate().json()["questions"]
    assert [q["question"] for q in questions] == ["Comment une fibre guide-t-elle la lumière ?"]
    # Le relecteur ne reçoit jamais la réponse prévue
    assert "L'indice du cœur" not in calls[1][-1]["content"]


def test_missing_questions_are_asked_again_without_repeats(model):
    replies, calls = model
    confirm = answer_with("Par réflexion totale interne")
    new = draft(question="Pourquoi la lumière reste-t-elle dans le cœur ?")
    replies += [{"questions": [draft()]}, confirm, {"questions": [draft()]}, confirm, {"questions": [new]}, confirm]

    assert len(generate(count=2).json()["questions"]) == 2
    assert "Comment une fibre guide-t-elle la lumière ?" in calls[2][-1]["content"]


def test_flashcards_must_be_supported_by_the_course(model):
    replies, _ = model
    cards = [{"source": 1, "front": "Qu'est-ce que le gap ?", "back": "Une énergie."}, {"source": 2, "front": "Rôle du laser ?", "back": "Faux."}]
    replies += [{"cards": cards}, {"cards": [{"number": 1, "correct": True}, {"number": 2, "correct": False}]}]
    result = generate(kind="flashcards").json()
    assert [c["front"] for c in result["cards"]] == ["Qu'est-ce que le gap ?"]


def test_unreadable_replies_give_a_clear_message(model):
    response = generate()
    assert response.status_code == 422
    assert "autre cours" in response.json()["detail"]


def test_model_failures_are_explained(model, monkeypatch):
    replies, _ = model
    replies.append(httpx.ReadTimeout("trop long"))
    assert "ne répond plus" in generate().json()["detail"]

    request = httpx.Request("POST", "http://ollama")
    replies.append(httpx.HTTPStatusError("404", request=request, response=httpx.Response(404, request=request)))
    assert "n'est pas installé" in generate().json()["detail"]

    async def down():
        return False

    monkeypatch.setattr(ollama, "is_up", down)
    response = generate()
    assert response.status_code == 503
    assert "Ollama" in response.json()["detail"]
