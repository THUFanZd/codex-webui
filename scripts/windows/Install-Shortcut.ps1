$ErrorActionPreference = 'Stop'
$launcher = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'Start-CodexWebUI.ps1'))
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$desktop = [Environment]::GetFolderPath('Desktop')
$destination = Join-Path $desktop 'Codex Web UI.lnk'
$executable = & $launcher -BuildOnly
$shell = [Activator]::CreateInstance([Type]::GetTypeFromProgID('WScript.Shell'))
$shortcut = $shell.CreateShortcut($destination)
if (Test-Path -LiteralPath $destination) {
    $oldPowerShell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $oldArguments = '-NoProfile -STA -WindowStyle Hidden -File "' + $launcher + '"'
    $ownedBootstrap = $shortcut.TargetPath -eq $oldPowerShell -and $shortcut.Arguments -eq $oldArguments
    $ownedNative = $shortcut.TargetPath -and [IO.Path]::GetDirectoryName($shortcut.TargetPath) -eq (Join-Path $projectRoot '.tmp\desktop') -and [IO.Path]::GetFileName($shortcut.TargetPath).StartsWith('CodexWebUI-')
    if (-not ($ownedBootstrap -or $ownedNative)) { throw '桌面已有同名的其他快捷方式，请先重命名后再安装。' }
}
$shortcut.TargetPath = $executable
$shortcut.Arguments = ''
$shortcut.WorkingDirectory = $projectRoot
$shortcut.WindowStyle = 1
$shortcut.Description = '启动 Codex Web UI；关闭控制窗口时停止本次服务和子进程。'
$shortcut.IconLocation = (Join-Path $env:WINDIR 'System32\shell32.dll') + ',13'
$shortcut.Save()
Write-Output ('已创建桌面快捷方式：' + $destination)