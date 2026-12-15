$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
$installer = Join-Path $project '.runtime\installers\DockerDesktopInstaller.exe'
$desktop = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'
$machineDesktop = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
if (Test-Path -LiteralPath $machineDesktop) { $desktop = $machineDesktop }
if (-not (Test-Path -LiteralPath $desktop)) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $installer) -Force | Out-Null
    # Docker Desktop 4.101.0; SHA-256 dari manifest winget Docker.DockerDesktop.
    $expectedHash = 'a0b3689ecab384bd17db0d34c1ae4c9ff84e3923a309473d42e1d4c7b930a492'
    $verified = (Test-Path -LiteralPath $installer) -and (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant() -eq $expectedHash
    if (-not $verified) {
        & curl.exe --fail --location --show-error --continue-at - --connect-timeout 20 --max-time 600 --output $installer 'https://desktop.docker.com/win/main/amd64/247714/Docker%20Desktop%20Installer.exe'
        if ($LASTEXITCODE -ne 0) { throw 'Download belum selesai. Jalankan ulang npm.cmd run docker:install untuk melanjutkan file parsial.' }
    }
    if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedHash) { throw 'Checksum installer tidak cocok. Installer tidak dijalankan.' }
    $signature = Get-AuthenticodeSignature -LiteralPath $installer
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Docker Inc') { throw 'Tanda tangan installer Docker tidak valid.' }
    New-Item -ItemType Directory -Path 'D:\DockerData' -Force | Out-Null
    $install = Start-Process -FilePath $installer -WindowStyle Hidden -Wait -PassThru -ArgumentList @('install','--user','--quiet','--accept-license','--backend=wsl-2','--wsl-default-data-root=D:\DockerData')
    if ($install.ExitCode -notin @(0, 3010)) { throw "Installer gagal dengan exit code $($install.ExitCode)." }
    if ($install.ExitCode -eq 3010) { throw 'Docker terpasang tetapi Windows perlu direstart. Setelah restart buka Docker Desktop.' }
}
if (-not (Test-Path -LiteralPath $desktop)) { throw 'Docker Desktop executable belum ditemukan setelah instalasi.' }
Start-Process -FilePath $desktop -WindowStyle Hidden
Write-Output 'Docker Desktop dimulai. Tunggu Engine running, lalu jalankan npm.cmd run docker:scan.'
