"""Exercise scaled-match review and optional suggestions in the shipped editor."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from tempfile import TemporaryDirectory
import base64, sys
from scale_benchmark import HTML, CASES, screenshot
from label import drag, APP

with sync_playwright() as p, TemporaryDirectory() as folder:
    browser=p.chromium.launch(channel='chrome',headless=True)
    context=browser.new_context(offline=True,device_scale_factor=1,viewport={'width':1440,'height':884})
    scene,decode,app=context.new_page(),context.new_page(),context.new_page()
    errors=[]
    app.on('pageerror',lambda e:errors.append(str(e)))
    app.set_default_timeout(16000)
    scene.set_content(HTML)
    files=[]
    for case,mode,idx in [((1,'news',(0,),None),'css',10),(CASES[2],'css',2),(CASES[4],'bitmap',4)]:
        regions=screenshot(scene,decode,case,mode,idx)
        if not files:
            seed=regions[0]
        png=decode.evaluate("""()=>{
          const c=document.createElement('canvas');c.width=screenPixels.width;c.height=screenPixels.height;
          c.getContext('2d').putImageData(screenPixels,0,0);return c.toDataURL().split(',')[1]
        }""")
        f=Path(folder)/f'case-{idx}.png'
        f.write_bytes(base64.b64decode(png));files.append(f)
    app.goto(APP.as_uri())
    loc=app.locator
    loc('#files').set_input_files(files)
    expect(loc('#sample')).to_be_hidden()
    canvas=loc('#board canvas').first
    drag(app,canvas,seed['x'],seed['y'],seed['w'],seed['h'])
    expect(loc('#apply')).to_be_enabled()
    print('Initial',loc('#summary').inner_text(),flush=True)
    assert loc('.hit.resized').count()>0
    if loc('#checkMore').is_visible():
        loc('#checkMore').click()
        expect(loc('#modalTitle')).to_have_text('Review possible misses')
        assert loc('.sizeList input:checked').count()==0
        expect(loc('#modal .primary')).to_be_disabled()
        loc('.sizeList input').first.check()
        loc('#modal .primary').click()
        print('One opt-in suggestion added',loc('#summary').inner_text(),flush=True)
    else:
        print('All screens have candidates on this browser')
    initial=loc('#board .hit:not(.off)').count()
    loc('#apply').click()
    expect(loc('#modalTitle')).to_have_text('Check resized matches')
    loc('.sizeList input').first.uncheck()
    loc('#modal .primary').click()
    assert app.evaluate('historyStack[0].length')==initial-1
    loc('#undo').click()
    expect(loc('#export')).to_be_disabled()
    assert not errors,errors
    browser.close()
    print('PASS   zoom review, rejected candidate excluded, undo')
