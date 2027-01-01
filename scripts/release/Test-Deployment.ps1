#Requires -Version 7.4
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Run, [string]$PreviousRun)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
. "$PSScriptRoot/Distribution.ps1"
$Run = (Resolve-Path -LiteralPath $Run).Path
function Read-VerifiedRun([string]$Directory) {
    $actual = Get-FileHash "$Directory/inputs.json","$Directory/repeat.sha256","$Directory/candidate.sha256" |
        Select-Object -ExpandProperty Hash
    if (Compare-Object (Get-Content "$Directory/verified.sha256") $actual -CaseSensitive -SyncWindow 0) {
        throw 'The inputs or distributions do not match the verified run.'
    }
    Assert-Distribution "$Directory/candidate"
    return Get-Content "$Directory/inputs.json" -Raw | ConvertFrom-Json
}

# Check the actual scripts packaged with both programs, including any later migration files.
function Get-Baseline([string]$Directory, [string]$Program) {
    $adapters = @(Get-ChildItem "$Directory/candidate/$Program/lib/main" -Filter 'dev.mars.annper.annper-adapters-*.jar')
    if ($adapters.Count -ne 1) { throw "Unexpected adapters for $Program" }
    $jar = [IO.Compression.ZipFile]::OpenRead($adapters[0].FullName)
    try {
        $scripts = @($jar.Entries | Where-Object FullName -Like 'db/*.sql' | Sort-Object FullName)
        if ($scripts.Count -ne 3) { throw 'Expected the V1 platform, undo and business scripts.' }
        foreach ($script in $scripts) {
            $stream = $script.Open()
            try { $script.FullName + '=' + (Get-FileHash -InputStream $stream).Hash }
            finally { $stream.Dispose() }
        }
    } finally { $jar.Dispose() }
}

$inputs = Read-VerifiedRun $Run
Assert-Distribution "$Run/repeat"
if ($PreviousRun) {
    $PreviousRun = (Resolve-Path -LiteralPath $PreviousRun).Path
    $previous = Read-VerifiedRun $PreviousRun
    if ([version]$previous.api -ge [version]$inputs.api -or $previous.builder -cne $inputs.builder -or
            $previous.postgres -cne $inputs.postgres) {
        throw 'Select an older verified API on the same Java and PostgreSQL images.'
    }
    $baseline = Get-Baseline $Run host
    foreach ($directory in $PreviousRun,$Run) {
        foreach ($program in 'host','worker') {
            if (Compare-Object $baseline (Get-Baseline $directory $program) -CaseSensitive) {
                throw 'Software rollback requires identical packaged database scripts.'
            }
        }
    }
}

# Every run owns a fresh Compose project. No external networks, named data volumes or fixed ports.
$project = 'annper-' + [guid]::NewGuid().ToString('N').Substring(0,12)
$compose = @('compose','--project-name',$project,'--file',"$PSScriptRoot/compose.yaml")
$log = "$Run/$project.log"
$evidence = "$Run/$project.jsonl"

function Invoke-Database([string]$Database, [string]$Sql) {
    $target = if ($Database -eq 'platform') { $env:D1_PLATFORM_DATABASE } else { $Database }
    $result = $Sql | docker @compose exec -T $Database psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d $target
    return ($result -join "`n").Trim()
}

function Enable-DatabaseTls([string]$Database) {
    # A fresh identity for each disposable server. Only the public certificate leaves the rehearsal.
    $key = [Security.Cryptography.RSA]::Create(2048)
    try {
        $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new("CN=$Database", $key,
            [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
        $san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
        $san.AddDnsName($Database)
        $request.CertificateExtensions.Add($san.Build())
        $now = [DateTimeOffset]::UtcNow
        $certificate = $request.CreateSelfSigned($now.AddMinutes(-5), $now.AddDays(1))
        try {
            $public = $certificate.ExportCertificatePem()
            Set-Content -LiteralPath "$env:D1_TLS/$Database.crt" -Value $public -Encoding ascii
            $public | docker @compose exec -T $Database sh -ec 'cat > /tmp/server.crt'
            $key.ExportPkcs8PrivateKeyPem() | docker @compose exec -T $Database sh -ec 'umask 077; cat > /tmp/server.key; chown postgres:postgres /tmp/server.key'
        } finally { $certificate.Dispose() }
    } finally { $key.Dispose() }
    Invoke-Database $Database "alter system set ssl_cert_file='/tmp/server.crt'"
    Invoke-Database $Database "alter system set ssl_key_file='/tmp/server.key'"
    Invoke-Database $Database "alter system set ssl='on'"
    if ((Invoke-Database $Database 'select pg_reload_conf()') -ne 't') { throw "Cannot reload $Database" }
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    while ((Invoke-Database $Database 'show ssl') -ne 'on') {
        if ([DateTime]::UtcNow -gt $deadline) { throw "Cannot enable TLS for $Database" }
        Start-Sleep -Milliseconds 200
    }
}

function Start-Distribution([string]$Name, [int]$Generation, [string]$Action,
        [string]$Directory = $Run, [string]$ExpectedApi = $inputs.api) {
    $started = [Diagnostics.Stopwatch]::StartNew()
    Assert-Distribution "$Directory/$Name"
    $env:D1_DISK = $Directory.Replace('\','/')
    $env:D1_RELEASE = $Name
    Write-Host "Starting $Name (deployment $Generation)"
    docker @compose up -d --no-deps --force-recreate host worker *>> $log
    foreach ($program in 'host','worker') {
        # Verify every mounted byte, from inside each non-root process's read-only filesystem.
        $hashes = Get-Content "$Directory/$Name.sha256" | Where-Object { $_ -match "  $program/" }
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
    $healthyMs = $started.ElapsedMilliseconds
    $encrypted = Invoke-Database platform @'
select count(*) >= 2 and bool_and(s.ssl) from pg_stat_activity a join pg_stat_ssl s using (pid)
where a.usename='platform_app' and a.datname=current_database();
'@
    if ($encrypted -ne 't') { throw 'Missing encrypted platform database sessions.' }
    foreach ($page in 'workspace','studio') {
        $html = Invoke-WebRequest "$endpoint/$page/" -TimeoutSec 5
        if ($html.Content -notmatch "<title>annper · $page</title>") { throw "Missing $page" }
    }
    $api = Invoke-WebRequest "$endpoint/api/v1/openapi" -Headers @{Accept='application/json'} -SkipHttpErrorCheck -TimeoutSec 5
    if ($api.StatusCode -ne 200 -or ($api.Content | ConvertFrom-Json).info.version -ne $ExpectedApi) {
        throw 'The deployed API version differs from the tested contract.'
    }

    if ($Generation -eq 1) {
        # One unsettled platform operation and one durable provider receipt must survive the restart.
        Invoke-Database platform @'
insert into publication(application,revision,latest_version) values ('rehearsal',1,1);
insert into definition_version(application,version,digest,content,created_by,correlation_id)
    values ('rehearsal',1,repeat('a',64),'test','release',gen_random_uuid());
insert into daily_order_filter(subject,application,revision,digest,content)
    values ('release','rehearsal',3,repeat('a',64),'{"status":"Draft"}');
insert into workspace_notice(id,application,kind,body,expires_at)
    values ('33333333-3333-4333-8333-333333333333','rehearsal','notification','Release test',now()+interval '1 hour');
insert into notice_ack(notice,subject) values ('33333333-3333-4333-8333-333333333333','release');
insert into operation(id,subject,application,version,publication_revision,scope,key,input_digest,expected_rows,correlation_id)
    values ('11111111-1111-4111-8111-111111111111','release','rehearsal',1,1,'test',
            '22222222-2222-4222-8222-222222222222',repeat('b',64),1,gen_random_uuid());
'@
    }
    $platform = Invoke-Database platform @'
select count(*) from operation where id='11111111-1111-4111-8111-111111111111'
    and outcome='IN_PROGRESS' and settled_at is null and expected_rows=1 and to_regnamespace('annper_evidence') is null;
'@
    $business = Invoke-Database business @'
select count(*) from annper_evidence.receipt join annper_evidence.changed_row using(operation_id)
    where operation_id='11111111-1111-4111-8111-111111111111' and input_digest=repeat('b',64)
    and row_count=1 and ordinal=0 and row_id=42 and row_version=2 and to_regclass('public.operation') is null;
'@
    if ($platform -ne '1' -or $business -ne '1') { throw 'Recovery data changed or the databases are mixed.' }
    $personal = Invoke-Database platform @'
select count(*) from daily_order_filter f join workspace_notice n using(application)
    join notice_ack a on a.notice=n.id and a.subject=f.subject
    where f.subject='release' and f.application='rehearsal' and revision=3 and content='{"status":"Draft"}'
      and n.id='33333333-3333-4333-8333-333333333333';
'@
    if ($personal -ne '1') { throw 'The saved filter or message acknowledgement was lost.' }
    Assert-Distribution "$Directory/$Name"
    [ordered]@{
        time = [DateTime]::UtcNow.ToString('o')
        deployment = $Generation
        action = $Action
        healthyMs = $healthyMs
        verifiedMs = $started.ElapsedMilliseconds
        release = $Name
        api = $ExpectedApi
        manifest = (Get-FileHash "$Directory/$Name.sha256").Hash
        health = 'live, ready, well'
        databaseTls = 'verify-full'
        platformDatabase = $env:D1_PLATFORM_DATABASE
        workerStarts = $Generation
        openApiStatus = $api.StatusCode
        pendingOperations = [int]$platform
        receipts = [int]$business
        preferencesAndAcks = [int]$personal
    } | ConvertTo-Json -Compress | Add-Content $evidence
    if ($started.Elapsed.TotalSeconds -gt 300) { throw "Deployment $Generation exceeded five minutes." }
}

$settings = @{
    D1_JAVA = $inputs.builder
    D1_POSTGRES = $inputs.postgres
    D1_DISK = $Run.Replace('\','/')
    D1_PLATFORM_DATABASE = 'platform'
    D1_TLS = (New-Item -ItemType Directory "$Run/$project-tls").FullName.Replace('\','/')
    D1_RELEASE = 'candidate'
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
    Enable-DatabaseTls platform
    Enable-DatabaseTls business
    Invoke-Database platform "create role platform_app login password '$env:D1_STORE_PASSWORD'; alter database platform owner to platform_app;"
    docker @compose run --rm --no-deps -T migrate *>> $log
    Invoke-Database business @'
insert into annper_evidence.receipt(operation_id,application,definition_version,subject,scope,request_key,input_digest,row_count)
    values ('11111111-1111-4111-8111-111111111111','rehearsal',1,'release','test',
            '22222222-2222-4222-8222-222222222222',repeat('b',64),1);
insert into annper_evidence.changed_row(operation_id,ordinal,row_id,row_version)
    values ('11111111-1111-4111-8111-111111111111',0,42,2);
'@
    Start-Distribution candidate 1 startup
    Start-Distribution repeat 2 restart

    # Test a configuration rollback without touching the database baseline.
    $recovery = [Diagnostics.Stopwatch]::StartNew()
    docker @compose stop --timeout 10 host worker *>> $log
    $failure = "$Run/$project-rejected.log"
    try {
        $PSNativeCommandUseErrorActionPreference = $false
        docker @compose run --rm --no-deps -T -e ANNPER_STORE_ENGINE=unsupported host *> $failure
        $rejected = $LASTEXITCODE
    } finally {
        $PSNativeCommandUseErrorActionPreference = $true
    }
    if ($rejected -ne 1 -or !(Select-String -LiteralPath $failure -SimpleMatch 'annper.store.engine' -Quiet) -or
        (Select-String -LiteralPath $failure -SimpleMatch 'Listening on' -Quiet)) {
        throw 'Invalid store configuration did not stop the replacement host as expected.'
    }
    $rejectedMs = $recovery.ElapsedMilliseconds
    Start-Distribution candidate 3 restore
    $recovery.Stop()
    [ordered]@{
        time = [DateTime]::UtcNow.ToString('o')
        action = 'configurationRollback'
        rejectedExit = $rejected
        stopAndRejectMs = $rejectedMs
        totalRecoveryMs = $recovery.ElapsedMilliseconds
    } | ConvertTo-Json -Compress | Add-Content $evidence
    if ($recovery.Elapsed.TotalSeconds -gt 300) { throw 'Recovery exceeded five minutes (NFR-REL-003).' }
    if ($PreviousRun) {
        Start-Distribution candidate 4 softwareRollback $PreviousRun $previous.api
        Start-Distribution candidate 5 softwareRestore
    }

    # Restore a consistent snapshot to a new database. Leave the source and business receipts intact.
    $starts = if ($PreviousRun) { 6 } else { 4 }
    $snapshot = [Diagnostics.Stopwatch]::StartNew()
    docker @compose exec -T platform pg_dump -U postgres -d platform -Fc -f /tmp/platform.dump *>> $log
    $restore = [Diagnostics.Stopwatch]::StartNew()
    docker @compose stop --timeout 10 host worker *>> $log
    docker @compose exec -T platform createdb -U postgres -O platform_app restored *>> $log
    docker @compose exec -T platform pg_restore -U postgres --exit-on-error --single-transaction -d restored /tmp/platform.dump *>> $log
    $env:D1_PLATFORM_DATABASE = 'restored'
    Start-Distribution candidate $starts databaseRestore
    $restore.Stop()
    $snapshot.Stop()
    [ordered]@{
        time = [DateTime]::UtcNow.ToString('o')
        action = 'snapshotRecovery'
        totalRecoveryMs = $restore.ElapsedMilliseconds
        snapshotAgeMs = $snapshot.ElapsedMilliseconds
    } | ConvertTo-Json -Compress | Add-Content $evidence
    if ($restore.Elapsed.TotalHours -gt 4 -or $snapshot.Elapsed.TotalMinutes -gt 15) {
        throw 'Platform restore exceeded the recovery time or snapshot age target.'
    }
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
Write-Host "Deployment, rollback and platform restore passed. Evidence in $evidence"
