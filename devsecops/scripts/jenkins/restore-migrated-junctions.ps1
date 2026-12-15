$ErrorActionPreference = 'Stop'
$source = 'C:\ProgramData\Jenkins.before-migration-20261211-150953'
$destinations = @('D:\Jenkins', 'D:\Jenkins-migration-backups\Jenkins.before-migration-20261211-150953')
$links = @(Get-ChildItem -LiteralPath $source -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint })
foreach ($link in $links) {
    $relative = $link.FullName.Substring($source.Length).TrimStart('\')
    if (-not $relative.StartsWith('.jenkins\workspace\')) { throw 'Unexpected junction outside workspace.' }
    $linkTarget = [string]@($link.Target)[0]
    if ($linkTarget.StartsWith('C:\ProgramData\Jenkins\')) { $linkTarget = 'D:\Jenkins\' + $linkTarget.Substring('C:\ProgramData\Jenkins\'.Length) }
    if (-not (Test-Path -LiteralPath $linkTarget)) { throw "Missing junction target: $relative" }
    foreach ($destination in $destinations) {
        $linkPath = Join-Path $destination $relative
        if (-not (Test-Path -LiteralPath $linkPath)) {
            New-Item -ItemType Directory -Path (Split-Path $linkPath) -Force | Out-Null
            New-Item -ItemType Junction -Path $linkPath -Target $linkTarget | Out-Null
        }
        Write-Output "Verified $linkPath"
    }
}
Write-Output "Restored $($links.Count) workspace junctions; original link-only skeleton retained on C:."
