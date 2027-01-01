const $=id=>document.getElementById(id);
const paths={
  lock:'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0v3 M12 14v2',
  help:'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1-1.5 2M12 16.5h.01',
  save:'M4 15v5h16v-5 M12 3v12 M7 10l5 5 5-5',
  plus:'M12 4v16M4 12h16',undo:'M8 4l-5 5 5 5M3 9h11a6 6 0 0 1 0 12h-3',
  file:'M3 4h18v16H3z M3 16l6-6 5 5 3-3 4 4M16 8h.01',
  zoom:'M4 9V4h5M15 4h5v5M4 15v5h5M20 15v5h-5',
  reset:'M4 11a8 8 0 1 1 2 7 M4 5v6h6',x:'M5 5l14 14M5 19L19 5'
};
function icon(k){return '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'}
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
if(navigator.platform.includes('Mac'))$('pasteKey').textContent='⌘ V';
function el(tag,cs='',text=''){const d=document.createElement(tag);d.className=cs;d.textContent=text;return d}
function btn(label,fn,css=''){const b=el('button',css,label);b.onclick=fn;return b}
function blank(w,h){const c=el('canvas');c.width=w;c.height=h;return c}
function ctx(c){return c.getContext('2d',{willReadFrequently:true})}
function imageOf(c){return ctx(c).getImageData(0,0,c.width,c.height)}
function plural(n,label){return n+' '+label+(n===1?'':label==='match'?'es':'s')}
function line(...kids){const l=el('div','line');l.append(...kids);return l}
let fade;
function clearToast(){
  clearTimeout(fade);$('toast').hidden=true;$('dialogNotice').hidden=true
}
function say(msg){
  clearToast();
  const notice=$($('modal').open?'dialogNotice':'toast');
  notice.textContent=msg;notice.hidden=false;
  fade=setTimeout(clearToast,4200)
}
function modal(title,big=false){
  clearToast();
  $('modalTitle').textContent=title;$('modal').className=big?'big':'';
  $('body').replaceChildren();if(!$('modal').open)$('modal').showModal();return $('body')
}
function closeModal(){$('modal').close();$('body').replaceChildren()}
$('modal').addEventListener('cancel',closeModal);
$('close').onclick=closeModal;
function ask(title,message,yes,action){
  const m=modal(title);
  m.append(el('p','',message),line(btn('Cancel',closeModal),btn(yes,()=>{closeModal();action()},'primary')))
}
function download(blob,name){
  const link=el('a');link.href=URL.createObjectURL(blob);link.download=name;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
// One replaceable worker. Every newer selection invalidates the previous result.
let job=null;
function cancelJob(){
  if(!job)return;
  job.stop=true;job.worker.terminate();job.fail?.(new Error('Cancelled'));job=null;
}
function matcherJob(patch){
  cancelJob();
  const source=makeMatcher.toString()+';let find;onmessage=({data:d})=>{try{if(!find)find=makeMatcher(d.patch);postMessage({hits:find(d.im,d.opts)})}catch(e){postMessage({error:e.message})}}';
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  const worker=new Worker(url);URL.revokeObjectURL(url);
  const token=job={worker,stop:false,run(im,opts){
    return new Promise((resolve,reject)=>{
      token.fail=reject;
      worker.onmessage=({data})=>{token.fail=null;data.error?reject(Error(data.error)):resolve(data.hits)};
      worker.onerror=()=>reject(Error('This browser could not start local search. Try Chrome or Edge.'));
      worker.postMessage({patch,im,opts},[im.data.buffer]);patch=null;
    })
  }};
  return token
}
function settings(){return {threshold:Number($('threshold').value)||.88,scales:$('scales').checked?[1,.75,.8,1.25,1.5]:[1],adaptive:!clip&&$('scales').checked,limit:100}}
let items=[],sample=false,historyStack=[],hits=[],seed=null,single=false,searching=false,loading=false;
let style='label',color='#5241c9',stamp=null,extra='',clip=null;
let clearedSelection=null;
function still(i){
  const c=items[i].canvas,copy=blank(c.width,c.height),t=ctx(copy);
  t.drawImage(c,0,0);
  for(const group of historyStack)paintCovers(t,group.filter(h=>h.idx===i));
  return copy;
}
function drawCrop(image){
  const c=$('needle');c.width=image.width;c.height=image.height;ctx(c).putImageData(image,0,0);
  c.style.width=Math.min(228,image.width)+'px';
}
function locate(d,r,c){
  Object.assign(d.style,{left:r.x/c.width*100+'%',top:r.y/c.height*100+'%',width:r.w/c.width*100+'%',height:r.h/c.height*100+'%'})
}
function mountFrame(i,canvas,large=false){
  const d=el('div','frame');d.dataset.idx=i;d.append(canvas);
  if(large)d.style.width=Math.min(canvas.width,Math.max(300,innerHeight*.57*canvas.width/canvas.height))+'px';
  else d.style.width=Math.min(canvas.width,Math.max(170,(clip?510:635)*canvas.width/canvas.height))+'px';
  if(!clip&&matchMedia('(max-width:650px)').matches&&!large){
    d.style.touchAction='pan-x pan-y';canvas.style.touchAction='pan-x pan-y';
  }
  let start,box,draw,tap;
  function pt(e){
    const r=canvas.getBoundingClientRect();
    return [Math.round(canvas.width*Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))),Math.round(canvas.height*Math.min(1,Math.max(0,(e.clientY-r.top)/r.height)))];
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||loading||(byLabel&&searching)||clip?.running||clip?.seeking||!e.isPrimary)return;
    if(!large&&e.pointerType==='touch'&&!clip){tap={x:e.clientX,y:e.clientY};return}
    e.preventDefault();canvas.setPointerCapture(e.pointerId);start=pt(e);box=null;
    draw=el('div','drawing');d.append(draw)
  };
  canvas.onpointermove=e=>{
    if(!start)return;
    const [x,y]=pt(e),[sx,sy]=start;
    box={x:Math.min(sx,x),y:Math.min(sy,y),w:Math.abs(sx-x),h:Math.abs(sy-y)};
    locate(draw,box,canvas)
  };
  canvas.onpointercancel=()=>{draw?.remove();start=null;tap=null};
  canvas.onpointerup=e=>{
    if(tap){
      const moved=Math.hypot(e.clientX-tap.x,e.clientY-tap.y);tap=null;
      if(moved<8)enlarge(i);return
    }
    if(!start)return;canvas.onpointermove(e);start=null;draw.remove();
    if(box.w<4||box.h<4){if(!large&&!clip)enlarge(i);else say('Drag a larger rectangle to select the detail.');return}
    if($('modal').open&&!(large&&byLabel&&labelRule&&!finishedRule))closeModal();
    choose(i,box,canvas);
  };
  return d
}
function choose(i,box,c){
  if(byLabel)return drawRuleBox(i,box,c);
  clearedSelection=null;
  if(box.w*box.h>2200000&&!single){say('Choose a smaller detail or use This box only.');return}
  seed={...box,idx:i,excluded:[],patch:ctx(c).getImageData(box.x,box.y,box.w,box.h)};
  drawCrop(seed.patch);
  if(clip){seed.time=clip.v.currentTime;clearResults();refresh();return}
  search()
}
function sameHit(a,b){
  const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
  const h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
  return a.idx===b.idx&&w>0&&h>0&&w*h>=Math.min(a.w*a.h,b.w*b.h)*.5
}
function markers(){
  if(byLabel)return showProposals();
  document.querySelectorAll('.frame').forEach(d=>{
    d.querySelectorAll('.hit').forEach(b=>b.remove());
    const i=Number(d.dataset.idx),mine=hits.filter(h=>h.idx===i);
    for(const h of mine){
      const b=btn('',()=>{
        if(clip||searching||!seed)return;
        h.off=!h.off;
        if(h.off)seed.excluded.push(h);
        else seed.excluded=seed.excluded.filter(a=>!sameHit(a,h));
        const focused=document.activeElement===b;
        markers();refresh();
        if(focused)d.querySelectorAll('.hit')[mine.indexOf(h)]?.focus({preventScroll:true})
      },'hit'+(h.off?' off':'')+(isResized(h)?' resized':''));
      if(clip){b.disabled=true;b.style.pointerEvents='none'}
      b.title=clip?'Selected area':(h.off?'Include':'Exclude')+' this match';
      b.setAttribute('aria-label',b.title+' at '+h.x+', '+h.y);b.setAttribute('aria-pressed',!h.off);
      locate(b,h,d.firstChild);d.append(b);
    }
    const tag=d.parentElement.querySelector('.count');
    if(tag){const n=mine.filter(h=>!h.off).length;
      const applied=historyStack.flat().filter(h=>h.idx===i).length;
      tag.textContent=seed?plural(n,'match'):plural(applied,'edit');
      tag.hidden=!seed&&!applied}
  })
}
function render(){
  clearedSelection=null;
  const board=$('board');board.replaceChildren();board.hidden=!!clip;$('film').hidden=!clip;
  $('sample').hidden=!sample;$('tools').hidden=!!clip;$('modeRow').hidden=!!clip;$('vtools').hidden=!clip;
  $('undo').hidden=!!clip;$('drop').hidden=!!clip;$('exportLabel').textContent=clip?'CSV':'Export';
  $('headline').textContent=clip?'Find a detail in a recording':'Find & replace for screenshots';
  $('subline').textContent=clip?'Scrub to an example, draw a box around it, then search for other moments it appears.':'Draw around a name, avatar or logo once. Find copies across your images, even when they move.';
  $('total').textContent=clip?'Video · '+formatTime(clip.v.duration):plural(items.length,'screenshot');
  $('modes').hidden=!!clip;
  $('copiesMode').setAttribute('aria-pressed',!byLabel);
  $('labelMode').setAttribute('aria-pressed',byLabel);
  $('findPanel').hidden=byLabel;
  $('tools').hidden=!!clip||byLabel;
  $('labelPanel').hidden=!byLabel;
  $('sizeOption').textContent=clip?'Try 75%, 80%, 125% and 150% sizes':'Look for resized copies';
  if(clip){drawVideo();refresh();return}
  if(byLabel){
    $('headline').textContent='Hide values that change';
    $('subline').textContent='Find a public label and cover the space beside it, even when the label moves. Review before exporting.';
  }
  if(items.length<3)board.dataset.cols=items.length;else delete board.dataset.cols;
  const omitted=exportOmissions();
  items.forEach((item,i)=>{
    const card=el('div','card'),foot=el('div','cardfoot'),z=btn('',()=>enlarge(i),'plain');
    z.innerHTML=icon('zoom');z.title='Enlarge image '+(i+1);z.setAttribute('aria-label',z.title);
    foot.append(el('span','fname',item.name),el('span','count'),z);card.append(mountFrame(i,still(i)),foot);
    if(omitted.has(i))card.append(el('div','excludedNote','Excluded from export, including later edits.'));
    board.append(card)
  });
  markers();refresh()
}
function enlarge(i){
  const m=modal(items[i].name,true),view=el('div','viewer'),c=still(i),d=mountFrame(i,c,true);
  let fit=d.style.width;view.append(d);
  const zoom=btn('Actual size',()=>{const on=zoom.textContent==='Actual size';d.style.maxWidth=on?'none':'100%';d.style.width=on?c.width+'px':fit;zoom.textContent=on?'Fit':'Actual size'});
  const hint=el('p','',byLabel?ruleInstructions():'Drag around a detail to select it. Click a highlighted match to include or exclude it.');
  hint.id='enlargeHint';
  const actions=line(zoom);
  if(byLabel&&labelRule&&!finishedRule){
    const undoBox=btn('Remove last box',()=>{
      const row=ruleResults[i];
      if(!row?.manual?.length)return;
      row.manual.pop();if(!row.manual.length)row.manual=null;
      showProposals();refresh()
    });
    undoBox.id='undoBox';actions.append(undoBox)
  }
  actions.append(btn('Done',closeModal,'dark'));m.append(hint,view,actions);markers()
}
function refresh(){
  const active=hits.filter(h=>!h.off),n=active.length,groups=new Set(active.map(h=>h.idx)).size;
  $('needle').hidden=!seed;$('prompt').hidden=!!seed;$('clear').hidden=!seed;
  $('prompt').textContent=clip?'Draw a box on the frame':'Drag a box on any screenshot';
  $('summary').textContent=searching?'Searching…':seed?plural(n,'match')+' in '+plural(groups,'image'):historyStack.length?plural(historyStack.flat().length,'edit')+' applied':'';
  const excluded=exportOmissions().size;
  if(excluded)$('summary').textContent+=' · '+plural(excluded,'image')+' excluded from export';
  $('tip').textContent=extra||(searching?'Comparing pixels on this device.':!seed?'Use a close crop to avoid unrelated details.':single?'Only the selected area will change.':'Click a highlight to exclude it. Click again to include it.');
  $('apply').textContent=searching?'Searching…':n?(active.some(isResized)?'Review & replace':'Replace '+plural(n,'match')):'Replace matches';
  $('apply').disabled=loading||searching||!n||(style==='label'&&!$('label').value.trim())||(style==='image'&&!stamp);
  $('undo').disabled=loading||(!historyStack.length&&!clearedSelection);
  $('undo').title=clearedSelection?'Restore selection':'Undo last edit';
  $('sizeWarning').hidden=true;
  if(n&&style==='label'&&!byLabel&&!clip&&$('label').value.trim()){
    const measure=ctx($('needle'));
    measure.font='600 11px system-ui, sans-serif';
    const width=measure.measureText($('label').value.trim()).width;
    $('sizeWarning').hidden=!active.some(h=>h.w*.92<width||h.h*.59<11)
  }
  $('export').disabled=loading||searching||!exportableIds().length;
  $('open').disabled=loading;$('reset').disabled=loading;
  $('tuning').hidden=single&&!clip;
  $('many').setAttribute('aria-pressed',!single);$('single').setAttribute('aria-pressed',single);
  $('labelMode').disabled=$('copiesMode').disabled=loading;
  const missing=!clip&&!byLabel&&!single&&!searching&&seed&&Number($('threshold').value)>.73?unmatchedImages():[];
  $('checkMore').hidden=!missing.length;
  if(missing.length)$('checkMore').textContent='Check '+plural(missing.length,'image')+' without matches';
  $('checkMore').disabled=loading;
  if(byLabel)refreshRule();
  if(clip)videoState();
  else for(const k of ['scales','threshold','clear'])$(k).disabled=false
}
function deselect(){
  clearedSelection=null;
  cancelJob();hits=[];seed=null;extra='';searching=false;
  if(clip)clearResults();
  $('needle').width=1;markers();refresh()
}
function clearSelection(){
  if(clip){deselect();return}
  if(!seed||byLabel||loading)return;
  const previous={seed,hits,extra,searching,single,threshold:$('threshold').value,scales:$('scales').checked};
  deselect();clearedSelection=previous;refresh();
  $('undo').focus({preventScroll:true});say('Selection cleared. Undo to restore it.')
}
async function search(){
  cancelJob();searching=false;
  if(clip){clearResults();refresh();return}
  hits=[];extra='';
  if(!seed){markers();refresh();return}
  const {idx,x,y,w,h,patch}=seed;
  const restore=m=>({...m,off:seed.excluded.some(a=>sameHit(a,m))});
  hits=[restore({idx,x,y,w,h,score:1})];
  if(!single&&w*h>2200000){
    extra='Choose a smaller area to search. You can still edit this box.';single=true
  }
  if(single){hits[0].off=false;markers();refresh();return}
  searching=true;markers();refresh();
  let token;
  try{
    token=matcherJob(patch);const opts=settings();
    for(let i=0;i<items.length;i++){
      const frame=$('board').children[i].querySelector('canvas');
      const found=await token.run(imageOf(frame),opts);
      if(token.stop)return;
      if(found.length>=opts.limit)extra='Limit reached. Only the first 100 matches per image are shown.';
      for(const m of found){
        if(i===idx && Math.abs(m.x-x)<w*.45&&Math.abs(m.y-y)<h*.45)continue;
        hits.push(restore({...m,idx:i}))
      }
    }
  }catch(e){
    if(token?.stop)return;
    extra=e.message+' You can still replace the selected box.'
  }
  const resized=hits.filter(isResized).length;
  if(resized&&!extra)extra=plural(resized,'match')+' in amber may differ in size or appearance. Check them before replacing.';
  cancelJob();searching=false;markers();refresh()
}
function editStyle(){
  $('label').hidden=style!=='label';$('swap').hidden=style!=='image';
  document.querySelectorAll('[data-style]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.style===style));
  for(const b of $('colors').children)b.setAttribute('aria-pressed',b.dataset.color===color);
  refresh()
}
for(const [name,value] of Object.entries({Ink:'#191c29',Iris:'#5241c9',Teal:'#14695e',Peach:'#ffb483',Mint:'#c1f2c6',White:'#ffffff'})){
  const b=btn('',()=>{color=value;editStyle()});b.dataset.color=value;b.style.setProperty('--color',value);b.title=name;b.setAttribute('aria-label',name);
  if(name==='White')b.style.borderColor='#a3a7b4';$('colors').append(b)
}
$('styles').onclick=e=>{if(e.target.dataset.style){style=e.target.dataset.style;editStyle()}};
$('label').oninput=refresh;
$('apply').onclick=()=>{
  if(hits.some(h=>!h.off&&isResized(h))){reviewSizes();return}
  applySelected()
};
function applySelected(){
  const changes=hits.filter(h=>!h.off).map(h=>({...h,style,color,label:$('label').value.trim(),image:style==='image'?stamp:null,pad:isResized(h)?3:1}));
  if(!changes.length||searching||loading)return;
  // Keep the actual match decisions, including optional and excluded hits.
  // Recreate the crop from the prior edits on Undo instead of storing pixels.
  const {idx,x,y,w,h,excluded}=seed;
  changes.selection={box:{idx,x,y,w,h,excluded},hits,single,extra,
    threshold:$('threshold').value,scales:$('scales').checked};
  historyStack.push(changes);deselect();render();
  $('undo').focus({preventScroll:true});
  say(plural(changes.length,'match')+' replaced. Review before exporting.')
};
function restoreSelection(group){
  byLabel=false;anchorDraft=null;ruleResults=[];revealValues=false;
  const saved=group.selection,edit=group[0];
  seed=saved.box;hits=saved.hits;single=saved.single;extra=saved.extra;
  $('threshold').value=saved.threshold;$('scales').checked=saved.scales;
  style=edit.style;color=edit.color;$('label').value=edit.label;
  if(style==='image')stamp=edit.image;
  render();
  const canvas=$('board').children[seed.idx].querySelector('canvas');
  seed.patch=ctx(canvas).getImageData(seed.x,seed.y,seed.w,seed.h);
  drawCrop(seed.patch);editStyle();
  $('apply').focus({preventScroll:true});
  say('Replacement undone. Selection and exclusions restored.')
}
function undoApplied(){
  const group=historyStack.pop();
  deselect();
  if(group.rulePreview)restoreRulePreview(group.rulePreview);
  else restoreSelection(group)
}
$('undo').onclick=()=>{
  if(loading)return;
  if(clearedSelection){
    const previous=clearedSelection;clearedSelection=null;
    ({seed,hits,extra,single}=previous);
    $('threshold').value=previous.threshold;$('scales').checked=previous.scales;
    drawCrop(seed.patch);markers();refresh();clearToast();
    if(previous.searching)search();
    $('clear').focus({preventScroll:true});return
  }
  if(!historyStack.length)return;
  if(byLabel&&(anchorDraft||ruleResults.some(row=>row.skip||row.manual))){
    ask('Discard this preview and undo?','Undoing the previous edit will discard your current draft, manual covers and skips.','Discard and undo',undoApplied);
    return
  }
  undoApplied()
};
$('many').onclick=()=>{single=false;search()};$('single').onclick=()=>{single=true;search()};
$('threshold').onchange=$('scales').onchange=search;$('clear').onclick=clearSelection;
