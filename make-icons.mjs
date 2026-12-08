import fs from 'node:fs';
import zlib from 'node:zlib';

fs.mkdirSync('public/icons', { recursive: true });

const crcT = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c;
});

const crc = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const chunk = (t, d) => {
  const l = Buffer.alloc(4);
  l.writeUInt32BE(d.length);
  const b = Buffer.concat([Buffer.from(t), d]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(b));
  return Buffer.concat([l, b, c]);
};

function makeIcon(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const r = size * 0.22;

  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0;
    for (let x = 0; x < size; x++) {
      const idx = y * (1 + size * 4) + 1 + x * 4;
      const dx = Math.max(0, r - x, x - (size - 1 - r));
      const dy = Math.max(0, r - y, y - (size - 1 - r));
      if (dx * dx + dy * dy > r * r) {
        raw[idx + 3] = 0;
        continue;
      }

      let R = 23, G = 59, B = 104;
      const nx = x / size;
      const ny = y / size;

      if (nx >= 0.25 && nx <= 0.75 && ny >= 0.22 && ny <= 0.78) {
        R = 255; G = 255; B = 255;
        if (nx >= 0.33 && nx <= 0.67 && ny >= 0.34 && ny <= 0.39) { R = 52; G = 120; B = 212; }
        if (nx >= 0.33 && nx <= 0.57 && ny >= 0.44 && ny <= 0.49) { R = 203; G = 213; B = 225; }
      }

      const cx = nx - 0.63;
      const cy = ny - 0.63;
      if (cx * cx + cy * cy <= 0.11 * 0.11) {
        R = 245; G = 158; B = 11;
      }

      raw[idx] = R;
      raw[idx + 1] = G;
      raw[idx + 2] = B;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

fs.writeFileSync('public/icons/icon-192.png', makeIcon(192));
fs.writeFileSync('public/icons/icon-512.png', makeIcon(512));
console.log('SUKSES: public/icons/icon-192.png dan icon-512.png berhasil dibuat!');