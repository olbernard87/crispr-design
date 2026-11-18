@echo off
REM Starts the local preview server. With no argument it takes the first free
REM port from 5500 up and prints which one it got; -Port names one exactly.
REM
REM Why this file exists: the line it wraps is not memorable, and was looked up
REM every single time -
REM     powershell -ExecutionPolicy Bypass -File .\serve.ps1
REM so a browser check against a server nobody started was the commonest
REM reason one silently did not happen. Three ways in now:
REM     .\serve.cmd        in PowerShell, from this folder
REM     .\serve.cmd -Port 5501   when you want THAT port and no other
REM     double-click it    in File Explorer
REM     npm run serve      from the NPM SCRIPTS panel in VS Code
REM
REM %~dp0 is THIS FILE's own folder with a trailing backslash, so it works
REM whatever the current directory is - including a double-click from
REM Explorer, which starts in C:\Windows\System32.
REM -NoProfile skips the user's PowerShell profile: faster, and a broken
REM profile cannot stop the server from starting.
REM No port in the title: it is a parameter now, and a title naming 5500
REM while the server listens on 5501 is worse than no number at all.
title CRISPR Design - preview server
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" %*
REM serve.ps1 exits 1 when it cannot open a port at all, which is the failure
REM worth reading: another server - a stale one from an earlier session, or
REM Live Server in VS Code - is answering on 5500, and the browser is then
REM looking at ITS files, not this folder's. A double-clicked window would
REM close before the message could be read, so hold it open.
if errorlevel 1 (
  echo.
  echo The server did not start. Read the message above before closing.
  echo.
  pause
)
