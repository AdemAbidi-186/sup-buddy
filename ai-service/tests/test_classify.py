"""Matière d'un cours importé : le modèle est remplacé par des réponses écrites à l'avance."""
import pytest
from fastapi.testclient import TestClient

from app import llm
from app.main import app

client = TestClient(app)


@pytest.fixture
def model(monkeypatch):
    state = {"reply": None, "schema": None}

    async def ask_json(_messages, schema, temperature):
        state["schema"] = schema
        return state["reply"]

    async def up():
        return True

    monkeypatch.setattr(llm, "ask_json", ask_json)
    monkeypatch.setattr(llm, "is_up", up)
    return state


def classify(text="Photodiode PIN"):
    body = {"title": "TD.pdf", "text": text, "subjects": [{"name": "Optique", "examples": ["Fibre.pdf"]}]}
    return client.post("/documents/classify", json=body).json()["subject"]


def test_existing_subject_is_preferred_and_the_choice_is_closed(model):
    model["reply"] = {"theme": "photodiode", "ideal": "Optoélectronique", "existing": "Optique"}
    assert classify() == "Optique"
    assert model["schema"]["properties"]["existing"]["enum"] == ["Optique", "aucune"]


def test_new_subject_needs_text(model):
    model["reply"] = {"theme": "biais", "ideal": "« Estimation ».", "existing": "aucune"}
    assert classify() == "Estimation"
    assert classify(text="  ") == ""


def test_unknown_stays_unknown(model):
    model["reply"] = {"theme": "?", "ideal": "Inconnue", "existing": "aucune"}
    assert classify() == ""
    model["reply"] = None
    assert classify() == ""


def test_without_a_model(model, monkeypatch):
    async def down():
        return False

    monkeypatch.setattr(llm, "is_up", down)
    assert client.post("/documents/classify", json={"title": "TD.pdf"}).status_code == 503
