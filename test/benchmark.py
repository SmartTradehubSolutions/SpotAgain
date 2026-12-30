from playwright.sync_api import sync_playwright
import json,base64,pathlib
import fixtures
fixtures.main()
P=fixtures.OUT
with sync_playwright() as p:
 b=p.chromium.launch(channel="chrome",headless=True); pg=b.new_page()
 pg.context.set_offline(True)
 pg.add_script_tag(path=pathlib.Path(__file__).resolve().parents[1]/'src'/'matcher.js')
 r=pg.evaluate("""async ({cases,images})=>{
 const cache={};
 for(const [name,src] of Object.entries(images)){
  let im=new Image(); im.src=src; await im.decode();let c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  let ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);cache[name]=ctx
 }
 const output=[];
 for(const task of cases){
  let {file,x,y,w,h}=task.seed,find=makeMatcher(cache[file].getImageData(x,y,w,h))
  for(let t of [.88,.97,.73]){
    let row={task:task.task,threshold:t,tp:0,miss:0,extra:0,ms:0,errors:[]}
    for(let im of task.images){
      const f=im.file,frame=cache[f].getImageData(0,0,im.width,im.height)
      let st=performance.now(),hits=find(frame,{threshold:t,adaptive:true,scales:[1,.75,.8,1.25,1.5]});row.ms+=performance.now()-st;
      for(let r of im.targets){
        let idx=hits.findIndex(m=> Math.abs(r.x-m.x)<=2 && Math.abs(r.y-m.y)<=2)
        if(idx!==-1)hits.splice(idx,1)
        if(f===file&&x===r.x&&y===r.y)continue;
        if(idx>=0)row.tp++;else{row.miss++;row.errors.push([f,'miss',r.x,r.y])}
      }
      row.extra+=hits.length; if(hits.length)row.errors.push([f,'extra',hits.length,hits[0].score])
    }
    row.ms=Math.round(row.ms); output.push(row)
  }
 }
 return output
}""",dict(cases=[json.loads((P/f).read_text(encoding='utf-8-sig')) for f in ['truth.json','avatar.json','icon.json']],images={f.name:'data:image/'+('png' if f.suffix=='.png' else 'jpeg')+';base64,'+base64.b64encode(f.read_bytes()).decode() for f in P.iterdir() if f.suffix.lower() in ('.png','.jpg','.jpeg')}))
 for row in r: print(str(row)[:430])
 for threshold in (.88,.97,.73):
  rows=[row for row in r if row['threshold']==threshold]
  print('threshold',threshold,'hits',sum(x['tp'] for x in rows),'missed',sum(x['miss'] for x in rows),'extras',sum(x['extra'] for x in rows))
 b.close()
 fixtures.TMP.cleanup()
