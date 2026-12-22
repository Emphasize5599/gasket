<#
Collects the truck fuel-use reports whose websites refuse automated downloads.

It opens each report in your normal browser. You click Download, and the script
notices the new PDF, checks it and copies it into one folder under a clear name.
Your original download is left where it is.

Press S to skip a report. Run it again later: reports you already have are skipped.
#>
param(
  [string]$SaveTo = (Join-Path (Split-Path (Split-Path $PSScriptRoot)) 'gasket-research'),
  [string]$Downloads = '',
  [int]$WaitSeconds = 300,
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'

$reports = @(
  @{ File = 'NHTSA-812146-truck-fuel-technology-report-1.pdf'
     Url  = 'https://www.nhtsa.gov/sites/nhtsa.gov/files/812146-commercialmdhd-truckfuelefficiencytechstudy-v2.pdf'
     Tip  = 'Opens as a PDF. Click the download button in the PDF viewer.' }
  @{ File = 'NHTSA-812194-truck-fuel-technology-report-2.pdf'
     Url  = 'https://www.nhtsa.gov/sites/nhtsa.gov/files/812194_commercialmdhdtruckfuelefficiency.pdf'
     Tip  = 'Opens as a PDF. Covers heavy pickups up to big rigs.' }
  @{ File = 'NRC-12845-reducing-truck-fuel-consumption.pdf'
     Url  = 'https://www.nationalacademies.org/publications/12845'
     Tip  = 'Choose the free PDF. The site may ask you to sign in or continue as a guest.' }
  @{ File = 'NCHRP-720-pavement-and-vehicle-operating-costs.pdf'
     Url  = 'https://www.nationalacademies.org/publications/22808'
     Tip  = 'Choose the free PDF. The site may ask you to sign in or continue as a guest.' }
)

if (-not $Downloads) {
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders'
  $Downloads = (Get-ItemProperty $key).'{374DE290-123F-4565-9164-39C4925E467B}'
  if ($Downloads) { $Downloads = [Environment]::ExpandEnvironmentVariables($Downloads) }
  else { $Downloads = Join-Path $HOME 'Downloads' }
}
if (-not (Test-Path -LiteralPath $Downloads)) { throw "Downloads folder not found: $Downloads. Run again with -Downloads and its path." }
New-Item -ItemType Directory -Force -Path $SaveTo | Out-Null

function Test-Pdf([string]$Path) {
  try {
    $s = [IO.File]::Open($Path, 'Open', 'Read', 'None')
    try { $b = New-Object byte[] 4; $n = $s.Read($b, 0, 4) } finally { $s.Close() }
    return ($n -eq 4 -and [Text.Encoding]::ASCII.GetString($b) -eq '%PDF')
  } catch { return $false }
}
function Test-SkipKey {
  try { while ([Console]::KeyAvailable) { if ([Console]::ReadKey($true).Key -eq 'S') { return $true } } } catch { }
  return $false
}

Write-Host "Watching: $Downloads"
Write-Host "Saving to: $SaveTo"
$missing = @()
$i = 0
foreach ($r in $reports) {
  $i++
  $target = Join-Path $SaveTo $r.File
  Write-Host ''
  Write-Host "[$i of $($reports.Count)] $($r.File)"
  if (Test-Path -LiteralPath $target) { Write-Host '  Already saved.'; continue }

  $before = @{}
  Get-ChildItem -LiteralPath $Downloads -Filter *.pdf -File | ForEach-Object { $before[$_.FullName] = $_.LastWriteTimeUtc }
  Write-Host "  $($r.Tip)"
  Write-Host "  $($r.Url)"
  Write-Host '  Waiting for your download. Press S to skip.'
  if (-not $NoBrowser) { Start-Process $r.Url }

  $end = (Get-Date).AddSeconds($WaitSeconds)
  $saved = $false
  while (-not $saved -and (Get-Date) -lt $end) {
    if (Test-SkipKey) { break }
    Start-Sleep -Milliseconds 700
    $new = Get-ChildItem -LiteralPath $Downloads -Filter *.pdf -File |
      Where-Object { $before[$_.FullName] -ne $_.LastWriteTimeUtc } | Sort-Object LastWriteTimeUtc -Descending
    foreach ($f in $new) {
      if (Test-Pdf $f.FullName) {
        Copy-Item -LiteralPath $f.FullName -Destination $target
        Write-Host ("  Saved {0} ({1:N1} MB)" -f $f.Name, ($f.Length / 1MB))
        $saved = $true
        break
      }
    }
  }
  if (-not $saved) { Write-Host '  Skipped.'; $missing += $r.File }
}

Write-Host ''
Write-Host "Done: $($reports.Count - $missing.Count) of $($reports.Count) reports in $SaveTo"
if ($missing) { Write-Host "Still missing: $($missing -join ', '). Run this again to retry." }
Write-Host ''
Write-Host 'Two papers are sold by SAE. Ask your library for them (interlibrary loan is often free to students):'
Write-Host '  10.4271/2014-01-1614  Fuel economy effects of tire pressure, windows, roof and hitch cargo, and trailer'
Write-Host '  SAE 2022-01-0528      Cold-weather and air-density effects on truck fuel use'
