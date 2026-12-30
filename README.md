# Gelmark

[Built by Jordan Chai](https://jordanchaibuilds.com/)

Copyright © 2026 Jordan Chai.

[Citation details](CITATION.cff) · [Jordan Alexander Chai Ming Kang on ORCID](https://orcid.org/0009-0009-5016-5675)

[Open Gelmark Web](https://jordanchaibuilds.com/gelmark-app/) · [Project page](https://jordanchaibuilds.com/gelmark) · [Download Gelmark for Windows x64](https://github.com/jordanmkchai/Gelmark/releases/tag/v2.4.0)

Gelmark helps you plan multiple gels, import sample IDs from Excel or CSV, match samples to lanes, review genotype suggestions and export results. Version 2.4.0 is a research beta for web browsers and Windows x64. All image processing runs on your device. The Windows app exports one 1920 × 1080 JPG per image. Labels and the optional date become part of the JPG. Black margins preserve the gel's aspect ratio.

## Use Gelmark Web

Open the web app in a recent desktop browser and choose **Try a sample gel** to explore a synthetic example, or select your own images. The Gelmark logo returns to the project page. You can review wells, edit ranges and export JPGs and Excel without signing in. Multiple JPGs download together as a ZIP.

Your work stays on your computer. Nothing is uploaded to our servers.

## Portable projects

**Save project** creates a `.gelmark` file. Use **Open project** on the start screen or below an open image. You can also drop a project into Gelmark. Web and Windows share the same file format. Earlier plans and projects still open. Projects with different rule sets in a single row require a build with **Rules by well**. You can reopen a saved plan on another computer and add images after the experiment.

- **Before a run**, open **Plate & gel planner**. Choose **Save project** to keep this plan, its code and assigned templates in a file. Print the sheet. Reopen the file on the bench computer, select **Upload gel** and check the lane order.
- **During review**, apply edits before saving. The toolbar button or Ctrl+S saves every open original image, its labels, calibration, applied review decisions, linked plans and their settings. Reopening recreates the previews. Unrelated drafts, the rest of your template library and undo history stay out of the file.
- **For a reusable template**, choose **Set up ladder & rules** on Home, then **Save template file**. One `.gelmark` file holds the ladder sizes and genotype rules. **Open template** reopens a file, a saved plate or gel plan, or an analysis template. Opening a template makes it available in that window. Use **Save template** to keep a copy in this profile.
- **Choosing a folder** depends on the browser. Windows and supported browsers open a save dialog. Others download a copy. Check that the file finished saving before closing Gelmark. Changes to an open project require another save.

Project files include original image bytes and sample IDs. Keep them in a trusted location. They are unencrypted. The current limits are 1 GiB per project, 128 MiB per image and 16 MiB of metadata. Integrity checks catch accidental changes. Keep separate backups.

**Autosave drafts** starts off each session. Selecting it stores recovery copies of images, applied edits and linked plans in this browser or app profile. Existing local drafts remain available. Turning off autosave leaves earlier drafts intact. **Save plan**, **Save template** and presets also store explicit local copies. Other users of this profile may see them. Clearing the profile or ending a private session may erase them.

## Run on Windows

Check the [SHA-256 checksum](https://github.com/jordanmkchai/Gelmark/releases/download/v2.4.0/Gelmark-2.4-Windows-x64.zip.sha256), extract the ZIP and open **Gelmark-2.4.exe**. Use 64-bit Windows 10 or 11 with .NET Framework 4.8 and Microsoft Edge WebView2 Runtime. The executable is unsigned.

Open images, review the detected wells and enter IDs and genotypes. Check automatic suggestions against the original image. Keep your original images separately.

## Review a row in Gelmark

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
- When you enable autosave, look for **Saved locally** below the viewer. Select **Resume a session** on the next launch to reopen a draft. Choose **Save project** to keep a separate portable copy.
- To remove a saved session, use the trash icon beside it on the start screen and confirm. Clearing application storage can also remove sessions and presets. Keep exports separately.
- **Excel** saves one row per well across every image. The workbook keeps sample IDs and genotype labels as text and includes review status, a per-image ID, app version, row settings and edited positions. Two imports with identical filenames get different IDs.
- **Export JPG** saves annotated images separately. Sample IDs stay above the wells and wrap onto two lines when needed. Very long labels also appear in the JPG key and under **Full labels** in the editor. If a key would overflow, the JPG preview warns about small labels. Excel keeps the full text.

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

## Plan a run and match an image

1. Open **Plate & gel planner**. Choose a 96- or 384-well plate, a gel, or both. Type or paste IDs, or use **Import Excel / CSV**. Check empty positions, ladder lanes and loading order.
2. Use **Save project** for a file or **Save plan** for a copy in this profile. Keep the plan code with your bench notes.
3. Choose **Upload gel** on the saved plan or use **Match plan** on an open image. Gelmark checks the layout. When several plans fit, choose the code on your sheet. Verify the detected wells, swap any positions that changed and confirm the mapping. The image alone cannot identify samples.
4. Choose **Ladder for this gel** and **Genotype rules** above the row tabs. You can use a different combination for every uploaded image. Leave **Set manually** selected to enter values during analysis.
5. Open **Ladders & genotypes** for each row. Check the marked ladder wells and sizes, confirm the rules, then select **Estimate genotypes**. Review the suggestions before applying them. The Excel export records the plan code, plate positions and changes to lane order.

## Plan several gels together

For a 96-well plate, choose **Plate + gel**, enter **1** row per gel and **26** lanes per row, then set A01 and A26 to **Ladder**. Select **Fit plate to gels**. The planner adds three copies of the first layout. The four numbered gels each have 24 sample positions. Enter a count under **Gels** to choose how many you need, up to 24. All gels in one plan use the same row and lane counts.

- **Import Excel / CSV** opens a local `.xlsx`, `.csv` or `.tsv` file up to 8 MiB. Select the worksheet, check headers, and choose the ID column. A plate-well column can map A1 or A01 directly. Otherwise, choose across rows, down columns or a rectangular plate grid. Gel-only plans fill free lanes in order across all gels.
- Check the preview and select **Apply IDs**. Blank IDs keep their place. Replacing existing IDs needs confirmation. Duplicate well addresses or rows past the end of a plate block the import. For formulas, dates, legacy `.xls` files and complex number formats, save IDs as plain text in a new workbook or CSV first. Text IDs and simple zero-padded integers such as 007 keep their zeros.
- **Reorder wells** by dragging the numbered grip onto another well in the same map. You can also click or tap two numbers, or use Tab and Enter. An empty destination takes the sample. Two filled positions exchange contents. Escape cancels a move. **Undo swap** reverses recent swaps until you make another edit.
- A plate swap moves the sample IDs at those addresses. The linked gel maps update. A gel swap changes that gel’s assignments, including any reserved lane, and leaves the source plate and other gels alone. Use the sample ID menu to move samples across gels.
- The plate order controls transfer from the plate to the gels. Reserved controls, ladders and empty lanes take no sample. Clear **Apply role menus to all gels** for individual reservations. Select a sample lane to move or swap a well across gels, or choose **Repeat here**. Check highlighted unassigned wells and confirm intentional repeats. **Reset assignments** restores the automatic order.
- **Save project** keeps the full experiment on disk. **Print template** and **Download PDF** include numbered maps with the same plan code. Wide rows may wrap into labelled strips. Read the lane numbers from left to right.
- Reopen the plan and choose **Upload gels**. Select one or several images. Check the filename, chosen gel number and lane overlay before applying each set of IDs. A name such as `run-gel-3.png` can suggest Gel 3. Matched gel numbers become unavailable for other images in the same session. **Excel** combines all open images and records each gel number, source well, planned lane, actual well and review decision.

Existing single-gel plans still open. To move a multi-gel project between computers, use Gelmark 2.2 or later on both.

## Bench sheets

In **Plate & gel planner**, name your plan and check the map. **Download PDF** and **Print template** scale each map to one A4 landscape page. A plate with four gels uses five pages. The layout keeps long IDs on the same sheet, using an on-page key or smaller text when needed. Dense layouts can be easier to read by zooming in the PDF. The browser downloads the file and the Windows app opens a Save As dialog. **Print template** opens the print dialog directly. Ctrl+P in the planner also opens it.

With autosave off, a new plan used for printing or PDF download stays in this window until you explicitly save it. The same code appears on every page and in the PDF filename. Editing a saved plan creates a new code on the next save, download or print. Keep the digital plan for matching images later. The PDF is a printable record.

## Reusable analysis templates

Before uploading a gel, choose **Set up ladder & rules** on the start screen. Name the template and select the ladder spacing and band count. For example, 100 bp spacing with six bands generates 100, 200, 300, 400, 500 and 600 bp. Verify the list against your ladder chart. For uneven spacing, choose **Custom sizes** and enter sizes from bottom to top, separated by spaces, commas or line breaks. A dash reserves an unknown marker. Enter your rules and choose **Save template file** for one portable file or **Save template** for a copy in this profile. You can also save either part on its own. Templates preserve custom range limits, the near-cutoff warning and the optional no-band label. To rename a saved template, edit its name and choose **Rename**. **Update template** asks before replacing the settings. Use **Save as new** to keep a separate variation.

- **On a gel**, select any ladder well under **Ladders & genotypes**. Choose a template and click **Load sizes** or **Load sizes & rules**. The marker count must match. Check the positions and confirm each ladder on this image. To reuse your own sizes, enter a name and select **Save ladder template**. On the Rules screen, **Save rules only** and **Load rules** work independently of ladder placement.
- **In a bench plan**, mark ladder wells and enter sample IDs once. Ladder sizes and rules are optional. Leave both on **Choose after upload** or prefill either one. **Reuse layout** keeps these starting values and clears sample IDs.
- **After upload**, matching fills in sample IDs and marks the planned ladder wells for review. Select the row, then choose a saved template or **Open .gelmark template…** under **Ladder + rules**. For a new row this opens the ladder check. Select any unmarked ladder wells and confirm each ladder against the image. **Estimate genotypes** goes straight to Review. Choose **Edit rules** first if you need to adjust rules or assign different sets to different wells. Saved analyses stay unchanged unless you load and apply new settings. You can also pick individual templates above the row tabs or create one with **New ladder…** or **New rules…**. Changing one choice keeps the other. The choices apply to new analyses on this image only. Rematching keeps your selections. **Save project** carries them to another computer.
- **For a saved row**, opening **Ladders & genotypes** restores its existing analysis. To try updated choices, select **Load gel settings**. Review and apply to save changes. Cancel leaves the saved row intact.
- **In Batch analysis**, select **Choose templates…**, choose rules and a ladder, and enter the ladder column numbers counted from 1. Review each image before applying.

Saved plans keep copies of their settings. Templates exclude sample IDs, pixel positions, edited bands and approval decisions. Templates saved to the local library stay in the current browser or Windows profile. Clearing site data can remove them.

## Presets and batches

For a row with different sample groups, check the ladder once and enter the **Default** rules. Choose **Add rule set**, name the set and select its wells. Enter different rules or choose **Load rules** to reuse just the rules from another template. Click a selected well again to return it to Default. Each well belongs to one set. Review shows the set used for each sample. Excel includes the **Rule set** column and the settings used for that well.

**Save template file** in Rules pairs the active set with one selected ladder. The file contains no images, well assignments or sample IDs. **Save preset** keeps the complete row setup on this device, including well assignments for rows of the same width. **Save project** keeps the applied row settings, images and review decisions together. To rename a preset, select it in Ladders and choose **Rename**. To update it, save under the same name and confirm replacement.

Presets retain ladder columns and sizes, rules, range limits and the warning distance. On a new row, **Load preset** assigns sizes to newly detected ladder markers for verification. If the marker counts differ, set the ladders manually and use **Load rules** instead.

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
node tests/planner.cjs
node tests/planner-layout.cjs
node tests/templates.cjs
node tests/well-rules.cjs
node tests/quick-genotype.cjs
node tests/projects.cjs
node tests/multigel.cjs
node tests/gel-settings.cjs
```

The first build needs npm and NuGet access. The script verifies a pinned WebView2 SDK package, bundles the interface and writes `Gelmark-2.4.exe` in the repository root. No prior Gelmark installation is needed. For a standalone browser build, `npm.cmd run build` writes `build/Gelmark.html`. Serve the file as `gelmark-app/index.html` over HTTPS or localhost. The web test runs in Edge without a desktop bridge.

The tests exercise the embedded interface in headless Microsoft Edge with a simulated desktop bridge. After they pass, test the Windows JPG, Excel and PDF writers separately.

```powershell
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /r:System.Drawing.dll /r:System.Web.Extensions.dll /out:build\SaveTest.exe desktop\JpegFile.cs desktop\ProjectFile.cs tests\Save.cs
.\build\SaveTest.exe
```

## Project layout

- `src/app.js` implements the editor and export flow.
- `src/project.js`, `src/project-file.js` and `desktop/ProjectFile.cs` manage portable files and interrupted saves.
- `src/review.js` implements the linked image, inspector, queue and draft export preview.
- `src/genotypes.js` manages calibration, rules and applying review decisions.
- `src/sample-sheet.js` and `src/sample-import.js` read local spreadsheets and preview mapped sample IDs.
- `src/planner.js` and `src/bench.js` handle plate layouts and lane matching. `src/sheet-layout.js` and `src/plan-pdf.js` prepare bench sheets.
- `src/templates.js`, `src/template-editor.js` and `src/rule-inputs.js` implement saved analysis settings and the shared rules editor.
- `src/layout.js` and `src/jpeg.js` handle placement, labels, rendering and JPEG metadata.
- `desktop/` contains the C# launcher, WebView2 host, dialogs and file writer.
- `tests/` contains synthetic fixtures and export checks.

For a release, also check the native Windows file and folder dialogs manually. Synthetic tests do not establish the accuracy of genotype suggestions on real samples.
