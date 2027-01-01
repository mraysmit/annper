#Requires -Version 7.4
# Run from a full clone. No checkout, staging or reset of the developer's worktree.
[CmdletBinding()]
param([string]$PreviousRun)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path "$PSScriptRoot/../..").Path
if ($PreviousRun) { $PreviousRun = (Resolve-Path -LiteralPath $PreviousRun).Path }
$builder = 'maven:3.9.11-eclipse-temurin-25@sha256:407c4423cec0cf2981055bc2c6c0dc211d9605b6669279b95997f2d1c7e91e2c'
$postgres = 'postgres@sha256:6b82e2d3451fb17269ec8993e3aaad8e02f8d729c8c207a0a3cb83a3e938b6b8'
$id = [guid]::NewGuid().ToString('N').Substring(0,12)
$run = (New-Item -ItemType Directory "$root/artifacts/d1-$id").FullName
Write-Host "Release evidence in $run"

function New-Distribution([string]$Name, [string]$Archive) {
    $out = (New-Item -ItemType Directory "$run/$Name").FullName
    # Only dependency downloads survive. There is no host source tree or Docker socket in the builder.
    $build = @'
set -eu
mkdir /build
cd /build
tar -xf /input.tar
mvn -B -ntp -T 2 -Dmaven.repo.local=/cache/m2 clean package -DskipTests
for program in host worker; do
    cp -R "server/$program/target/quarkus-app" "/out/$program"
done
'@
    Write-Host "Packaging $Name"
    docker run --rm --platform linux/amd64 --mount "type=bind,source=$Archive,target=/input.tar,readonly" `
        --mount "type=bind,source=$out,target=/out" --volume annper-d1-cache:/cache `
        --env npm_config_cache=/cache/npm $builder sh -ec ($build.Replace("`r","")) *> "$run/$Name.log"
    foreach ($program in 'host','worker') {
        if (!(Test-Path "$out/$program/quarkus-run.jar" -PathType Leaf)) { throw "Missing $program launcher" }
    }
}

$originalBrowser = $env:ANNPER_BROWSER
Push-Location $root
try {
    $tools = (mvn -v) -join "`n"
    if ($tools -notmatch 'Apache Maven 3\.9\.11 ' -or $tools -notmatch 'Java version: 25[.,]') {
        throw 'The test runner requires Maven 3.9.11 on JDK 25.'
    }
    $programFiles = $env:ProgramW6432 ?? $env:ProgramFiles
    $chrome = Get-Item -LiteralPath ($originalBrowser ?? "$programFiles/Google/Chrome/Application/chrome.exe")
    $env:ANNPER_BROWSER = $chrome.FullName
    $browser = $chrome.VersionInfo.ProductVersion
    if ($browser -ne '159.0.8154.113') {
        throw 'Set ANNPER_BROWSER to Chrome 159.0.8154.113 for the pinned release check.'
    }
    @($tools, "Chrome $browser", (docker compose version), (docker version --format '{{.Server.Version}}')) |
        Set-Content "$run/runner.txt"
    $source = (New-Item -ItemType Directory "$run/source").FullName
    $files = git -c core.quotepath=false ls-files --cached --others --exclude-standard -- pom.xml server ui
    foreach ($file in $files) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { continue }
        if ($file -match '(^|/)(target|node_modules|\.env[^/]*|prototype|spikes)(/|$)' -or
            (Get-Item -LiteralPath $file).LinkType) { throw "Unexpected build input $file" }
        [void][IO.Directory]::CreateDirectory((Split-Path "$source/$file"))
        Copy-Item -LiteralPath $file -Destination "$source/$file"
    }
    tar -cf "$run/source.tar" -C $source pom.xml server ui
    # Reference CSS stays outside the source archive and the shipped packages.
    $reference = '../unify/ui-mockup/presentation/workbench.css'
    if (Test-Path $reference) {
        $dir = New-Item -ItemType Directory "$run/unify/ui-mockup/presentation" -Force
        Copy-Item $reference $dir.FullName
    }
    # Keep review inputs beside the test sources, outside the distribution archive.
    $reviewFiles = 'scripts/release/contracts.json','tests/contracts/Test-OperationsHub.mjs',
        'tests/fixtures/operations-hub.mjs','docs/IMPLEMENTATION_PLAN.md','docs/generated/annper-requirements-traceability.md'
    $reviewHashes = [ordered]@{}
    foreach ($file in $reviewFiles) {
        [void][IO.Directory]::CreateDirectory((Split-Path "$source/$file"))
        Copy-Item -LiteralPath $file -Destination "$source/$file"
        $reviewHashes[$file] = (Get-FileHash "$source/$file").Hash
    }
    $contracts = Get-Content "$source/scripts/release/contracts.json" -Raw | ConvertFrom-Json
    $api = Get-Content "$source/server/host/src/main/openapi/openapi.json" -Raw | ConvertFrom-Json
    if ($contracts.api -cne $api.info.version -or !$api.paths.'/api/v1/values/validate'.post -or
        $api.paths.'/api/v1/session'.get.operationId -cne 'readSession') {
        throw 'The contract manifest and the packaged API baseline disagree.'
    }
    $record = [ordered]@{
        baseCommit = git rev-parse HEAD
        sourceSHA256 = (Get-FileHash "$run/source.tar").Hash
        builder = $builder
        postgres = $postgres
        api = $api.info.version
        contracts = $contracts
        reviewSHA256 = $reviewHashes
    }
    $record | ConvertTo-Json | Set-Content "$run/inputs.json"

    New-Distribution candidate "$run/source.tar"
    New-Distribution repeat "$run/source.tar"
    . "$PSScriptRoot/Distribution.ps1"
    foreach ($name in 'candidate','repeat') {
        Get-DistributionManifest "$run/$name" | Set-Content "$run/$name.sha256"
    }
    if ((Get-FileHash "$run/repeat.sha256").Hash -ne (Get-FileHash "$run/candidate.sha256").Hash) {
        throw 'A second clean build produced different files. Compare repeat.sha256 and candidate.sha256.'
    }
    Write-Host 'Running the full suite against the candidate distribution'
    Set-Location $source
    mvn -B -ntp -T 1C clean verify "-Dannper.test.release=$run/candidate" "-Dannper.test.postgres=$postgres" *> "$run/verify.log"
    & ./ui/target/frontend/node/node.exe --test tests/contracts/Test-OperationsHub.mjs *> "$run/contracts.log"
    $required = 'PostgresProviderTest','OperationsHubTest','PostgresStoreTest','PostgresStudioTest',
        'WebServerIT','BrowserSignInIT','KeycloakIT','HubJourneyIT','ScheduledPublicationIT',
        'HubReadCacheTest','PlatformDatabaseIT','WorkerIT','SettingsIT'
    foreach ($suite in $required) {
        $reports = Get-ChildItem "server/*/target/*-reports/TEST-*.$suite.xml"
        if (@($reports).Count -ne 1) { throw "Missing test report for $suite" }
        $report = ([xml](Get-Content $reports.FullName -Raw)).testsuite
        if ([int]$report.tests -lt 1 -or [int]$report.skipped -ne 0 -or
            [int]$report.failures -ne 0 -or [int]$report.errors -ne 0) { throw "Incomplete suite $suite" }
        $tested = $report.properties.property | Where-Object name -eq 'annper.test.release'
        if ($tested.value -ne "$run/candidate") { throw "Missing candidate path in $suite" }
    }
    Set-Location $root
    Assert-Distribution "$run/candidate"
    Get-FileHash "$run/inputs.json","$run/repeat.sha256","$run/candidate.sha256" |
        Select-Object -ExpandProperty Hash | Set-Content "$run/verified.sha256"
    & "$PSScriptRoot/Test-Deployment.ps1" -Run $run -PreviousRun $PreviousRun
} finally {
    $env:ANNPER_BROWSER = $originalBrowser
    Pop-Location
}
