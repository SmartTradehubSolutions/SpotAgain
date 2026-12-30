const test = require('node:test');
const assert = require('node:assert/strict');
const { packPngs, paintCovers } = require('../src/output.js');

test('STORE ZIP has consistent directory entries, correct checksums and anonymous names', async () => {
  const payloads = [Buffer.from('123456789'), Buffer.alloc(1048577, 171)];
  // Known CRCs also test a payload spanning two reads without a zip dependency.
  const checksums = [0xcbf43926, 0xb5676957];
  const zip = await packPngs(payloads.map(bytes =>
    Object.assign(new Blob([bytes]), { name: 'private-file.jpg' })
  ));
  assert.equal(zip.type, 'application/zip');
  const bytes = Buffer.from(await zip.arrayBuffer());
  assert.equal(bytes.includes('private-file'), false);
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 10), payloads.length);
  let central = bytes.readUInt32LE(end + 16);
  assert.equal(central + bytes.readUInt32LE(end + 12), end);
  let offset = 0;
  for (const [index, payload] of payloads.entries()) {
    const name = 'spotagain-0' + (index + 1) + '.png';
    assert.equal(bytes.readUInt32LE(central), 0x02014b50);
    assert.equal(bytes.readUInt32LE(central + 42), offset);
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50);
    assert.equal(bytes.readUInt16LE(offset + 8), 0);
    assert.equal(bytes.readUInt32LE(offset + 14), checksums[index]);
    assert.equal(bytes.readUInt32LE(offset + 18), payload.length);
    assert.equal(bytes.readUInt32LE(offset + 22), payload.length);
    assert.equal(bytes.readUInt16LE(offset + 26), name.length);
    assert.deepEqual(bytes.subarray(offset + 4, offset + 30), bytes.subarray(central + 6, central + 32));
    assert.equal(bytes.toString('ascii', central + 46, central + 46 + name.length), name);
    assert.equal(bytes.toString('ascii', offset + 30, offset + 30 + name.length), name);
    offset += 30 + name.length;
    assert.deepEqual(bytes.subarray(offset, offset + payload.length), payload);
    offset += payload.length;
    central += 46 + name.length;
  }
  assert.equal(offset, bytes.readUInt32LE(end + 16));
  assert.equal(central, end);
});

test('ZIP limits fail before an oversized entry can be read', async () => {
  await assert.rejects(packPngs([{ size: 0xffffffff }]), RangeError);
  await assert.rejects(packPngs(new Array(65535)), RangeError);
});

test('covers round outwards, cannot be transparent and restore drawing state', () => {
  let depth = 0;
  const draws = [];
  const ctx = {
    save() { depth++; },
    restore() { depth--; },
    fillRect(...args) {
      assert.equal(this.globalAlpha, 1);
      assert.equal(this.globalCompositeOperation, 'source-over');
      assert.equal(this.filter, 'none');
      draws.push([this.fillStyle, ...args]);
    },
  };
  const rect = { x: 1.75, y: 2.25, w: 4.5, h: 5.5, style: 'ink' };
  paintCovers(ctx, [
    { ...rect, pad: 2, color: '#e7b000' },
    { ...rect, pad: -2, color: '#00000000' },
  ]);
  assert.deepEqual(draws, [['#e7b000', -1, 0, 10, 10], ['#151923', 1, 2, 6, 6]]);
  assert.equal(depth, 0);
  assert.throws(() => paintCovers(ctx, [{ ...rect, w: NaN }]), RangeError);
});
