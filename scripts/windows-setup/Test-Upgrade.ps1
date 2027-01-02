# Run ONLY inside a clean offline Windows Sandbox, with an ordinary token.
# Map this file, releases.tsv, from.exe and to.exe read-only at C:\UpgradeInputs.
# Map a new empty report folder at C:\UpgradeReports. No user files are needed.
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$CatalogSha256,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$FromSha256,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$ToSha256
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$inputDir = 'C:\UpgradeInputs'
$reports = 'C:\UpgradeReports'
$root = Join-Path $env:LOCALAPPDATA 'Programs\FFmpeg Encoder 0.7 Candidate'
$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FFmpegEncoder070RegularCandidate'
$menu = [Environment]::GetFolderPath('Programs')
$token = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($env:USERNAME -cne 'WDAGUtilityAccount' -or $env:USERPROFILE -notlike 'C:\Users\WDAGUtilityAccount*' -or
    $PSScriptRoot -ine $inputDir -or !(Test-Path -LiteralPath $reports -PathType Container) -or
    (Get-ChildItem -LiteralPath $reports -Force)) { throw 'Requires an unused offline Sandbox fixture' }

$result = [ordered]@{
    status = 'failed'
    startUtc = [DateTime]::UtcNow.ToString('o')
    fromSetup = $FromSha256
    toSetup = $ToSha256
    catalog = $CatalogSha256
}

function Confirm-Digest([string]$Path, [string]$Digest) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ine $Digest) { throw "Unexpected bytes in $Path" }
}

function Invoke-Package([string]$Name, [string]$Pin) {
    $file = Join-Path $inputDir $Name
    Confirm-Digest $file $Pin
    $process = Start-Process -FilePath $file -ArgumentList '/S' -WindowStyle Hidden -PassThru
    if (!$process.WaitForExit(240000) -or $process.ExitCode -ne 0) { throw "Setup did not finish successfully for $Name" }
}

function Confirm-Install($Catalog, [string]$When) {
    $entry = Get-ItemProperty -LiteralPath $reg
    $release = $Catalog[$entry.PayloadSha256]
    if (!$release -or $release.version -cne $entry.DisplayVersion -or $release.product -cne $entry.DisplayName -or
        $entry.InstallLocation -ine $root -or $entry.InstallState -cne 'installed' -or
        $entry.UninstallString -ine ('"' + $root + '\Uninstall.exe"')) { throw 'Wrong installation or registration' }
    $link = Join-Path $menu ($release.product + '.lnk')
    $shell = New-Object -ComObject WScript.Shell
    if (!(Test-Path -LiteralPath $link -PathType Leaf) -or
        $shell.CreateShortcut($link).TargetPath -ine (Join-Path $root 'FFmpeg Encoder.exe')) { throw 'Wrong shortcut' }
    $members = @(Get-ChildItem -LiteralPath $root -Recurse -Force -File |
        Where-Object { !$_.FullName.StartsWith(($root + '\data\'), [StringComparison]::OrdinalIgnoreCase) })
    if ($members.Count -ne ($release.files.Count + 1)) { throw 'Unexpected number of files' }
    foreach ($row in $release.files) {
        $path = Join-Path $root $row.name
        if ((Get-Item -LiteralPath $path).Length -ne $row.bytes) { throw 'Unexpected file size' }
        Confirm-Digest $path $row.hash
    }
    $uninstaller = (Get-FileHash -LiteralPath (Join-Path $root 'Uninstall.exe')).Hash.ToLowerInvariant()
    if ($release.uninstaller -ne '-' -and $release.uninstaller -cne $uninstaller) { throw 'Previous uninstaller differs' }
    $result[$When] = [ordered]@{version=$release.version; product=$release.product; payload=$entry.PayloadSha256;
        uninstaller=$uninstaller; files=$release.files.Count; displayIcon=($null -ne $entry.PSObject.Properties['DisplayIcon'])}
    return $link
}

try {
    if ([Security.Principal.WindowsPrincipal]::new($token).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or
        (Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue) -or
        (Test-Path -LiteralPath $root) -or (Test-Path -LiteralPath $reg)) { throw 'Requires a clean, offline, non-admin guest' }
    $list = Join-Path $inputDir 'releases.tsv'
    Confirm-Digest $list $CatalogSha256
    $catalog = @{}
    $lines = [IO.File]::ReadAllLines($list)
    $i = 0
    while ($i -lt $lines.Length) {
        $header = $lines[$i].Split([char]9)
        if (!$i) { $target = $header[2] }
        $i++
        $files = @(for ($j = 0; $j -lt [int]$header[5]; $j++) {
            $fields = $lines[$i].Split([char]9)
            $i++
            [pscustomobject]@{name=$fields[0]; bytes=[long]$fields[1]; hash=$fields[2]}
        })
        $catalog[$header[2]] = @{version=$header[0]; product=$header[1]; uninstaller=$header[3]; files=$files}
    }
    Invoke-Package 'from.exe' $FromSha256
    $oldLink = Confirm-Install $catalog 'before'
    if ($result.before.payload -ceq $target) { throw 'The predecessor must be an earlier release' }
    $data = Join-Path $root 'data\retained'
    [IO.Directory]::CreateDirectory($data) | Out-Null
    $probe = Join-Path $data 'profile.txt'
    [IO.File]::WriteAllText($probe, [guid]::NewGuid().ToString())
    $pin = (Get-FileHash -LiteralPath $probe).Hash
    # There is deliberately no uninstaller call or profile transfer.
    foreach ($step in @('after', 'repeated')) {
        Invoke-Package 'to.exe' $ToSha256
        $newLink = Confirm-Install $catalog $step
        Confirm-Digest $probe $pin
        if ($result[$step].payload -cne $target -or (Test-Path -LiteralPath ($root + '.update')) -or
            ($oldLink -ine $newLink -and (Test-Path -LiteralPath $oldLink))) { throw 'Direct upgrade or cleanup failed' }
    }
    if ($result.after.uninstaller -cne $result.repeated.uninstaller) { throw 'Repeat changed the uninstaller' }
    $result.status = 'passed'
} catch {
    $result.error = $_.Exception.Message
    $result.where = $_.ScriptStackTrace
    throw
} finally {
    $result.finishUtc = [DateTime]::UtcNow.ToString('o')
    $result | ConvertTo-Json -Depth 5 |
        Out-File -LiteralPath (Join-Path $reports 'direct-upgrade.json') -Encoding UTF8 -NoClobber
}
