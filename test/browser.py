"""Offline integration test. Run with python test/browser.py and Chrome + Playwright."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import base64
import sys

APP = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1] / 'index.html'

def box(page, locator, coords):
    frame=locator.bounding_box()
    size=locator.evaluate('c=>[c.width,c.height]')
    x,y,w,h=coords
    def p(a,b):
        return frame['x']+frame['width']*a/size[0],frame['y']+frame['height']*b/size[1]
    page.mouse.move(*p(x,y))
    page.mouse.down()
    page.mouse.move(*p(x+w,y+h),steps=6)
    page.mouse.up()

def main():
    with sync_playwright() as playwright, TemporaryDirectory() as tmp:
        b=playwright.chromium.launch(channel='chrome',headless=True)
        pg=b.new_page(viewport=dict(width=1366,height=870),offline=True)
        pg.set_default_timeout(10000)
        errors=[]
        pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.on('request',lambda r:errors.append(r.url) if r.url.startswith(('https:','http:')) else None)
        pg.goto(APP.as_uri())
        loc=pg.locator
        def matches(n):
            expect(loc('#apply')).to_have_text(f'Replace {n} match'+('es' if n!=1 else ''))
            expect(loc('#apply')).to_be_enabled()
            expect(loc('#board .hit:not(.off)')).to_have_count(n)
        matches(6)
        expect(loc('#threshold')).to_have_value('0.88')
        loc('#board .hit').nth(1).click()
        matches(5)
        loc('#board .off').click()
        matches(6)
        loc('#label').fill('Writer A')
        loc('#apply').click()
        expect(loc('#export')).to_be_enabled()
        expect(loc('#summary')).to_have_text('6 edits applied')
        loc('#export').click()
        loc('#modal').get_by_text('Next', exact=True).click()
        loc('#modal').get_by_text('Previous', exact=True).click()
        with pg.expect_download() as dl:
            loc('#modal .primary').click()
        with ZipFile(dl.value.path()) as z:
            assert z.testzip() is None
            assert z.namelist()==[f'spotagain-{i:02}.png' for i in range(1,4)]
            for i,name in enumerate(z.namelist()):
                url='data:image/png;base64,'+base64.b64encode(z.read(name)).decode()
                assert pg.evaluate("""async ([url,i])=>{
                    let im=new Image();im.src=url;await im.decode();
                    if(im.width!==720||im.height!==948)return false;
                    let c=blank(720,948);ctx(c).drawImage(im,0,0);
                    const png=imageOf(c).data, before=imageOf(items[i].canvas).data;
                    let blocks=historyStack[0].filter(h=>h.idx===i);
                    if(blocks.length!==2)return false;
                    for(let k=0;k<png.length;k+=4){
                      if(png[k+3]!==255)return false;
                      let x=k/4%720,y=Math.floor(k/2880);
                      if(blocks.some(m=>x>=m.x-1&&x<=m.x+m.w&&y>=m.y-1&&y<=m.y+m.h)){
                        if(png[k]<82||png[k+1]<65||png[k+2]<201)return false
                      }else if(before[k]!==png[k]||before[k+1]!==png[k+1]||before[k+2]!==png[k+2])return false
                    }
                    return true
                }""",[url,i])
        print('PASS   demo, exclude, re-include, replace, review, ZIP, pixel comparison')
        loc('#undo').click()
        expect(loc('#export')).to_be_disabled()
        matches(6)
        expect(loc('#apply')).to_be_focused()
        loc('#board .hit').nth(1).click()
        matches(5)
        excluded=loc('#board .off').get_attribute('aria-label')
        loc('#apply').click()
        loc('#label').fill('Writer B')
        loc('#undo').click()
        matches(5)
        expect(loc('#toast')).to_contain_text('undone')
        expect(loc('#board .off')).to_have_attribute('aria-label',excluded)
        expect(loc('#label')).to_have_value('Writer A')
        expect(loc('#apply')).to_be_focused()
        print('PASS   undo restores selection, excluded match and replacement settings')
        loc('#single').click()
        matches(1)
        loc('[data-style="ink"]').click()
        loc('#apply').click()
        loc('#export').click()
        with pg.expect_download() as dl:
            loc('#modal .primary').click()
        assert dl.value.path().read_bytes()[:8]==bytes.fromhex('89504E470D0A1A0A')
        print('PASS   manual drag, undo, cover one area, single PNG')
        # Arbitrary local input with the same detail in different places and an unrelated file.
        files=[]
        for i in range(4):
            data=pg.evaluate("""i=>{
                const c=blank(600,396),t=ctx(c);t.fillStyle='white'; t.fillRect(0,0,600,396);
                if(i!==3){t.fillStyle='#0b4661';t.fillRect(52+100*i,68+90*i,110,36);
                  t.fillStyle='white';t.font='bold 22px Arial';t.fillText('Starlight',60+100*i,94+90*i)}
                return c.toDataURL().split(',')[1]
            }""",i)
            f=Path(tmp)/f'Example & file {i}.png'
            f.write_bytes(base64.b64decode(data));files.append(f)
        loc('#files').set_input_files(files)
        expect(loc('#board .card')).to_have_count(4)
        box(pg,loc('#board canvas').first,[47,63,120,46])
        matches(3)
        loc('[data-style="image"]').click()
        loc('#replacement').set_input_files(files[0])
        expect(loc('#apply')).to_be_enabled()
        loc('#apply').click()
        expect(loc('#summary')).to_have_text('3 edits applied')
        loc('#export').click()
        with pg.expect_download() as dl:
            loc('#modal .primary').click()
        with ZipFile(dl.value.path()) as z:
            assert len(z.namelist())==3 and z.testzip() is None
        print('PASS   input, moving detail, replacement image, untouched file omitted')
        loc('#reset').click()
        loc('#modal .primary').click()
        matches(6)
        loc('#clear').click()
        loc('.cardfoot button').first.click()
        box(pg,loc('.viewer canvas'),[38,168,268,76])
        matches(6)
        for width in [1440,1120,850,740,430,390,360]:
            pg.set_viewport_size({'width':width,'height':860})
            assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        assert not errors,errors
        print('PASS   reset, enlarged selection, 7 viewport widths, zero web requests')
        b.close()

if __name__=='__main__':
    main()
