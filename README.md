# Gelmark 1.4

Gelmark is a portable Windows application for annotating gel images. It runs offline. The Windows app exports one 1920 × 1080 JPG per image. Labels and the optional date become part of the JPG. Black margins preserve the gel's aspect ratio.

## Run on another PC

Download **Gelmark-1.4.exe** from [Releases](https://github.com/jordanmkchai/Gelmark/releases/latest). Use 64-bit Windows 10 or 11 with .NET Framework 4.8 and Microsoft Edge WebView2 Runtime. The executable is unsigned.

Open images, review the detected wells and enter IDs and genotypes. Check automatic suggestions against the original image. Use **Export JPG** before closing. Session edits are kept in memory. Keep your original images separately.

## Continue development

Sign in to GitHub with access to this private repository. Clone it and open the Gelmark folder in Codex. The repository contains the source, build scripts and synthetic tests. It excludes personal gel images, session data and chat history.

```powershell
gh repo clone jordanmkchai/Gelmark
Set-Location Gelmark
```

Use Node.js 24 with npm, PowerShell and the Windows components listed above. Run these commands from the repository root.

```powershell
npm.cmd ci
.\build.ps1
npm.cmd test
```

The first build needs npm and NuGet access. The script verifies a pinned WebView2 SDK package, bundles the interface and writes `Gelmark-1.4.exe` in the repository root. No prior Gelmark installation is needed. For a browser-only development build, `npm.cmd run build` writes `build/Gelmark.html`.

The tests exercise the embedded interface in headless Microsoft Edge with a simulated desktop bridge. After they pass, test the Windows JPEG writer separately.

```powershell
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /r:System.Drawing.dll /r:System.Web.Extensions.dll /out:build\SaveTest.exe desktop\JpegFile.cs tests\Save.cs
.\build\SaveTest.exe
```

## Project layout

- `src/app.js` implements the editor and export flow.
- `src/layout.js` and `src/jpeg.js` handle placement, labels, rendering and JPEG metadata.
- `desktop/` contains the C# launcher, WebView2 host, dialogs and file writer.
- `tests/` contains synthetic fixtures and export checks.

For a release, also check the native Windows file and folder dialogs manually. Synthetic tests do not establish the accuracy of genotype suggestions on real samples.
