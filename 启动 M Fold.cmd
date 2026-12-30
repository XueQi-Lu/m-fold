@echo off
cd /d "%~dp0"
if exist "release\current\MFold\MFold.exe" (
    start "" /D "%~dp0release\current\MFold" "%~dp0release\current\MFold\MFold.exe"
    exit /b
)
if not exist ".venv\Scripts\pythonw.exe" (
    echo Run: python -m venv .venv
    echo Then: .venv\Scripts\python.exe -m pip install -r requirements.txt
    pause
    exit /b 1
)
start "" ".venv\Scripts\pythonw.exe" app_main.py
