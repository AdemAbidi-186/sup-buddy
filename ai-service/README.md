# Service IA — Python / FastAPI

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Test : http://localhost:8000/health → `{"status": "ok"}`

`data/` (cours importés, index, cache OCR) n'est pas versionné.
