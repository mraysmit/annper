# Keep the inventory outside the release. Re-enumerate it to catch extra as well as changed files.
function Get-DistributionManifest([string]$Directory) {
    [string[]]$paths = Get-ChildItem -LiteralPath $Directory -Recurse -Force -File | ForEach-Object {
        $path = [IO.Path]::GetRelativePath($Directory, $_.FullName).Replace('\','/')
        if ($_.LinkType -or $path -notmatch '^(host|worker)/' -or
            $path -match 'prototype|node_modules|testcontainers|playwright|junit|\.env($|\.)|\.(pem|key|pfx)$') {
            throw "Unexpected release file $path"
        }
        $path
    }
    if (!$paths) { throw "Empty release $Directory" }
    [Array]::Sort($paths, [StringComparer]::Ordinal)
    foreach ($path in $paths) {
        '{0}  {1}' -f (Get-FileHash -LiteralPath "$Directory/$path").Hash.ToLowerInvariant(), $path
    }
}

function Assert-Distribution([string]$Directory) {
    $expected = Get-Content -LiteralPath "$Directory.sha256"
    $actual = Get-DistributionManifest $Directory
    if (Compare-Object $expected $actual -CaseSensitive) { throw "Release files differ from $Directory.sha256" }
}
