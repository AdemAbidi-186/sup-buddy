"""Fournisseur en ligne : un faux serveur au format d'OpenAI, aucune vraie clé ni connexion."""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient

from app import llm, ollama, remote
from app.main import app

client = TestClient(app)
KEY = "cle-de-test"


class Provider(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, status: int, body: bytes, kind="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Retry-After", "0")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.send(200, json.dumps({"data": [{"id": "models/petit"}, {"id": "grand"}]}).encode())

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        state = self.server.state
        state["received"].append(payload)
        if self.headers["Authorization"] != f"Bearer {KEY}":
            return self.send(401, b'{"error": "bad key"}')
        status = state["refuse"](payload)
        if status:
            return self.send(status, state["reason"])
        parts = [f"data: {json.dumps({'choices': [{'delta': {'content': t}}]})}\n\n" for t in state["reply"]]
        self.send(200, ("".join(parts) + "data: [DONE]\n\n").encode(), "text/event-stream")


@pytest.fixture
def provider(monkeypatch):
    server = ThreadingHTTPServer(("127.0.0.1", 0), Provider)
    server.state = {"received": [], "reply": ["Bon", "jour"], "refuse": lambda _: 0, "reason": b'{"error": "refused"}'}
    threading.Thread(target=server.serve_forever, daemon=True).start()
    remote._accepted.clear()

    async def forbidden(*_, **__):
        raise AssertionError("Ollama ne doit pas être appelé")

    monkeypatch.setattr(ollama, "is_up", forbidden)
    monkeypatch.setattr(ollama, "embed", forbidden)
    monkeypatch.setattr("app.rag.rerank.embed", forbidden)
    server.state["headers"] = {
        "X-LLM-Url": f"http://127.0.0.1:{server.server_port}/v1",
        "X-LLM-Key": KEY,
        "X-LLM-Model": "grand",
    }
    yield server.state
    server.shutdown()


ASK = {
    "question": "Que fait le laser ?",
    "passages": [{"documentId": "d", "documentName": "Cours.pdf", "pageNumber": 4, "text": "Le laser émet une lumière cohérente."}],
}


def test_answers_come_from_the_provider_not_from_ollama(provider):
    provider["reply"] = ["Il émet une lumière cohérente ", "(p. 4)."]
    response = client.post("/ask", json=ASK, headers=provider["headers"])
    events = response.text
    assert "lumière cohérente" in events and '"pageNumber": 4' in events and "event: done" in events
    assert provider["received"][0]["model"] == "grand"


def test_key_is_forgotten_after_the_request(provider):
    client.post("/ask", json=ASK, headers=provider["headers"])
    assert remote.current() is None


def classify(provider):
    body = {"title": "TD.pdf", "text": "Estimateur sans biais", "subjects": [{"name": "Optique"}]}
    return client.post("/documents/classify", json=body, headers=provider["headers"])


def test_json_format_is_simplified_until_the_model_accepts_it(provider):
    # Ni schéma, ni température : le cas de certains modèles
    provider["refuse"] = lambda p: 400 if "temperature" in p or p.get("response_format", {}).get("type") == "json_schema" else 0
    provider["reply"] = ['```json\n{"theme": "biais", "ideal": "Estimation", "existing": "aucune"}\n```']
    assert classify(provider).json() == {"subject": "Estimation"}
    tried = len(provider["received"])
    assert tried > 1
    # La combinaison acceptée est retenue
    assert classify(provider).json() == {"subject": "Estimation"}
    assert len(provider["received"]) == tried + 1


def test_only_the_refused_setting_is_dropped(provider):
    provider["refuse"] = lambda p: 400 if p.get("reasoning_effort") == "none" else 0
    provider["reason"] = b'{"error": "Budget 0 is invalid. This model only works in thinking mode."}'
    provider["reply"] = ['{"theme": "biais", "ideal": "Estimation", "existing": "aucune"}']
    assert classify(provider).json() == {"subject": "Estimation"}
    first, second = provider["received"]
    assert (first["reasoning_effort"], second["reasoning_effort"]) == ("none", "low")
    assert second["response_format"]["type"] == "json_schema" and "temperature" in second


def test_a_busy_provider_is_retried(provider):
    provider["refuse"] = lambda _: 429 if len(provider["received"]) < 3 else 0
    assert "Bonjour" in client.post("/ask", json={**ASK, "stream": False}, headers=provider["headers"]).text


def test_the_reason_of_a_refusal_reaches_the_api(provider):
    headers = {**provider["headers"], "X-LLM-Key": "fausse"}
    assert "refuse la clé" in client.post("/ask", json=ASK, headers=headers).text
    refused = client.post("/ask", json={**ASK, "stream": False}, headers=headers)
    assert (refused.status_code, "refuse la clé" in refused.json()["detail"]) == (503, True)


def test_scanned_pages_are_sent_as_images(provider):
    import pymupdf

    pdf = pymupdf.open()
    pdf.new_page()
    response = client.post("/documents/ocr?page=1", content=pdf.tobytes(), headers=provider["headers"])
    assert response.json() == {"passages": [{"page": 1, "text": "Bonjour"}]}
    text, image = provider["received"][0]["messages"][0]["content"]
    assert text["type"] == "text" and image["image_url"]["url"].startswith("data:image/jpeg;base64,")

    provider["refuse"] = lambda _: 400
    response = client.post("/documents/ocr?page=1", content=pdf.tobytes(), headers=provider["headers"])
    assert (response.status_code, "images" in response.json()["detail"]) == (503, True)


def test_key_check(provider):
    headers = provider["headers"]
    assert client.get("/llm/models", headers=headers).json() == {"models": ["grand", "petit"]}
    assert client.post("/llm/check", headers=headers).json() == {"vision": True}

    provider["refuse"] = lambda p: 400 if isinstance(p["messages"][0]["content"], list) else 0
    assert client.post("/llm/check", headers=headers).json() == {"vision": False}

    refused = client.post("/llm/check", headers={**headers, "X-LLM-Key": "fausse"})
    assert (refused.status_code, "refuse la clé" in refused.json()["detail"]) == (422, True)
    assert "fausse" not in refused.text

    provider["refuse"] = lambda _: 404
    assert "ne connaît pas ce modèle" in client.post("/llm/check", headers=headers).json()["detail"]
    assert "connexion" in client.post("/llm/check", headers={**headers, "X-LLM-Url": "http://127.0.0.1:1"}).json()["detail"]
    assert client.post("/llm/check").status_code == 400


def test_replies_are_held_to_the_schema():
    schema = {
        "type": "object",
        "required": ["items"],
        "properties": {
            "items": {
                "type": "array",
                "items": {"type": "object", "required": ["n"], "properties": {"n": {"type": "integer", "enum": [1, 2]}}},
            }
        },
    }
    reply = {"items": [{"n": 1, "autre": "x"}, {"n": 3}, "texte", {}, {"n": True}, {"n": 2}]}
    assert llm.conform(reply, schema) == {"items": [{"n": 1}, {"n": 2}]}
    assert llm.conform({}, schema) is None
