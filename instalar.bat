@echo off
setlocal
chcp 65001 >nul 2>nul
cd /d "%~dp0"
title Veludo Poker - Instalar
if not exist "scripts\launcher\instalar.mjs" goto semarquivos
node --version >nul 2>nul
if errorlevel 1 goto semnode
node "scripts\launcher\verificar-node.cjs"
if errorlevel 1 goto erro
node "scripts\launcher\instalar.mjs"
if errorlevel 1 goto erro
pause
exit /b 0

:erro
pause
exit /b 1

:semarquivos
echo.
echo   Os arquivos do jogo nao estao nesta pasta.
echo   Extraia o ZIP inteiro (botao direito, Extrair tudo) e abra o instalar.bat da pasta extraida.
echo.
pause
exit /b 1

:semnode
echo.
echo   Falta o Node.js, o programa que roda o servidor do jogo. Ele e gratuito.
echo.
winget --version >nul 2>nul
if errorlevel 1 goto site
choice /c SN /n /m "  Instalar agora pelo winget, o instalador da Microsoft? (S/N) "
if errorlevel 2 goto site
winget install --id OpenJS.NodeJS.LTS --exact
echo.
echo   Quando a instalacao terminar, feche esta janela e abra o instalar.bat de novo.
echo.
pause
exit /b 1

:site
echo   1. Entre em https://nodejs.org e baixe a versao LTS para Windows.
echo   2. Instale com as opcoes padrao.
echo   3. Feche esta janela e abra o instalar.bat de novo.
echo.
start "" "https://nodejs.org/pt/download"
pause
exit /b 1
