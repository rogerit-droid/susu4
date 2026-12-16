$ErrorActionPreference = 'Stop'
$ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
$PY = Get-Command python -ErrorAction SilentlyContinue
if (-not $PY) { throw 'Python 3.11+ is required. Install Python before deploying the Space.' }

Write-Host '========== ACE-Step 1.5 PRIVATE ZERO-GPU SPACE ==========' -ForegroundColor Cyan
Write-Host 'This script uses your existing Hugging Face CLI login. It never asks you to paste a token into this script.'
Write-Host 'If you are not logged in, run: hf auth login'
Write-Host ''

& hf auth whoami
if ($LASTEXITCODE -ne 0) {
    throw 'Hugging Face CLI login is required. Run: hf auth login'
}

& $PY.Source -m pip install --upgrade huggingface_hub
if ($LASTEXITCODE -ne 0) { throw 'Could not install huggingface_hub.' }

& $PY.Source (Join-Path $ROOT 'deploy_space.py')
if ($LASTEXITCODE -ne 0) {
    throw 'Space deployment did not complete. Read the Python error above; no Vercel or Production settings were changed.'
}
