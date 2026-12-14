@echo off
rem Lance Sup'Buddy : double-cliquer sur ce fichier. Installe les dependances au premier lancement
rem et active l'IA si Ollama tourne et si le service IA est installe (voir README.md).
setlocal
title Sup'Buddy
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 ou plus est necessaire : https://nodejs.org
  pause
  exit /b 1
)

curl -s -o nul -m 3 http://localhost:4200
if not errorlevel 1 (
  echo Sup'Buddy tourne deja.
  start "" http://localhost:4200
  exit /b 0
)

set "INSTALL="
if not exist "node_modules" set "INSTALL=1"
if not exist "backend\node_modules" set "INSTALL=1"
if defined INSTALL (
  echo Premiere installation, une a deux minutes...
  call npm run setup
  if errorlevel 1 (
    echo L'installation a echoue.
    pause
    exit /b 1
  )
)

set "AI="
if exist "ai-service\.venv\Scripts\python.exe" (
  curl -s -f -o nul -m 3 http://localhost:11434/api/version && set "AI=-WithAi"
)
if defined AI (echo Demarrage avec l'IA...) else (echo Demarrage sans l'IA : Ollama arrete ou service IA non installe.)

powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\start-dev.ps1" %AI%

echo Le navigateur s'ouvrira des que le site sera pret.
set /a TRIES=0
:wait
set /a TRIES+=1
if %TRIES% gtr 120 (
  echo Le site ne repond pas : lire les messages des autres fenetres.
  pause
  exit /b 1
)
curl -s -f -o nul -m 2 http://localhost:3000/api/subjects && curl -s -f -o nul -m 5 http://localhost:4200 && goto ready
ping -n 2 127.0.0.1 >nul
goto wait

:ready
start "" http://localhost:4200
echo Pret. Pour tout arreter, fermez les fenetres PowerShell ouvertes.
