"""Create a silent, seekable all-keyframe WebM fixture and exercise the UI offline."""
from playwright.sync_api import sync_playwright,expect
from base64 import b64decode
from pathlib import Path
import struct,csv,time,json,sys

from tempfile import TemporaryDirectory
TEMP=TemporaryDirectory()
OUT=Path(TEMP.name)
APP=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'index.html'
WEBM=OUT/'pulse.webm'
WIDTH,HEIGHT=640,360

def uint(v):
    return v.to_bytes(max(1,(v.bit_length()+7)//8),'big')
def vint(n):
    for b in range(1,9):
        if n < (1<<(7*b))-1:
            return ((1<<(7*b))|n).to_bytes(b,'big')
def elm(tag,body):
    if isinstance(body,int):body=uint(body)
    if isinstance(body,str):body=body.encode()
    return bytes.fromhex(tag)+vint(len(body))+body
def webm(frames):
    d=elm
    dur=len(frames)*250
    header=d('1a45dfa3',d('4286',1)+d('42f7',1)+d('42f2',4)+d('42f3',8)+d('4282','webm')+d('4287',2)+d('4285',2))
    info=d('1549a966',d('2ad7b1',1000000)+d('4d80','qa')+d('5741','qa')+d('4489',struct.pack('>d',float(dur))))
    video=d('e0',d('b0',WIDTH)+d('ba',HEIGHT))
    tracks=d('1654ae6b',d('ae',d('d7',1)+d('73c5',1)+d('83',1)+d('86','V_VP8')+d('23e383',250000000)+video))
    body=info+tracks
    cues=b''
    for i,f in enumerate(frames):
        ts=i*250
        raw=b64decode(f.split(',')[1])
        offset=raw.index(b'VP8 ')+4
        length=int.from_bytes(raw[offset:offset+4],"little")
        vp8=raw[offset+4:offset+4+length]
        cues+=d('bb',d('b3',ts)+d('b7',d('f7',1)+d('f1',len(body))))
        body+=d('1f43b675',d('e7',ts)+d('a3',bytes([0x81,0,0,128])+vp8))
    WEBM.write_bytes(header+d('18538067',body+d('1c53bb6b',cues)))
def truth(t):
    if 1<=t<3:return [(64+16*int(t*4-4),112)]
    if 5<=t<6:return [(368,208)]
    if 6<=t<7:return [(368,208),(96,272)]
    if 9<=t<10:return [(464,272)]
    return []
def gen(page):
    truthdata=[truth(i/4) for i in range(40)]
    frames=page.evaluate("""positions=>{
      let c=document.createElement('canvas'); c.width=640; c.height=360
      let g=c.getContext('2d')
      function text(s,x,y,f='15px Arial',fill='#223143'){g.font=f;g.fillStyle=fill;g.fillText(s,x,y)}
      function chip(x,y,active=true){
        g.fillStyle=active?'#5328b8':'#204f70';g.fillRect(x,y,112,32)
        text(active?'▲ DEPLOY':'●  PAUSED',x+11,y+22,'bold 16px Arial','white')
      }
      return positions.map((rows,i)=>{
        g.fillStyle='white';g.fillRect(0,0,640,360)
        g.fillStyle='#ecf0f8';g.fillRect(0,0,640,78)
        text('Flux Studio',24,47,'bold 23px Arial')
        text('Release log   /   '+(i*.25).toFixed(2)+'s',470,44)
        chip(464,112,false)
        text('Queued for review',64,230)
        text('Next refresh in '+(40-i)+' ticks',224,296)
        for(const [x,y] of rows)chip(x,y)
        return c.toDataURL('image/webp',.94)
      })
    }""",truthdata)
    webm(frames)
    (OUT/'expected.json').write_text(json.dumps([{"seconds":i/4,"targets":[dict(x=x,y=y,w=112,h=32) for x,y in ps]} for i,ps in enumerate(truthdata)],indent=2))

def run(page):
    result=[]
    def record(*x):
        print(*x,flush=True)
        result.append(x)
        (OUT/'events.json').write_text(json.dumps(result,indent=2))
    l=page.locator
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(APP.as_uri())
    page.set_default_timeout(7500)
    with page.expect_file_chooser() as pending:
        l('#movie').click()
    pending.value.set_files(WEBM)
    l('#vstage canvas').wait_for()
    record('load',l('#total').inner_text(),l('#clock').inner_text(),l('#every').input_value())
    record('default threshold',l('#threshold').input_value())
    expect(l('#threshold')).to_have_value("0.88")
    l('#next').click()
    expect(l('#clock')).to_have_text('00:00:01.00')
    c=l('#vstage canvas')
    c.scroll_into_view_if_needed()
    b=c.bounding_box()
    def at(x,y):
        page.mouse.move(b['x']+(x+.05)*b['width']/WIDTH,b['y']+(y+.05)*b['height']/HEIGHT)
    at(64,112);page.mouse.down();at(176,144);page.mouse.up()
    expect(l('#scan')).to_be_enabled()
    record('box',l('#summary').inner_text(),l('#needle').get_attribute('width'),l('#needle').get_attribute('height'))
    for interval in ['1','.25']:
        if interval!='1':
            l('#every').select_option(interval)
            record('interval change removed rows',l('#clips button').count(),l('#export').is_enabled())
        start=time.perf_counter()
        l('#scan').click()
        l('#clips button').first.wait_for(timeout=20000)
        expect(l('#scan')).to_be_enabled()
        elapsed=round(time.perf_counter()-start,3)
        record('scan',interval,elapsed,l('#summary').inner_text(),l('#clips button').all_inner_texts())
        l('#clips button').nth(1).click()
        expect(l('#clock')).to_have_text('00:00:05.00')
        record('jump',l('#clock').inner_text(),l('#vstage .hit').count())
        l('#next').click()
        expect(l('#clock')).to_have_text('00:00:06.00')
        record('duplicate test',l('#clock').inner_text(),l('#vstage .hit').count())

        with page.expect_download() as pending:
            l('#export').click()
        file=pending.value
        name=OUT/('interval-'+interval+'.csv')
        file.save_as(name)
        with name.open() as f:
            rows=list(csv.DictReader(f))
        expected=[(t/4,len(truth(t/4))) for t in range(0,40,int(float(interval)*4)) if truth(t/4)]
        actual=[(float(x["sample_seconds"]),int(x["matches"])) for x in rows]
        assert expected==actual,(expected,actual)
        assert l('#clips button').count()==3
        record('csv',file.suggested_filename,expected==actual,'expected',expected,'actual',actual)
    l('#scan').click()
    page.get_by_role('button',name='Stop search').click()
    expect(l('#clock')).to_have_text('00:00:01.00')
    record('stop',l('#clips button').count(),l('#export').is_enabled(),l('#scan').inner_text())
    l('#scan').click()
    l('#clips button').first.wait_for(timeout=16000)
    expect(l('#scan')).to_be_enabled()
    record('restart',l('#summary').inner_text(),l('#clips button').count())
    l('#clear').click()
    record('cleared',l('#clips button').count(),l('#export').is_enabled(),l('#scan').is_enabled())
    l('#reset').click()
    page.get_by_role('button',name='Clear session').click()
    l('#sample').wait_for(state='visible')
    record('reset',l('#board canvas').count(),l('#vstage canvas').count(),l('#exportLabel').inner_text(),l('#clips button').count())
    record('page errors',errors)
    assert not errors,errors
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    context=browser.new_context(viewport={'width':1380,'height':940},device_scale_factor=1,accept_downloads=True)
    context.set_offline(True)
    page=context.new_page()
    try:
        gen(page)
        run(page)
    except Exception:

        print(page.locator('#summary').inner_text(),page.locator('#toast').inner_text())
        raise
    finally:
        browser.close()
        TEMP.cleanup()
