@echo off
setlocal enabledelayedexpansion
title SGTB Platinum School ERP - Android APK Builder

echo ============================================================================
echo   SHRI GURU TEG BAHADUR PLATINUM SCHOOL, BARAPURA, PILIBHIT
echo   Android APK Builder (Trusted Web Activity - Chrome & Google Sign-In Ready)
echo ============================================================================
echo.

where java >nul 2>nul
if errorlevel 1 (
  echo [INFO] Java 17 JDK not detected on this PC.
  echo.
  echo Easy Cloud Option (Recommended - No Android Studio Needed!):
  echo   1. Push this folder to a GitHub repository.
  echo   2. Open GitHub Repo -^> Actions -^> "Build Android APK" -^> "Run workflow".
  echo   3. Download "SGTB-Platinum-School-ERP-Android-APK.zip" in 2-3 minutes!
  echo.
  echo Or install instant Android app directly from Chrome on mobile:
  echo   Open https://sgtb-platinum-school-erp.ai.studio -^> tap "Install App".
  pause
  exit /b 1
)

where gradle >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Gradle is required for local APK build ^(or use GitHub Actions workflow^).
  echo Recommended: Push to GitHub and run "Build Android APK" workflow in Actions tab.
  pause
  exit /b 1
)

if not defined ANDROID_HOME (
  if exist "%LOCALAPPDATA%\Android\Sdk" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
)

if not defined ANDROID_HOME (
  echo [ERROR] ANDROID_HOME not found. Install Android Studio SDK or use GitHub Actions cloud APK build!
  pause
  exit /b 1
)

echo [1/2] Building Android APK from android-twa...
pushd android-twa
call gradle assembleDebug --no-daemon
if errorlevel 1 (
  popd
  echo [ERROR] Gradle APK build failed.
  pause
  exit /b 1
)
popd

echo [2/2] Copying SGTB-Platinum-School-ERP.apk...
if not exist "release-apk" mkdir "release-apk"
copy /Y "android-twa\app\build\outputs\apk\debug\app-debug.apk" "release-apk\SGTB-Platinum-School-ERP.apk" >nul

echo.
echo ============================================================================
echo   ANDROID APK BUILD COMPLETE!
echo   APK saved at: .\release-apk\SGTB-Platinum-School-ERP.apk
echo   Transfer via USB or WhatsApp to any Android phone and install.
echo ============================================================================
pause
