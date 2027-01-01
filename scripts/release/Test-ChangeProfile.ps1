#Requires -Version 7.4
# Run separately from packaging so the performance sample does not include a competing build.
[CmdletBinding(DefaultParameterSetName='Changes')]
param([Parameter(Mandatory)][string]$Run,
    [Parameter(ParameterSetName='Cleanup')][switch]$Cleanup,
    [Parameter(ParameterSetName='Reads')][switch]$Reads)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
. "$PSScriptRoot/Distribution.ps1"
$Run = (Resolve-Path -LiteralPath $Run).Path
$actual = Get-FileHash "$Run/inputs.json","$Run/repeat.sha256","$Run/candidate.sha256" | Select-Object -ExpandProperty Hash
if (Compare-Object (Get-Content "$Run/verified.sha256") $actual -CaseSensitive -SyncWindow 0) {
    throw 'The inputs or manifests differ from the verified run.'
}
Assert-Distribution "$Run/candidate"
$inputs = Get-Content "$Run/inputs.json" -Raw | ConvertFrom-Json
$id = [guid]::NewGuid().ToString('N').Substring(0,12)
$suite = if ($Cleanup) { 'CleanupProfile' } elseif ($Reads) { 'InteractiveReadProfile' } else { 'InteractiveChangeProfile' }
$sampleFile = if ($Cleanup) { 'cleanup-profile.json' } elseif ($Reads) { 'read-profile.json' } else { 'change-profile.json' }
$log = "$Run/profile-$id.log"
$result = "$Run/profile-$id.json"
$previousBrowser = $env:ANNPER_BROWSER
Push-Location "$PSScriptRoot/../.."
try {
    $chrome = Get-Item -LiteralPath ($previousBrowser ?? "$env:ProgramW6432/Google/Chrome/Application/chrome.exe")
    if ($chrome.VersionInfo.ProductVersion -ne '159.0.8154.113') { throw 'Use the pinned Chrome from Test-Release.ps1.' }
    $env:ANNPER_BROWSER = $chrome.FullName
    $test = 'server/host/src/test/java/dev/mars/annper/acceptance'
    $files = @("$test/$suite.java","$test/HubJourneyIT.java","$test/Program.java")
    if ($Reads) { $files += "$test/InteractiveChangeProfile.java" }
    $runner = Get-FileHash $files | Select-Object -ExpandProperty Hash
    $start = [DateTime]::UtcNow
    Write-Host "Measuring the packaged candidate. Log in $log"
    # The pinned distribution serves its own UI. Only the Java test harness needs compilation.
    try {
        $PSNativeCommandUseErrorActionPreference = $false
        mvn -B -ntp -T 2 verify "-Dskip.npm=true" "-Dskip.installnodenpm=true" "-Dtest=HubSchemaTest" `
            "-Dsurefire.failIfNoSpecifiedTests=false" "-Dit.test=$suite" `
            "-Dannper.test.release=$Run/candidate" "-Dannper.test.postgres=$($inputs.postgres)" *> $log
        $status = $LASTEXITCODE
    } finally {
        $PSNativeCommandUseErrorActionPreference = $true
    }
    Assert-Distribution "$Run/candidate"
    $sample = Get-Item -LiteralPath "server/host/target/$sampleFile" -ErrorAction SilentlyContinue
    if (!$sample -or $sample.LastWriteTimeUtc -lt $start) { throw "No new measurement. See $log" }
    $data = Get-Content -LiteralPath $sample.FullName -Raw | ConvertFrom-Json
    [ordered]@{
        started = $start.ToString('o')
        candidateManifest = (Get-FileHash "$Run/candidate.sha256").Hash
        testSources = $runner
        suite = $suite
        exitCode = $status
        profile = $data
    } | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $result
    if ($Reads) {
        Write-Host "Read profile measured $($data.rows) rows in pages of $($data.pageSize). Evidence in $result"
        if ($status -ne 0 -or $data.rows -ne 10000) { throw "Read profile failed. See $log" }
    } elseif ($Cleanup) {
        Write-Host "Cleanup profile measured $($data.snapshots[-1].operations) operations. Evidence in $result"
        if ($status -ne 0 -or $data.snapshots[-1].operations -ne 1000) { throw "Cleanup profile failed. See $log" }
    } else {
        Write-Host "Change p95 $($data.changeP95Micros / 1000) ms. Evidence in $result"
        if ($status -ne 0 -or $data.changeP95Micros -gt 2000000) { throw "Change profile failed. See $log" }
    }
} finally {
    $env:ANNPER_BROWSER = $previousBrowser
    Pop-Location
}
