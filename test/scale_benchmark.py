"""Offline browser benchmark for resized screenshot handles.

    python scale_benchmark.py ../src/matcher.js --adaptive
    python scale_benchmark.py path/to/old/matcher.js

Requires Python 3.10+, Playwright and Google Chrome. All screenshots are
fictional and in memory. The matcher receives a crop and pixel data only.
Threshold 0.88, original size plus 75%, 80%, 125% and 150%, limit 100.
--adaptive adds adaptive:true to the same options.
"""
import argparse
import base64
import json
import math
from pathlib import Path

from playwright.sync_api import sync_playwright


HANDLE = '@riley.page'
# Each positive scene contains 1 to 3 targets. The last pair have none.
# Both rendering paths use exactly the same layout and JPEG setting per scene.
CASES = [
    # zoom, layout, target slots, JPEG quality (None = no compression)
    (0.75, 'inbox', (0, 4), None),
    (0.80, 'team', (2,), 0.91),
    (0.90, 'news', (0, 3, 5), None),
    (1.00, 'inbox', (1, 3), None),
    (1.10, 'team', (1, 2, 5), 0.87),
    (1.25, 'news', (2,), None),
    (1.33, 'inbox', (1, 5), 0.94),
    (1.50, 'team', (0, 3), None),
    (0.80, 'news', (), None),
    (1.25, 'inbox', (), 0.90),
]

HTML = """<!doctype html><meta charset="utf-8">
<style>
*{box-sizing:border-box}
body{margin:0;background:#f1f3f8;color:#192841;font:13px Arial,sans-serif}
main{width:636px;height:398px}
header{font-weight:bold;font-size:18px;background:#293d67;color:white;padding:15px 20px}
section{margin:10px 16px}
article{position:relative;display:flex;align-items:center;gap:14px;padding:0 15px;
        background:white;height:54px;border-bottom:1px solid #ecedf4}
article:nth-child(4){background:#f6f9ff}
i{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;
  background:#dae2fc;font-style:normal;color:#344d9a;font-weight:bold}
span{font:bold 16px/22px Arial,sans-serif;white-space:nowrap;padding:0 3px}
small{font-size:13px;color:#64728c}
time{margin-left:auto;color:#7a8498}
.team section{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.team article{height:99px;border-radius:10px;padding-left:22px}
.team time{display:none}
.team small{position:absolute;top:65px;left:67px}
.news section{margin-left:57px;margin-right:40px}
.news article:nth-child(even){padding-left:45px}
</style>
<main><header></header><section></section></main>"""

RENDER = """({layout,zoom,names})=>{
    const root=document.querySelector('main');
    root.className=layout;
    root.style.zoom=zoom;
    root.querySelector('header').textContent='Hillside    /    '+layout;
    const notes=['Shared a file','New message','Added a comment','Replied','Joined a project','Published a review'];
    root.querySelector('section').innerHTML=names.map((name,i)=>
        '<article><i>'+name[1].toUpperCase()+'</i><span>'+name+'</span><small>'+
        notes[i]+'</small><time>'+(i+1)+'h</time></article>').join('');
    return Array.from(root.querySelectorAll('span'),node=>{
        const {x,y,width:w,height:h}=node.getBoundingClientRect();
        if(x<0||y<0||x+w>innerWidth||y+h>innerHeight||node.scrollWidth>node.clientWidth)
            throw Error('Clipped fixture');
        return {x,y,w,h};
    });
}"""

READ = """async ({png,size,quality})=>{
    const img=new Image();
    img.src='data:image/png;base64,'+png;
    await img.decode();
    const canvas=document.createElement('canvas');
    [canvas.width,canvas.height]=size;
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.imageSmoothingEnabled=true;
    c.imageSmoothingQuality='high';
    c.drawImage(img,0,0,...size);
    if(quality){
        img.src=canvas.toDataURL('image/jpeg',quality);
        await img.decode();
        c.drawImage(img,0,0);
    }
    window.screenPixels=c.getImageData(0,0,...size);
    window.getCrop=({x,y,w,h})=>c.getImageData(x,y,w,h);
}"""

RUN = """({settings,boxes})=>{
    const start=performance.now();
    const hits=window.scanPixels(window.screenPixels,settings);
    const ms=performance.now()-start;
    // A conservative proxy for visible dark username strokes in each
    // ground-truth box. No avatars or other labels overlap these crops.
    const ink=boxes.map(({x,y,w,h})=>{
        const pixels=window.getCrop({x,y,w,h}).data;
        let x0=w,x1=-1,y0=h,y1=-1;
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
            const p=4*(i+j*w);
            if((pixels[p]+2*pixels[p+1]+pixels[p+2])/4<180){
                x0=Math.min(x0,i);x1=Math.max(x1,i);
                y0=Math.min(y0,j);y1=Math.max(y1,j);
            }
        }
        if(x1<0)throw Error('Empty target');
        return [x+x0,y+y0,x+x1+1,y+y1+1];
    });
    return {hits,ms,ink};
}"""


def screenshot(page, runner, case, mode, index):
    zoom, layout, targets, quality = case
    alternatives = ['@riley.pace', '@jamie.lee', '@riley_page',
                    '@klaas.star', '@riley.pane', '@taylor.sun']
    names = [HANDLE if i in targets else alternatives[(index+i) % 6]
             for i in range(6)]
    raster = zoom if mode == 'css' else 1
    width, height = math.ceil(636*raster), math.ceil(398*raster)
    page.set_viewport_size(dict(width=width, height=height))
    rects = page.evaluate(RENDER, dict(layout=layout, zoom=raster, names=names))
    png = base64.b64encode(page.screenshot()).decode('ascii')
    size = [math.ceil(636*zoom), math.ceil(398*zoom)]
    runner.evaluate(READ, dict(png=png, size=size, quality=quality))
    sx, sy = size[0]/width, size[1]/height
    return [dict(x=round(r['x']*sx), y=round(r['y']*sy),
                 w=round(r['w']*sx), h=round(r['h']*sy)) for r in rects]


def overlap(a, b):
    w = min(a['x']+a['w'], b['x']+b['w']) - max(a['x'], b['x'])
    h = min(a['y']+a['h'], b['y']+b['h']) - max(a['y'], b['y'])
    area = max(0, w) * max(0, h)
    return area / (a['w']*a['h'] + b['w']*b['h'] - area)


def covers(box, ink):
    left, top, right, bottom = ink
    return (box['x']-1 <= left and box['y']-1 <= top and
            box['x']+box['w']+1 >= right and box['y']+box['h']+1 >= bottom)


def score(result, rects, targets):
    remaining = set(targets)
    covered = wrong = 0
    for hit in sorted(result['hits'], key=lambda item: -item['score']):
        best = max(remaining, key=lambda k: overlap(hit, rects[k]), default=None)
        if best is None or overlap(hit, rects[best]) < 0.5:
            wrong += 1
            continue
        remaining.remove(best)
        covered += covers(hit, result['ink'][best])
    return dict(expected=len(targets), found=len(targets)-len(remaining),
                missed=len(remaining), unwanted=wrong, ink_covered=covered,
                matcher_ms=round(result['ms'], 2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('matcher', type=Path)
    parser.add_argument('--adaptive', action='store_true')
    parser.add_argument('--check-misses', action='store_true',
                        help='Separately suggest loose matches on empty screens. No auto-selection.')
    args = parser.parse_args()
    settings = dict(threshold=0.88, scales=[1, 0.75, 0.8, 1.25, 1.5], limit=100)
    if args.adaptive:
        settings['adaptive'] = True
    rows = []
    suggestions = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        ctx = browser.new_context(offline=True, device_scale_factor=1)
        page, runner = ctx.new_page(), ctx.new_page()
        page.set_content(HTML)
        runner.add_script_tag(path=str(args.matcher.resolve()))
        # One held-out source screenshot. Never searched or scored.
        crop = screenshot(page, runner, (1, 'news', (0,), None), 'css', 10)[0]
        runner.evaluate('box=>{window.scanPixels=makeMatcher(getCrop(box))}', crop)
        for mode in ('css', 'bitmap'):
            for i, case in enumerate(CASES):
                zoom, layout, targets, quality = case
                rects = screenshot(page, runner, case, mode, i)
                result = runner.evaluate(RUN, dict(settings=settings, boxes=rects))
                if args.check_misses and not result['hits']:
                    wider = runner.evaluate(RUN, dict(settings=dict(settings,threshold=.73),boxes=rects))
                    suggestions.append(dict(mode=mode,zoom=zoom,**score(wider,rects,targets)))
                rows.append(dict(mode=mode, zoom=zoom, layout=layout, jpeg=quality,
                                 **score(result, rects, targets)))
        browser.close()
    def summary(subset):
        return {k: round(sum(r[k] for r in subset), 2) for k in
                ('expected','found','missed','unwanted','ink_covered','matcher_ms')}
    print(json.dumps(dict(settings=settings, screens=len(rows), total=summary(rows),
                          resized=summary([r for r in rows if r['zoom']!=1]),
                          opt_in_suggestions=summary(suggestions),
                          css=summary([r for r in rows if r['mode']=='css']),
                          bitmap=summary([r for r in rows if r['mode']=='bitmap']),
                          negative_only=summary([r for r in rows if not r['expected']]),
                          rows=rows), indent=2))


if __name__ == '__main__':
    main()
