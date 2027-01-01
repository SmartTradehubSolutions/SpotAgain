"""Exercise the file picker with unreadable images in a batch, offline."""
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

from browser import box

ROOT = Path(__file__).resolve().parents[1]
APP = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'index.html'


def png(name, data=b'not a PNG'):
    return {'name': name, 'mimeType': 'image/png', 'buffer': data}


def main():
    before = (ROOT / 'examples/before.png').read_bytes()
    after = (ROOT / 'examples/after.png').read_bytes()
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless=True)
        pg = chrome.new_page(offline=True, viewport={'width': 1366, 'height': 850})
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        pg.goto(APP.as_uri())
        loc = pg.locator

        def pick(button, files):
            with pg.expect_file_chooser() as chooser:
                loc(button).click()
            chooser.value.set_files(files)

        expect(loc('#apply')).to_be_enabled()
        pick('#open', [png('one.png', before), png('damaged.png'), png('two.png', after)])
        names = loc('#board .fname')
        expect(names).to_have_text(['one.png', 'two.png'])
        expect(loc('#modal')).to_be_visible()
        expect(loc('#modal li')).to_contain_text('damaged.png')
        expect(loc('#modal')).to_contain_text('2 of 3')
        loc('#modal .primary').click()
        print('PASS   loaded both valid images around a corrupt PNG in selection order')

        # Make an edit that must survive a failed attempt to open a new session.
        box(pg, loc('#board canvas').first, [344, 345, 172, 52])
        loc('#single').click()
        loc('#apply').click()
        expect(loc('#export')).to_be_enabled()
        pick('#open', [png('bad.png'), png('empty.png', b'')])
        expect(loc('#modalTitle')).to_have_text('Start a new session?')
        loc('#modal .primary').click()
        expect(loc('#modal li')).to_have_count(2)
        expect(loc('#modal')).to_contain_text('unchanged')
        pg.keyboard.press('Escape')
        expect(loc('#modal')).to_be_hidden()
        expect(names).to_have_text(['one.png', 'two.png'])
        expect(loc('#undo')).to_be_enabled()
        expect(loc('#export')).to_be_enabled()
        print('PASS   all-invalid replacement preserves the active batch and edits')

        pick('#add', [png('<img src=x>.png'), png('three.png', before)])
        expect(loc('#modal li')).to_contain_text('<img src=x>.png')
        expect(loc('#modal img')).to_have_count(0)
        expect(loc('#modal')).to_contain_text('1 of 2')
        loc('#close').click()
        expect(names).to_have_text(['one.png', 'two.png', 'three.png'])
        expect(loc('#export')).to_be_enabled()
        pick('#add', [png('broken.png')])
        expect(loc('#modal')).to_contain_text('unchanged')
        loc('#modal .primary').click()
        expect(names).to_have_text(['one.png', 'two.png', 'three.png'])
        expect(loc('#export')).to_be_enabled()
        print('PASS   mixed append, literal filenames and all-invalid append')

        pick('#add', [png(f'image{i}.png', before) for i in range(58)])
        expect(loc('#toast')).to_contain_text('up to 60')
        expect(names).to_have_text(['one.png', 'two.png', 'three.png'])
        expect(loc('#export')).to_be_enabled()
        assert not errors, errors
        print('PASS   count cap includes existing images, no browser errors or network requests')
        chrome.close()


if __name__ == '__main__':
    main()
