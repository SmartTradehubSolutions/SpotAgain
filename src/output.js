// Draw on an unclipped copy of the original at its native pixel size. Keep
// handles, selections and match markers on a separate preview layer.
function paintCovers(ctx, edits) {
  function contrast(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(byte => {
      const c = parseInt(byte, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
  }

  function drawLabel(text, color, x, y, w, h) {
    const font = size => '600 ' + size + 'px system-ui, sans-serif';
    const maxWidth = w * 0.92;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = contrast(color);
    ctx.font = font(100);
    const sample = ctx.measureText(text);
    const height = sample.actualBoundingBoxAscent + sample.actualBoundingBoxDescent || 100;
    const size = Math.min(h * 0.59, 100 * h * 0.64 / height, 100 * maxWidth / sample.width);
    ctx.font = font(Math.max(1, Math.floor(size)));
    const actual = ctx.measureText(text);
    const baseline = (actual.actualBoundingBoxAscent - actual.actualBoundingBoxDescent) / 2;
    ctx.fillText(text, x + w / 2, y + h / 2 + baseline, maxWidth);
  }

  for (const { x, y, w, h, pad = 0, color, style, label, image } of edits) {
    if (![x, y, w, h, pad].every(Number.isFinite) || w <= 0 || h <= 0) {
      throw new RangeError('Invalid cover bounds');
    }
    // Fractional fill edges can leave part of a source pixel visible.
    const p = Math.max(0, pad);
    const left = Math.floor(x - p);
    const top = Math.floor(y - p);
    const width = Math.ceil(x + w + p) - left;
    const height = Math.ceil(y + h + p) - top;
    // Never accept a transparent color, even for image replacements.
    const ink = /^#[0-9a-f]{6}$/i.test(color) ? color : '#151923';
    ctx.save();
    try {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = ink;
      ctx.fillRect(left, top, width, height);

      if (style === 'ink') continue;
      const bounds = new Path2D();
      bounds.rect(left, top, width, height);
      ctx.clip(bounds);
      if (style === 'label' && label) {
        drawLabel(String(label), ink, x, y, w, h);
      } else if (style === 'image' && image) {
        const iw = image.naturalWidth ?? image.videoWidth ?? image.displayWidth ?? image.width;
        const ih = image.naturalHeight ?? image.videoHeight ?? image.displayHeight ?? image.height;
        if (!(iw > 0 && ih > 0)) throw new Error('Replacement image has not loaded');
        const scale = Math.min(w / iw, h / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      }
    } finally {
      ctx.restore();
    }
  }
}

// A minimal ZIP writer. PNG data is already compressed, so use STORE and
// keep references to the fresh PNG blobs instead of copying the whole batch.
async function packPngs(blobs) {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
    crcTable[i] = c;
  }
  async function crc32(blob) {
    let crc = 0xffffffff;
    const chunk = 1024 * 1024;
    for (let offset = 0; offset < blob.size; offset += chunk) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + chunk).arrayBuffer());
      for (let i = 0; i < bytes.length; i++) {
        crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function header(central, name, size, crc, offset) {
    const start = central ? 46 : 30;
    const bytes = new Uint8Array(start + name.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
    if (central) {
      view.setUint16(4, 20, true); // Version made by
      view.setUint32(42, offset, true);
    }
    const base = central ? 6 : 4;
    view.setUint16(base, 20, true); // Version needed
    view.setUint16(base + 8, 0x21, true); // Fixed DOS date, 1980-01-01
    view.setUint32(base + 10, crc, true);
    view.setUint32(base + 14, size, true);
    view.setUint32(base + 18, size, true);
    view.setUint16(base + 22, name.length, true);
    bytes.set(name, start);
    return bytes;
  }

  if (blobs.length >= 0xffff) throw new RangeError('Too many files for a single ZIP');
  const parts = [];
  const directory = [];
  let offset = 0;
  let dirSize = 0;
  for (const [index, blob] of blobs.entries()) {
    const number = String(index + 1).padStart(2, '0');
    const name = new TextEncoder().encode('spotagain-' + number + '.png');
    if (offset + dirSize + blob.size + 30 + 46 + 2 * name.length + 22 >= 0xffffffff) {
      throw new RangeError('ZIP exceeds 4 GB. Export in smaller batches.');
    }
    const crc = await crc32(blob);
    const local = header(false, name, blob.size, crc, offset);
    const central = header(true, name, blob.size, crc, offset);
    parts.push(local, blob);
    directory.push(central);
    offset += local.length + blob.size;
    dirSize += central.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length, true);
  end.setUint16(10, directory.length, true);
  end.setUint32(12, dirSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], { type: 'application/zip' });
}

if (typeof module === 'object' && module.exports) module.exports = { paintCovers, packPngs };
