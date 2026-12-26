@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 가 설치되어 있지 않습니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
node --version
if not exist "%LOCALAPPDATA%\GrandMonsters" mkdir "%LOCALAPPDATA%\GrandMonsters"
set "GM_DB=%LOCALAPPDATA%\GrandMonsters\grand-monsters.sqlite"
echo 잠시 후 브라우저가 열립니다. 이 창을 닫으면 서버가 꺼집니다.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:8787/"
node server.mjs
echo.
echo 서버가 종료되었습니다. 위의 오류 내용을 사진으로 보내 주세요.
pause
