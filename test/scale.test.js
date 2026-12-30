const test = require('node:test');
const assert = require('node:assert/strict');
const makeMatcher = require('../src/matcher.js');

function canvas(width, height) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  return {width, height, data};
}

function label(word) {
  const letters = {
    T: [7,2,2,2,2], E: [7,4,6,4,7], R: [6,5,6,5,5],
    S: [7,4,7,1,7], B: [6,5,6,5,6], A: [2,5,7,5,5]
  };
  const out = canvas(word.length * 12 + 10, 25);
  for (let x=0; x<word.length*12; x++) {
    for (let y=0; y<15; y++) {
      const bits = letters[word[Math.floor(x/12)]][Math.floor(y/3)];
      if (bits & (4 >> Math.floor((x%12)/3))) {
        out.data.set([27,39,63], ((y+6)*out.width+x+4)*4);
      }
    }
  }
  return out;
}

// Antialias at an arbitrary zoom without relying on fonts or image libraries.
function stamp(image, src, x, y, zoom) {
  const w=Math.round(src.width*zoom), h=Math.round(src.height*zoom);
  for (let j=0; j<h; j++) {
    const v=Math.max(0,(j+.5)*src.height/h-.5);
    const r=Math.floor(v), by=v-r;
    for (let i=0; i<w; i++) {
      const u=Math.max(0,(i+.5)*src.width/w-.5);
      const c=Math.floor(u), bx=u-c;
      for (let k=0; k<3; k++) {
        const at=(row,col)=>src.data[4*(Math.min(src.height-1,row)*src.width+Math.min(src.width-1,col))+k];
        image.data[4*((y+j)*image.width+x+i)+k] =
          ((1-bx)*at(r,c)+bx*at(r,c+1))*(1-by)
          + ((1-bx)*at(r+1,c)+bx*at(r+1,c+1))*by;
      }
    }
  }
}

test('adaptive search estimates scale, restores margins and rejects a changed letter', () => {
  const patch=label('TESTERS'), source=canvas(520,300);
  const zooms=[.67,.81,.91,1.07,1.17,1.5];
  zooms.forEach((z,i)=>{
    stamp(source,patch,20,10+45*i,z);
    stamp(source,label('TESTARS'),280,10+45*i,z);
  });
  const find=makeMatcher(patch);
  assert.equal(find(source).length,0);
  const found=find(source,{adaptive:true}).sort((a,b)=>a.y-b.y);
  assert.equal(found.length,zooms.length,JSON.stringify(found));
  found.forEach((m,i)=>{
    assert.equal(m.adaptive,true);
    for (const [key, expected] of Object.entries({
      x:20,y:10+45*i,w:patch.width*zooms[i],h:patch.height*zooms[i]
    })) {
      assert.ok(Number.isInteger(m[key]) && Math.abs(m[key]-expected)<=2,
        'bad '+key+' at zoom '+zooms[i]+' '+JSON.stringify(m));
    }
  });
});

test('fixed matches win overlaps and adaptive search works in an isolated worker', () => {
  const source=canvas(350,110), patch=label('BETA');
  stamp(source,patch,15,21,1);
  stamp(source,patch,190,55,1.25);
  const create=Function('return ('+makeMatcher.toString()+')')();
  const find=create(patch);
  const normal=find(source);
  const mixed=find(source,{adaptive:true});
  assert.equal(normal.length,1);
  assert.equal(mixed.length,2);
  assert.deepEqual(mixed[0],normal[0]);
  assert.equal(mixed[1].adaptive,true);
  assert.deepEqual(find(source,{adaptive:true,limit:1}),normal);
  assert.deepEqual(find(source,{adaptive:true,threshold:1}),normal);
  assert.deepEqual(find(source),normal);
});

test('a flat screenshot gives no adaptive results', () => {
  const find=makeMatcher(label('BETA'));
  const image=canvas(320,110);
  assert.deepEqual(find(image,{adaptive:true}),[]);
  image.data.fill(0);
  assert.deepEqual(find(image,{adaptive:true}),[]);
});

test('a rescaled badge and a near twin with a different palette stay distinct', () => {
  function badge(colors) {
    const out=canvas(40,40);
    for(let y=0;y<40;y++) for(let x=0;x<40;x++) {
      if(Math.hypot(x-19.5,y-19.5)>19)continue;
      const shade=(x<17 || y>24)?0:1;
      out.data.set(colors[shade],4*(40*y+x));
    }
    return out;
  }
  const reference=badge([[34,54,92],[92,132,169]]);
  const twin=badge([[77,91,138],[129,164,204]]);
  const source=canvas(260,125);
  stamp(source,reference,19,41,1.35);
  stamp(source,twin,145,31,1.35);
  const results=makeMatcher(reference)(source,{adaptive:true});
  assert.equal(results.length,1);
  assert.ok(Math.abs(results[0].x-19)<=1 && Math.abs(results[0].w-54)<=2);
});
