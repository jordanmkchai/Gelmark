$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Path build -Force | Out-Null
$version = '1.0.4402.50'
$package = "$PWD\build\Microsoft.Web.WebView2.$version.nupkg"
$sha256 = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
if (!(Test-Path -LiteralPath $package) -or (Get-FileHash $package).Hash -ne $sha256) {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $package
}
if ((Get-FileHash $package).Hash -ne $sha256) {throw 'Unexpected Microsoft.Web.WebView2 package checksum'}
$resources = [ordered]@{
    'Microsoft.Web.WebView2.Core.dll' = 'lib/net462/Microsoft.Web.WebView2.Core.dll'
    'Microsoft.Web.WebView2.WinForms.dll' = 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
    'WebView2Loader.dll' = 'runtimes/win-x64/native/WebView2Loader.dll'
    'WebView2-LICENSE.txt' = 'LICENSE.txt'
    'WebView2-NOTICE.txt' = 'NOTICE.txt'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($package)
try {
    foreach($name in $resources.Keys){
        $entry = $archive.GetEntry($resources[$name])
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, "$PWD\build\$name", $true)
    }
} finally { $archive.Dispose() }
Copy-Item -LiteralPath desktop\gelmark.ico -Destination build\gelmark.ico
node build.mjs --windows
if ($LASTEXITCODE) {throw 'Interface build failed'}
$embedded = foreach($name in $resources.Keys) { "/resource:build\$name,$name" }
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:build\Microsoft.Web.WebView2.Core.dll /r:build\Microsoft.Web.WebView2.WinForms.dll @embedded /resource:build\index.html,app.html /win32manifest:desktop\gelmark.manifest /win32icon:build\gelmark.ico /out:Gelmark-1.4.exe desktop\*.cs
if ($LASTEXITCODE) {throw 'Windows build failed'}
