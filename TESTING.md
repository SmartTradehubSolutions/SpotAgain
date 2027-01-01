# Checking SpotAgain

## Quick verification

```sh
node build.mjs
node --test test/matcher.test.js test/output.test.js test/scale.test.js
```

Thirteen tests exercise matching, scaled icons, overlapping boxes, flat selections, isolated workers, ZIP integrity, limits and opaque cover bounds. The timing printed for a synthetic 1080p frame depends on the computer.

## Optional browser tests

Use Python 3.10+, Google Chrome and Playwright. Install Playwright with `python -m pip install playwright`. Each test uses a fresh headless Chrome instance. Fixtures are generated locally in temporary storage. No test needs your personal files.

```sh
python test/browser.py
python test/benchmark.py
python test/video.py
```

- **browser.py** exercises selection, exclusion, editing, undo, file input, an image swap, PNG and ZIP download, and seven viewport widths. It checks that exported areas are filled, that pixels outside the edits stay unchanged, and that the test sees no HTTP or HTTPS requests.
- **benchmark.py** generates 12 fictional screens in three layouts, including 8 PNGs and 4 JPEGs. Each of the 80 rows has a username, avatar and icon. Some images have no matches, and some contain close lookalikes. Each of three searches takes its crop from image one. Results exclude that seed. A hit requires the same file and a top left within two pixels of an unused target. Boxes have fixed dimensions. All unmatched detections count as extras.
- **video.py** constructs a silent 640 × 360 VP8 WebM at four frames per second. A purple badge moves, disappears and returns, with a second copy present briefly. The test checks the downloaded timestamps and per-sample counts against known frames.

## Regression tests in 0.2.2

```sh
python test/feedback.py
python test/batch.py
python test/samples.py
```

- **feedback.py** checks manual covers and skipped images through Apply, Undo and export. It opens the downloaded ZIPs and checks both the pixels and which fictional images made it into the archive.
- **batch.py** checks mixed and unreadable imports, file names shown as text, retained edits and batch limits.
- **samples.py** checks that switching tools and undoing edits preserve each sample session. It also exercises focus, warnings and reset.
- **browser.py** now verifies that Undo restores an excluded match. **label.py** checks hand-drawn corrections and skips across tool changes and appended files.

## New tests in 0.2.0

```sh
python test/label.py
python test/check.py
python test/resized_review.py
python test/scale_benchmark.py src/matcher.js --adaptive --check-misses
```

- **label.py** draws and saves a public label rule, validates its actual crop, opens another batch, and compares the exported pixels with known values. It checks count warnings, manual covers, exclusions and undo across modes. It runs the standalone checker before and after.
- **check.py** tests transparent pixels, one wrong margin pixel, incomplete masks, absent and extra labels, overlap, clipping, lossy data and invalid files. It checks that the source files are unchanged and the report omits their names.
- **resized_review.py** checks the optional, initially unchecked second pass where available, then excludes a proposed match before applying the group.
- **scale_benchmark.py** separates CSS-rendered text from rescaled bitmap text. The scripts generate fictional inputs using Chrome.

## Observed results in desktop Chrome on Windows

The original twelve-screen fixed-size set is now regression data. It informed the color filter for near-identical badges.

| Search | Expected | Strict | Balanced | Loose |
| --- | ---: | ---: | ---: | ---: |
| Existing fixed-size examples, all three queries | 48 | 43 | 48 | 48 |
| Additional incorrect matches | 0 | 0 | 0 | 2 |

On a separate [zoom benchmark](ZOOM.md), the old matcher with every available size enabled found 6/28 resized handles. The new default found 20/28. Both found 4/4 unscaled controls with zero extra selections. The optional second pass for empty images proposed six additional correct handles and four incorrect ones. No second-pass result is accepted by default. One further correct handle was missed on a screen that already had a match.

Eight of the 16 CSS examples were detected automatically, including two original-size controls. All 16 bitmap examples were detected, including two original-size controls. Browser-rendered fonts and small punctuation remain difficult. An exploratory dark-background test also missed cases. These results measure one fixture set, not a general reliability guarantee.

The ten-second test clip yielded three runs. One-second samples matched at 1, 2, 5, 6 and 9 seconds. The quarter-second scan found 20 matching frames with 24 instances in total. This does not establish performance on real-world phone recordings, long videos or other codecs.

## Before a release

Test changed font sizes, off-by-one selection edges, phone screenshots, light and dark backgrounds and examples with no matches. Compare original and exported pixels. Ensure canceled jobs never overwrite a newer result. Keep regressions reproducible with fictional content.
