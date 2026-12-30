"""Exercise check.py from a clean working directory using fictional screenshots."""

import base64
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


CHECK = Path(__file__).resolve().parents[1] / "check.py"
FIXTURES = """
() => {
  function canvas(w,h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const t = c.getContext('2d');
    t.fillStyle = 'white'; t.fillRect(0, 0, w, h);
    return t;
  }
  const t = canvas(126,30);
  t.fillStyle = '#286345'; t.fillRect(1, 2, 8, 26);
  t.font = 'bold 17px Arial'; t.fillText('Account ID', 15, 21);
  const rule = {format:'spotagain-anchor-v1', anchor:t.canvas.toDataURL(),
                dx:152, dy:0, w:158, h:30, color:'#191c29', expected:1};
  const rows = [[24,38],[190,128]];
  function shot(anchors, state='solid', type='image/png') {
    const s = canvas(560,228);
    for (const [x,y] of anchors) {
      s.font = '17px Arial'; s.fillStyle = '#191c29';
      s.fillText('Fictional data', x+154, y+20);
      if (state !== 'open') s.fillRect(x+150,y-2,162,34);
      if (state === 'pinhole') s.clearRect(x+174, y+5, 1, 1);
      if (state === 'edge') {
        s.fillStyle = '#191c2a'; s.fillRect(x+311,y+31,1,1);
      }
    }
    for (const [x,y] of anchors) s.drawImage(t.canvas, x, y);
    return s.canvas.toDataURL(type).split(',')[1];
  }
  return {rule, images:{
    solid:shot(rows.slice(0,1)), moved:shot(rows.slice(1)), both:shot(rows),
    open:shot(rows.slice(1),'open'), alpha:shot(rows.slice(1),'pinhole'),
    edge:shot(rows.slice(1),'edge'), absent:shot([]), clipped:shot([[405,32]]),
    overlap:shot([[24,38],[230,38]]), lossy:shot(rows.slice(1),'solid','image/jpeg')
  }};
}
"""


def exercise(folder, channel):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=channel, headless=True)
        page = browser.new_page(offline=True)
        fixtures = page.evaluate(FIXTURES)
        browser.close()

    rules = fixtures["rule"]
    for name, count in (("one", 1), ("two", 2), ("bad", 0)):
        (folder / (name + ".json")).write_text(
            json.dumps(dict(rules, expected=count)), encoding="utf-8")
    for name, data in fixtures["images"].items():
        suffix = ".jpg" if name == "lossy" else ".png"
        (folder / (name + suffix)).write_bytes(base64.b64decode(data))
    batch = folder / "batch"
    batch.mkdir()
    (batch / "Z-private.png").write_bytes((folder / "moved.png").read_bytes())
    (batch / "a-private.PNG").write_bytes((folder / "solid.png").read_bytes())
    (folder / "invalid-private.png").write_bytes(b"invalid content")
    (folder / "empty").mkdir()

    def snapshot():
        return {p: p.read_bytes() for p in folder.rglob("*") if p.is_file()}

    def run(code, *params):
        cmd = [sys.executable, str(CHECK), *params, "--channel", channel]
        out = subprocess.run(cmd, cwd=folder, text=True, capture_output=True, timeout=90)
        assert out.returncode == code, (out.returncode, out.stdout, out.stderr)
        assert "private" not in out.stdout and str(folder) not in out.stdout
        assert ".png" not in out.stdout and "base64" not in out.stdout
        obj = json.loads(out.stdout)
        assert obj["status"] == ("pass", "findings", "invalid")[code]
        rows = obj.get("results", [])
        assert [r["index"] for r in rows] == list(range(1, len(rows) + 1))
        return rows

    before = snapshot()
    mixed = run(1, "one.json", "solid.png", "moved.png", "open.png", "alpha.png",
                "edge.png", "absent.png", "clipped.png", "both.png", "lossy.jpg")
    assert [r["status"] for r in mixed[:-1]] == [
        "pass", "pass", "needs_cover", "needs_cover", "needs_cover",
        "review", "review", "review"
    ], mixed
    assert mixed[-1]["status"] in ("review", "needs_cover"), mixed[-1]
    assert mixed[4]["incomplete"] == 1
    assert all(r["issues"] for r in mixed[5:8])
    assert mixed[5]["anchors"] == 0 and mixed[6]["checked"] == 0
    assert mixed[7]["anchors"] == 2
    print("PASS   shifted label, raw value, transparent pixel, padding, missing, clipped, extra, JPEG")
    multi = run(1, "two.json", "both.png", "overlap.png")
    assert multi[0]["status"] == "pass" and multi[0]["checked"] == 2
    assert multi[1]["status"] == "review" and multi[1]["issues"]
    assert len(run(0, "one.json", "batch")) == 2
    print("PASS   expected count, overlap, mixed-case folder, no filenames in report")
    invalid = run(2, "one.json", "open.png", "invalid-private.png")
    assert [r["status"] for r in invalid] == ["needs_cover", "invalid"]
    run(2, "one.json", "empty")
    run(2, "bad.json", "solid.png")
    run(2, "one.json")
    assert before == snapshot()
    print("PASS   invalid image, empty batch, invalid rule, usage errors, unchanged inputs")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        exercise(Path(tmp), sys.argv[1] if len(sys.argv) > 1 else "chrome")
