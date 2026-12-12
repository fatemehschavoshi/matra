@echo off
setlocal
cd /d "%~dp0"
echo MATRA Phase 2 - v1.1.0 Release Candidate
 echo Project directory: %CD%
where dotnet >nul 2>nul
if errorlevel 1 (
  echo .NET SDK 10 is required.
  pause
  exit /b 1
)
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue) { exit 1 } else { exit 0 }"
if errorlevel 1 (
  echo Port 5000 is already in use. Stop the previous MATRA process first.
  pause
  exit /b 1
)
dotnet build "%~dp0Matra.csproj" -c Debug -warnaserror
if errorlevel 1 (
  echo Build failed. See the error above.
  pause
  exit /b 1
)
echo Open http://localhost:5000 after the server starts.
dotnet run --project "%~dp0Matra.csproj" --no-build --launch-profile http
pause
