@echo off
setlocal
cd /d "%~dp0"
echo ==========================================
echo   Horizon Scolaire - GesEcole (Build)
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js est introuvable. Installez Node.js puis relancez.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Build manquant. Construction en cours...
  call npm.cmd run build
  if errorlevel 1 (
    echo [ERREUR] Le build a echoue.
    pause
    exit /b 1
  )
)

echo Demarrage de l'application (version build)...
echo L'application va s'ouvrir dans le navigateur.
echo (Fermez cette fenetre pour arreter.)
echo.
start "" http://localhost:4173/
node serve-dist.mjs
pause
