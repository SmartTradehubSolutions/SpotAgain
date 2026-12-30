# SpotAgain for scripts

Use the optional CLI to find a cropped icon or label in local screenshots.
It loads the same `src/matcher.js` as the app. No build step is needed.

## Set up once

Run these commands from the project folder with Python 3.10 or later.
Installation requires internet access. If you already have Chrome installed,
skip the second command and pass `--channel chrome` when searching.

```sh
python -m pip install playwright
python -m playwright install chromium
```

## Search

```sh
python cli.py icon.png screen.png
python cli.py icon.png screen.png "screen 2.jpg" --threshold 0.88 --scales 1,1.25 --channel chrome
```

The first image is the template. Use a tight crop with visible contrast,
at least 4 × 4 pixels. All inputs must be local PNG, JPEG or WebP files.
The search uses a blank, offline Chromium page with requests blocked.
The CLI sends image bytes to that page, leaves the input files untouched
and prints results to standard output. No report files are created.

This example shows one match for a 24 × 24 pixel template in the first screenshot.

```json
[
  {"file":"screen.png","width":960,"height":540,"matches":[{"x":90,"y":64,"w":24,"h":24,"score":1}]},
  {"file":"screen 2.jpg","width":960,"height":540,"matches":[]}
]
```

Files appear in argument order, with basenames only. Coordinates start at
the top left of the decoded image. Each match includes pixel dimensions
and a similarity score. Results are ordered by descending score, then
top to bottom, then left to right. A successful search exits 0 even if
there are no matches. Errors go to standard error with a nonzero exit
code and no partial JSON.

## Limits

- The default threshold is 0.88. Use a value from 0 to 1. Lower values
  admit more candidates and can produce false matches.
- The default scale is 1. Pass positive comma-separated multipliers to
  search additional sizes. Include 1 to keep the original size.
- The matcher suppresses overlapping duplicates and returns at most 100
  matches per image. Large images and many scales use more memory and time.
- This checks visual similarity. Changed fonts, colors or backgrounds may
  cause misses. Review screenshots before sharing them.


## Adaptive search and label checks

Use `python cli.py icon.png screen.png --adaptive --scales 1,0.75,0.8,1.25,1.5 --channel chrome` to reproduce the editor's default size settings. Adaptive-only results include an additional boolean `adaptive` field. The original CLI default remains single-size for compatibility.

Use [check.py](check.md) to verify the presence of opaque covers based on a reusable label rule. It uses input indices and has a separate exit code for findings.
