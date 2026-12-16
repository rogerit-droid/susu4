$ErrorActionPreference = 'Stop'
$ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
$PY = Get-Command python -ErrorAction SilentlyContinue
$GIT = Get-Command git -ErrorAction SilentlyContinue

if (-not $PY) { throw 'Python 3.11+ is required. Install Python before deploying the Space.' }
if (-not $GIT) { throw 'Git is required. Install Git for Windows and reopen PowerShell.' }

$PYVER = & $PY.Source -c "import sys; print('.'.join(map(str, sys.version_info[:3])))"
if ([version]$PYVER -lt [version]'3.11') {
    throw "Python 3.11+ is required. Current version: $PYVER"
}

Write-Host '========== ACE-Step 1.5 PRIVATE ZERO-GPU SPACE ==========' -ForegroundColor Cyan
Write-Host 'This script uses your existing Hugging Face CLI login.'
Write-Host 'It never asks you to paste a token into this script or Git.'
Write-Host ''

& $PY.Source -m pip install --upgrade huggingface_hub
if ($LASTEXITCODE -ne 0) { throw 'Could not install huggingface_hub / the HF CLI.' }

$SCRIPTS = & $PY.Source -c "import sysconfig; print(sysconfig.get_path('scripts'))"
if ($SCRIPTS -and ($env:PATH -notlike "*$SCRIPTS*")) { $env:PATH = "$SCRIPTS;$env:PATH" }

$HF = Get-Command hf -ErrorAction SilentlyContinue
if (-not $HF) {
    throw 'The hf command is not on PATH. Close and reopen PowerShell, then run: hf auth login'
}

& $HF.Source auth whoami
if ($LASTEXITCODE -ne 0) {
    throw 'Hugging Face CLI login is required. Run: hf auth login'
}

& $PY.Source (Join-Path $ROOT 'deploy_space.py')
if ($LASTEXITCODE -ne 0) {
    throw 'Space deployment did not complete. Read the Python error above; no Vercel or Production settings were changed.'
}
