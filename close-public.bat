@echo off
cd /d "%~dp0"
set "TS=tailscale"
where tailscale >nul 2>nul || set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
echo Closing public access...
"%TS%" funnel --https=443 off
"%TS%" serve --bg 8787
"%TS%" serve status > tailscale-url.txt 2>&1
type tailscale-url.txt
echo.
echo The line above should say "tailnet only". The game server window stays open.
pause
