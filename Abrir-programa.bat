@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e abra este arquivo de novo.
  pause
  exit /b
)
if not exist node_modules\electron (
  echo Preparando o programa pela primeira vez. Precisa de internet e leva alguns minutos...
  call npm install
  if errorlevel 1 (
    echo Nao foi possivel instalar. Confira a internet e tente de novo.
    pause
    exit /b
  )
)
start "" /b cmd /c "npm start"
