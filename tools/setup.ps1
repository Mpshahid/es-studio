# Sets up ES Studio inside its own folder: packages, the narrator's voice and the listener. Nothing is changed anywhere else,
# except that Whisper keeps its model in your user folder (.cache\huggingface).
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Split-Path $PSScriptRoot -Parent; Set-Location $root
function Say($t) { Write-Host ''; Write-Host $t -ForegroundColor Cyan }
function Stop-Setup($t) { Write-Host ''; Write-Host $t -ForegroundColor Yellow; exit 1 }
function Test-Tool($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }

Say 'Checking the three programs ES Studio needs'
$missing = @()
if (-not (Test-Tool node) -or [int]((node --version) -replace '^v(\d+).*', '$1') -lt 22) { $missing += 'Node.js 22 or newer:   winget install OpenJS.NodeJS.LTS' }
if (-not (Test-Tool ffmpeg)) { $missing += 'FFmpeg:                winget install Gyan.FFmpeg' }
$python = $null
foreach ($try in @(@('py', '-3.13'), @('py', '-3.12'), @('py', '-3.11'), @('python'))) {
  if ($python -or -not (Test-Tool $try[0])) { continue }
  $more = @($try | Select-Object -Skip 1)
  try { $v = & $try[0] @more -c "import sys; print(sys.version_info[0] * 100 + sys.version_info[1])" 2>$null } catch { $v = 0 }
  if ([int]"0$v" -ge 311 -and [int]"0$v" -le 313) { $python = $try }
}
if (-not $python) { $missing += 'Python 3.11 to 3.13:   winget install Python.Python.3.13' }
if ($missing) { Stop-Setup ("Install these first, open a new window, and run this again:`n`n  " + ($missing -join "`n  ")) }

Say 'Installing the packages'
npm install --no-audit --no-fund
if ($LASTEXITCODE) { Stop-Setup 'The packages could not be installed. Check your internet connection and run this again.' }

Say 'Preparing the narrator'
$venv = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $venv)) { $more = @($python | Select-Object -Skip 1); & $python[0] @more -m venv .venv; if ($LASTEXITCODE) { Stop-Setup 'Python could not be prepared.' } }
& $venv -m pip install --disable-pip-version-check -r requirements.txt
if ($LASTEXITCODE) { Stop-Setup 'The narrator could not be installed. Check your internet connection and run this again.' }

New-Item -ItemType Directory -Force voices | Out-Null
$from = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0'
foreach ($f in 'kokoro-v1.0.onnx', 'voices-v1.0.bin') {
  $to = Join-Path $root "voices\$f"
  if (Test-Path $to) { continue }
  Say "Downloading $f"
  curl.exe -L --fail --retry 3 -o "$to.part" "$from/$f"
  if ($LASTEXITCODE) { Stop-Setup "$f could not be downloaded. Run this again later." }
  Move-Item "$to.part" $to
}

$env:HF_HUB_VERBOSITY = 'error'; $env:HF_HUB_DISABLE_SYMLINKS_WARNING = '1'
Say 'Downloading the listener that times the captions'
& $venv -c "from faster_whisper import WhisperModel; WhisperModel('small.en', device='cpu', compute_type='int8')"
if ($LASTEXITCODE) { Stop-Setup 'The listener could not be downloaded. Run this again later.' }

Say 'ES Studio is ready. Open "Start".'
