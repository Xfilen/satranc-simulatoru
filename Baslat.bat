@echo off
chcp 65001 >nul
title Chess Server
cd /d "%~dp0"
py -3 --version >nul 2>nul
if not errorlevel 1 (
  py -3 sunucu.py %*
  goto son
)
python --version >nul 2>nul
if not errorlevel 1 (
  python sunucu.py %*
  goto son
)
echo.
echo   Python was not found. Install it from https://www.python.org/downloads/ and try again.
echo   Python wurde nicht gefunden. Bitte installieren und erneut versuchen.
echo   Python bulunamadi. Kurup yeniden deneyin.
:son
echo.
pause
