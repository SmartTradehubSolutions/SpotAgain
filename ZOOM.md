# Zoom benchmark

Run these commands from the source folder using Python 3.10+, Playwright and locally installed Google Chrome. The two runs call the same matcher with identical settings except that the second requests adaptive search.

```sh
python test/scale_benchmark.py src/matcher.js
python test/scale_benchmark.py src/matcher.js --adaptive
```

For a historical comparison, supply the previous version of the matcher as the first argument to the first command. Each run writes a JSON report to stdout. The matcher receives only the selected crop, input pixels and search settings. Nothing is uploaded.

## Inputs

The test uses one fictional 16 px bold Arial username, selected once on a separate unscored screen. The twenty evaluated screens contain inbox rows, member cards and activity feeds with differently positioned labels. The same ten layouts are rendered in two ways.

- **CSS** re-renders the UI with the browser zoom property, including new font rasterization and subpixel layout decisions.
- **Bitmap** renders the unscaled UI and resizes the whole image with canvas smoothing.

Each rendering path includes eight positive screens at 75%, 80%, 90%, 100%, 110%, 125%, 133% and 150%, and two screens at 80% and 125% with no correct answer. Three of the positive layouts and one of the negative layouts use JPEG compression in each path. Each screen includes six usernames. Wrong names include near matches differing by one character or punctuation mark.

There are 32 expected boxes, of which 28 are actually resized. The remaining four are from the paired 100% control. Because the same scenarios are rendered twice, these are not 32 independent user trials.

## Reading the output

The script uses a threshold of 0.88 and search sizes of 100%, 75%, 80%, 125% and 150% for both runs. Detections are assigned in descending score order to their best unused true box. At least 0.50 intersection over union is required. Any unmatched detections count as unwanted, including wrong names and duplicates. The original selected username never enters the scored set.

A detection counts toward `ink_covered` only if its box, extended by one pixel on each edge, contains every pixel with weighted RGB brightness below 180 inside the intended username region. This approximates coverage of dark letter strokes on a pale background. It cannot certify that no faint pixels remain or that the final export was correctly rendered. The export tests should also be run. Manually inspect results before sharing.

The test measures one font family, weight, foreground color and repeated handle. It does not establish general accuracy across languages, themes, font substitutions or real private information. Font rendering, scaling and JPEG encoding can vary by browser and operating system. Timing measures only matcher calls and excludes screenshot generation and decoding.


## Optional second look

Add `--check-misses` to the adaptive command to search screens with zero detections again at threshold 0.73. This reproduces the opt-in review action. The report keeps suggestions apart from the accepted detections and counts resized examples separately from 100% controls. See [measured results](TESTING.md).
