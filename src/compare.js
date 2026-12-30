// Inspect enlarged resized candidates together instead of hunting for small
// labels across dozens of screenshots. Nothing changes until confirmation.
function reviewSizes(extraCandidates=null){
  const candidates=extraCandidates||hits.filter(h=>!h.off&&isResized(h));
  const chosen=hits.filter(h=>!h.off).length;
  const m=modal(extraCandidates?'Review possible misses':'Check resized matches',true);
  const sample=el('div','sizeSource');
  const patch=blank(seed.w,seed.h);
  ctx(patch).putImageData(seed.patch,0,0);
  sample.append(el('strong','','Selected detail'),patch);
  const list=el('div','sizeList'),ignored=new Set(extraCandidates||[]);
  const submit=btn('',()=>{
    if(extraCandidates){
      for(const h of candidates)if(!ignored.has(h)){h.off=false;hits.push(h)}
      closeModal();extra='Added '+plural(candidates.length-ignored.size,'match')+' for review.';markers();refresh();return
    }
    for(const h of ignored){h.off=true;seed.excluded.push(h)}
    closeModal();markers();refresh();applySelected()
  },'primary');
  function redraw(){
    if(extraCandidates){
      const n=candidates.length-ignored.size;
      submit.textContent='Include '+plural(n,'match');submit.disabled=!n;return
    }
    const count=chosen-ignored.size;
    submit.textContent='Replace '+plural(count,'match');
    submit.disabled=count===0;
  }
  const perPage=18;
  let start=0;
  const label=el('span','pageCount');
  const prev=btn('Previous',()=>{ start-=perPage;show() });
  const next=btn('Next',()=>{ start+=perPage;show() });
  function show(){
    list.replaceChildren();list.scrollTop=0;
    for(const h of candidates.slice(start,start+perPage)){
      const base=$('board').children[h.idx].querySelector('canvas');
      const s=Math.min(4,420/h.w,96/h.h);
      const c=blank(Math.max(1,Math.round(h.w*s)),Math.max(1,Math.round(h.h*s)));
      ctx(c).drawImage(base,h.x,h.y,h.w,h.h,0,0,c.width,c.height);
      const control=el('input');control.type='checkbox';control.checked=!ignored.has(h);
      const text=el('span','',items[h.idx].name);
      control.onchange=()=>{
        if(control.checked)ignored.delete(h);else ignored.add(h);
        redraw()
      };
      const entry=el('label');entry.append(c,control,text);
      list.append(entry)
    }
    const end=Math.min(start+perPage,candidates.length);
    label.textContent=(start+1)+'–'+end+' of '+candidates.length;
    prev.disabled=start===0;next.disabled=end===candidates.length;
    label.hidden=prev.hidden=next.hidden=candidates.length<=perPage;
  }
  const standard=chosen-candidates.length;
  m.append(sample,el('p','',extraCandidates?'Looser matches can be wrong. Select only the correct crops to add them to the current selection.':plural(candidates.length,'suggestion')+' to compare. Uncheck any lookalikes. '+
    (standard?standard+' other '+(standard===1?'match':'matches')+' already selected.':'')),list,
    line(prev,label,next,btn('Back',closeModal),submit));
  redraw();show()
}

// A second pass is limited to images with zero detections. None of the
// lower-confidence suggestions is accepted without a deliberate click.
function unmatchedImages(){
  const found=new Set(hits.map(h=>h.idx));
  return items.map((item,i)=>i).filter(i=>!found.has(i))
}
$('checkMore').onclick=async()=>{
  if(!seed||loading||searching||clip||byLabel)return;
  const candidates=[],missing=unmatchedImages();
  searching=true;extra='Checking unmatched images with a looser setting.';refresh();
  let token;
  try{
    token=matcherJob(seed.patch);
    for(const idx of missing){
      const frame=$('board').children[idx].querySelector('canvas');
      const found=await token.run(imageOf(frame),{...settings(),threshold:.73});
      if(token.stop)return;
      for(const hit of found)candidates.push({...hit,idx,suggested:true,off:true})
    }
  }catch(e){
    if(token?.stop)return;
    extra=e.message;cancelJob();searching=false;refresh();return
  }
  cancelJob();searching=false;extra='';refresh();
  if(!candidates.length){say('No more matches found. Review these images manually.');return}
  reviewSizes(candidates)
};
