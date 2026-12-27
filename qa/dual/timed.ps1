# PS 7, Windows x64. A timer is paired with its own process and released on every exit.
param(
  [Parameter(Mandatory)][ValidateSet('delay','suites','pressure','probe','independent','window')][string]$Phase,
  [Parameter(Mandatory)][string]$RunRoot,
  [Parameter(Mandatory)][string]$Pin
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $RunRoot).Path
$work=(Resolve-Path -LiteralPath (Join-Path $root 'src/workshop')).Path
if ((Get-Location).Path -ne $work -or $Pin -cnotmatch '^[a-f0-9]{64}$'){throw 'Invalid timed host'}
$receipt=Join-Path $root 'candidate.json'
$timer=Join-Path $root "logs/$Phase-timer.log"
$driver=Join-Path $PSScriptRoot 'realtime.mjs'
& ./experiments/dispatch-timer.ps1 -LogPath $timer -Action {
  if($Phase -eq 'probe' -or $Phase -eq 'window'){
    $probe=($Phase -eq 'probe')
    $folder=if($probe){'touch-check-env'}else{'touch-independent'}
    & ./experiments/touch-window.ps1 -Run $folder -Candidate $receipt -Pin $Pin -ProbeOnly:$probe
  }else{
    & node $driver $Phase $root
    if($LASTEXITCODE){throw "Failed $Phase"}
  }
}
