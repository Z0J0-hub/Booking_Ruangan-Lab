$ErrorActionPreference = 'Stop'
$projectRoot = 'D:\study\komputer\7.1. devsecops\tugas\app'
Start-Transcript -Path (Join-Path $projectRoot '.runtime\jenkins-migration\finish.log') -Force | Out-Null
$backupSource = 'C:\ProgramData\Jenkins.before-migration-20261211-150953'
$backupTarget = 'D:\Jenkins-migration-backups\Jenkins.before-migration-20261211-150953'
if ([IO.Path]::GetFullPath($backupSource) -ne 'C:\ProgramData\Jenkins.before-migration-20261211-150953') { throw 'Invalid source.' }
if ([IO.Path]::GetFullPath($backupTarget) -ne 'D:\Jenkins-migration-backups\Jenkins.before-migration-20261211-150953') { throw 'Invalid destination.' }
if ((Get-Item -LiteralPath $backupSource -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Backup must not be a junction.' }
if ((Get-Item -LiteralPath 'C:\ProgramData\Jenkins' -Force).Target -notcontains 'D:\Jenkins') { throw 'Compatibility junction missing.' }
$a = Get-FileHash -LiteralPath (Join-Path $backupSource '.jenkins\secrets\master.key')
$b = Get-FileHash -LiteralPath 'D:\Jenkins\.jenkins\secrets\master.key'
if ($a.Hash -ne $b.Hash) { throw 'Backup identity mismatch.' }
Write-Output 'Relocating original backup to D:, retaining its files.'
& robocopy.exe $backupSource $backupTarget /E /MOVE /COPYALL /DCOPY:DAT /XJ /R:1 /W:1 /NFL /NDL /NP
if ($LASTEXITCODE -ge 8) { throw "Backup relocation failed: $LASTEXITCODE; inspect both locations." }
$xmlPath = 'D:\Program Files\jenkins.xml'
$xml = [IO.File]::ReadAllText($xmlPath)
if (-not $xml.Contains('value="D:\Jenkins\.jenkins"')) { throw 'Unexpected active Jenkins home.' }
New-Item -ItemType Directory -Path 'D:\Jenkins\tmp' -Force | Out-Null
if (-not $xml.Contains('-Djava.io.tmpdir=')) {
    $xml = $xml.Replace('<arguments>-Xrs ', '<arguments>-Xrs -Djava.io.tmpdir="D:\Jenkins\tmp" ')
    Stop-Service Jenkins
    (Get-Service Jenkins).WaitForStatus('Stopped', [TimeSpan]::FromMinutes(2))
    [IO.File]::WriteAllText($xmlPath, $xml, [Text.UTF8Encoding]::new($false))
    Start-Service Jenkins
}
Write-Output 'BACKUP_RELOCATED_AND_TEMP_CONFIGURED'
Stop-Transcript | Out-Null
