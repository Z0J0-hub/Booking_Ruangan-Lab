param([switch]$Start)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
Push-Location -LiteralPath $project
$previousArchive = $env:IMAGE_TAR
$imageTag = $env:CI_IMAGE_TAG
$frontendImage = 'reservasi-frontend:local'
$backendImage = 'reservasi-backend:local'
$buildOverride = $null
$composeEnvArgs = @()
if (Test-Path -LiteralPath (Join-Path $project '.env')) {
    $composeEnvArgs = @('--env-file', (Join-Path $project '.env'))
}
try {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        $candidates = @(
            (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin'),
            'C:\Program Files\Docker\Docker\resources\bin'
        )
        foreach ($candidate in $candidates) {
            if (Test-Path -LiteralPath (Join-Path $candidate 'docker.exe')) {
                $env:PATH = "$candidate;$env:PATH"
                break
            }
        }
    }
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Docker belum terpasang. Install dan jalankan Docker Desktop terlebih dahulu.'
    }
    $serverOS = & docker info --format '{{.OSType}}'
    if ($LASTEXITCODE -ne 0) { throw 'Docker Engine belum siap. Buka Docker Desktop dan tunggu Engine running.' }
    if ($serverOS.Trim() -ne 'linux') { throw 'Proyek membutuhkan Docker dalam mode Linux containers.' }
    & docker compose version
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose belum tersedia.' }
    & npm.cmd run supabase:check -- --mode=production
    if ($LASTEXITCODE -ne 0) { throw 'Konfigurasi publik Supabase tidak valid.' }
    & npm.cmd run ci:infra
    if ($LASTEXITCODE -ne 0) { throw 'Gate konfigurasi Docker belum lolos. Lihat reports/infra/summary.json.' }

    # Tetap pindai image ketika audit dependency diblokir agar kedua laporan tersedia.
    & npm.cmd run ci:audit
    $auditExit = $LASTEXITCODE
    $buildFiles = @('-f', 'devsecops/infra/compose/docker-compose.yml')
    if ($imageTag) {
        if ($Start -or $imageTag -cnotmatch '^ci-[a-f0-9-]{36}$') { throw 'Tag build CI tidak valid.' }
        $frontendImage = "reservasi-frontend:$imageTag"
        $backendImage = "reservasi-backend:$imageTag"
        New-Item -ItemType Directory -Path .runtime/images -Force | Out-Null
        $buildOverride = ".runtime/images/$imageTag.json"
        @{ services = @{ frontend = @{ image = $frontendImage }; backend = @{ image = $backendImage } } } |
            ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $buildOverride -Encoding UTF8
        $buildFiles += @('-f', $buildOverride)
    }
    & docker compose @composeEnvArgs @buildFiles build frontend backend
    if ($LASTEXITCODE -ne 0) { throw 'Build image gagal.' }
    $imageId = & docker image inspect $frontendImage --format '{{.Id}}'
    if ($LASTEXITCODE -ne 0) { throw 'Identitas image tidak dapat dibaca.' }
    New-Item -ItemType Directory -Path .runtime/images -Force | Out-Null
    & docker image save --output .runtime/images/frontend.tar $imageId
    if ($LASTEXITCODE -ne 0) { throw 'Export image gagal.' }
    $env:IMAGE_TAR = '.runtime/images/frontend.tar'
    & npm.cmd run ci:image
    $imageExit = $LASTEXITCODE
    $evidence = [ordered]@{
        scannedAt = [DateTime]::UtcNow.ToString('o')
        image = $frontendImage
        imageId = $imageId.Trim()
        archiveSha256 = (Get-FileHash -LiteralPath .runtime/images/frontend.tar -Algorithm SHA256).Hash.ToLowerInvariant()
        dependencyAuditExitCode = $auditExit
        imageScanExitCode = $imageExit
    }
    $evidence | ConvertTo-Json | Set-Content -LiteralPath reports/image/identity.json -Encoding UTF8
    Copy-Item -LiteralPath reports/image/summary.json -Destination reports/image/frontend-summary.json -Force
    $backendImageId = & docker image inspect $backendImage --format '{{.Id}}'
    if ($LASTEXITCODE -ne 0) { throw 'Identitas image backend tidak dapat dibaca.' }
    & docker image save --output .runtime/images/backend.tar $backendImageId
    if ($LASTEXITCODE -ne 0) { throw 'Export image backend gagal.' }
    $env:IMAGE_TAR = '.runtime/images/backend.tar'
    & npm.cmd run ci:image
    $backendImageExit = $LASTEXITCODE
    Copy-Item -LiteralPath reports/image/summary.json -Destination reports/image/backend-summary.json -Force
    [ordered]@{
        scannedAt = [DateTime]::UtcNow.ToString('o')
        image = $backendImage
        imageId = $backendImageId.Trim()
        archiveSha256 = (Get-FileHash -LiteralPath .runtime/images/backend.tar -Algorithm SHA256).Hash.ToLowerInvariant()
        imageScanExitCode = $backendImageExit
    } | ConvertTo-Json | Set-Content -LiteralPath reports/image/backend-identity.json -Encoding UTF8
    Copy-Item -LiteralPath reports/image/frontend-summary.json -Destination reports/image/summary.json -Force
    if ($imageExit -ne 0 -or $backendImageExit -ne 0 -or $auditExit -ne 0) {
        throw 'Gate belum lolos. Periksa reports/image/frontend-summary.json, backend-summary.json, dan reports/audit/summary.json. Container tidak dijalankan oleh perintah ini.'
    }
    if ($Start) {
        $currentId = & docker image inspect $frontendImage --format '{{.Id}}'
        if ($LASTEXITCODE -ne 0 -or $currentId.Trim() -ne $imageId.Trim()) { throw 'Image berubah setelah scan. Jalankan ulang scan.' }
        $currentBackendId = & docker image inspect $backendImage --format '{{.Id}}'
        if ($LASTEXITCODE -ne 0 -or $currentBackendId.Trim() -ne $backendImageId.Trim()) { throw 'Image backend berubah setelah scan. Jalankan ulang scan.' }
        & node devsecops/scripts/3-3-network-cloud/network-policy.mjs setup
        if ($LASTEXITCODE -ne 0) { throw 'Helper network policy gagal dibangun.' }
        & node devsecops/scripts/3-3-network-cloud/network-policy.mjs up local
        if ($LASTEXITCODE -ne 0) { throw 'Container gagal mencapai status healthy. Periksa docker compose logs frontend.' }
        $containerId = & docker compose @composeEnvArgs -f devsecops/infra/compose/docker-compose.yml ps -q frontend
        if ($LASTEXITCODE -ne 0 -or -not $containerId) { throw 'Tidak dapat memeriksa container.' }
        $inspection = & docker container inspect $containerId
        if ($LASTEXITCODE -ne 0) { throw 'Inspect container gagal.' }
        $container = @($inspection | ConvertFrom-Json)[0]
        $runtimeChecks = [ordered]@{
            scannedImage = $container.Image -eq $imageId.Trim()
            healthy = $container.State.Health.Status -eq 'healthy'
            nonRoot = $container.Config.User -eq '101:101'
            readOnly = $container.HostConfig.ReadonlyRootfs -eq $true
            noPrivileged = $container.HostConfig.Privileged -eq $false
            droppedCapabilities = $container.HostConfig.CapDrop -contains 'ALL'
            noNewPrivileges = $container.HostConfig.SecurityOpt -contains 'no-new-privileges:true'
            memoryLimit = $container.HostConfig.Memory -eq 134217728
            cpuLimit = $container.HostConfig.NanoCpus -eq 500000000
            pidLimit = $container.HostConfig.PidsLimit -eq 100
            frontendNotPublished = @($container.HostConfig.PortBindings.PSObject.Properties).Count -eq 0
        }
        $gatewayId = & docker compose @composeEnvArgs -f devsecops/infra/compose/docker-compose.yml ps -q gateway
        if ($LASTEXITCODE -ne 0 -or -not $gatewayId) { throw 'Gateway tidak tersedia.' }
        $gatewayInspection = & docker container inspect $gatewayId
        if ($LASTEXITCODE -ne 0) { throw 'Inspect gateway gagal.' }
        $gateway = @($gatewayInspection | ConvertFrom-Json)[0]
        $runtimeChecks.gatewayScannedImage = $gateway.Image -eq $imageId.Trim()
        $runtimeChecks.gatewayHealthy = $gateway.State.Health.Status -eq 'healthy'
        $runtimeChecks.loopbackPort = @($gateway.NetworkSettings.Ports.'8080/tcp').Count -eq 1 -and $gateway.NetworkSettings.Ports.'8080/tcp'[0].HostIp -eq '127.0.0.1'
        $backendId = & docker compose @composeEnvArgs -f devsecops/infra/compose/docker-compose.yml ps -q backend
        if ($LASTEXITCODE -ne 0 -or -not $backendId) { throw 'Backend tidak tersedia.' }
        $backendInspection = & docker container inspect $backendId
        if ($LASTEXITCODE -ne 0) { throw 'Inspect backend gagal.' }
        $backend = @($backendInspection | ConvertFrom-Json)[0]
        $runtimeChecks.backendScannedImage = $backend.Image -eq $backendImageId.Trim()
        $runtimeChecks.backendNonRoot = $backend.Config.User -eq '65532:65532'
        $runtimeChecks.backendReadOnly = $backend.HostConfig.ReadonlyRootfs -eq $true
        [ordered]@{ imageId = $container.Image; backendImageId = $backend.Image; checks = $runtimeChecks } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath reports/image/runtime.json -Encoding UTF8
        if ($runtimeChecks.Values -contains $false) { throw 'Kontrol runtime tidak sesuai. Lihat reports/image/runtime.json.' }
        $response = Invoke-WebRequest -Uri 'http://127.0.0.1:8081/health' -UseBasicParsing -TimeoutSec 10
        if ($response.StatusCode -ne 200 -or $response.Content.Trim() -ne 'healthy') { throw 'Smoke test health gagal.' }
        Write-Output 'Container healthy: http://127.0.0.1:8081'
    }
    Write-Output 'Gate lolos. Laporan: reports/image/summary.json dan reports/image/identity.json.'
} finally {
    if ($buildOverride -and (Test-Path -LiteralPath $buildOverride)) { Remove-Item -LiteralPath $buildOverride }
    $env:IMAGE_TAR = $previousArchive
    Pop-Location
}
