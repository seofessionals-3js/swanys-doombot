@echo off
title Discord-Bot
cd /d "%~dp0"

where node >nul 2>nul && goto ffmpeg
echo Node.js fehlt. Eine Taste druecken, dann wird es installiert.
pause >nul
winget install -e --id OpenJS.NodeJS.LTS && goto again
echo Das hat nicht geklappt. Bitte Node.js (LTS) von https://nodejs.org installieren.
goto end

:ffmpeg
where ffmpeg >nul 2>nul && goto settings
echo ffmpeg fehlt, es wird fuer Soundboard und Musik gebraucht. Eine Taste druecken, dann wird es installiert.
pause >nul
winget install -e --id Gyan.FFmpeg && goto again
echo Das hat nicht geklappt. Der Bot startet ohne Ton.

:settings
if exist .env goto run
copy .env.example .env >nul
echo Gleich oeffnet sich die Datei mit den Einstellungen. Ausfuellen, speichern, schliessen.
start /wait notepad .env

:run
call npm install --omit=dev --no-fund --no-audit || goto end
echo Der Bot laeuft, solange dieses Fenster offen ist.
node index.js
goto end

:again
echo.
echo Installiert. Bitte dieses Fenster schliessen und start.bat noch einmal doppelklicken.

:end
echo.
pause
