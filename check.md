# Check screenshots before publishing

Use `check.py` to check an exported folder whenever you retake screenshots.
The checker uses one saved SpotAgain anchor rule and the editor's matcher.
It looks for the public label, projects the cover relative to it, and checks
every pixel in each projected rectangle, including the two-pixel margin.
It reads local files and prints one JSON object. It never edits the inputs.

## First run

1. Save a rule in the editor. Pick a public label that stays beside the field,
   such as **Account ID**. Check the saved label crop for private details
   before sharing the rule. The file contains the crop itself.
2. Apply the rule to your screenshots, review the result and export. Extract
   the ZIP first if you received one. Keep the lossless PNGs.
3. Follow the [Python and Playwright setup](CLI.md#set-up-once) in the project
   folder. With Google Chrome installed, run either command below.

```sh
python check.py account.spotagain.json guide.png settings.png --channel chrome
python check.py account.spotagain.json screenshots --channel chrome
```

Omit `--channel chrome` to use Playwright Chromium if installed. The browser
context runs offline. In an automated build, check the final files just
before publishing. Stop the build on any nonzero exit. Run a separate check
for each rule, with only the screens that should contain its label.

Explicit files appear in argument order. A single directory checks its
immediate PNG, JPG, JPEG and WebP files in case-insensitive filename order,
using the original spelling to break ties. Subfolders are skipped.
An empty batch is invalid. Use local still images up to 36 MiB, 18 megapixels
and 16,000 pixels per side. Animated PNG and WebP are rejected.

## Interpreting results

The output uses one-based indices. Paths, filenames, input pixels and the
label crop are omitted. For a rule expecting one label on each screenshot,
the following example reports an incomplete cover on the second input.

```json
{
  "format": "spotagain-check-v1",
  "status": "findings",
  "expected": 1,
  "results": [
    {"index": 1, "status": "pass", "anchors": 1, "checked": 1, "incomplete": 0, "issues": []},
    {"index": 2, "status": "needs_cover", "anchors": 1, "checked": 1, "incomplete": 1, "issues": []}
  ]
}
```

| Exit | Overall status | Meaning |
| --- | --- | --- |
| 0 | `pass` | All expected covers passed the exact pixel check. |
| 1 | `findings` | At least one screenshot needs a cover or manual review. |
| 2 | `invalid` | Invalid rule, arguments, input or runtime. Fix and run again. |

Rows with uncertain matches, unexpected anchor counts, overlapping regions
or clipped covers receive `review`. This takes priority over `needs_cover`.
`checked` counts projected rectangles that could be inspected. `incomplete`
counts the inspected rectangles containing even one pixel other than opaque
`#191c29`. A JPEG or lossy WebP may alter those pixels and fail even if
the mask looks solid. Use PNG for reliable verification.

**A pass only confirms the detected rectangles.** If a field gets longer,
moves independently of its label, or appears elsewhere on the screen, the
rule could miss exposed data. Review each image at full size before sharing.
Keep real customer files out of public repositories, test fixtures and CI logs.

Run `python test/check.py` with desktop Chrome to exercise the checker on
temporary fictional screenshots. No screenshots of your own are required.
