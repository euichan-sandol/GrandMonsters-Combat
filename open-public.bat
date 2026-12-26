@echo off
cd /d "%~dp0"

echo [1/3] Stopping the old game server on port 8787...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /c:"127.0.0.1:8787 " ^| findstr LISTENING') do (
  tasklist /fi "PID eq %%p" | findstr /i "node.exe" >nul && taskkill /pid %%p /f
)
timeout /t 2 >nul

echo [2/3] Starting the new game server in another window...
start "GrandMonsters server" cmd /c start-server.bat
timeout /t 3 >nul

echo [3/3] Opening PUBLIC access with Tailscale Funnel...
set "TS=tailscale"
where tailscale >nul 2>nul || set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
echo If a login.tailscale.com link appears below, open it and allow it.
"%TS%" funnel --bg 8787
"%TS%" funnel status > tailscale-url.txt 2>&1
type tailscale-url.txt
echo.
echo ANYONE with the https link above can join. Run close-public.bat when you are done.
pause
