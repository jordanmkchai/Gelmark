# Gelmark 2.0

[Built by Jordan Chai](https://jordanchaibuilds.com/)

Copyright © 2026 Jordan Chai.

[Citation details](CITATION.cff) · [Jordan Alexander Chai Ming Kang on ORCID](https://orcid.org/0009-0009-5016-5675)

[Open Gelmark Web](https://jordanchaibuilds.com/gelmark-app/) · [Project page](https://jordanchaibuilds.com/gelmark) · [Download Gelmark 2.0 for Windows](https://jordanchaibuilds.com/downloads/gelmark-2.0-r1/Gelmark-2.0-Windows-x64.zip)

Gelmark annotates gel images in a web browser or a portable Windows application. All image processing runs on your device. The Windows app exports one 1920 × 1080 JPG per image. Labels and the optional date become part of the JPG. Black margins preserve the gel's aspect ratio.

## Use Gelmark Web

Open the web app in a recent desktop browser and choose **Try a sample gel** to explore a synthetic example, or select your own images. The Gelmark logo returns to the project page. You can review wells, edit ranges and export JPGs and Excel without signing in. Multiple JPGs download together as a ZIP.

Images and drafts stay in local browser storage. Other people using the same browser profile may be able to reopen them. Clearing site data or ending a private session can remove drafts. Save exports separately and keep the original images.

## Run on Windows

Extract the ZIP and open **Gelmark-2.0.exe**. Published builds are available under [Releases](https://github.com/jordanmkchai/Gelmark/releases/latest). Use 64-bit Windows 10 or 11 with .NET Framework 4.8 and Microsoft Edge WebView2 Runtime. The executable is unsigned.

Open images, review the detected wells and enter IDs and genotypes. Check automatic suggestions against the original image. Keep your original images separately.

## Review a row in Gelmark 2.0

1. Choose a row and open **Ladders & genotypes**. After applying an analysis, use **Review** to reopen it directly.
2. Select a lane above the gel or a well in the review queue. The inspector shows the enlarged lane, estimated size, matched rule and suggestion. **Whole gel** keeps the selected lane in context on multi-row images.
3. Use **Original** to hide labels, markers and tone adjustments. Return to **Annotated** to edit markers. Click **Edit bands** before placing a marker, or enter a pixel position below the well. On the ladder screen you can also enter marker positions with the keyboard.
4. Check **Use** to include a suggestion. **Approve & next** checks it and moves to the next flagged well. **Leave blank** records a deliberate omission. **Reopen** returns that well to review. **All wells** includes earlier decisions.
5. Open **Export preview** to inspect the proposed JPG and row summary. **Apply** saves selected suggestions and replaces earlier automatic labels for this row. Manual entries stay in place. Pending calls stay blank. The footer counts automatic labels that will be removed. **Cancel** discards this review.
6. **Apply & JPG** or **Apply & Excel** commits the row before starting export. Cancelling the file dialog leaves the applied edit in place. Use Undo in the editor to reverse it.

## Editing and recovery

- In **Adjust wells**, drag a row endpoint or Tab to it and use the arrow keys. Hold Shift to move 10 pixels.
- Use the sun icon for brightness and contrast. Adjustments change the viewer and enlarged lanes only. Detection and JPG export use the original pixels.
- Undo or redo up to 40 edits with the toolbar, Ctrl+Z or Ctrl+Y. A batch counts as one edit. Inside lane review, use its own Undo and Redo controls.
- Look for **Saved locally** below the viewer. Original images and applied edits are stored in the local WebView2 profile. Select **Resume a session** on the next launch. Open dialog changes need to be applied first. Undo history lasts until the session closes.
- To remove a saved session, use the trash icon beside it on the start screen and confirm. Clearing application storage can also remove sessions and presets. Keep exports separately.
- **Excel** saves one row per well across every image. The workbook keeps sample IDs and genotype labels as text and includes review status, a per-image ID, app version, row settings and edited positions. Two imports with identical filenames get different IDs.
- **Export JPG** saves annotated images separately. Long labels use well references and a full-text key beside the image. Expand **Full labels** under the editor to read them. If a key would overflow, the JPG preview warns about small labels. Excel keeps the full text.

## Review band matches

Open **Ladders & genotypes**, verify the ladder sizes and enter one rule per pattern. Each distinct size has an editable range. For example, entering `200` for `+` and `300` for `Cre` gives these defaults.

| Estimated size | Suggestion |
| --- | --- |
| 190 bp up to but excluding 300 bp | `+` |
| 300 through 400 bp | `Cre` |
| Outside both ranges | No match |

The first range starts 10 bp below the smallest expected size. The last extends by the gap between the two largest sizes. A single expected size gets 10 bp on either side. Estimates must stay within the calibrated ladder.

Change the lower limit of the 300 bp range to 295 to move the shared boundary. The higher range includes 295. Set a separate upper limit on the lower range to leave a gap. **Reset ranges** restores the calculated limits. A combined rule such as `200 + 300` requires one band in each range and no extra bands.

In **Review**, check estimated sizes against the image. Faint matches and matches within 2 bp of any range limit start unchecked. Set the warning distance in Rules, or enter 0 to turn off boundary warnings. The warning distance never changes a match.

In **Edit bands**, click the enlarged strip to add a band. Select a numbered marker below the strip to remove it. Each edit updates the suggestion and clears its checkbox. Reopening an unchanged row keeps the previous approval. Recheck flagged suggestions after changing a rule or ladder. Unmatched or irregular bands can still be labeled manually. Very weak signals may look empty.

## Presets and batches

Save a named preset on the Rules screen. It retains ladder columns and sizes, rules, range limits and the warning distance. On a new row, **Load preset** assigns sizes to newly detected ladder markers for verification. If the marker counts differ, set the ladders manually and use **Load rules** instead.

Choose **Batch analysis** below the viewer to apply one preset to the same row across selected images. Inspect each ladder and check the images to include. Existing analyses and incompatible rows are skipped. Manual entries stay intact. Faint and near-cutoff suggestions wait for individual review.

## Continue development

Clone [jordanmkchai/Gelmark](https://github.com/jordanmkchai/Gelmark) and open the project folder. The repository contains the source, build scripts and synthetic tests. It excludes personal gel images, session data and chat history.

```powershell
gh repo clone jordanmkchai/Gelmark
Set-Location Gelmark
```

Use Node.js 24 with npm, PowerShell and the Windows components listed above. Run these commands from the repository root.

```powershell
npm.cmd ci
.\build.ps1
npm.cmd test
npm.cmd run test:web
```

The first build needs npm and NuGet access. The script verifies a pinned WebView2 SDK package, bundles the interface and writes `Gelmark-2.0.exe` in the repository root. No prior Gelmark installation is needed. For a standalone browser build, `npm.cmd run build` writes `build/Gelmark.html`. Serve the file as `gelmark-app/index.html` over HTTPS or localhost. The web test runs in Edge without a desktop bridge.

The tests exercise the embedded interface in headless Microsoft Edge with a simulated desktop bridge. After they pass, test the Windows JPG and Excel writers separately.

```powershell
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /r:System.Drawing.dll /r:System.Web.Extensions.dll /out:build\SaveTest.exe desktop\JpegFile.cs tests\Save.cs
.\build\SaveTest.exe
```

## Project layout

- `src/app.js` implements the editor and export flow.
- `src/review.js` implements the linked image, inspector, queue and draft export preview.
- `src/genotypes.js` manages calibration, rules and applying review decisions.
- `src/layout.js` and `src/jpeg.js` handle placement, labels, rendering and JPEG metadata.
- `desktop/` contains the C# launcher, WebView2 host, dialogs and file writer.
- `tests/` contains synthetic fixtures and export checks.

For a release, also check the native Windows file and folder dialogs manually. Synthetic tests do not establish the accuracy of genotype suggestions on real samples.
