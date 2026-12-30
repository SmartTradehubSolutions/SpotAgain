// Shared by the offline editor and check.py. No source image or target pixels
// belong in a rule. Only the label crop and the target's relative bounds travel.
function ruleSettings(){
  return {threshold:0.88, scales:[1,0.75,0.8,1.25,1.5], adaptive:true, limit:100};
}

function intersects(a,b){
  return a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h;
}

function validateGeometry(rule, width, height){
  const {dx,dy,w,h,color,expected}=rule;
  if (![dx,dy,w,h,expected].every(Number.isSafeInteger) ||
      Math.max(Math.abs(dx),Math.abs(dy),w,h)>16000 || w<4 || h<4 ||
      expected<1 || expected>50 || color!=='#191c29') {
    throw Error('Choose a valid box and an expected count between 1 and 50.');
  }
  if (width<4 || height<4 || width>2048 || height>2048 || width*height>300000){
    throw Error('Draw a tighter box around a small, distinct label.');
  }
  const target={x:dx-2,y:dy-2,w:w+4,h:h+4};
  if(intersects({x:0,y:0,w:width,h:height},target)){
    throw Error('Leave at least two pixels between the label and the value box.');
  }
}

async function loadRule(obj){
  const fields=['format','anchor','dx','dy','w','h','color','expected'];
  if(!obj || obj.format!=='spotagain-anchor-v1'||Object.keys(obj).some(k=>!fields.includes(k))||
     typeof obj.anchor!=='string'||obj.anchor.length>2000000||
     !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(obj.anchor)){
    throw Error('Select a valid SpotAgain label rule.');
  }
  const bytes=atob(obj.anchor.slice(22));
  if(bytes.length<33||bytes.slice(12,16)!=='IHDR')throw Error('Invalid label image.');
  const view=new DataView(Uint8Array.from(bytes.slice(16,24),c=>c.charCodeAt(0)).buffer);
  const width=view.getUint32(0),height=view.getUint32(4);
  validateGeometry(obj,width,height);
  const img=new Image();
  img.src=obj.anchor;
  await img.decode();
  if(img.naturalWidth!==width || img.naturalHeight!==height)throw Error('Unexpected label dimensions.');
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const t=canvas.getContext('2d');
  t.fillStyle='white';t.fillRect(0,0,width,height);
  t.drawImage(img,0,0);
  const patch=t.getImageData(0,0,width,height);
  const {dx,dy,w,h,color,expected}=obj;
  return {patch,dx,dy,w,h,color,expected};
}

function exportRule(rule){
  const {patch,dx,dy,w,h,color,expected}=rule;
  validateGeometry(rule,patch.width,patch.height);
  const c=document.createElement('canvas');
  c.width=patch.width;c.height=patch.height;
  c.getContext('2d').putImageData(patch,0,0);
  return {format:'spotagain-anchor-v1',anchor:c.toDataURL('image/png'),dx,dy,w,h,color,expected};
}

// Do not silently clip, accept ambiguous labels, or overlap an anchor.
// Keep valid proposals for review even if a different proposal had an issue.
function projectRule(rule, found, width, height){
  const {patch,dx,dy,w,h,expected}=rule;
  validateGeometry(rule,patch.width,patch.height);
  const boxes=[], issues=new Set();
  if(found.length!==expected){
    issues.add(found.length ? 'Expected '+expected+' label(s), found '+found.length+'.' : 'Label missing.');
  }
  for(const m of found){
    const sx=m.w/patch.width,sy=m.h/patch.height;
    if(![m.x,m.y,m.w,m.h,m.score].every(Number.isFinite)||sx<=0||sy<=0||
       m.x<0||m.y<0||m.x+m.w>width||m.y+m.h>height){
      issues.add('Invalid label position.');continue;
    }
    const left=m.x+Math.floor(dx*sx)-2,top=m.y+Math.floor(dy*sy)-2;
    const right=m.x+Math.ceil((dx+w)*sx)+2,bottom=m.y+Math.ceil((dy+h)*sy)+2;
    const b={x:left,y:top,w:right-left,h:bottom-top,score:m.score};
    if(left<0 || top<0 || right>width || bottom>height){
      issues.add('Cover goes beyond the image.');continue;
    }
    if(found.some(other=>intersects(other,b))||boxes.some(other=>intersects(other,b))){
      issues.add('Overlapping labels or covers.');continue;
    }
    if(m.score<0.88 || Math.abs(sx-sy)>0.12)issues.add('Check size or confidence.');
    boxes.push(b);
  }
  return {boxes,issues:[...issues]};
}

if(typeof module!=='undefined')module.exports={projectRule,ruleSettings,validateGeometry};
