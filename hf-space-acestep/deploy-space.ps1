$ErrorActionPreference = 'Stop'
$ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
$PY = Get-Command python -ErrorAction SilentlyContinue

if (-not $PY) {
    throw 'Python 3.11+ is required. Install Python from https://www.python.org/downloads/ and reopen PowerShell.'
}

$PYVER = & $PY.Source -c "import sys; print('.'.join(map(str, sys.version_info[:3])))"
if ([version]$PYVER -lt [version]'3.11') {
    throw "Python 3.11+ is required. Current version: $PYVER"
}

Write-Host '========== PRIVATE ACE-STEP 1.5 ZERO-GPU SPACE ==========' -ForegroundColor Cyan
Write-Host 'This uses the Hugging Face login already stored on this computer.'
Write-Host 'No token is requested in this script, printed, or saved to this repository.'
Write-Host 'The script will never select paid GPU hardware.'
Write-Host ''

& $PY.Source -m pip install --upgrade "huggingface_hub>=0.36.0"
if ($LASTEXITCODE -ne 0) {
    throw 'Could not install huggingface_hub. No Space was created.'
}

$SCRIPTS = & $PY.Source -c "import sysconfig; print(sysconfig.get_path('scripts'))"
if ($SCRIPTS -and ($env:PATH -notlike "*$SCRIPTS*")) {
    $env:PATH = "$SCRIPTS;$env:PATH"
}

$HF = Get-Command hf -ErrorAction SilentlyContinue
if (-not $HF) {
    throw 'The hf command is unavailable. Reopen PowerShell after installing huggingface_hub.'
}

& $HF.Source auth whoami
if ($LASTEXITCODE -ne 0) {
    throw 'Hugging Face login required. Run: hf auth login'
}

& $PY.Source (Join-Path $ROOT 'deploy_space.py')
if ($LASTEXITCODE -ne 0) {
    throw 'Deployment stopped. Read the error above. No paid hardware or Vercel Production settings were changed.'
}
