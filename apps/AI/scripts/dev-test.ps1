<#
.SYNOPSIS
    Run the AI service's pytest suite with the provider overrides it requires.

.DESCRIPTION
    Two things make running these tests by hand error-prone, and this script
    exists for both.

    1. PROVIDERS. apps/AI/.env sets LLM_CHAT_PROVIDER=vertex, and pytest loads
       it. Running `pytest` without overrides therefore makes REAL, BILLED
       Vertex calls and takes ~13 minutes instead of ~25 seconds. Reflexion
       uses a separate provider (Exa) that the LLM mock does not cover, so it
       needs its own flag -- forgetting that one is how a "mocked" run still
       hit the network.

    2. INTERPRETER. There is no venv committed to this repo, and `python` on
       PATH does not have the dependencies (rapidfuzz, asyncpg, pydantic v2...).
       The interpreter is resolved below rather than hardcoded, because the
       path it used to be hardcoded to lived in a session-scoped temp
       directory that disappears when that session ends.

.PARAMETER Live
    Do NOT set the mock overrides -- run against the real providers. Use this
    only for deliberate live measurement. It costs real money.

.EXAMPLE
    ./scripts/dev-test.ps1
    Run the whole suite with mocks.

.EXAMPLE
    ./scripts/dev-test.ps1 tests/test_grounding_cache.py -v
    Arguments after the script name are passed straight to pytest.

.EXAMPLE
    $env:LYFTRR_AI_PYTHON = "C:\path\to\python.exe"
    Pin the interpreter explicitly; this always wins over auto-discovery.
#>
[CmdletBinding()]
param(
    [switch]$Live,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$PytestArgs
)

$ErrorActionPreference = 'Stop'
$repoAI = Split-Path -Parent $PSScriptRoot   # apps/AI

function Test-HasDeps([string]$exe) {
    if (-not $exe) { return $false }
    if (-not (Test-Path $exe)) { return $false }
    & $exe -c "import rapidfuzz, pytest" 2>$null
    return ($LASTEXITCODE -eq 0)
}

# Resolution order, most explicit first.
$candidates = @()
if ($env:LYFTRR_AI_PYTHON) { $candidates += $env:LYFTRR_AI_PYTHON }
$candidates += (Join-Path $repoAI ".venv\Scripts\python.exe")
$candidates += (Join-Path $repoAI "venv\Scripts\python.exe")

# Fall back to any venv left in this machine's Claude scratchpad. Session
# directories are named per-session, so glob rather than hardcode -- and take
# the most recently written one, since an older session's venv may be stale.
$scratch = Join-Path $env:LOCALAPPDATA "Temp\claude\C--Dev-Lyftrr"
if (Test-Path $scratch) {
    $candidates += (Get-ChildItem -Path $scratch -Filter "python.exe" -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -like "*scratchpad\venv\Scripts\python.exe" } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -ExpandProperty FullName)
}
$candidates += "python"

$python = $null
foreach ($c in $candidates) {
    if (Test-HasDeps $c) { $python = $c; break }
}

if (-not $python) {
    Write-Error @"
No Python with the AI service's dependencies was found.

Tried, in order:
$($candidates | ForEach-Object { "  $_" } | Out-String)
Fix it one of these ways:
  1. Point at an existing interpreter:
       `$env:LYFTRR_AI_PYTHON = "C:\path\to\python.exe"
  2. Create a venv in the repo (gitignored) and install the requirements:
       python -m venv apps/AI/.venv
       apps/AI/.venv/Scripts/python.exe -m pip install -r apps/AI/requirements.txt
"@
    exit 1
}

Write-Host "interpreter : $python" -ForegroundColor DarkGray

if ($Live) {
    Write-Host "providers   : LIVE - this makes real, billed calls" -ForegroundColor Yellow
} else {
    # All four are required. TRAJECTORY_REFLEXION_ENABLED is separate because
    # reflexion calls Exa, which the LLM mock does not intercept.
    $env:LLM_CHAT_PROVIDER = "mock"
    $env:LLM_EMBEDDING_PROVIDER = "mock"
    $env:LLM_TRACING_ENABLED = "false"
    $env:TRAJECTORY_REFLEXION_ENABLED = "false"
    Write-Host "providers   : mock (chat, embedding, tracing off, reflexion off)" -ForegroundColor DarkGray
}

if (-not $PytestArgs -or $PytestArgs.Count -eq 0) {
    $PytestArgs = @("-q", "-p", "no:randomly")
}

Push-Location $repoAI
try {
    & $python -m pytest @PytestArgs
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
