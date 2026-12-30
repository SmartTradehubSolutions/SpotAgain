// Video is searched as a sequence of stills. The timestamps describe samples, not exact cuts.
function formatTime(seconds){
  const d=Math.round(seconds*100);
  return [Math.floor(d/360000),Math.floor(d/6000)%60,Math.floor(d/100)%60].map(x=>String(x).padStart(2,'0')).join(':')+'.'+String(d%100).padStart(2,'0')
}
function waitMedia(v,event){
  return new Promise((resolve,reject)=>{
    function done(e){
      clearTimeout(timeout);v.removeEventListener(event,done);v.removeEventListener('error',done);
      if(e?.type===event)resolve();else reject(Error('Could not read this video. Try a seekable MP4 or WebM supported by your browser.'))
    }
    const timeout=setTimeout(done,13000);
    v.addEventListener(event,done);v.addEventListener('error',done)
  })
}
async function loadVideo(file){
  const url=URL.createObjectURL(file),v=el('video');v.muted=true;v.playsInline=true;v.preload='auto';
  try{
    const ready=waitMedia(v,'loadeddata');v.src=url;await ready;
    if(!isFinite(v.duration)||v.duration<=0||!v.videoWidth)throw Error('Use a video with a known duration. Re-export the recording as MP4 if needed.');
    const scale=Math.min(1,1080/Math.max(v.videoWidth,v.videoHeight));
    const c=blank(Math.max(1,Math.round(v.videoWidth*scale)),Math.max(1,Math.round(v.videoHeight*scale)));
    clean();clip={url,v,c,ranges:[],rows:[],running:false,seeking:false,seq:0};
    $('scrub').max=Math.max(0,v.duration-.001);$('scrub').value=0;
    $('every').value=String([1,2,5,10,30].find(s=>v.duration/s<=1200)||30);
    render()
  }catch(e){URL.revokeObjectURL(url);throw e}
}
function disposeVideo(){
  if(clip){clip.seq++;clip.v.removeAttribute('src');clip.v.load();URL.revokeObjectURL(clip.url);clip=null}
  $('vstage').replaceChildren();$('clips').replaceChildren();$('seekbar').replaceChildren()
}
function capture(z){ctx(z.c).drawImage(z.v,0,0,z.c.width,z.c.height)}
function drawVideo(){
  const z=clip;capture(z);$('vstage').replaceChildren(mountFrame(0,z.c));
  $('scrub').value=z.v.currentTime;$('clock').textContent=formatTime(z.v.currentTime);
  hits=seed&&Math.abs(z.v.currentTime-seed.time)<.005?[seed]:[];
  const row=z.rows.find(r=>Math.abs(r.time-z.v.currentTime)<.005);
  if(row)hits=row.hits.map(h=>({...h,idx:0}));
  markers()
}
async function seek(z,time){
  const t=Math.max(0,Math.min(z.v.duration-.001,time));
  if(!z.v.seeking&&Math.abs(z.v.currentTime-t)<.0001)return;
  const ready=waitMedia(z.v,'seeked');z.v.currentTime=t;await ready
}
async function scrub(time){
  if(!clip||clip.running)return;
  const z=clip;z.pending=time;
  if(z.seeking)return;
  z.seeking=true;refresh();
  try{
    while(z===clip&&z.pending!=null){
      const t=z.pending;z.pending=null;await seek(z,t);if(z===clip)drawVideo()
    }
  }catch(e){if(clip===z)say(e.message)}
  finally{z.seeking=false;if(z===clip)refresh()}
}
function videoState(){
  const z=clip;
  $('scan').textContent=z.running?'Stop search':'Find timestamps';
  $('scan').disabled=!seed||z.seeking||loading;
  $('summary').textContent=z.status||(seed?'Selected at '+formatTime(seed.time):'');
  $('tip').textContent=z.rows.length?'Select a time below the frame to jump to a match.':'Choose a distinct detail. Small text and fast changes can be missed.';
  $('export').disabled=!z.rows.length||z.running||loading;
  for(const k of ['back','next','scrub','every','scales','threshold','clear'])$(k).disabled=z.running;
}
function clearResults(){
  if(!clip)return;
  cancelJob();const z=clip;z.seq++;z.running=false;z.rows=[];z.ranges=[];z.status='';
  $('seekbar').replaceChildren();$('clips').replaceChildren();hits=seed&&Math.abs(z.v.currentTime-seed.time)<.005?[seed]:[];markers()
}
function groups(rows,step){
  const out=[];
  for(const {time} of rows){
    const last=out.at(-1);
    if(!last||time-last.end>step*1.01)out.push({start:time,end:time});else last.end=time
  }
  return out
}
function renderTimes(z,step){
  z.ranges=groups(z.rows,step);$('seekbar').replaceChildren();$('clips').replaceChildren();
  for(const r of z.ranges){
    const b=el('span');b.style.left=100*r.start/z.v.duration+'%';
    b.style.width=100*(r.end-r.start+Math.min(.2,step))/z.v.duration+'%';$('seekbar').append(b);
    const label=formatTime(r.start)+(r.start===r.end?'':' – '+formatTime(r.end));
    $('clips').append(btn(label,()=>scrub(r.start)))
  }
  z.status=plural(z.rows.length,'sampled frame')+' · '+plural(z.ranges.length,'run')
}
async function scan(){
  const z=clip;
  if(!z||!seed||z.seeking)return;
  if(z.running){clearResults();refresh();scrub(seed.time);return}
  const step=Number($('every').value),count=Math.ceil(z.v.duration/step);
  if(count>3600){say('Increase the sample interval or choose a shorter clip. Limit 3,600 samples.');return}
  clearResults();const id=z.seq,opts=settings();z.running=true;refresh();opts.limit=25;
  try{
    const token=matcherJob(seed.patch);
    for(let n=0;n<count;n++){
      const t=n*step;
      z.status='Searching '+(n+1)+' of '+count+'…';videoState();
      await seek(z,t);if(z!==clip||z.seq!==id)return;
      capture(z);$('clock').textContent=formatTime(t);$('scrub').value=t;
      const found=await token.run(imageOf(z.c),opts);if(z!==clip||z.seq!==id)return;
      hits=found.map(h=>({...h,idx:0}));markers();
      if(found.length)z.rows.push({time:t,hits:found})
    }
    renderTimes(z,step);
    if(!z.rows.length)z.status='No samples matched. Try Loose or a shorter interval.'
  }catch(e){
    if(z!==clip||z.seq!==id)return;
    z.status=e.message;z.rows=[]
  }
  if(z!==clip||z.seq!==id)return;
  cancelJob();z.running=false;refresh();scrub(z.rows[0]?.time??seed.time)
}
function saveCSV(){
  if(!clip?.rows.length||clip.running)return;
  const lines=['sample_seconds,timestamp,matches,top_similarity,limit_reached'];
  for(const row of clip.rows)lines.push([row.time.toFixed(3),formatTime(row.time),row.hits.length,row.hits[0].score.toFixed(4),row.hits.length>=25?'yes':'no'].join(','));
  download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'spotagain-times.csv')
}
$('scrub').oninput=()=>scrub(Number($('scrub').value));
$('back').onclick=()=>scrub(clip.v.currentTime-1);
$('next').onclick=()=>scrub(clip.v.currentTime+1);
$('every').onchange=()=>{clearResults();refresh()};
$('scan').onclick=scan;
