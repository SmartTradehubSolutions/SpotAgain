"""Search screenshots offline using SpotAgain's browser matcher."""

import argparse
import base64
import json
import math
from pathlib import Path
import sys


def image_bytes(path):
    # Pass the image contents to Chromium, never a file URL or path.
    if str(path).startswith(("//", "\\\\")) or not path.is_file():
        raise ValueError("Expected a local image file")
    data = path.read_bytes()
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        mime = "image/png"
    elif data.startswith(b"\xff\xd8\xff"):
        mime = "image/jpeg"
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        mime = "image/webp"
    else:
        raise ValueError("Expected PNG, JPEG or WebP data")
    return [mime, base64.b64encode(data).decode("ascii")]


DECODE = """
async function readPixels([mime, encoded]) {
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const image = await createImageBitmap(new Blob([bytes], {type: mime}));
  const {width, height} = image;
  const ctx = new OffscreenCanvas(width, height).getContext('2d', {willReadFrequently: true});
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0);
  image.close();
  return ctx.getImageData(0, 0, width, height);
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("template", type=Path)
    parser.add_argument("screens", type=Path, nargs="+")
    parser.add_argument("--adaptive", action="store_true", help="Look for resized text and icons")
    parser.add_argument("--threshold", type=float, default=0.88, help="Similarity, 0 to 1")
    parser.add_argument("--scales", default="1", help="Comma-separated template scales, e.g. 1,1.25")
    parser.add_argument("--channel", choices=["chrome", "msedge", "chromium"],
                        help="Browser channel. Defaults to Playwright Chromium, then installed Chrome.")
    args = parser.parse_args()
    if not 0 <= args.threshold <= 1:
        parser.error("--threshold must be between 0 and 1")
    try:
        scales = [float(part) for part in args.scales.split(",")]
        if any(not math.isfinite(s) or s <= 0 for s in scales):
            raise ValueError
    except ValueError:
        parser.error("--scales needs comma-separated positive numbers")

    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError:
        parser.error("Install Playwright first. See CLI.md for setup.")

    results = []
    source = "matcher"
    try:
        matcher = Path(__file__).with_name("src").joinpath("matcher.js").read_text(encoding="utf-8")
        source = "browser"
        with sync_playwright() as pw:
            channel = args.channel
            if channel is None and not Path(pw.chromium.executable_path).is_file():
                channel = "chrome"
            browser = pw.chromium.launch(channel=channel, headless=True)
            try:
                context = browser.new_context(offline=True, service_workers="block")
                context.route("**/*", lambda route: route.abort())
                page = context.new_page()
                page.add_script_tag(content=matcher + "\n" + DECODE)
                source = args.template.name
                page.evaluate("""async data => {
                    window.findPatch = makeMatcher(await readPixels(data));
                }""", image_bytes(args.template))
                options = {"threshold": args.threshold, "scales": scales, "adaptive": args.adaptive}
                for path in args.screens:
                    source = path.name
                    result = page.evaluate("""async ([data, options]) => {
                        const image = await readPixels(data);
                        const matches = findPatch(image, options);
                        return {width: image.width, height: image.height, matches};
                    }""", [image_bytes(path), options])
                    results.append({"file": path.name, **result})
            finally:
                browser.close()
    except (OSError, ValueError, Error) as exc:
        print(f"SpotAgain ({source}): {exc}", file=sys.stderr)
        return 1
    print(json.dumps(results, allow_nan=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
