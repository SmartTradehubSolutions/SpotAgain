"""Draw a reusable label rule, transfer it to another batch and verify the exported ZIP."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json, base64, subprocess, sys

ROOT=Path(__file__).resolve().parents[1]
APP=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else ROOT/'index.html'

def drag(pg, canvas, x,y,w,h):
    canvas.scroll_into_view_if_needed()
    pos=canvas.bounding_box()
    width,height=canvas.evaluate('c=>[c.width,c.height]')
    point=lambda x,y: (pos['x']+pos['width']*x/width,pos['y']+pos['height']*y/height)
    pg.mouse.move(*point(x,y));pg.mouse.down()
    pg.mouse.move(*point(x+w,y+h),steps=6);pg.mouse.up()

def guard(rule,folder,rc):
    cmd=[sys.executable,str(ROOT/'check.py'),str(rule),str(folder),'--channel','chrome']
    proc=subprocess.run(cmd,capture_output=True,text=True,timeout=80)
    assert proc.returncode==rc,(proc.stdout,proc.stderr)
    report=json.loads(proc.stdout)
    assert len(report['results'])==3,report
    assert all(r['status']==('pass' if rc==0 else 'needs_cover') for r in report['results']),report

def main():
    with sync_playwright() as p, TemporaryDirectory() as temp:
        tmp=Path(temp)
        source=tmp/'input';source.mkdir()
        dest=tmp/'output';dest.mkdir()
        b=p.chromium.launch(channel='chrome',headless=True)
        pg=b.new_page(offline=True,viewport={'width':1440,'height':900})
        pg.set_default_timeout(18000)
        errors=[]
        pg.on('pageerror',lambda exc:errors.append(str(exc)))
        pg.on('request',lambda r:errors.append(r.url) if r.url.startswith(('https:','http:')) else None)
        pg.goto(APP.as_uri())
        loc=pg.locator
        loc('#labelMode').click()
        expect(loc('#approve')).to_have_text('Review 3 covers')
        expect(loc('.covered')).to_have_count(3)
        loc('#reveal').click()
        expect(loc('.outlined')).to_have_count(3)
        loc('#another').click()
        expect(loc('#approve')).to_have_text('Review 3 covers')
        loc('#newRule').click()
        first=loc('#board canvas').first
        drag(pg,first,40,578,202,54)
        expect(loc('#anchorCrop')).to_be_visible()
        drag(pg,first,338,576,264,58)
        expect(loc('#approve')).to_have_text('Review 3 covers')
        loc('#saveRule').click()
        with pg.expect_download() as dl:
            loc('#modal .primary').click()
        rule=tmp/'local.spotagain.json';dl.value.save_as(rule)
        record=json.loads(rule.read_text())
        assert set(record)=={'format','anchor','color','expected','w','h','dx','dy'}
        assert record['anchor'].startswith('data:image/png;base64,')
        assert pg.evaluate("""async obj=>{
          const r=await loadRule(obj), p=r.patch, draft=labelRule.patch;
          return p.width===draft.width&&p.height===draft.height&&p.width<209&&p.height<58
             &&p.data.every((v,k)=>v===draft.data[k])
        }""",record)
        print('PASS   drew two boxes, exported label-only file, verified exact saved pixels',flush=True)
        pg.reload()
        for n,s in enumerate(pg.evaluate('labelSamples(0).map(o=>o.canvas.toDataURL().split(",")[1])')):
            (source/f'private-{n}.png').write_bytes(base64.b64decode(s))
        loc('#files').set_input_files(sorted(source.glob('*.png')))
        expect(loc('#sample')).to_be_hidden()
        loc('#labelMode').click()
        expect(loc('#anchorCrop')).to_be_hidden()
        loc('#ruleFile').set_input_files(rule)
        expect(loc('#approve')).to_have_text('Review 3 covers')
        loc('#expected').fill('2');loc('#expected').press('Tab')
        expect(loc('#approve')).to_be_disabled()
        expect(loc('.problem')).to_have_count(3)
        loc('#expected').fill('1');loc('#expected').press('Tab')
        expect(loc('#approve')).to_have_text('Review 3 covers')
        loc('#approve').click()
        expect(loc('.pair')).to_have_count(3)
        loc('#modal .primary').click()
        expect(loc('#export')).to_be_enabled()
        loc('#export').click()
        with pg.expect_download() as dl:
            loc('#modal .primary').click()
        with ZipFile(dl.value.path()) as z:
            assert z.testzip() is None and len(z.namelist())==3
            for idx,name in enumerate(z.namelist()):
                data=z.read(name);(dest/f'out-{idx}.png').write_bytes(data)
                assert pg.evaluate("""async ([src,idx])=>{
                  const im=new Image();im.src=src;await im.decode();
                  const c=blank(im.width,im.height);ctx(c).drawImage(im,0,0);
                  const pixels=imageOf(c).data, source=imageOf(items[idx].canvas).data;
                  const ybase=[0,2,1][idx]*118;
                  for(let y=350+ybase;y<392+ybase;y++){
                    for(let x=350;x<530;x++){
                      const j=(y*c.width+x)*4;
                      if(pixels[j]!==25||pixels[j+1]!==28||pixels[j+2]!==41||pixels[j+3]!==255)return false;
                    }
                  }
                  for(let y=340+ybase;y<396+ybase;y++)for(let x=40;x<242;x++){
                    const j=(y*c.width+x)*4;
                    if(![0,1,2,3].every(m=>source[j+m]===pixels[j+m]))return false
                  }
                  return true;
                }""",['data:image/png;base64,'+base64.b64encode(data).decode(),idx])
        print('PASS   new batch, changed IDs, warnings, contact sheet, exported pixels, intact label',flush=True)
        loc('#undo').click();expect(loc('#approve')).to_have_text('Review 3 covers')
        loc('#expected').fill('2');loc('#expected').press('Tab')
        expect(loc('.problem')).to_have_count(3)
        drag(pg,first,338,340,264,58)
        expect(loc('.problem')).to_have_count(3)
        expect(loc('#approve')).to_be_disabled()
        drag(pg,first,338,458,264,58)
        expect(loc('.problem')).to_have_count(2)
        loc('.problem .rulefoot button').first.click()
        loc('.problem .rulefoot button').first.click()
        expect(loc('#approve')).to_have_text('Review 2 covers')
        decisions=pg.evaluate('ruleResults.map(r=>[r.manual,!!r.skip])')
        assert len(decisions[0][0])==2 and [row[1] for row in decisions]==[False,True,True]
        loc('#approve').click()
        expect(loc('.pair')).to_have_count(2)
        loc('#modal .primary').click()
        assert pg.evaluate("JSON.stringify(exportableIds())")=='[0]'
        loc('#copiesMode').click()
        loc('#undo').click()
        expect(loc('#labelMode')).to_have_attribute('aria-pressed','true')
        expect(loc('#approve')).to_have_text('Review 2 covers')
        expect(loc('#approve')).to_be_focused()
        expect(loc('.problem')).to_have_count(0)
        assert pg.evaluate('ruleResults.map(r=>[r.manual,!!r.skip])')==decisions
        expect(loc('#export')).to_be_disabled()
        loc('#approve').click()
        expect(loc('.pair')).to_have_count(2)
        loc('#modal .primary').click()
        assert pg.evaluate('exportableIds()')==[0]
        # Files added after Apply were never reviewed. Undo must keep the
        # first three decisions while checking the new screenshot separately.
        with pg.expect_file_chooser() as picker:
            loc('#add').click()
        picker.value.set_files(source/'private-0.png')
        expect(loc('#board .card')).to_have_count(4)
        loc('#undo').click()
        expect(loc('#board .card').last).to_have_class('card problem')
        expect(loc('.problem')).to_have_count(1)
        assert pg.evaluate('ruleResults.slice(0,3).map(r=>[r.manual,!!r.skip])')==decisions
        expect(loc('#approve')).to_be_disabled()
        expect(loc('#export')).to_be_disabled()
        print('PASS   undo restores reviewed images and checks appended screenshots separately',flush=True)
        for width in [1440,990,770,390,360]:
            pg.set_viewport_size({'width':width,'height':800})
            assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        assert not errors,errors
        b.close()
        print('PASS   undo, manual override, explicit skip, five widths, no web requests',flush=True)
        guard(rule,source,1);guard(rule,dest,0)
        print('PASS   check.py flagged all original screenshots and accepted all three exported copies')

if __name__=='__main__':
    main()
