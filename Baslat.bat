@echo off
chcp 65001 >nul
title Satranc Sunucusu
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
echo   Python bulunamadi. https://www.python.org/downloads/ adresinden kurup yeniden deneyin.
:son
echo.
pause
