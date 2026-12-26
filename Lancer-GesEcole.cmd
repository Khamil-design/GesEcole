@echo off
setlocal
cd /d "%~dp0"
echo ==========================================
echo   Horizon Scolaire - GesEcole
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js est introuvable. Installez Node.js puis relancez.
  pause
  exit /b 1
)

if not exist "node_modules\.bin\vite.cmd" (
  echo Installation des dependances...
  call npm.cmd install
  if errorlevel 1 (
    echo [ERREUR] L'installation des dependances a echoue.
    pause
    exit /b 1
  )
)

echo Demarrage du serveur de developpement...
echo L'application va s'ouvrir dans le navigateur.
echo (Fermez cette fenetre pour arreter le serveur.)
echo.
start "" http://localhost:3000/
call npm.cmd run dev
pause
