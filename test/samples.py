"""Exercise both sample sessions and keyboard corrections in offline Chrome."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

APP = Path(__file__).resolve().parents[1] / 'index.html'


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome')
        page = browser.new_page(offline=True, viewport={'width': 1366, 'height': 900})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        page.goto(APP.as_uri())
        loc = page.locator
        expect(loc('#apply')).to_have_text('Replace 6 matches')
        loc('#label').fill('W' * 70)
        expect(loc('#sizeWarning')).to_be_visible()
        loc('#label').fill('Visitor')
        expect(loc('#sizeWarning')).to_be_hidden()
        loc('#apply').click()
        expect(loc('#summary')).to_have_text('6 edits applied')
        loc('#labelMode').click()
        expect(loc('#approve')).to_have_text('Review 3 covers')
        expect(loc('#undo')).to_be_disabled()
        loc('#expected').fill('999')
        loc('#expected').press('Tab')
        expect(loc('#expected')).to_have_value('1')
        expect(loc('#toast')).to_contain_text('whole number')
        loc('#expected').fill('2')
        loc('#expected').press('Tab')
        expect(loc('#another')).to_be_visible()
        expect(loc('#approve')).to_be_disabled()
        loc('#expected').fill('1')
        loc('#expected').press('Tab')
        loc('#another').click()
        expect(loc('#approve')).to_have_text('Review 3 covers')
        loc('.rulefoot button').first.click()
        expect(loc('.rulefoot button').first).to_be_focused()
        loc('#approve').click()
        loc('#modal .primary').click()
        expect(loc('#labelExport')).to_be_focused()
        loc('#copiesMode').click()
        expect(loc('#summary')).to_have_text('6 edits applied')
        expect(loc('#label')).to_have_value('Visitor')
        expect(loc('#board .excludedNote')).to_have_count(0)
        expect(loc('#export')).to_be_enabled()
        loc('#undo').click()
        expect(loc('#apply')).to_have_text('Replace 6 matches')
        loc('#board .hit').first.press('Enter')
        expect(loc('#board .hit.off')).to_be_focused()
        expect(loc('#apply')).to_have_text('Replace 5 matches')
        page.keyboard.press('Escape')
        expect(loc('#board .hit')).to_have_count(0)
        page.keyboard.press('Control+z')
        expect(loc('#apply')).to_have_text('Replace 5 matches')
        expect(loc('#board .hit.off')).to_have_count(1)
        loc('#labelMode').click()
        expect(loc('.fname').first).to_have_text('case-04.png')
        expect(loc('#labelExport')).to_be_visible()
        loc('#undo').click()
        expect(loc('#approve')).to_have_text('Review 2 covers')
        expect(loc('.rulefoot').first).to_contain_text('Excluded')
        loc('#copiesMode').click()
        expect(loc('#apply')).to_have_text('Replace 5 matches')
        loc('#reset').click()
        expect(loc('#apply')).to_have_text('Replace 6 matches')
        loc('#labelMode').click()
        expect(loc('#approve')).to_have_text('Review 3 covers')
        expect(loc('.fname').first).to_have_text('case-01.png')
        assert not errors, errors
        browser.close()
        print('PASS   separate sample edits, focus, label warnings, Escape, Undo, reset')


if __name__ == '__main__':
    main()
