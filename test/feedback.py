"""Regression for issue #1. Check downloaded pixels after Apply, Undo and reapply."""
import base64
from pathlib import Path
import sys
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

from label import drag

ROOT = Path(__file__).resolve().parents[1]
APP = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'index.html'


def png_url(data):
    return 'data:image/png;base64,' + base64.b64encode(data).decode()


def screenshots(page):
    """Three tagged copies of the bundled fictional example, with two extra marks on #1."""
    data = page.evaluate("""async src => {
        const im = new Image();
        im.src = src;
        await im.decode();
        return [1, 2, 3].map(id => {
            const c = document.createElement('canvas');
            c.width = im.width;
            c.height = im.height;
            const ctx = c.getContext('2d');
            ctx.drawImage(im, 0, 0);
            ctx.fillStyle = 'rgb(' + id + ',0,0)';
            ctx.fillRect(0, 0, 5, 5);
            if (id === 1) {
                ctx.fillStyle = '#ff0088';
                ctx.fillRect(620, 350, 40, 36); // Longer value beyond the automatic box
                ctx.fillRect(620, 468, 40, 36); // Second hand-drawn cover
            }
            return c.toDataURL().split(',')[1];
        });
    }""", png_url((ROOT / 'examples/before.png').read_bytes()))
    return [dict(name=f'example-{i}.png', mimeType='image/png', buffer=base64.b64decode(raw))
            for i, raw in enumerate(data, 1)]


def inspect_png(page, data):
    return page.evaluate("""async src => {
        const im = new Image();
        im.src = src;
        await im.decode();
        const c = document.createElement('canvas');
        c.width = im.width;
        c.height = im.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(im, 0, 0);
        const covered = (x, y) => ctx.getImageData(x, y, 40, 36).data.every(
            (v, i) => v === [25, 28, 41, 255][i % 4]);
        return {id: ctx.getImageData(0, 0, 1, 1).data[0],
                automatic: covered(365, 350), longer: covered(620, 350),
                second: covered(620, 468)};
    }""", png_url(data))


def read_export(page, button):
    loc = page.locator
    loc(button).click()
    with page.expect_download() as saved:
        loc('#modal .primary').click()
    with ZipFile(saved.value.path()) as archive:
        assert archive.testzip() is None
        return [inspect_png(page, archive.read(name)) for name in archive.namelist()]


def apply_export(page, button):
    loc = page.locator
    loc('#approve').click()
    expect(loc('#modal .pair')).to_have_count(3)
    loc('#modal .primary').click()
    expect(loc('#labelExport')).to_be_visible()
    return read_export(page, button)


def check_skipped_edit(page):
    """Switch tools and edit the skipped image without losing its exclusion marker."""
    loc = page.locator
    loc('#copiesMode').click()
    card = loc('#board .card').last
    note = card.locator('.excludedNote')
    expect(note).to_be_visible()
    expect(note).to_contain_text('Excluded from export')
    loc('#single').click()
    drag(page, card.locator('canvas'), 348, 698, 245, 66)
    expect(card.locator('.hit:not(.off)')).to_have_count(1)
    loc('#apply').click()
    expect(note).to_be_visible()
    expect(note).to_contain_text('Excluded from export')
    assert [row['id'] for row in read_export(page, '#export')] == [1, 2]
    loc('#undo').click()
    expect(card.locator('.hit:not(.off)')).to_have_count(1)
    expect(loc('#apply')).to_be_enabled()
    expect(note).to_be_visible()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(offline=True, viewport={'width': 1440, 'height': 960})
        page.set_default_timeout(15000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.goto(APP.as_uri())
        loc = page.locator
        loc('#files').set_input_files(screenshots(page))
        expect(loc('#sample')).to_be_hidden()

        # Even an earlier edit must not bring a skipped file back into the ZIP.
        loc('#single').click()
        drag(page, loc('#board canvas').last, 24, 90, 380, 72)
        loc('#apply').click()
        loc('#labelMode').click()
        loc('#ruleFile').set_input_files(ROOT / 'examples/account-label.json')
        expect(loc('#approve')).to_have_text('Review 3 covers')
        expect(loc('#expected')).to_have_value('1')

        loc('[aria-label="Enlarge image 1"]').click()
        for y in (336, 454):
            drag(page, loc('#modal canvas'), 333, y, 352, 66)
            expect(loc('#modal')).to_be_visible()
        expect(loc('#modal .covered')).to_have_count(2)
        loc('#close').click()
        loc('.rulefoot').last.get_by_role('button', name='Skip', exact=True).click()

        # Changing the expected label count should only affect validation.
        for n in ('2', '1'):
            loc('#expected').fill(n)
            loc('#expected').press('Tab')
            expect(loc('#board .card').first.locator('.covered')).to_have_count(2)
            expect(loc('.rulefoot').last).to_contain_text('Excluded from export')
            expect(loc('.problem')).to_have_count(1 if n == '2' else 0)

        runs = {'initial': apply_export(page, '#labelExport')}
        loc('#undo').click()
        expect(loc('#export')).to_be_disabled()
        expect(loc('#labelExport')).to_be_hidden()
        runs['undo'] = apply_export(page, '#export')
        loc('#copiesMode').click()
        page.keyboard.press('Control+z')
        expect(loc('#labelMode')).to_have_attribute('aria-pressed', 'true')
        expect(loc('#export')).to_be_disabled()
        runs['undo after mode switch'] = apply_export(page, '#labelExport')
        expected = [
            dict(id=1, automatic=True, longer=True, second=True),
            dict(id=2, automatic=True, longer=False, second=False),
        ]
        failures = {name: rows for name, rows in runs.items() if rows != expected}
        assert not failures, failures
        print('PASS   manual extension, extra cover and skip persist in all three downloaded ZIPs')
        check_skipped_edit(page)
        browser.close()
        assert not errors, errors
        print('PASS   exclusion stays visible across tools, Undo restores single match')


if __name__ == '__main__':
    main()
