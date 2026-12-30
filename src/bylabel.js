// The anchor contains an image of the public label only. Replacement values
// and full input images are deliberately absent from the portable rule.
let byLabel=false,labelRule=null,anchorDraft=null,ruleResults=[],customRule=false;
let finishedRule=false,revealValues=false,sampleSet=0;

function isResized(h){
  return !!seed&&!clip&&(h.suggested||h.adaptive||h.w!==seed.w||h.h!==seed.h);
}
function forgetRule(){
  byLabel=false;labelRule=null;anchorDraft=null;ruleResults=[];customRule=false;
  finishedRule=false;revealValues=false;sampleSet=0;
  $('anchorPatch').width=1;$('expected').value='1';
}
function rulePending(){
  return !finishedRule&&(!!labelRule||!!anchorDraft)
}
function ruleInstructions(){
  if(!labelRule)return anchorDraft?'Draw the second box around the value on this image.':'Draw the first box around a public label with no private content.';
  if(finishedRule)return 'These covers have been applied. Use Undo to change them.';
  return 'Draw to override the proposed boxes for this image. Draw again to add another cover.'
}
function labelSamples(batch){
  const ids=batch?['C-950671','C-641902','C-790488']:['C-927461','C-018750','C-382159'];
  const titles=batch?['Renewal','First visit','Plan update']:['New request','Plan change','Follow-up'];
  const rows=batch?[2,0,1]:[0,2,1];
  const images=ids.map((id,i)=>{
    const c=blank(720,948),t=ctx(c);t.scale(2,2);
    const ink='#23253a',gray='#606678';
    function rect(x,y,w,h,r,fill){t.beginPath();t.roundRect(x,y,w,h,r);t.fillStyle=fill;t.fill()}
    function text(v,x,y,size,col=ink,bold=500){
      t.fillStyle=col;t.font=bold+' '+size+'px "Segoe UI", Arial, sans-serif';t.fillText(v,x,y)
    }
    const accent=['#4932b1','#086054','#944012'][i];
    rect(0,0,360,474,0,'white');rect(0,0,360,110,0,['#eeeaff','#e2f6f0','#ffecda'][i]);
    text('CASE  /  0'+(i+1+batch*3),23,36,12,accent,700);
    text(titles[i],22,77,24,ink,700);
    for(let j=0;j<3;j++)rect(310+j*8,29,4,4,2,accent);
    text('REQUEST DETAILS',23,146,12,gray,700);
    const fields=[['Channel',['Web','Email','Chat'][i]],['Priority',['Normal','High','Low'][i]],['Status',['Open','Pending','Closed'][i]]];
    fields.splice(rows[i],0,['Account ID',id]);
    fields.forEach(([key,val],j)=>{
      const y=190+j*59;
      text(key,23,y,16,ink,650);text(val,177,y,16,gray,500);
      rect(23,y+20,314,1,0,'#ebebf1')
    });
    rect(22,414,316,41,10,'#f4f5f9');text('View case history',37,440,14,gray,600);
    text('→',303,441,17,gray,600);
    return {name:'case-0'+(i+1+batch*3)+'.png',canvas:c}
  });
  return images
}
function startLabelSample(){
  clean();sample=true;byLabel=true;items=labelSamples(0);
  labelRule={patch:ctx(items[0].canvas).getImageData(40,342,202,54),
    dx:298,dy:-2,w:264,h:58,color:'#191c29',expected:1};
  render();runRule()
}
function enterLabelMode(){
  if(byLabel||clip||loading)return;
  if(sample){startLabelSample();return}
  deselect();byLabel=true;render();
  if(labelRule&&!finishedRule)runRule()
}
function leaveLabelMode(){
  if(!byLabel||loading)return;
  function leave(){
    if(sample){demo();return}
    cancelJob();searching=false;byLabel=false;anchorDraft=null;ruleResults=[];
    revealValues=false;render()
  }
  if(customRule&&rulePending()&&!sample){
    ask('Leave this preview?','Only applied edits will remain on the screenshots. Your completed rule stays in this session. Drafts and manual preview adjustments will be lost.','Switch tool',leave)
  }else leave()
}
function restartRule(){
  cancelJob();searching=false;anchorDraft=null;ruleResults=[];labelRule=null;
  customRule=true;finishedRule=false;revealValues=false;
  $('anchorPatch').width=1;$('expected').value='1';
  render()
}
function setRule(rule){
  labelRule=rule;anchorDraft=null;customRule=true;finishedRule=false;revealValues=false;
  ruleResults=[];render();runRule()
}
function drawRuleBox(i,box,c){
  if(searching||loading)return;
  if(finishedRule){say('Use Undo or Draw new to make another change.');return}
  if(labelRule){
    const row=ruleResults[i];
    if(!row)return;
    if(!row.manual){row.manual=[];row.skip=false}
    if(row.manual.length>=labelRule.expected){say('Restore this image to redraw the covers.');return}
    const x=Math.max(0,box.x-2),y=Math.max(0,box.y-2);
    row.manual.push({x,y,w:Math.min(c.width,box.x+box.w+2)-x,h:Math.min(c.height,box.y+box.h+2)-y});
    revealValues=false;showProposals();refresh();return
  }
  if(!anchorDraft){
    if(box.w>2048||box.h>2048||box.w*box.h>300000){say('Select a smaller label.');return}
    const patch=ctx(c).getImageData(box.x,box.y,box.w,box.h);
    try{makeMatcher(patch)}catch(e){say(e.message);return}
    anchorDraft={...box,idx:i,patch};customRule=true;showProposals();refresh();return
  }
  if(anchorDraft.idx!==i){say('Draw on the same image as the first box.');return}
  const r={patch:anchorDraft.patch,dx:box.x-anchorDraft.x,dy:box.y-anchorDraft.y,
    w:box.w,h:box.h,color:'#191c29',expected:1};
  try{validateGeometry(r,r.patch.width,r.patch.height);setRule(r)}catch(e){say(e.message)}
}

function needsCheck(row){
  return !row.skip&&(row.manual?row.manual.length!==labelRule.expected:row.issues.length>0)
}
function exportOmissions(){
  // A skip applies to every edit on that file, even if another tool was used.
  // Undoing the rule that skipped it restores eligibility.
  return new Set(historyStack.flatMap(g=>g.omitted||[]))
}
function proposals(row){return row.skip?[]:(row.manual||row.boxes)}
function ruleEdits(){
  return ruleResults.flatMap((row,idx)=>proposals(row).map(box=>({
    ...box,idx,pad:0,style:'ink',color:'#191c29'
  })))
}

async function runRule(){
  if(!byLabel||!labelRule)return;
  cancelJob();searching=true;finishedRule=false;revealValues=false;ruleResults=[];
  const current=labelRule;
  showProposals();refresh();
  let token;
  try{
    token=matcherJob(current.patch);
    const options=ruleSettings();
    for(let i=0;i<items.length;i++){
      const c=$('board').children[i].querySelector('canvas');
      const found=await token.run(imageOf(c),options);
      if(token.stop)return;
      const row=projectRule(current,found,c.width,c.height);
      ruleResults.push({...row,found});refreshRule()
    }
  }catch(e){
    if(token?.stop)return;
    ruleResults=items.map(()=>({found:[],boxes:[],issues:['Search unavailable.']}));
    say(e.message)
  }
  cancelJob();searching=false;showProposals();refresh()
}
function showProposals(){
  const board=$('board');
  for(const d of document.querySelectorAll('.frame')){
    d.querySelectorAll('.rulebox').forEach(a=>a.remove());
    const idx=Number(d.dataset.idx),row=ruleResults[idx];
    function rectangle(box,name){
      const x=el('span','rulebox '+name);locate(x,box,d.firstChild);d.append(x)
    }
    if(anchorDraft?.idx===idx)rectangle(anchorDraft,'anchor');
    if(searching||finishedRule||!row||row.skip)continue;
    for(const m of row.found)rectangle(m,'anchor');
    for(const b of proposals(row))rectangle(b,revealValues?'outlined':'covered')
  }
  Array.from(board.children).forEach((card,i)=>{
    card.querySelector('.rulefoot')?.remove();
    const count=card.querySelector('.count'),row=ruleResults[i];
    count.hidden=true;card.classList.remove('problem');
    if(finishedRule){
      const applied=historyStack.flat().filter(h=>h.idx===i).length;
      count.hidden=false;count.textContent=exportOmissions().has(i)?'Excluded':applied?plural(applied,'edit'):'Unchanged';return
    }
    if(!row||searching)return;
    const problem=needsCheck(row),foot=el('div','rulefoot'),status=el('span','',
      row.skip?'Excluded from export':row.manual?row.manual.length+' of '+labelRule.expected+' manual covers':problem?row.issues.join(' '):plural(row.boxes.length,'cover'));
    card.classList.toggle('problem',problem);
    const toggle=btn(row.skip||row.manual?'Restore':'Skip',()=>{
      if(row.skip||row.manual){row.skip=false;row.manual=null}
      else row.skip=true;
      showProposals();refresh()
    },'link');
    foot.append(status,toggle);card.append(foot)
  })
}
function refreshRule(){
  const ready=!!labelRule,p=labelRule?.patch||anchorDraft?.patch;
  $('anchorCrop').hidden=!p;
  if(p){
    const c=$('anchorPatch');c.width=p.width;c.height=p.height;
    ctx(c).putImageData(p,0,0)
  }
  $('anchorGuide').classList.toggle('done',!!p);
  $('valueGuide').classList.toggle('done',ready);
  $('expectLabel').hidden=!ready;
  if(ready&&document.activeElement!==$('expected'))$('expected').value=labelRule.expected;
  const attention=ruleResults.filter(needsCheck).length,edits=ruleEdits();
  const canPreview=ready&&!finishedRule&&!searching;
  $('expected').disabled=searching||loading||finishedRule;
  $('newRule').disabled=loading;
  $('importRule').disabled=loading||searching;
  $('saveRule').disabled=!ready||searching||loading;
  $('another').hidden=!sample||!ready||customRule;
  $('another').disabled=loading||searching;
  $('rerun').hidden=!ready||(!finishedRule&&sample&&!customRule);
  $('rerun').disabled=loading||searching;
  $('rerun').textContent=sample?'Open screenshots':'Run on new files';
  $('reveal').hidden=$('approve').hidden=!canPreview;
  $('reveal').textContent=revealValues?'Show covers':'Show original values';
  $('approve').disabled=loading||!edits.length||!!attention;
  $('approve').textContent=attention?'Resolve '+plural(attention,'image'):'Review '+plural(edits.length,'cover');
  $('export').disabled=loading||searching||!exportableIds().length||rulePending();
  $('ruleSummary').textContent=searching?'Searching '+ruleResults.length+' / '+items.length:
    finishedRule?'Covers applied':ready?plural(edits.length,'cover')+(attention?' · '+plural(attention,'warning'):' ready for review'):
    anchorDraft?'Now draw the cover':'Draw a box to start';
  $('ruleHint').textContent=searching?'Matching the label across your batch.':finishedRule?
    'Review the edited images before saving. You can keep the rule for another batch.':!ready?
    ruleInstructions():attention?'Draw the expected number of covers or skip the image. The first box replaces all proposals for that image.':
    'Purple outlines mark labels. Draw on an image to replace its proposals with manual covers.';
}
function saveCurrentRule(){
  if(!labelRule)return;
  const r=exportRule(labelRule);
  const m=modal('Check the label before saving');
  const cropped=el('img','savedAnchor');cropped.src=r.anchor;cropped.alt='The exact crop to be saved';
  m.append(el('p','','This file includes the highlighted label pixels and the cover position. It excludes the separate value box and the rest of the screenshot.'),
    cropped,el('p','','Check this crop for private content. Anyone with the rule can view it. Only save a public label. Manual adjustments and skipped images apply to this batch only.'),
    line(btn('Cancel',closeModal),btn('Save JSON',()=>{
      download(new Blob([JSON.stringify(r)],{type:'application/json'}),'label.spotagain.json');closeModal()
    },'primary')))
}
async function readRule(f){
  if(!f||loading||searching)return;
  loading=true;refresh();
  try{
    if(f.size>2100000)throw Error('Rule exceeds 2.1 MB.');
    const r=await loadRule(JSON.parse(await f.text()));
    makeMatcher(r.patch);setRule(r)
  }catch(e){say('Could not load this rule. Choose a SpotAgain JSON file.')}
  finally{loading=false;refresh()}
}
function ruleReview(){
  if(searching||loading||finishedRule||ruleResults.some(needsCheck))return;
  const edits=ruleEdits();if(!edits.length)return;
  const m=modal('Review proposed covers',true);
  const skipped=ruleResults.filter(r=>r.skip).length;
  m.append(el('p','','Compare the original with the proposed result. Check for exposed characters on both sides. '+
    (skipped?plural(skipped,'image')+' excluded from export, including prior edits. Undo this rule to restore them.':'')));
  const gallery=el('div','contact');
  for(let idx=0;idx<items.length;idx++){
    const boxes=edits.filter(h=>h.idx===idx);
    if(!boxes.length)continue;
    const original=$('board').children[idx].querySelector('canvas');
    const after=still(idx);paintCovers(ctx(after),boxes);
    for(const h of boxes){
      const l=Math.max(0,h.x-Math.max(45,h.w*.32)),t=Math.max(0,h.y-Math.max(12,h.h*.4));
      const w=Math.min(original.width-l,h.x+h.w+Math.max(45,h.w*.32)-l);
      const height=Math.min(original.height-t,h.y+h.h+Math.max(12,h.h*.4)-t);
      const row=el('div','pair');
      row.append(el('span','',items[idx].name));
      for(const source of [original,after]){
        const factor=Math.min(1,520/w,120/height);
        const c=blank(Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(height*factor)));
        ctx(c).drawImage(source,l,t,w,height,0,0,c.width,c.height);row.append(c)
      }
      row.append(btn('Adjust',()=>{closeModal();revealValues=true;refresh();showProposals();enlarge(idx)},'link'));
      gallery.append(row)
    }
    after.width=1
  }
  m.append(gallery,line(btn('Back',closeModal),btn('Apply '+plural(edits.length,'cover'),()=>{
    closeModal();
    edits.omitted=ruleResults.map((row,i)=>row.skip?i:-1).filter(i=>i>=0);
    edits.labelRule=labelRule;
    historyStack.push(edits);finishedRule=true;ruleResults=[];revealValues=false;
    render();say('Covers applied. Export to review the full images.')
  },'primary')))
}
$('labelMode').onclick=enterLabelMode;
$('copiesMode').onclick=leaveLabelMode;
$('newRule').onclick=restartRule;
$('expected').onchange=()=>{
  const n=Number($('expected').value);
  if(!labelRule||searching)return;
  if(!Number.isInteger(n)||n<1||n>50){$('expected').value=labelRule.expected;return}
  labelRule.expected=n;customRule=true;runRule()
};
$('reveal').onclick=()=>{revealValues=!revealValues;refreshRule();showProposals()};
$('saveRule').onclick=saveCurrentRule;
$('importRule').onclick=()=>$('ruleFile').click();
$('ruleFile').onchange=()=>{const f=$('ruleFile').files[0];$('ruleFile').value='';readRule(f)};
$('approve').onclick=ruleReview;
$('another').onclick=()=>{
  sampleSet=1-sampleSet;items=labelSamples(sampleSet);
  historyStack=[];finishedRule=false;revealValues=false;ruleResults=[];
  render();runRule()
};
$('rerun').onclick=()=>browse(false);
