@echo off
setlocal
chcp 65001 >nul 2>nul
cd /d "%~dp0"
title Veludo Poker Online
node --version >nul 2>nul
if errorlevel 1 goto semnode
node "scripts\launcher\verificar-node.cjs"
if errorlevel 1 goto erro
node "scripts\launcher\iniciar.mjs" --online
if errorlevel 1 goto erro
exit /b 0

:erro
pause
exit /b 1

:semnode
echo.
echo   O Node.js nao foi encontrado neste computador.
echo   Abra o instalar.bat para ver como instalar.
echo.
pause
exit /b 1
