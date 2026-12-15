param([string]$ProjectRoot = 'D:\study\komputer\7.1. devsecops\tugas\app', [switch]$ResumeCopy)
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run this script as Administrator.' }
$source = 'C:\ProgramData\Jenkins'
$target = 'D:\Jenkins'
$serviceConfig = 'D:\Program Files\jenkins.xml'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = "C:\ProgramData\Jenkins.before-migration-$stamp"
$configBackup = Join-Path $ProjectRoot ".runtime\jenkins-migration\jenkins-$stamp.xml"
function Jenkins-Request($route, $method = 'Get', $groovy = '') {
    $result = @'
const fs=require('fs'),path=require('path');
const [root,route,method,groovy]=process.argv.slice(2);
const c=JSON.parse(fs.readFileSync(path.join(root,'.jenkins-auth.local.json'),'utf8'));
(async()=>{const r=await fetch('http://localhost:8080'+route,{method,headers:{Authorization:'Basic '+Buffer.from(c.username+':'+c.token).toString('base64')},...(groovy?{body:new URLSearchParams({script:groovy})}:{}),signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Jenkins HTTP '+r.status);const t=await r.text();console.log(JSON.stringify({value:r.headers.get('content-type')?.includes('application/json')?JSON.parse(t):t}));})().catch(e=>{console.error(e.message);process.exitCode=1});
'@ | node - $ProjectRoot $route $method $groovy
    if ($LASTEXITCODE -ne 0) { throw "Jenkins request failed: $route" }
    ($result | ConvertFrom-Json).value
}
if (([IO.Path]::GetFullPath($source) -ne 'C:\ProgramData\Jenkins') -or ([IO.Path]::GetFullPath($target) -ne 'D:\Jenkins')) { throw 'Unexpected migration paths.' }
if (Test-Path -LiteralPath $target) {
    if (-not $ResumeCopy) { throw 'Destination already exists; inspect before proceeding.' }
    $sourceKey = Get-FileHash -LiteralPath (Join-Path $source '.jenkins\secrets\master.key')
    $targetKey = Get-FileHash -LiteralPath (Join-Path $target '.jenkins\secrets\master.key')
    if ($sourceKey.Hash -ne $targetKey.Hash) { throw 'Resume destination does not match original Jenkins identity.' }
}
if ((Get-Item -LiteralPath $source -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Source already redirected.' }
$drive = [IO.DriveInfo]::new('D:\')
if ($drive.AvailableFreeSpace -lt 18GB) { throw 'At least 18 GiB free on D: required for migration and backup.' }
New-Item -ItemType Directory -Path (Split-Path $configBackup) -Force | Out-Null
Start-Transcript -Path (Join-Path (Split-Path $configBackup) "migration-$stamp.log") | Out-Null
Copy-Item -LiteralPath $serviceConfig -Destination $configBackup
$originalXml = [IO.File]::ReadAllText($serviceConfig)
if (-not $originalXml.Contains('%ProgramData%\Jenkins')) { throw 'Unexpected service configuration.' }
$switched = $false
try {
    Jenkins-Request '/quietDown' 'Post' | Out-Null
    Write-Output 'New builds paused. Waiting up to 45 minutes for active executors.'
    $deadline = (Get-Date).AddMinutes(45)
    do {
        $computers = Jenkins-Request '/computer/api/json?tree=computer[executors[currentExecutable[url]],oneOffExecutors[currentExecutable[url]]]'
        $active = @($computers.computer | ForEach-Object { @($_.executors) + @($_.oneOffExecutors) } | Where-Object { $null -ne $_.currentExecutable })
        if ($active.Count -eq 0) { break }
        if ((Get-Date) -gt $deadline) { throw 'Active builds did not finish; no files migrated.' }
        Write-Output "Waiting: $($active.Count) active executor(s)."
        Start-Sleep -Seconds 15
    } while ($true)
    Stop-Service -Name Jenkins
    (Get-Service Jenkins).WaitForStatus('Stopped', [TimeSpan]::FromMinutes(2))
    Write-Output 'Copying Jenkins data, including credentials and permissions.'
    & robocopy.exe $source $target /E /COPYALL /DCOPY:DAT /XJ /R:1 /W:1 /NFL /NDL /NP
    if ($LASTEXITCODE -ge 8) { throw "Robocopy failed: $LASTEXITCODE" }
    & robocopy.exe $source $target /E /COPY:DAT /DCOPY:DAT /XJ /L /R:0 /W:0 /NFL /NDL /NP
    if ($LASTEXITCODE -notin @(0, 2)) { throw "Copy verification differs: $LASTEXITCODE" }
    Rename-Item -LiteralPath $source -NewName (Split-Path $backup -Leaf)
    $switched = $true
    New-Item -ItemType Junction -Path $source -Target $target | Out-Null
    [IO.File]::WriteAllText($serviceConfig, $originalXml.Replace('%ProgramData%\Jenkins', $target), [Text.UTF8Encoding]::new($false))
    Start-Service -Name Jenkins
    $deadline = (Get-Date).AddMinutes(4)
    do {
        try { $null = Jenkins-Request '/api/json?tree=quietingDown'; break } catch {
            if ((Get-Date) -gt $deadline) { throw 'Jenkins did not become ready.' }
            Start-Sleep -Seconds 5
        }
    } while ($true)
    $script = "def j=jenkins.model.Jenkins.get(); assert j.rootDir.canonicalPath == 'D:\\Jenkins\\.jenkins'; assert new File(j.rootDir,'secrets/master.key').isFile(); println('MIGRATION_OK');println('HOME='+j.rootDir);println('JOBS='+j.allItems.size())"
    $verified = Jenkins-Request '/scriptText' 'Post' $script
    if ($verified -notmatch 'MIGRATION_OK') { throw 'Jenkins home verification failed.' }
    Write-Output $verified
    Jenkins-Request '/cancelQuietDown' 'Post' | Out-Null
    Write-Output "SUCCESS. Data: $target; compatibility junction: $source; original backup retained: $backup; service config backup: $configBackup"
    Write-Output 'The original C: backup is retained. No disk space is reclaimed until it is moved or removed after review.'
} catch {
    Write-Warning $_.Exception.Message
    if (-not $switched) {
        if ((Get-Service Jenkins).Status -ne 'Running') { Start-Service Jenkins }
        try { Jenkins-Request '/cancelQuietDown' 'Post' | Out-Null } catch {}
    } else {
        Write-Warning "Migration requires review. Original data remains at $backup; original service XML at $configBackup. Jenkins may remain paused."
    }
    throw
}
