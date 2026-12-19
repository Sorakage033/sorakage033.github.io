@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0.."
set "PYTHONUTF8=1"
set "PYTHONDONTWRITEBYTECODE=1"
set "VENV=%LOCALAPPDATA%\SorakageGallery\venv"
set "PY=%VENV%\Scripts\python.exe"
if not exist "%PY%" goto install
"%PY%" -c "from importlib.metadata import version; assert version('trustmark')=='0.9.2' and version('pillow')=='13.0.0'" >nul 2>&1
if not errorlevel 1 goto start

:install
set "UV=uv.exe"
if exist "%USERPROFILE%\.local\bin\uv.exe" set "UV=%USERPROFILE%\.local\bin\uv.exe"
"%UV%" --version >nul 2>&1
if errorlevel 1 (
  echo Please install uv first. See _studio\README.md
  pause
  exit /b 1
)
if not exist "%PY%" "%UV%" venv --no-project --managed-python --python 3.12 "%VENV%"
if errorlevel 1 goto failed
"%UV%" pip install --python "%PY%" --only-binary=torch,torchvision -r "_studio\requirements.txt"
if errorlevel 1 goto failed

:start
if /i "%~1"=="--check" (
  "%PY%" "_studio\watermark.py"
  if errorlevel 1 exit /b 1
  exit /b 0
)
"%PY%" "_studio\studio.py"
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
