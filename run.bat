@echo off
rem Lance Sup'Buddy : double-cliquer sur ce fichier. Installe les dependances au premier lancement
rem et lance le service IA s'il est installe (voir README.md). Il lit les cours ; pour rediger, il utilise
rem Ollama ou la cle API enregistree dans Administration, Systeme.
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
if exist "ai-service\.venv\Scripts\python.exe" set "AI=-WithAi"
if not defined AI (
  echo Demarrage sans l'IA : service IA non installe.
) else if exist "backend\data\ai-settings.json" (
  echo Demarrage avec l'IA en ligne...
) else (
  curl -s -f -o nul -m 3 http://localhost:11434/api/version
  if errorlevel 1 (echo Ollama est arrete : lancez-le pour des reponses redigees.) else (echo Demarrage avec l'IA locale...)
)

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
