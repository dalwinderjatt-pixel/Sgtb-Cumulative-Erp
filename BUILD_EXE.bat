@echo off
setlocal enabledelayedexpansion
title SGTB Platinum School ERP - Automated Windows EXE Builder

echo ============================================================================
echo   SHRI GURU TEG BAHADUR PLATINUM SCHOOL, BARAPURA, PILIBHIT
echo   Complete Offline-First School ERP - Windows NSIS Installer Builder
echo ============================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 22+ is required. Please install Node.js 22 LTS from https://nodejs.org/
  pause
  exit /b 1
)

for /f "delims=v." %%v in ('node -v') do set NODE_MAJOR=%%v
if !NODE_MAJOR! LSS 22 (
  echo [ERROR] Node.js version must be 22 or newer - found !NODE_MAJOR!. Download from https://nodejs.org/
  pause
  exit /b 1
)
echo [OK] Node.js v!NODE_MAJOR!+ detected.

echo.
echo [1/5] Installing application dependencies...
call npm install --legacy-peer-deps
if errorlevel 1 (
  echo [ERROR] npm install failed. Please check internet connection and try again.
  pause
  exit /b 1
)

echo.
echo [2/5] Installing Electron 35 and electron-builder...
call npm install --no-save --legacy-peer-deps electron@^35.0.0 electron-builder@^25.1.8
if errorlevel 1 (
  echo [ERROR] Failed to install Electron packaging dependencies.
  pause
  exit /b 1
)

echo.
echo [3/5] Running TypeScript checks and building frontend bundle...
call npm run lint
if errorlevel 1 (
  echo [ERROR] Frontend TypeScript check failed.
  pause
  exit /b 1
)
call npm run electron:typecheck
if errorlevel 1 (
  echo [ERROR] Electron TypeScript check failed.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 (
  echo [ERROR] Frontend Vite build failed.
  pause
  exit /b 1
)

echo.
echo [4/5] Bundling Electron Main and Preload (.cjs)...
call npm run electron:compile
if errorlevel 1 (
  echo [ERROR] Electron bundle compilation failed.
  pause
  exit /b 1
)

echo.
echo [5/5] Packaging Windows NSIS EXE Installer via electron-builder...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npx electron-builder --win nsis --x64 --config electron-builder.yml --publish never
if errorlevel 1 (
  echo [ERROR] electron-builder packaging failed.
  pause
  exit /b 1
)

echo.
echo ============================================================================
echo   BUILD COMPLETE!
echo   Installer generated in: .\release\
echo   Local Offline Data Path: %%APPDATA%%\SGTBPlatinumSchoolERP\
echo   (Updates or uninstalls NEVER delete your school data or backups!)
echo ============================================================================
pause
