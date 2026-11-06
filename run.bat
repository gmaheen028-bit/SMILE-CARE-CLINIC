@echo off
title Smile Care Dental Clinic Management System
cls
echo =====================================================================
echo    SMILE CARE CLINIC - DENTAL MANAGEMENT SYSTEM
echo    Tagline: Bigger Smile Line
echo    Color Theme: Lavender (#7770A8) & Mint (#E2F2E9)
echo =====================================================================
echo.

set NODE_CMD=node

where node >nul 2>nul
if %ERRORLEVEL% equ 0 goto RunApp

if exist "%LOCALAPPDATA%\Programs\cursor\resources\app\resources\helpers\node.exe" (
    set NODE_CMD="%LOCALAPPDATA%\Programs\cursor\resources\app\resources\helpers\node.exe"
    goto RunApp
)

if exist "%LOCALAPPDATA%\Programs\Antigravity IDE\resources\app\resources\helpers\node.exe" (
    set NODE_CMD="%LOCALAPPDATA%\Programs\Antigravity IDE\resources\app\resources\helpers\node.exe"
    goto RunApp
)

echo [ERROR] Node.js was not detected in PATH.
echo Please install Node.js from https://nodejs.org or ensure it is in your system PATH.
pause
exit /b 1

:RunApp
echo [STARTING] Launching Smile Care Clinic Server...
%NODE_CMD% server.js
pause

