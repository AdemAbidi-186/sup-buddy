"""Pages scannées : le modèle est remplacé par des réponses écrites à l'avance."""
import base64

import httpx
import pymupdf
import pytest
from fastapi.testclient import TestClient

from app import llm
from app.main import app
from app.rag.ocr import MAX_PIXELS, clean_transcript, render

client = TestClient(app)


def pdf(width=595, height=842, pages=2) -> bytes:
    document = pymupdf.open()
    for _ in range(pages):
        document.new_page(width=width, height=height)
    return document.tobytes()


@pytest.fixture
def model(monkeypatch):
    state = {"reply": ["Le débit chip vaut ", "3,84 Mchip/s."], "sent": None}

    async def stream_chat(messages, **_):
        state["sent"] = messages
        for part in state["reply"]:
            if isinstance(part, Exception):
                raise part
            yield part

    monkeypatch.setattr(llm, "stream_chat", stream_chat)
    return state


def ocr(page=2):
    return client.post(f"/documents/ocr?page={page}", content=pdf())


def test_page_is_sent_as_an_image_and_keeps_its_number(model):
    assert ocr().json() == {"passages": [{"page": 2, "text": "Le débit chip vaut 3,84 Mchip/s."}]}
    assert base64.b64decode(model["sent"][0]["images"][0]).startswith(b"\xff\xd8")


def test_page_without_text_is_not_an_error(model):
    model["reply"] = ["[vide]"]
    response = ocr()
    assert (response.status_code, response.json()) == (200, {"passages": []})


def test_failures_say_whether_the_next_pages_can_be_tried(model):
    model["reply"] = [httpx.ConnectError("arrêté")]
    assert (ocr().status_code, "Ollama" in ocr().json()["detail"]) == (503, True)
    request = httpx.Request("POST", "http://ollama")
    model["reply"] = [httpx.HTTPStatusError("absent", request=request, response=httpx.Response(404, request=request))]
    assert ocr().status_code == 503
    model["reply"] = [httpx.ReadTimeout("silence")]
    assert ocr().status_code == 504


def test_unknown_page(model):
    assert ocr(9).status_code == 422
    assert ocr(0).status_code == 422
    assert model["sent"] is None


@pytest.mark.parametrize("size", [(595, 842), (1191, 842), (3000, 4000), (200, 100)])
def test_image_size_is_bounded(size):
    image = pymupdf.Pixmap(render(pdf(*size), 1))
    assert image.width * image.height <= MAX_PIXELS * 1.01


def test_transcript_is_cleaned():
    assert clean_transcript("```text\nFR = AC - PC\n```") == "FR = AC - PC"
    assert clean_transcript("Bilan\nScanned with CamScanner") == "Bilan"
    assert clean_transcript("[illisible]\n[illisible]") == ""
    assert clean_transcript("Début\n" + "Antenne\n" * 200 + "Fin") == "Début\nAntenne\nAntenne\nAntenne\nFin"


def test_a_looping_model_is_stopped(model):
    sent = []

    def endless():
        yield "Bilan de liaison k"
        for _ in range(5000):
            sent.append(1)
            yield "ₛ"

    model["reply"] = endless()
    assert ocr().json()["passages"][0]["text"] == "Bilan de liaison kₛ"
    assert len(sent) < 50


def test_dotted_lines_are_not_a_loop():
    form = "Nom : " + "." * 60 + " Groupe : 3"
    assert clean_transcript(form) == form
