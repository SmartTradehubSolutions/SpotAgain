// Keep this function self-contained. The browser runs a copy in a Web Worker.
function makeMatcher(patch) {
  'use strict';

  function checkImage(image) {
    if (!image || !Number.isSafeInteger(image.width) || !Number.isSafeInteger(image.height) ||
        image.width < 1 || image.height < 1 || image.data?.length !== image.width * image.height * 4) {
      throw new Error('Expected a rectangle of RGBA pixels.');
    }
  }

  checkImage(patch);
  if (patch.width < 4 || patch.height < 4) {
    throw new Error('Select a larger detail, at least 4 pixels wide and 4 pixels tall.');
  }

  // Bilinear resampling, aligned to pixel centres. Nearest-neighbour colour is
  // kept as a second option for hard edges on scaled screenshots.
  function prepare(w, h) {
    const {width: sw, height: sh, data: src} = patch;
    const scaled = sw !== w || sh !== h;
    const rgb = new Uint8ClampedArray(w * h * 4);
    const hard = scaled ? new Uint8ClampedArray(rgb.length) : null;
    let r = 0, g = 0, b = 0, total = 0;
    const rim = Math.min(3, Math.floor(Math.min(w, h) / 5));
    for (let y = 0; y < h; y++) {
      const sy = Math.max(0, (y + 0.5) * sh / h - 0.5);
      const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, sh - 1), dy = sy - y0;
      for (let x = 0; x < w; x++) {
        const sx = Math.max(0, (x + 0.5) * sw / w - 0.5);
        const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, sw - 1), dx = sx - x0;
        const pos = (y * w + x) * 4;
        const a = (y0 * sw + x0) * 4, c = (y1 * sw + x0) * 4, step = (x1 - x0) * 4;
        for (let k = 0; k < 3; k++) {
          rgb[pos+k] = (src[a+k] * (1-dx) + src[a+step+k] * dx) * (1-dy)
                     + (src[c+k] * (1-dx) + src[c+step+k] * dx) * dy;
          if (hard) hard[pos+k] = src[(Math.round(sy) * sw + Math.round(sx)) * 4 + k];
        }
        // A manual drag can include padding from a neighbouring label.
        const weight = Math.min(x, y, w-x-1, h-y-1) < rim ? 1 : 8;
        rgb[pos+3] = weight;
        total += weight;
        r += rgb[pos] * weight;
        g += rgb[pos+1] * weight;
        b += rgb[pos+2] * weight;
      }
    }
    r /= total; g /= total; b /= total;

    // Choose one distinctive pixel in each cell. Start the fast scan with
    // opposite colours so even a mostly blank template rejects flat regions.
    const gx = Math.min(8, w), gy = Math.min(6, h);
    const cells = new Array(gx * gy);
    let variance = 0, first = 0, best = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const delta = (rgb[i]-r)**2 + (rgb[i+1]-g)**2 + (rgb[i+2]-b)**2;
        variance += delta * rgb[i+3];
        const key = Math.floor(y * gy / h) * gx + Math.floor(x * gx / w);
        const rank = (delta + 1) * rgb[i+3];
        if (!cells[key] || cells[key].rank < rank) cells[key] = {x, y, i, rank};
        if (rank > best) { first = i; best = rank; }
      }
    }
    best = -1;
    let second = 0, channel = 0;
    for (let i = 0; i < rgb.length; i += 4) {
      for (let k = 0; k < 3; k++) {
        const rank = Math.abs(rgb[first+k] - rgb[i+k]) * rgb[i+3];
        if (rank > best) { second = i; channel = k; best = rank; }
      }
    }
    const contrast = Math.sqrt(variance / (3 * total));
    return {w, h, rgb, hard, total, contrast, cells, first: first + channel, second: second + channel};
  }

  const original = prepare(patch.width, patch.height);
  if (original.contrast < 3) {
    throw new Error('This selection is nearly a solid colour. Include a distinct shape or some text.');
  }
  const cache = new Map();

  function suppress(matches, limit) {
    // Prefer a regular match if an adaptive proposal covers the same area.
    const byScore = (a,b) => b.score - a.score || a.y - b.y || a.x - b.x;
    matches.sort((a,b) => Number(!!a.adaptive)-Number(!!b.adaptive) || byScore(a,b));
    const kept = [];
    for (const a of matches) {
      const duplicate = kept.some(b => {
        const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        return width > 0 && height > 0 && 2 * width * height >= Math.min(a.w * a.h, b.w * b.h);
      });
      if (!duplicate) kept.push(a);
      if (kept.length === limit) break;
    }
    return kept.sort(byScore);
  }

  // Score = 1 - weighted RGB error / contrast budget. Include brightness
  // separately, since JPEG often changes colour more than brightness.
  function scan(image, template, threshold, limit, matches) {
    const {w, h, rgb, hard, total, contrast, cells, first, second} = template;
    const {width, height, data} = image;
    const stride = width * 4;
    const offset = i => i + Math.floor(i / (4*w)) * (stride - 4*w);
    const fi = offset(first), si = offset(second);
    const difference = rgb[first] - rgb[second];
    const range = Math.abs(difference);
    const slack = Math.min(160, (hard ? 32 : 16) + range * (0.10 + 1.5 * (1 - threshold)));
    const offsets = cells.map(p => p.y * stride + p.x * 4);
    const allowedMisses = Math.floor(cells.length * (0.05 + 1.5 * (1 - threshold)));
    // A resized region can start half a pixel away from the sampled grid.
    // Budget a little more error for that additional interpolation.
    const normalizer = ((30 + contrast * 1.65) * (hard ? 1.2 : 1)) ** 2 * total * 18;
    const maxError = normalizer * (1 - threshold) ** 2;
    for (let y = 0; y <= height - h; y++) {
      next: for (let x = 0; x <= width - w; x++) {
        const base = y * stride + x * 4;
        const delta = data[base + fi] - data[base + si];
        if (delta * difference < range * range * 0.18) continue;
        if (Math.abs(data[base + fi] - rgb[first]) > slack ||
            Math.abs(data[base + si] - rgb[second]) > slack) continue;
        let misses = 0;
        for (let j = 0; j < offsets.length; j++) {
          const a = base + offsets[j], b = cells[j].i;
          if (Math.abs(data[a]-rgb[b]) + Math.abs(data[a+1]-rgb[b+1]) +
              Math.abs(data[a+2]-rgb[b+2]) > 2.5 * slack && ++misses > allowedMisses) continue next;
        }

        let error = 0, k = 0;
        for (let row = 0; row < h; row++) {
          let i = base + row * stride;
          for (let col = 0; col < w; col++, k += 4, i += 4) {
            const r = data[i]-rgb[k], g = data[i+1]-rgb[k+1], b = data[i+2]-rgb[k+2];
            let d = 3 * (r*r + g*g + b*b) + (r+g+b)**2;
            if (hard && d) {
              const u = data[i]-hard[k], v = data[i+1]-hard[k+1], t = data[i+2]-hard[k+2];
              d = Math.min(d, 3 * (u*u + v*v + t*t) + (u+v+t)**2);
            }
            // A changed letter in a long label can otherwise vanish in the
            // average. Give strong disagreements a steeper penalty while
            // tolerating low-level noise from recompression.
            const excess = Math.max(0, d - 18 * 50 * 50);
            error += d * (1 + excess / (18 * 120 * 120)) * rgb[k+3];
          }
          if (error > maxError) continue next;
        }
        const score = Math.max(0, 1 - Math.sqrt(error / normalizer));
        matches.push({x, y, w, h, score});
        if (matches.length >= Math.max(256, limit * 4)) {
          matches = suppress(matches, limit * 2);
          if (matches.length >= limit && matches[limit-1].score === 1) return matches;
        }
      }
    }
    return matches;
  }


  // Estimate the background from the most frequent quantized colour on the
  // perimeter. A foreground mask then separates printed strokes from padding,
  // even if a screenshot resampler changed the contrast of antialiased edges.
  let adaptive;
  function adaptiveModel() {
    const {width: w, height: h, data} = patch;
    if (w * h > 350000 || Math.min(w, h) < 5) return null;
    let best = [0,0,0,0];
    const bins = new Map();
    for (let y=0; y<h; y++) {
      for (let x=0; x<w; x++) {
        const i = (y*w+x)*4;
        const id = ((data[i]>>4)<<8) | ((data[i+1]>>4)<<4) | (data[i+2]>>4);
        const bin = bins.get(id) || [0,0,0,0];
        const weight = (x===0 || y===0 || x===w-1 || y===h-1) ? 10 : 1;
        for (let k=0; k<3; k++) bin[k] += weight*data[i+k];
        bin[3] += weight;
        bins.set(id,bin);
        if (bin[3] > best[3]) best = bin;
      }
    }
    let bg = best.slice(0,3).map(v => v/best[3]);
    // If three corners agree, prefer them to the dominant colour. This
    // separates rounded buttons and avatars even in a very tight crop.
    const corners=[0,(w-1)*4,w*(h-1)*4,(w*h-1)*4];
    for (const i of corners) {
      const near=corners.filter(j=>Math.max(Math.abs(data[i]-data[j]),
        Math.abs(data[i+1]-data[j+1]),Math.abs(data[i+2]-data[j+2]))<18);
      if(near.length>=3){
        bg=[0,1,2].map(k=>near.reduce((v,j)=>v+data[j+k],0)/near.length);
        break;
      }
    }
    const histogram = new Uint32Array(256);
    function distance(d,i) {
      return Math.max(Math.abs(d[i]-bg[0]), Math.abs(d[i+1]-bg[1]), Math.abs(d[i+2]-bg[2]));
    }
    for (let i=0; i<data.length; i+=4) histogram[Math.round(distance(data,i))]++;
    let contrast = 255, n = 0;
    while (contrast>0 && (n+=histogram[contrast]) < w*h*.03) contrast--;
    if (contrast < 40) return null;
    const cut = Math.max(25, contrast*.28);
    let x0=w, y0=h, x1=0, y1=0, count=0;
    for (let y=0; y<h; y++) {
      for (let x=0; x<w; x++) {
        if (distance(data,(y*w+x)*4) < cut) continue;
        x0=Math.min(x0,x); y0=Math.min(y0,y);
        x1=Math.max(x1,x+1); y1=Math.max(y1,y+1); count++;
      }
    }
    const dw=x1-x0, dh=y1-y0;
    if (dw<6 || dh<4 || count<15 || count>w*h*.98) return null;
    const nx = Math.min(dw,112), ny = Math.min(dh,42), length=nx*ny*3;
    // Resample to a common signature and blur over one output pixel. This
    // makes a stem that moved half a pixel much less costly than a new glyph.
    const tmp=new Float32Array(length);
    function signature(im, x0,y0, dx,dy, out) {
      const raw=im.data,stride=im.width*4;
      for (let y=0, j=0; y<ny; y++) {
        const v=Math.min(dy-1,Math.max(0,(y+.5)*dy/ny-.5));
        const row=Math.floor(v), ay=v-row, off=row<dy-1?stride:0;
        for (let x=0; x<nx; x++) {
          const u=Math.min(dx-1,Math.max(0,(x+.5)*dx/nx-.5));
          const col=Math.floor(u), ax=u-col, step=col<dx-1?4:0;
          const pos=(y0+row)*stride+(x0+col)*4;
          for(let k=0; k<3; k++) {
            const p=pos+k;
            tmp[j++]=(raw[p]*(1-ax)+raw[p+step]*ax)*(1-ay)
                     +(raw[p+off]*(1-ax)+raw[p+off+step]*ax)*ay-bg[k];
          }
        }
      }
      const s=nx*3;
      for (let i=0;i<length;i++) {
        const a=i%s;
        out[i]=tmp[i]*.5+(a>=3?tmp[i-3]:0)*.25+(a<s-3?tmp[i+3]:0)*.25;
      }
      for (let i=0;i<length;i++) {
        tmp[i]=out[i]*.5+(i>=s?out[i-s]:0)*.25+(i<length-s?out[i+s]:0)*.25;
      }
      out.set(tmp);
    }
    const ref=new Float32Array(length), cand=new Float32Array(length);
    signature(patch,x0,y0,dw,dh,ref);
    let power=0;
    for(let i=0;i<length;i++)power+=ref[i]**2;
    function score(im,x,y,a,b) {
      signature(im,x,y,a,b,cand);
      let energy=0,dot=0;
      for(let i=0;i<length;i++) {
        dot+=ref[i]*cand[i];energy+=cand[i]*cand[i];
      }
      if(energy<power*.18 || energy>power*4 || dot<=0) return 0;
      const co=Math.min(1,dot/Math.sqrt(power*energy));
      if(co<.72) return 0;
      const scale=Math.sqrt(power/energy);

      // Recompression or rerendering can shift most glyphs a fraction of a
      // pixel. Count the strongest local disagreement as well as average
      // error so a single changed letter does not vanish in the average.
      let peak=0, chroma=0;
      for(let i=0;i<length;i+=3) {
        const u=ref[i]-cand[i]*scale, v=ref[i+1]-cand[i+1]*scale, z=ref[i+2]-cand[i+2]*scale;
        peak=Math.max(peak,u*u+v*v+z*z);
        chroma+=(u-v)**2+(v-z)**2+(u-z)**2;
      }
      const strength=Math.sqrt(peak/3)/contrast;
      const outlier=Math.max(0,strength-.3*Math.sqrt(1-co));
      // A coloured badge can share an identical silhouette with another.
      // Compare colour channels separately so shared shape cannot dominate.
      // On filled badges, a whole palette can be shifted without much
      // change in cosine similarity. Keep an absolute colour check too.
      const fillLoss=count>dw*dh*.55 ? 11*(power+energy-2*dot)/(length*255*255) : 0;
      const loss=Math.max(1-co,outlier*outlier*.91,1.1*chroma/power,fillLoss)
                 +Math.max(0,Math.abs(Math.log(scale))-.35)*.35;
      return 1-loss;
    }

    return function findComponents(im,threshold,matches) {
      const {width: W,height: H,data: pixels}=im;
      const mask = new Uint8Array(W*H);
      for(let i=0;i<mask.length;i++) mask[i]=distance(pixels,i*4)>=cut?1:0;
      // Collect connected runs of ink. Ignore isolated speckles and components
      // too large to belong to a word. Cap state on photos or noisy input.
      const parts=[], stack=[];
      for(let i=0;i<mask.length;i++){
        if(!mask[i])continue;
        stack.push(i);
        let l=W,t=H,r=0,d=0,num=0;
        while(stack.length){
          const p=stack.pop();
          if(!mask[p])continue;
          const y=Math.floor(p/W), start=y*W, end=start+W;
          let left=p,right=p+1;
          while(left>start && mask[left-1])left--;
          while(right<end && mask[right])right++;
          mask.fill(0,left,right);
          l=Math.min(left-start,l);t=Math.min(y,t);r=Math.max(right-start,r);
          d=Math.max(y+1,d);num+=right-left;
          // Queue one seed per adjacent run, including touching diagonals.
          for(let off=-W;off<=W;off+=2*W){
            if(p+off<0 || p+off>=mask.length)continue;
            let active=false;
            const stop=Math.min(end,right+1)+off;
            for(let j=Math.max(start,left-1)+off;j<stop;j++){
              if(mask[j]&&!active)stack.push(j);
              active=!!mask[j];
            }
          }
        }
        if(num<2 || r-l>dw*1.56+2 || d-t>dh*1.75+2)continue;
        parts.push({l,t,r,d,num});
        if(parts.length>50000)return matches;
      }
      parts.sort((a,b)=>a.l-b.l || a.t-b.t);
      const maxGap=dh*.9+3;
      // Bound work on pages containing thousands of tiny shapes.
      let pairsRemaining=5000000, samplesRemaining=24000000;
      for(let i=0;i<parts.length;i++){
        const p=parts[i];
        if (p.num<3) continue;
        const l=p.l;
        let r=p.r,t=p.t,d=p.d,area=0;
        for(let j=i;j<parts.length;j++){
          if(--pairsRemaining<0)return matches;
          const q=parts[j];
          if(q.l>r+maxGap || q.l-l>dw*1.56+2) break;
          if(q.t>d+dh*.55+1 || q.d<t-dh*.55-1) continue;
          const height=Math.max(d,q.d)-Math.min(t,q.t);
          if(height>dh*1.7+2)continue;
          r=Math.max(r,q.r);t=Math.min(t,q.t);d=Math.max(d,q.d);area+=q.num;
          const a=r-l,b=d-t,sx=a/dw,sy=b/dh;
          if(a>dw*1.56+2)break;
          if(a<dw*.63-1 || b<dh*.55-1 || Math.abs(b-sx*dh)>Math.max(2.5,dh*.19))continue;
          if (area<count*sx*sy*.46 || area>count*sx*sy*1.9)continue;
          if ((samplesRemaining-=length)<0)return matches;
          const similarity=score(im,l,t,a,b);
          if(!(similarity>=Math.max(.77,threshold)))continue;
          // Use the longer foreground axis for size, then put back the exact
          // margins the user selected. This also preserves offset-based edits.
          const s=dw>=dh?sx:sy;
          const x=Math.max(0,Math.round(l+a/2-(x0+dw/2)*s));
          const y=Math.max(0,Math.round(t+b/2-(y0+dh/2)*s));
          const ww=Math.min(W-x,Math.round(w*s)),hh=Math.min(H-y,Math.round(h*s));
          // Reject a partial word when extra strokes bleed into what
          // should be blank padding on the left or right.
          const left=Math.max(x+1,l-5),right=Math.min(x+ww-1,r+5);
          let intrusion=0;
          for(let row=t; row<d; row++) {
            for(let i=left; i<l; i++)if(distance(pixels,(row*W+i)*4)>contrast*.4)intrusion++;
            for(let i=r; i<right; i++)if(distance(pixels,(row*W+i)*4)>contrast*.4)intrusion++;
          }
          if(intrusion>=Math.max(1, Math.floor(b*.08)))continue;
          if(ww>0 && hh>0 && s>=.60 && s<=1.59)matches.push({x,y,w:ww,h:hh,score:Math.min(1,similarity),adaptive:true});
        }
      }
      return matches;
    }
  }


  return function find(image, options = {}) {
    checkImage(image);
    const {threshold = 0.88, scales = [1], limit = 100} = options;
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1 ||
        !Number.isInteger(limit) || limit < 0 || !Array.isArray(scales)) {
      throw new Error('Expected a threshold from 0 to 1, nonnegative integer limit and array of scales.');
    }
    if (!limit) return [];
    let matches = [];
    const seen = new Set();
    for (const scale of scales) {
      if (!Number.isFinite(scale) || scale <= 0) throw new Error('Scales must be positive numbers.');
      const w = Math.round(patch.width * scale), h = Math.round(patch.height * scale);
      const key = w + 'x' + h;
      if (w < 3 || h < 3 || w > image.width || h > image.height || seen.has(key)) continue;
      seen.add(key);
      let template = w === patch.width && h === patch.height ? original : cache.get(key);
      if (!template) {
        template = prepare(w, h);
        if (cache.size >= 8) cache.delete(cache.keys().next().value);
        cache.set(key, template);
      }
      if (template.contrast >= 3) matches = scan(image, template, threshold, limit, matches);
    }
    if (options.adaptive && threshold < 1) {
      if (adaptive===undefined) adaptive=adaptiveModel();
      if (adaptive) matches=adaptive(image,threshold,matches);
    }
    return suppress(matches, limit);
  };
}

if (typeof module !== 'undefined') module.exports = makeMatcher;
