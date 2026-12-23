@echo off
title Bot de WhatsApp
cd /d "%~dp0"
:otra
node bot.js encender
echo.
echo El bot se detuvo. Se enciende de nuevo en 10 segundos.
echo Para apagarlo, cierra esta ventana.
timeout /t 10
goto otra
