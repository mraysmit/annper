#Requires -Version 7.4
# Scan a completed D1 rehearsal with the local Trivy databases. Keep reports in artifacts.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Run)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
. "$PSScriptRoot/Distribution.ps1"
$Run = (Resolve-Path -LiteralPath $Run).Path
$actual = Get-FileHash "$Run/inputs.json","$Run/repeat.sha256","$Run/candidate.sha256" |
    Select-Object -ExpandProperty Hash
if (Compare-Object (Get-Content "$Run/verified.sha256") $actual -CaseSensitive -SyncWindow 0) {
    throw 'The inputs or manifests differ from the verified run.'
}
Assert-Distribution "$Run/candidate"
$inputs = Get-Content "$Run/inputs.json" -Raw | ConvertFrom-Json
if ((Get-FileHash "$Run/source.tar").Hash -ne $inputs.sourceSHA256) { throw 'Source archive changed.' }

$out = (New-Item -ItemType Directory "$Run/security-$([guid]::NewGuid().ToString('N').Substring(0,8))").FullName
$scan = (New-Item -ItemType Directory "$out/scan").FullName
tar -xf "$Run/source.tar" -C $scan
Copy-Item -LiteralPath $PSScriptRoot -Destination "$scan/release" -Recurse
foreach ($name in 'candidate.log','repeat.log','verify.log','annper-*.log','annper-*.jsonl') {
    $logs = Get-ChildItem -LiteralPath $Run -File -Filter $name
    if (!$logs) { throw "Missing rehearsal evidence $name" }
    $logs | Copy-Item -Destination $scan
}
Get-ChildItem -LiteralPath $Run -File -Filter 'profile-*' | Copy-Item -Destination $scan

$container = 'run','--rm','--network','none','--volume','annper-d1-trivy:/root/.cache/trivy',
    '--mount',"type=bind,source=$scan,target=/scan,readonly",
    '--mount',"type=bind,source=$Run/candidate,target=/candidate,readonly",'aquasec/trivy:0.72.0'
$offline = '--offline-scan','--skip-db-update','--skip-java-db-update','--format','json'
$vuln = '--scanners','vuln','--list-all-pkgs','--severity','HIGH,CRITICAL'
Write-Host "Private reports in $out"
docker @container version > "$out/version.txt"
docker @container fs @offline --scanners secret /scan > "$out/secret.json"
docker @container fs @offline @vuln --include-dev-deps --skip-files pom.xml /scan/ui > "$out/ui.json"
docker @container rootfs @offline @vuln /candidate > "$out/java.json"

$secret = Get-Content "$out/secret.json" -Raw | ConvertFrom-Json -AsHashtable
$ui = Get-Content "$out/ui.json" -Raw | ConvertFrom-Json -AsHashtable
$java = Get-Content "$out/java.json" -Raw | ConvertFrom-Json -AsHashtable
if (!$secret.Results -or $ui.Results.Packages.Name -notcontains 'vite' -or
    $ui.Results.Packages.Name -notcontains 'react-router' -or $ui.Results.Packages.Name -notcontains 'vitest') {
    throw 'Missing source, browser or development scan coverage.'
}
foreach ($program in 'host','worker') {
    if (!($java.Results.Packages.FilePath -like "$program/*")) { throw "Missing Java packages for $program" }
}
$findings = @(@($ui.Results.Vulnerabilities) + @($java.Results.Vulnerabilities) | Where-Object { $_ })
$secrets = @($secret.Results.Secrets | Where-Object { $_ })
Write-Host "UI packages $($ui.Results.Packages.Count), Java packages $($java.Results.Packages.Count)"
foreach ($item in $findings) {
    Write-Host "$($item.Severity) $($item.PkgName) $($item.InstalledVersion) $($item.VulnerabilityID)"
}
if ($findings.Count -or $secrets.Count) {
    throw "Review $($findings.Count) high or critical matches and $($secrets.Count) secret detections."
}
