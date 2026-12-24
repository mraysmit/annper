#Requires -Version 7.4
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Run)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
. "$PSScriptRoot/Distribution.ps1"
$Run = (Resolve-Path -LiteralPath $Run).Path
$inputs = Get-Content "$Run/inputs.json" -Raw | ConvertFrom-Json
$actual = Get-FileHash "$Run/inputs.json","$Run/previous.sha256","$Run/candidate.sha256" | Select-Object -ExpandProperty Hash
if (Compare-Object (Get-Content "$Run/verified.sha256") $actual -CaseSensitive -SyncWindow 0) {
    throw 'The inputs or distributions do not match the verified run.'
}
Assert-Distribution "$Run/candidate"
Assert-Distribution "$Run/previous"

# Every run owns a fresh Compose project. No external networks, named data volumes or fixed ports.
$project = 'annper-' + [guid]::NewGuid().ToString('N').Substring(0,12)
$compose = @('compose','--project-name',$project,'--file',"$PSScriptRoot/compose.yaml")
$log = "$Run/$project.log"
$evidence = "$Run/$project.jsonl"

function Invoke-Database([string]$Database, [string]$Sql) {
    $result = $Sql | docker @compose exec -T $Database psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d $Database
    return ($result -join "`n").Trim()
}

function Start-Distribution([string]$Name, [int]$Generation) {
    Assert-Distribution "$Run/$Name"
    $env:D1_RELEASE = $Name
    Write-Host "Starting $Name (deployment $Generation)"
    docker @compose up -d --no-deps --force-recreate host worker *>> $log
    foreach ($program in 'host','worker') {
        # Verify every mounted byte, from inside each non-root process's read-only filesystem.
        $hashes = Get-Content "$Run/$Name.sha256" | Where-Object { $_ -match "  $program/" }
        if (!$hashes) { throw "Empty $program manifest" }
        ($hashes -replace "  $program/",'  ') | docker @compose exec -T $program sh -ec "tr -d '\r' | sha256sum --check --quiet -"
    }
    $endpoint = 'http://' + (docker @compose port host 8080).Trim()
    $deadline = [DateTime]::UtcNow.AddSeconds(75)
    do {
        if ([DateTime]::UtcNow -gt $deadline) { throw "Timed out checking $Name readiness and fresh worker" }
        Start-Sleep -Seconds 1
        try {
            $ready = Invoke-RestMethod "$endpoint/api/v1/health/ready" -TimeoutSec 4
        } catch [System.Net.Http.HttpRequestException], [Microsoft.PowerShell.Commands.HttpResponseException] {
            continue
        }
        # A recent heartbeat of the previous worker can still satisfy /well.
        if ($ready.status -eq 'UP' -and (Invoke-Database platform 'select count(*) from worker;') -eq "$Generation") { break }
    } while ($true)
    foreach ($check in 'live','ready','well') {
        $health = Invoke-RestMethod "$endpoint/api/v1/health/$check" -TimeoutSec 5
        if ($health.status -ne 'UP') { throw "Unhealthy $check on $Name" }
    }
    foreach ($page in 'workspace','studio') {
        $html = Invoke-WebRequest "$endpoint/$page/" -TimeoutSec 5
        if ($html.Content -notmatch "<title>annper · $page</title>") { throw "Missing $page" }
    }
    $api = Invoke-WebRequest "$endpoint/api/v1/openapi" -Headers @{Accept='application/json'} -SkipHttpErrorCheck -TimeoutSec 5
    if ($Name -eq 'candidate') {
        if ($api.StatusCode -ne 200 -or ($api.Content | ConvertFrom-Json).info.version -ne $inputs.api) {
            throw 'The deployed API version differs from the tested contract.'
        }
    } elseif ($api.StatusCode -ne 404) { throw 'Expected the pre-API version of the host.' }

    if ($Generation -eq 1) {
        # One unsettled platform operation and one durable provider receipt must survive both swaps.
        Invoke-Database platform @'
insert into publication(application,revision,latest_version) values ('rehearsal',1,1);
insert into definition_version(application,version,digest,content,created_by,correlation_id)
    values ('rehearsal',1,repeat('a',64),'test','release',gen_random_uuid());
insert into operation(id,subject,application,version,publication_revision,scope,key,input_digest,correlation_id)
    values ('11111111-1111-4111-8111-111111111111','release','rehearsal',1,1,'test',
            '22222222-2222-4222-8222-222222222222',repeat('b',64),gen_random_uuid());
'@
    }
    $platform = Invoke-Database platform @'
select count(*) from operation where id='11111111-1111-4111-8111-111111111111'
    and outcome='IN_PROGRESS' and settled_at is null and to_regnamespace('annper_evidence') is null;
'@
    $business = Invoke-Database business @'
select count(*) from annper_evidence.receipt join annper_evidence.changed_row using(operation_id)
    where operation_id='11111111-1111-4111-8111-111111111111' and input_digest=repeat('b',64)
    and row_count=1 and ordinal=0 and row_id=42 and row_version=2 and to_regclass('public.operation') is null;
'@
    if ($platform -ne '1' -or $business -ne '1') { throw 'Recovery data changed or the databases are mixed.' }
    Assert-Distribution "$Run/$Name"
    [ordered]@{
        time = [DateTime]::UtcNow.ToString('o')
        deployment = $Generation
        release = $Name
        manifest = (Get-FileHash "$Run/$Name.sha256").Hash
        health = 'live, ready, well'
        workerStarts = $Generation
        openApiStatus = $api.StatusCode
        pendingOperations = [int]$platform
        receipts = [int]$business
    } | ConvertTo-Json -Compress | Add-Content $evidence
}

$settings = @{
    D1_JAVA = $inputs.builder
    D1_POSTGRES = $inputs.postgres
    D1_DISK = $Run.Replace('\','/')
    D1_RELEASE = 'previous'
    D1_STORE_PASSWORD = [guid]::NewGuid().ToString('N')
    D1_PLATFORM_ADMIN = [guid]::NewGuid().ToString('N')
    D1_BUSINESS_ADMIN = [guid]::NewGuid().ToString('N')
}
$saved = @{}
foreach ($key in $settings.Keys) {
    $saved[$key] = [Environment]::GetEnvironmentVariable($key)
    [Environment]::SetEnvironmentVariable($key,$settings[$key])
}
try {
    docker @compose config --quiet
    Write-Host "Starting isolated PostgreSQL servers in $project"
    docker @compose up -d --wait --wait-timeout 90 platform business *> $log
    Invoke-Database platform "create role platform_app login password '$env:D1_STORE_PASSWORD'; alter database platform owner to platform_app;"
    docker @compose run --rm --no-deps -T migrate *>> $log
    Invoke-Database business @'
insert into annper_evidence.receipt(operation_id,application,definition_version,subject,scope,request_key,input_digest,row_count)
    values ('11111111-1111-4111-8111-111111111111','rehearsal',1,'release','test',
            '22222222-2222-4222-8222-222222222222',repeat('b',64),1);
insert into annper_evidence.changed_row(operation_id,ordinal,row_id,row_version)
    values ('11111111-1111-4111-8111-111111111111',0,42,2);
'@
    Start-Distribution previous 1
    Start-Distribution candidate 2
    Start-Distribution previous 3
} finally {
    try {
        docker @compose logs --no-color host worker *>> $log
    } finally {
        try { docker @compose down --volumes --timeout 10 *>> $log }
        finally {
            foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key]) }
        }
    }
}
Write-Host "Deployment and rollback passed. Evidence in $evidence"
