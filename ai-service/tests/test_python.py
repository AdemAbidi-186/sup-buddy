"""Exécution du code approuvé : sortie, erreur, temps limite, figures."""
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def run(code: str, timeout: float = 30) -> dict:
    response = client.post("/python/run", json={"code": code, "timeout": timeout})
    assert response.status_code == 200
    return response.json()


def test_output_and_figures_come_back():
    result = run("import matplotlib.pyplot as plt\nprint(sum(range(5)))\nplt.plot([0, 1], [1, 0])\nplt.show()")
    assert result["ok"] and result["output"].strip() == "10"
    assert len(result["figures"]) == 1


def test_an_error_is_reported_with_its_traceback():
    result = run("x = 1 / 0")
    assert not result["ok"] and "ZeroDivisionError" in result["error"]


def test_a_run_that_takes_too_long_is_stopped():
    result = run("while True:\n    pass", timeout=2)
    assert result["timedOut"] and not result["ok"]


def test_each_run_starts_afresh():
    run("x = 41")
    assert "NameError" in run("print(x + 1)")["error"]
