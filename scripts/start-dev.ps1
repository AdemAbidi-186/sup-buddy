# Lance l'API et le site dans deux fenêtres PowerShell.
# Option -WithAi : lance aussi le service IA FastAPI et branche l'API dessus (il rédige avec Ollama, ou avec la clé API enregistrée).
param([switch]$WithAi)

$root = Split-Path -Parent $PSScriptRoot
$ragMode = if ($WithAi) { 'live' } else { 'mock' }

# Bypass : sans lui, un Windows non configuré refuse npm.ps1
function Start-Window([string]$command) {
  Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', $command
}

if ($WithAi) {
  if (-not (Test-Path "$root\ai-service\.venv\Scripts\python.exe")) {
    Write-Error "Service IA absent : voir ai-service\README.md."
    exit 1
  }
  Start-Window "cd '$root\ai-service'; .venv\Scripts\python.exe -m uvicorn app.main:app --port 8000"
}
Start-Window "`$env:RAG_MODE='$ragMode'; cd '$root\backend'; npm run start:dev"
Start-Window "cd '$root'; npm start"
