@echo off
title Panel del bot
cd /d "%~dp0"
node bot.js panel
if errorlevel 1 pause
