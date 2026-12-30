"""A fixed, artificial twelve-screenshot holdout for visual template matching.

Run from any dir with python test/benchmark.py. Chrome and playwright must already exist.
No network, OCR, image editing libraries, app code, user data or app assets used.
"""
from pathlib import Path
from html import escape
from playwright.sync_api import sync_playwright
import json
from collections import Counter

from tempfile import TemporaryDirectory
TMP = TemporaryDirectory()
OUT = Path(TMP.name)

# id, title, file kind, layout, viewport, profiles in visual order
CASES = [
    ("01-inbox","Inbox",None,"list",1136,760,"bAcdfgh"),
    ("02-team","Studio team",None,"grid",1256,732,"Aebdjc"),
    ("03-history","Recent activity",91,"list",1064,788,"fbhAjAd"),
    ("04-picks","Pinned creators",None,"grid",1232,718,"dgjhfk"),
    ("05-events","Mentions",None,"phone",390,844,"jfhkeAc"),
    ("06-news","Updates",87,"phone",412,852,"AiAfjhb"),
    ("07-crew","People nearby",None,"grid",1270,736,"mkjAbA"),
    ("08-index","Members",None,"list",970,726,"cbkjifh"),
    ("09-list","Inbox",93,"list",982,724,"jkmgbdA"),
    ("10-following","Following",None,"phone",428,824,"efjjkma"),
    ("11-explore","Recent projects",89,"grid",1300,724,"ebAhjc"),
    ("12-threads","Conversations",None,"list",1160,744,"AkedAjh"),
]
# Handle, avatar motif, badge. Some handles appear with other avatars. Some
# profiles use the same scenic stock avatar even though handles are different.
PEOPLE = {
    "A":("snow.kite",0,0),
    "a":("snow.kit3",1,1),
    "b":("snow.bite",2,2),
    "c":("minty.fox",7,0),
    "d":("blue.kite",1,3),
    "e":("snow.hike",0,2),
    "f":("slow.kite",4,3),
    "g":("snow.kit",5,1),
    "h":("knit.club",8,3),
    "i":("now.kite",3,0),
    "j":("snow_kite",1,1),
    "k":("snow.rite",6,3),
    "m":("sky.kite",4,2),
}
TASKS = {"handle":"truth","avatar":"avatar","icon":"icon"}
SUBJECTS = [
    "New route saved to the collection",
    "Sent over the route notes",
    "Edited the weekend itinerary",
    "Added four photos to the album",
    "Posted a new trip report",
    "Commented on your map",
    "Shared a checklist",
]
PLACES = ["Larch hollow","Upper valley","Lookout trail","Silver falls","Cedar ledge","Fern meadow","West peak"]
CITIES = ["Field notes","Hiking club","Sketchbook","Weekend trips","Day hikes","Photography","Bike trips"]

STYLE = """
* {box-sizing:border-box}
body {margin:0;background:#f6f8fb;color:#172c45;font:14px Arial,sans-serif}
h1,h2,p {margin:0}
header,.name,.row,.face,.menu,.tabs,aside nav,footer,.meta {display:flex;align-items:center}
header {height:64px;padding:0 28px;justify-content:space-between;border-bottom:1px solid #dae1ea;background:white}
.brand {font:bold 24px Georgia,serif;letter-spacing:-1px}
.menu {gap:13px}
.initials {border-radius:17px;padding:9px 10px;background:#d8edfb;font:bold 12px Arial;color:#245376}
.search {border-radius:7px;background:#f0f3f8;padding:10px 14px;color:#687b8c;min-width:280px}
aside {position:absolute;top:64px;bottom:0;left:0;width:187px;border-right:1px solid #dae1ea;background:white;padding:27px 16px}
aside nav {padding:12px 13px;border-radius:7px;color:#55677a;margin-bottom:3px}
aside .sel {background:#e5effd;color:#114e91;font-weight:bold}
aside strong {display:block;color:#7b8999;font-size:11px;letter-spacing:1px;padding:16px 12px 10px}
main {margin-left:187px;padding:26px 31px}
h1 {font-family:Georgia,serif;font-size:32px;letter-spacing:-1px}
.tabs {gap:20px;color:#687987;margin:18px 0}
.tabs b {color:#385c85}
.tabs small {margin-left:auto;letter-spacing:.3px}
.panel,.card {background:white;border:1px solid #d9e2ed;border-radius:13px;overflow:hidden}
.row {height:70px;border-bottom:1px solid #e7ebef;padding:0 18px;gap:20px}
.row:last-child {border:0}
.row:hover {cursor:pointer}
.face {gap:10px}
.avatar {display:block;width:40px;height:40px;flex-shrink:0}
.handle {display:inline-block;width:102px;height:24px;line-height:24px;font-family:Arial;font-size:16px;font-weight:bold;color:#142d47;white-space:nowrap;padding-left:2px}
.icon {display:block;width:26px;height:26px;flex-shrink:0}
.name {gap:5px}
.body {flex:1;font-size:14px}
.muted {color:#798797;font-size:12px}
.body .muted {margin-top:5px}
div.grid {display:grid;grid-template-columns:repeat(3,1fr);gap:15px}
.card {height:236px}
.cover {height:88px;position:relative;overflow:hidden;background:linear-gradient(143deg,var(--a) 0%,var(--b) 100%)}
.cover:before,.cover:after {content:"";position:absolute;width:120%;height:116%;border-radius:100%;top:20%;left:-55%;transform:rotate(12deg);background:#ffffff3b}
.cover:after {background:#0e3f5d48;left:15%;top:60%;transform:rotate(-19deg)}
.card .face {margin:17px 17px 15px}
.card .muted {margin:0 20px}
.card footer {margin:16px 18px 0;padding-top:10px;border-top:1px solid #e6e9f0;font-size:13px;justify-content:space-between}
footer strong {color:#1c609a}
.phone .search,.phone aside {display:none}
.phone header {padding:0 16px}
.phone main {margin:0;padding:24px 14px}
.phone .row {padding:0 14px;gap:12px;height:82px}
.phone .row .face {align-items:flex-start}
.phone .line {font-size:12px;color:#61758b;margin-top:5px}
.phone .row time {margin-left:auto}
.phone .tabs {font-size:13px}
.phone h1 {font-size:29px}
body.list .panel .row:nth-child(4n) {background:#f7faff}
"""

def mark(kind,target,content):
    return f'<span class="{kind}" data-key="{kind}" data-target="{int(target)}">{content}</span>'

def avatar(idx):
    # The first two share their palette but the position of the sun differs.
    shades = [
        ("#183854","#4ab3b3","#ffc556"), ("#183854","#4ab3b3","#ffc556"),
        ("#68392e","#e48b6c","#fcd482"), ("#276e81","#6ca899","#f2d273"),
        ("#451f66","#8279b0","#ca9fe8"), ("#f2bac8","#79504c","#d16d75"),
        ("#5d789e","#a9bdea","#ebf5ff"), ("#d3bc60","#415042","#efefd8"),
        ("#f29b69","#bb4230","#ffe6bc"),
    ]
    a,b,c = shades[idx]
    landscape = f'<circle fill="{c}" cx="{9 if idx==1 else 28}" cy="11" r="5"/><path d="M2 31 15 10 23 24 28 19 38 31 38 37 2 37Z" fill="{b}"/><path d="M4 30Q17 25 36 32" stroke="{c}" stroke-width="2" fill="none"/>'
    flower = ''.join(f'<ellipse fill="{b}" cx="20" cy="11" rx="4.4" ry="8" transform="rotate({i*45} 20 20)"/>' for i in range(8)) + f'<circle cx="20" cy="20" r="6" fill="{c}"/>'
    value = f'<svg width="40" height="40" viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="{a}"/>{landscape if idx<4 else flower}</svg>'
    return mark("avatar", idx==0, value)

def badge(idx):
    # The check has two visually similar neighbors (plus and clock).
    shape = ['M8 13 11.6 16.5 18.5 9.5','M8 13H18M13 8V18','M13 7.5V13L16.5 15','M9 13H17'][idx]
    color = '#16806f' if idx<=2 else '#7d8ba3'
    value = f'<svg width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="10" fill="{color}"/><path d="{shape}" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
    return mark('icon',idx==0,value)

def view(index,kind,title,members):
    opts = ["Inbox","Following","Saved places","Albums","History","Activity"]
    aside = ''.join(f'<nav class="{"sel" if i==index%6 else ""}">{s}</nav>' for i,s in enumerate(opts))
    entry = ''
    for i,key in enumerate(members):
        username,ava,icon = PEOPLE[key]
        p = (index+i)%len(PLACES)
        name = '<div class="name">'+mark('handle',key=="A",'@'+escape(username))+badge(icon)+'</div>'
        block = f'<div class="face">{avatar(ava)}{name}</div>'
        stamp = f'<time class="muted">{1+i*7+index}m</time>'
        if kind=='grid':
            colors = ['#54beac','#636ac3','#bd606a','#ebac55','#5070a5','#719862','#66a5a0']
            entry += f'<article class="card"><div class="cover" style="--a:{colors[p]};--b:{colors[(p+1)%7]}"></div>{block}<div class="muted">{CITIES[p]} &nbsp; / &nbsp; {PLACES[p]}</div><footer>{3+i*4} routes <strong>View profile &nbsp; →</strong></footer></article>'
        elif kind=='list':
            entry += f'<div class="row">{block}<div class="body">{SUBJECTS[p]}<div class="muted">{PLACES[p]} &nbsp; / &nbsp; {CITIES[p]}</div></div>{stamp}<span>···</span></div>'
        else:
            entry += f'<div class="row">{avatar(ava)}<div>{name}<div class="line">{SUBJECTS[p]}</div></div>{stamp}</div>'
    return f"""<!doctype html><meta charset="UTF-8"><style>{STYLE}</style>
    <body class="{kind}"><header><div class="brand">Farfield</div><div class="search">Search routes and people</div><div class="menu">My trips <span class="initials">JM</span></div></header>
    <aside><strong>WORKSPACE</strong>{aside}<strong>COLLECTIONS</strong><nav>Short walks</nav><nav>Alpine</nav><nav>Gift ideas</nav></aside>
    <main><h1>{escape(title)}</h1>
    <div class="tabs"><b>All</b> Unread &nbsp; Pinned <small>Newest first ↓</small></div>
    <div class="{'grid' if kind=='grid' else 'panel'}">{entry}</div></main>"""

def main():
    all_data = {k:{"task":k,"seed":None,"images":[]} for k in TASKS}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',headless=True)
        page = browser.new_page(device_scale_factor=1)
        page.context.set_offline(True)
        for i,(stem,title,quality,kind,width,height,members) in enumerate(CASES):
            name = stem + ('.jpg' if quality else '.png')
            page.set_viewport_size({"width":width,"height":height})
            page.set_content(view(i,kind,title,members))
            regions = page.locator('[data-key]').evaluate_all("""els=>els.map(el=>{
              const {x,y,width:w,height:h}=el.getBoundingClientRect()
              return {kind:el.dataset.key,isTarget:+el.dataset.target,
                  overflow:el.scrollWidth>el.clientWidth || !el.contains(document.elementFromPoint(x+2,y+2)) || !el.contains(document.elementFromPoint(x+w-2,y+h-2)),rect:{x:Math.round(x),y:Math.round(y),w,h}}
            })""")
            assert len(regions)==3*len(members)
            for key in TASKS:
                assert all(not j['overflow'] for j in regions if j['kind']==key), (name,key)
                pos = [j['rect'] for j in regions if j['kind']==key and j['isTarget']]
                neg = [j['rect'] for j in regions if j['kind']==key and not j['isTarget']]
                for box in pos+neg:
                    x,y,w,h = box.values()
                    assert 0<=x<=width-w and 0<=y<=height-h and all(v==int(v) for v in box.values()), (name,key,box)
                if i==0: all_data[key]["seed"] = dict(file=name,**pos[0])
                all_data[key]["images"].append(dict(file=name,width=width,height=height,targets=pos,distractors=neg,jpegQuality=quality,layout=kind))
            page.screenshot(path=OUT/name, **({"type":"jpeg","quality":quality} if quality else {"type":"png"}))
        browser.close()
    for key,job in all_data.items():
        (OUT/(TASKS[key]+".json")).write_text(json.dumps(job,indent=2),encoding="utf-8")
        cnt=Counter("jpg" if f["jpegQuality"] else "png" for f in job["images"] for box in f["targets"])
        print(key,job["seed"],cnt,"absent",sum(not f["targets"] for f in job["images"]),"negatives",sum(len(f["distractors"]) for f in job["images"]))
