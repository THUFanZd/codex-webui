param([switch]$NoBrowser, [switch]$BuildOnly)

$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$runtimeDirectory = Join-Path $projectRoot '.tmp\desktop'
[IO.Directory]::CreateDirectory($runtimeDirectory) | Out-Null
$source = Join-Path $PSScriptRoot 'DesktopLauncher.cs'
$hash = [Security.Cryptography.SHA256]::Create()
try { $digest = ([BitConverter]::ToString($hash.ComputeHash([IO.File]::ReadAllBytes($source))) -replace '-', '').Substring(0, 16) }
finally { $hash.Dispose() }
$executable = Join-Path $runtimeDirectory ('CodexWebUI-' + $digest + '.exe')
if (-not (Test-Path -LiteralPath $executable)) {
    $compiler = [Microsoft.CSharp.CSharpCodeProvider]::new()
    try {
        $options = [CodeDom.Compiler.CompilerParameters]::new()
        $options.GenerateExecutable = $true
        $options.OutputAssembly = $executable
        $options.CompilerOptions = '/target:winexe'
        $options.ReferencedAssemblies.AddRange(@('System.dll','System.Core.dll','System.Windows.Forms.dll','System.Drawing.dll','System.Web.Extensions.dll'))
        $result = $compiler.CompileAssemblyFromFile($options, $source)
        if ($result.Errors.HasErrors) { throw ($result.Errors | Out-String) }
    } finally { $compiler.Dispose() }
}
if ($BuildOnly) { return $executable }
$start = [Diagnostics.ProcessStartInfo]::new()
$start.FileName = $executable
$start.WorkingDirectory = $projectRoot
$start.UseShellExecute = $true
$start.WindowStyle = [Diagnostics.ProcessWindowStyle]::Normal
if ($NoBrowser) { $start.Arguments = '--no-browser' }
[Diagnostics.Process]::Start($start) | Out-Null
