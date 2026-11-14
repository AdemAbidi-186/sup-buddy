# Lance l'API et le site dans deux fenêtres PowerShell.
# Option -WithAi : lance aussi le service IA FastAPI et branche l'API dessus (Ollama doit déjà tourner).
param([switch]$WithAi)

$root = Split-Path -Parent $PSScriptRoot
$ragMode = if ($WithAi) { 'live' } else { 'mock' }

Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:RAG_MODE='$ragMode'; cd '$root\backend'; npm run start:dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; npm start"

if ($WithAi) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\ai-service'; .venv\Scripts\activate; uvicorn app.main:app --reload --port 8000"
}
