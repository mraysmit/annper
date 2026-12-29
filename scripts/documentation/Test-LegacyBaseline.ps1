param(
    [string]$LegacySourceRoot = $env:LEGACY_SOURCE_ROOT
)

# Read-only Gate A comparison. Never regenerate the evidence being checked.
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($LegacySourceRoot)) {
    $localRoot = Join-Path $PSScriptRoot '../../legacy-source.user'
    if (Test-Path -LiteralPath $localRoot -PathType Leaf) {
        $LegacySourceRoot = (Get-Content -LiteralPath $localRoot -Raw).Trim()
    }
}
if ([string]::IsNullOrWhiteSpace($LegacySourceRoot)) {
    throw 'Set LEGACY_SOURCE_ROOT or pass -LegacySourceRoot to verify the reviewed source.'
}
$core = (Resolve-Path -LiteralPath $LegacySourceRoot).ProviderPath
$roots = [ordered]@{
    'GDFramework'    = $core
    'GenData/AppGUI' = (Resolve-Path -LiteralPath (Join-Path (Split-Path -Parent $core) 'GenData/AppGUI')).ProviderPath
}
$baseline = Join-Path $PSScriptRoot '../../baseline'
$checksumFile = Join-Path $baseline 'legacy-source.sha256'
$identity = (Get-Content -LiteralPath (Join-Path $baseline 'legacy-source-manifest.sha256') -Raw).Trim()
$hash = (Get-FileHash -LiteralPath $checksumFile -Algorithm SHA256).Hash.ToLowerInvariant()
if ($identity -cne "$hash *legacy-source.sha256") { throw 'Committed checksum list has the wrong identity.' }

$rows = @(Import-Csv -LiteralPath (Join-Path $baseline 'legacy-file-inventory.csv'))
$checksums = @(Get-Content -LiteralPath $checksumFile)
if (!$rows.Count -or $rows.Count -ne $checksums.Count) { throw 'Inventory and checksum counts disagree or are empty.' }
$expected = @{}
for ($i = 0; $i -lt $rows.Count; $i++) {
    $row = $rows[$i]
    $key = "$($row.Scope)/$($row.RelativePath)"
    if ($checksums[$i] -cne "$($row.SHA256) *$key") { throw "Inventory and checksum list disagree at $key" }
    $expected.Add($key, $row)
}

$differences = [Collections.Generic.List[string]]::new()
$live = @{}
foreach ($scope in $roots.Keys) {
    $root = $roots[$scope]
    $matched = 0
    # Match the file selection used by Build-ControlledArtifacts.ps1.
    foreach ($file in Get-ChildItem -LiteralPath $root -File -Recurse) {
        $relative = [IO.Path]::GetRelativePath($root, $file.FullName).Replace('\', '/')
        $key = "$scope/$relative"
        $row = $expected[$key]
        if (!$row -or $row.RelativePath -cne $relative) {
            $differences.Add("Unexpected file $key")
            continue
        }
        $actual = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        $live.Add($key, $actual)
        if ($actual -cne $row.SHA256 -or $file.Length -ne [long]$row.Length -or $file.Extension -cne $row.Extension) {
            $differences.Add("Changed file or inventory metadata $key")
        } else {
            $matched++
        }
    }
    Write-Output "$scope matched $matched files"
}

# Preserve the recorded order and CRLF bytes regardless of host sort order.
$lines = foreach ($row in $rows) {
    $key = "$($row.Scope)/$($row.RelativePath)"
    if (!$live.ContainsKey($key)) { $differences.Add("Missing file $key") }
    "$($live[$key]) *$key"
}
if ($differences.Count) { throw ($differences -join [Environment]::NewLine) }
$bytes = [Text.Encoding]::UTF8.GetBytes(($lines -join "`r`n") + "`r`n")
$liveHash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
if ($liveHash -cne $hash) { throw "Reconstructed source manifest differs from $hash" }
Write-Output "Verified $($live.Count) files. Manifest SHA-256 $liveHash"
