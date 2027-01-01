// Load only selected local data. Re-encode on export and never carry source filenames across.
async function decode(file){
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type)||file.size>36*1024*1024)throw Error('Use PNG, JPG or WebP files up to 36 MB each.');
  const url=URL.createObjectURL(file),im=new Image();
  try{
    im.src=url;await im.decode();
    const w=im.naturalWidth,h=im.naturalHeight;
    if(!w||!h||w*h>18000000||Math.max(w,h)>16000)throw Error('Each image must be under 18 megapixels and 16,000 px per side.');
    const c=blank(w,h),t=ctx(c);t.fillStyle='white';t.fillRect(0,0,w,h);t.drawImage(im,0,0);return c
  }finally{URL.revokeObjectURL(url)}
}
function clean(){
  clearToast();clearedSelection=null;
  forgetRule();
  cancelJob();disposeVideo();items=[];hits=[];seed=null;single=false;extra='';historyStack=[];searching=false;sample=false;
  stamp=null;$('swap').textContent='Choose replacement image';$('label').value='Guest 01';style='label';color='#5241c9';
  $('needle').width=1;$('scales').checked=true;$('threshold').value='0.88';$('tuning').open=false;
  editStyle()
}
function demo(){
  clean();sample=true;items=examples();render();choose(0,sampleBox,items[0].canvas)
}
function reset(){
  if((!sample&&(historyStack.length||items.length||clip)) || (byLabel&&customRule))ask('Return to the sample?','This clears your local session, including any unsaved edits. Your original files stay unchanged.','Clear session',demo);
  else demo()
}
function reportUnreadable(files,total){
  const loaded=total-files.length;
  const m=modal(plural(files.length,'file')+' not loaded'),list=el('ul');
  list.style.overflowWrap='anywhere';
  for(const {name,reason} of files){
    const row=el('li');
    row.append(el('bdi','',name),' — '+reason);
    list.append(row)
  }
  const note=loaded?'Loaded '+loaded+' of '+total+' selected files.':'No files loaded. Your current work is unchanged.';
  m.append(el('p','',note),list,btn('Got it',closeModal,'primary wide'))
}
async function ingest(files,append=false,confirmed=false){
  if(loading||!files.length||$('modal').open)return;
  const hasVideo=files.some(f=>f.type.startsWith('video/'));
  if(hasVideo&&files.length!==1){say('Choose one recording or a set of screenshots.');return}
  const keep=append&&!sample&&!clip&&!hasVideo;
  if(!confirmed&&!keep&&!sample&&(historyStack.length||clip||items.length)){
    ask('Start a new session?','Opening new files replaces this session. Export any edits you want to keep first.','Open files',()=>ingest(files,append,true));return
  }
  loading=true;refresh();
  try{
    if(hasVideo){await loadVideo(files[0]);$('scales').checked=false;return}
    const next=keep?items.slice():[],unreadable=[];
    let pixels=next.reduce((n,f)=>n+f.canvas.width*f.canvas.height,0);
    if(next.length+files.length>60)throw Error('Choose up to 60 screenshots at a time.');
    for(const f of files){
      const name=f.name||'Pasted image';
      let canvas;
      try{canvas=await decode(f)}
      catch(e){
        const reason=e.name==='EncodingError'?'Could not read this image. Try saving it again.':e.message||'Unable to read this file.';
        unreadable.push({name,reason});continue
      }
      pixels+=canvas.width*canvas.height;
      if(pixels>40000000)throw Error('Use a smaller batch, up to 40 megapixels total.');
      next.push({name,canvas})
    }
    if(unreadable.length===files.length){reportUnreadable(unreadable,files.length);return}
    const ruleMode=byLabel, savedRule=sample&&!customRule?null:labelRule, savedCustom=customRule;
    if(!keep)clean();else cancelJob();
    items=next;
    if(ruleMode){
      byLabel=true;labelRule=savedRule;customRule=savedCustom;
      if(!keep){anchorDraft=null;ruleResults=[]}
      finishedRule=false;revealValues=false;
      render();if(labelRule)runRule(ruleResults);
      say('Loaded '+plural(items.length,'image')+'. '+(labelRule?'Checking the active rule.':'Draw around the label.'))
    }else{
      render();if(keep&&seed)search();
      say('Loaded '+plural(items.length,'image')+'. Drag around a detail to start.')
    }
    if(unreadable.length)reportUnreadable(unreadable,files.length)
  }catch(e){say(e.message||'Unable to read the selected file.')}
  finally{loading=false;refresh()}
}
let appendNext=false;
function browse(add=false,movie=false){
  appendNext=add;$('files').accept=movie?'video/*':'image/png,image/jpeg,image/webp,video/*';$('files').multiple=!movie;$('files').click()
}
$('files').onchange=()=>{const f=Array.from($('files').files);$('files').value='';ingest(f,appendNext)};
$('open').onclick=()=>browse();$('add').onclick=()=>browse(true);$('movie').onclick=()=>browse(false,true);
$('reset').onclick=reset;$('swap').onclick=()=>$('replacement').click();
$('replacement').onchange=async()=>{
  const f=$('replacement').files[0];$('replacement').value='';if(!f||loading)return;
  loading=true;refresh();
  try{const c=await decode(f);if(c.width*c.height>4000000)throw Error('Choose a replacement under 4 megapixels.');stamp=c;$('swap').textContent='Image ready · Change'}
  catch(e){say(e.message)}
  finally{loading=false;refresh()}
};
document.addEventListener('paste',e=>{
  if($('modal').open)return;
  if(e.clipboardData?.files.length){e.preventDefault();ingest(Array.from(e.clipboardData.files),true)}
});
document.addEventListener('dragover',e=>{e.preventDefault();if(!$('modal').open)$('drag').hidden=false});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drag').hidden=true});
document.addEventListener('drop',e=>{e.preventDefault();$('drag').hidden=true;ingest(Array.from(e.dataTransfer.files),true)});
document.addEventListener('keydown',e=>{
  if($('modal').open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  if(e.key==='Escape'&&!byLabel&&!clip?.running)clearSelection();
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!$('undo').disabled){e.preventDefault();$('undo').click()}
});
function exportableIds(){
  const skip=exportOmissions();
  return [...new Set(historyStack.flat().map(h=>h.idx))].filter(i=>!skip.has(i)).sort((a,b)=>a-b)
}
function review(){
  if(clip){saveCSV();return}
  if(byLabel&&rulePending()){say('Review or clear the label rule before exporting.');return}
  if(seed&&hits.some(h=>!h.off)){
    ask('Selection still pending','Your highlighted selection has not been applied. Cancel to replace it, or discard this selection and review your previous edits.','Discard selection',()=>{deselect();review()});return
  }
  const ids=exportableIds();if(!ids.length)return;
  let pos=0;const m=modal('Review export',true),view=el('div','viewer'),title=el('p'),note=el('p');
  note.textContent='Only edited images will be saved. Check for missed details before sharing.'+ (exportOmissions().size?' Skipped images excluded from export: '+[...exportOmissions()].map(i=>items[i].name).join(', ')+'.':'');
  const back=btn('Previous',()=>show(pos-1)),forward=btn('Next',()=>show(pos+1));
  let full=false;
  const zoom=btn('Actual size',()=>{full=!full;zoom.textContent=full?'Fit':'Actual size';size()});
  const save=btn(ids.length===1?'Save PNG':'Save '+ids.length+' PNGs as ZIP',async()=>{
    save.disabled=true;save.textContent='Preparing…';loading=true;refresh();
    try{
      const out=[];
      for(const i of ids){
        const copy=still(i);
        out.push(await new Promise((res,rej)=>copy.toBlob(blob=>blob?res(blob):rej(Error('Unable to create a PNG.')),'image/png')));copy.width=1
      }
      if(!$('modal').open||!save.isConnected)return;
      const bundle=out.length===1?out[0]:await packPngs(out);
      if(!$('modal').open||!save.isConnected)return;
      download(bundle,out.length===1?'spotagain.png':'spotagain.zip');closeModal()
    }catch(e){closeModal();say(e.message)}
    finally{loading=false;refresh()}
  },'primary');
  function size(){const c=view.firstChild;c.style.maxWidth=full?'none':'100%';c.style.maxHeight=full?'none':'52dvh';c.style.width='auto';c.style.height='auto'}
  function show(n){pos=n;title.textContent=(pos+1)+' / '+ids.length+'  ·  '+items[ids[n]].name;view.replaceChildren(still(ids[n]));size();back.disabled=!n;forward.disabled=n===ids.length-1}
  if(ids.length===1)back.hidden=forward.hidden=true;
  m.append(note,title,view,line(zoom,back,forward,save));show(0)
}
$('export').onclick=review;
$('help').onclick=()=>{
  const m=modal('How to use SpotAgain');
  for(const s of [
    'Try the sample first. Six copies of the same badge are selected. Click Replace, then Undo to see the difference.',
    'Open screenshots or drop or paste them here. Drag tightly around a repeated detail. On a phone, tap an image to enlarge it first. Tap a highlighted box to exclude or restore it.',
    'Cover, label or swap the matches. Review resized suggestions in amber and remove any lookalikes. Choose This box only to fix a missed area. Apply more edits as needed, then export just the edited images as fresh PNGs. Transparent backgrounds become white.',
    'Hide by label finds a constant field title like Account ID. Draw one box around the label, then another around the space to cover. The first manual box replaces the automatic covers on that image. Draw more to cover additional areas. Check each result before applying.',
    'Undo restores your manual boxes and skips for review. Skipped images stay out of export even after later edits. To include one again, undo the rule, choose Restore on the image and review it again.',
    'Save rule stores the label crop and geometry in a local JSON file. Inspect that crop first. After opening new screenshots, Load rule reuses it. Reset clears the active rule.',
    'For a recording, pause on an example with the slider, draw a box and search. Jump to a time range or export CSV. The video stays unchanged.',
    'This compares pixels. It cannot read names, recognize people or guarantee removal. Review each image, especially if the size, font or background changes. Use stills for image batches. Up to 60 images and 40 megapixels per batch.',
    'Nothing is uploaded or saved automatically. Reset clears the session. Closing the page discards unsaved edits.'
  ])m.append(el('p','',s));
  m.append(btn('Got it',closeModal,'primary wide'))
};
demo();
