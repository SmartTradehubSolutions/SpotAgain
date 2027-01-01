# SpotAgain

**Box the label once. Cover the changing value in every screenshot you review.**

**[Try SpotAgain in your browser](https://smarttradehubsolutions.github.io/SpotAgain/)** · [Get the offline app](https://github.com/SmartTradehubSolutions/SpotAgain/releases/latest) · [Give feedback](https://github.com/SmartTradehubSolutions/SpotAgain/issues/new?template=feedback.md)

Your support guide has three screenshots. Each shows a different account number. The field moves between screens. SpotAgain searches for the words **Account ID** as a picture and covers the space beside them. Save the rule for the next batch.

![Account ID moves to a new row in each screenshot. The same rule covers six fictional account numbers in two batches.](labels.gif)

One offline HTML file. No account, server, model download or API key. Changes stay in memory until you export. Use the checker to catch missing covers before publishing documentation.

## Try it in 10 seconds

Open the [live demo](https://smarttradehubsolutions.github.io/SpotAgain/) in desktop Chrome. It starts with fictional screenshots. To work offline, download [index.html](index.html) using GitHub’s **Download raw file** button and double-click the saved file.

Click **Hide by label**, then **Show original values**. The account numbers are different in each screenshot. Click **Try another sample batch** to watch the same rule follow the label. **Review 3 covers** compares the original and covered areas side by side.

[Did all three IDs stay covered? Tell us how the sample went.](https://github.com/SmartTradehubSolutions/SpotAgain/issues/new?template=feedback.md)

## Reuse a label rule

1. Open your screenshots. Choose **Hide by label** and **Draw new**.
2. Draw a tight box around a distinctive, public label. Leave the private value outside this box.
3. On that same image, draw a second box around the value. Leave room for longer values and a gap of at least two pixels from the label.
4. Set how many labels to expect on each image. Check the preview. Missing, unexpected, low-confidence, clipped and overlapping results require attention. **The first manual box replaces every automatic cover on that image.** Draw at least the expected number of covers. You can add extra boxes for longer values or other details, up to 50 manual boxes per image. In the enlarged view, choose **Remove last box** to correct a mistake or **Done** to return to the batch.
5. **Save rule** shows the actual crop before downloading. The JSON contains the label pixels, relative position, size, expected count and cover color. Anyone with the file can view the crop. Save only a public label. Batch-specific corrections and skips stay out of the file.
6. Review the before-and-after crops, apply the covers and choose **Review & export**. Inspect each result at actual size. Skipped images stay out of the export even if you edit them later. **Undo** returns to the preview with your manual boxes and skips intact. To include a skipped image, choose **Restore** on its card, review and apply again.
7. For a fresh batch, open the new screenshots, choose **Hide by label** and **Load rule**. If a custom rule is already active in this tab, opening a new batch in label mode reuses it.

**What it checks.** The rule follows a repeated graphic and scales its offset. If a value moves independently, wraps or exceeds the selected area, it might still be visible. Inspect the full result. This tool cannot certify that an image is free of sensitive information.

## Catch a missed cover before publishing

[The optional checker](check.md) reads your exported PNGs and verifies that the predicted rectangles contain only opaque cover pixels. Its JSON report uses input indices. It leaves source files alone. Try the bundled fictional example after the [CLI setup](CLI.md#set-up-once).

```sh
python check.py examples/account-label.json examples/before.png examples/after.png --channel chrome
```

Expect one finding on the first file and a pass on the second, with exit code 1. Use exit code 0 for a passing batch. Exit code 2 means a file, rule or runtime is invalid. The browser editor works independently of Python.

## Find and replace the same detail

![Select Maya Chen once and replace the six highlighted copies with Guest 01](demo.gif)

For a recurring name, avatar or logo, use **Find & replace**. The opening sample is already selected. Click **Replace 6 matches** or **Undo** to experiment.

1. Drop a batch of still PNG, JPEG or WebP screenshots, or paste one. If a file is unreadable, SpotAgain lists it and loads the other valid images within the batch limits. Draw around a repeated detail. Enlarge small images with the corner button.
2. Check the outlined areas. Click a wrong match to exclude it. Resized candidates appear in amber. Review them together before applying. **Check images without matches** offers a looser second pass where nothing was found. These additional suggestions start unchecked.
3. Choose **Cover**, **Label** or **Image**. Click **Replace**. Undo restores the selection, including matches you excluded. Repeat with other details. Select **This box only** for manual corrections.
4. Click **Export** and review every image at actual size. You get one new PNG or a ZIP of edited PNGs. Unchanged files are skipped and source filenames are replaced with neutral names.

**Example uses**

- A support engineer needs to replace the same account badge in a dozen screenshots for a public bug report.
- A project maintainer is updating the logo across documentation screenshots and wants to see every candidate before committing changes.
- A video editor wants timestamps for a recurring title card, badge or UI state.

## Search a recording

Open one seekable video that your browser can play. Move the slider to an example, draw your box and click **Find timestamps**. Select a time range to jump to its first matching sample or export a CSV with one row per matching sample. This searches frames and leaves the video unchanged.

## Know what can go wrong

SpotAgain compares the pixels you select. It does not read text, recognize people or discover every piece of sensitive information. Even a slight font change, crop or resize can cause a miss. Similar icons can produce false matches. Always check the output before sharing.

| Input | Limits in this version |
| --- | --- |
| Screenshots | 60 files, 40 megapixels total. Up to 18 megapixels and 36 MB per image, 16,000 px per side. Transparent pixels are composited on white. Use static images. |
| Search | Up to 100 automatic matches per image. The default combines fixed sizes with shape comparison for high-contrast details roughly 67% to 150% of the original size. Small text and reflowed type are harder. Turn resizing off under Search options for the original single-size search. |
| Video | 3,600 samples, at most 25 matches per sample. Frames are reduced to at most 1,080 px along the longest side. Fast appearances between samples are skipped. |
| Browser | Tested in desktop Chrome on Windows. Other browsers, devices and codecs may behave differently. |

## How it works

The editor reads pixels from local canvases and searches in a Web Worker. The [matcher](src/matcher.js) checks distinctive colors first, compares promising regions in detail and removes duplicate overlapping boxes. A similarity score is a heuristic, not a probability. [Export](src/output.js) draws opaque replacements into new images. The app has no analytics or storage backend. The **Reset** button clears the working session. Save your work before closing.

[Optional command line](CLI.md) · [Benchmarks and tests](TESTING.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

### Build from source

Node.js 22 or newer is sufficient. There are no npm dependencies.

```sh
node build.mjs
node --test test/matcher.test.js test/output.test.js test/scale.test.js
```

Edit files under `src/` and regenerate `index.html` before committing. The checked-in HTML is ready to open directly or serve from a static host.
