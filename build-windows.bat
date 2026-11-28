@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-windows.ps1"
echo.
echo O processo terminou. Esta janela ficara aberta para voce ler o resultado.
pause
