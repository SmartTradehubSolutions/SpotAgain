const { test } = require('node:test');
const assert = require('node:assert/strict');
const makeMatcher = require('../src/matcher.js');

// Synthetic pixels keep the test suite independent of the host's fonts and GPU.
function image(width, height, gray = 250) {
  const data = new Uint8ClampedArray(width * height * 4).fill(gray);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return {width, height, data};
}

function put(dest, x, y, color) {
  dest.data.set(color, (dest.width * y + x) * 4);
}

function stamp(dest, src, left, top, {scale = 1, noise = 0, border = 0} = {}) {
  const w = Math.round(src.width * scale), h = Math.round(src.height * scale);
  let seed = 57;
  for (let y = border; y < h - border; y++) {
    for (let x = border; x < w - border; x++) {
      const sx = Math.floor((x + 0.5) * src.width / w);
      const sy = Math.floor((y + 0.5) * src.height / h);
      const i = (sy * src.width + sx) * 4;
      const color = src.data.slice(i, i+3);
      for (let j = 0; j < color.length; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        color[j] += noise * (seed / 2147483648 - 1);
      }
      put(dest, left+x, top+y, color);
    }
  }
}

function avatar(color = [30, 90, 215]) {
  const result = image(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      if (Math.hypot(x - 15.5, y - 15.5) < 13 &&
          Math.hypot(x - 15.5, y - 12) > 4 && Math.hypot(x - 15.5, y - 26) > 7) {
        put(result, x, y, color);
      }
    }
  }
  return result;
}

function word(text) {
  const glyphs = {
    B: [6,5,6,5,6], E: [7,4,6,4,7], T: [7,2,2,2,2], A: [2,5,7,5,5],
    X: [5,5,2,5,5], Z: [7,1,2,4,7], S: [7,4,7,1,7],
  };
  const result = image(text.length * 8 + 6, 18);
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < text.length * 8; x++) {
      const row = glyphs[text[Math.floor(x/8)]][Math.floor(y/2)];
      if ((row << Math.floor(x%8/2)) & 4) put(result, x+4, y+4, [20,30,50]);
    }
  }
  return result;
}

const boxes = results => results.map(({x, y, w, h}) => [x, y, w, h]);

test('distinct repetitions include corners, with no duplicate neighbouring boxes', () => {
  const patch = avatar(), screen = image(256, 128);
  stamp(screen, patch, 0, 0);
  stamp(screen, patch, 224, 96);
  stamp(screen, patch, 88, 50, {noise: 14});
  stamp(screen, avatar([215, 75, 30]), 150, 25);
  const find = makeMatcher(patch);
  const results = find(screen, {scales: [1, 1.01, 1.025, 0.96, 1]});
  assert.deepEqual(boxes(results), [[0,0,32,32], [224,96,32,32], [88,50,32,32]]);
  assert.equal(results[0].score, 1);
  assert.ok(results[2].score < 1 && results[2].score >= 0.88);
  assert.deepEqual(find(screen, {limit: 1}), [results[0]]);
  assert.equal(find(screen, {threshold: 1}).length, 2);
});

test('a hand-selected name can include some unrelated edge pixels', () => {
  const patch = word('BETAS'), screen = image(320, 120, 235);
  stamp(screen, patch, 102, 46, {border: 2});
  stamp(screen, word('BETAX'), 48, 23);
  stamp(screen, word('ZETAS'), 230, 59);
  assert.deepEqual(boxes(makeMatcher(patch)(screen)), [[102,46,46,18]]);
});

test('scale search locates resized icons and accepts only the requested scales', () => {
  const patch = avatar(), screen = image(400, 240);
  stamp(screen, patch, 1, 10, {scale: 0.75});
  stamp(screen, patch, 150, 130, {scale: 1.25});
  stamp(screen, patch, 300, 120, {scale: 1.5, noise: 14});
  const find = makeMatcher(patch);
  assert.deepEqual(find(screen), []);
  const results = find(screen, {scales: [0.75, 1, 1.25, 1.5]});
  assert.deepEqual(boxes(results).sort((a,b) => a[0]-b[0]),
                   [[1,10,24,24],[150,130,40,40],[300,120,48,48]]);
});

test('empty, broken and degenerate inputs are handled explicitly', () => {
  assert.throws(() => makeMatcher({}), /RGBA/);
  assert.throws(() => makeMatcher(image(3,10)), /larger/);
  assert.throws(() => makeMatcher(image(12,12)), /solid/);
  const find = makeMatcher(avatar());
  assert.deepEqual(find(image(24,24)), []);
  assert.deepEqual(find(avatar(), {limit: 0}), []);
  assert.throws(() => find(avatar(), {threshold: -1}), /threshold/);
  assert.throws(() => find(avatar(), {scales: [0]}), /positive/);
});

test('worker source can run without any outer binding', () => {
  const factory = Function('return (' + makeMatcher.toString() + ')')();
  assert.deepEqual(boxes(factory(avatar())(avatar())), [[0,0,32,32]]);
});

test('report elapsed time for a 1080p screen with busy areas', t => {
  const patch = avatar(), screen = image(1920, 1080);
  for (let y = 0; y < 1080; y += 40) {
    for (let x = 0; x < 1300; x += 56) stamp(screen, word('BETAS'), x, y);
  }
  for (let y = 4; y < 1030; y += 120) stamp(screen, patch, 1600, y);
  const find = makeMatcher(patch);
  const start = performance.now();
  const hits = find(screen);
  t.diagnostic('1920x1080, scale 1, ' + hits.length + ' hits in ' + (performance.now()-start).toFixed(1) + ' ms');
  assert.equal(hits.length, 9);
});
