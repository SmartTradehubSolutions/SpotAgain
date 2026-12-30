"""Check saved screenshots against one SpotAgain anchor rule, without editing them."""

import argparse
import base64
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
from cli import image_bytes


ROOT = Path(__file__).resolve().parent
EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}

# Decode without a white background so a translucent cover can never pass.
# Only aggregate counts and rule diagnostics leave the browser context.
GUARD = """
async function startCheck(config) {
  const rule = await loadRule(config);
  const find = makeMatcher(rule.patch);
  const rgb = rule.color.slice(1).match(/../g).map(v => parseInt(v, 16));
  window.inspectStill = async ([mime, encoded]) => {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], {type: mime}));
    const {width, height} = bitmap;
    if (width * height > 18000000 || Math.max(width, height) > 16000) {
      bitmap.close();
      throw Error('Size limit');
    }
    const ctx = new OffscreenCanvas(width, height).getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const image = ctx.getImageData(0, 0, width, height);
    const found = find(image, ruleSettings());
    const {boxes, issues} = projectRule(rule, found, width, height);

    function covered({x, y, w, h}) {
      if (![x,y,w,h].every(Number.isInteger) || x < 0 || y < 0 ||
          w <= 0 || h <= 0 || x + w > width || y + h > height) {
        throw Error('Invalid projected box');
      }
      const pixels = image.data;
      for (let row = y; row < y + h; row++) {
        let i = 4 * (row * width + x);
        for (let col = 0; col < w; col++, i += 4) {
          if (pixels[i] !== rgb[0] || pixels[i+1] !== rgb[1] ||
              pixels[i+2] !== rgb[2] || pixels[i+3] !== 255) return false;
        }
      }
      return true;
    }

    const incomplete = boxes.filter(box => !covered(box)).length;
    const review = issues.length > 0 || found.length !== rule.expected ||
                   boxes.length !== rule.expected || !boxes.length;
    return {
      status: review ? 'review' : incomplete ? 'needs_cover' : 'pass',
      anchors: found.length, checked: boxes.length, incomplete, issues
    };
  };
  return rule.expected;
}
"""


def report(status, **more):
    print(json.dumps({"format": "spotagain-check-v1", "status": status, **more},
                     allow_nan=False))
    return {"pass": 0, "findings": 1, "invalid": 2}[status]


class Parser(argparse.ArgumentParser):
    def error(self, message):
        # Raw parser errors can include filenames or argument contents.
        raise SystemExit(report("invalid", reason="arguments"))


def local(path):
    if str(path).startswith(("//", "\\\\")) or path.is_symlink():
        raise ValueError("Expected a local path")
    return path


def expand(paths):
    for path in paths:
        local(path)
    if len(paths) == 1 and paths[0].is_dir():
        candidates = (p for p in paths[0].iterdir()
                      if p.suffix.lower() in EXTENSIONS and not p.is_dir())
        paths = sorted(candidates, key=lambda p: (p.name.casefold(), p.name))
    if not paths or any(p.is_dir() for p in paths):
        raise ValueError("Supply one nonempty folder or one or more files")
    return paths


def still_image(path):
    if local(path).stat().st_size > 36 * 1024 * 1024:
        raise ValueError("Size limit")
    mime, encoded = image_bytes(path)
    # Refuse animated files. Checking only frame zero would silently skip data.
    if mime != "image/jpeg":
        png = mime == "image/png"
        data = base64.b64decode(encoded)
        pos = 8 if png else 12
        while pos + 8 <= len(data):
            a, b = data[pos:pos + 4], data[pos + 4:pos + 8]
            tag = b if png else a
            if tag in (b"acTL", b"ANIM", b"ANMF"):
                raise ValueError("Expected a still image")
            size = int.from_bytes(a if png else b, "big" if png else "little")
            pos += size + (12 if png else 8 + (size & 1))
    return [mime, encoded]


def main():
    parser = Parser(description=__doc__)
    parser.add_argument("rule", type=Path)
    parser.add_argument("inputs", type=Path, nargs="+", help="screenshots or one folder")
    parser.add_argument("--channel", choices=("chrome", "msedge", "chromium"))
    args = parser.parse_args()
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError:
        return report("invalid", reason="playwright_missing")

    stage = "inputs"
    results = []
    try:
        paths = expand(args.inputs)
        stage = "rule"
        if not local(args.rule).is_file() or args.rule.stat().st_size > 12 * 1024 * 1024:
            return report("invalid", reason="rule")
        config = json.loads(args.rule.read_text(encoding="utf-8-sig"))
        if not isinstance(config, dict):
            return report("invalid", reason="rule")
        stage = "runtime"
        scripts = [(ROOT / "src" / name).read_text(encoding="utf-8")
                   for name in ("matcher.js", "rule.js")]
        with sync_playwright() as pw:
            channel = args.channel
            if channel is None and not Path(pw.chromium.executable_path).is_file():
                channel = "chrome"
            browser = pw.chromium.launch(channel=channel, headless=True)
            try:
                context = browser.new_context(offline=True, service_workers="block")
                context.route("**/*", lambda route: route.abort())
                page = context.new_page()
                page.add_script_tag(content="\n;\n".join([*scripts, GUARD]))
                stage = "rule"
                expected = page.evaluate("config => startCheck(config)", config)
                stage = "runtime"
                for index, path in enumerate(paths, 1):
                    try:
                        row = page.evaluate("data => inspectStill(data)", still_image(path))
                    except (ValueError, OSError, Error):
                        row = {"status": "invalid", "reason": "unreadable_or_unsupported"}
                    results.append({"index": index, **row})
            finally:
                browser.close()
    except (ValueError, OSError, Error, RecursionError, OverflowError):
        return report("invalid", reason=stage)

    states = {r["status"] for r in results}
    status = "invalid" if "invalid" in states else "pass" if states == {"pass"} else "findings"
    return report(status, expected=expected, results=results)


if __name__ == "__main__":
    sys.exit(main())
