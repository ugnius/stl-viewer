// Generates PNG app icons into public/icons (no dependencies). Run: node tools/make-icons.js
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const out = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(out, { recursive: true });

function crc32(buf) {
  let c, crc = ~0;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Isometric cube with 4x4 supersampling. `scale` shrinks the cube (maskable safe zone).
function render(size, { rounded, scale }) {
  const SS = 4, N = size * SS;
  const px = Buffer.alloc(size * size * 4);
  const bg = [20, 23, 28];
  const cx = 0.5, cy = 0.5, r = 0.36 * scale;
  const hex = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    hex.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  const center = [cx, cy];
  const faces = [
    { poly: [hex[0], hex[1], center, hex[5]], col: [150, 200, 255] },
    { poly: [hex[5], center, hex[3], hex[4]], col: [88, 140, 225] },
    { poly: [center, hex[1], hex[2], hex[3]], col: [52, 96, 180] },
  ];
  const inPoly = (p, x, y) => {
    let inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i], [xj, yj] = p[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const inRounded = (x, y) => {
    if (!rounded) return true;
    const rr = 0.2, dx = Math.max(rr - x, 0, x - (1 - rr)), dy = Math.max(rr - y, 0, y - (1 - rr));
    return dx * dx + dy * dy <= rr * rr;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let R = 0, G = 0, B = 0, cov = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x * SS + sx + 0.5) / N, v = (y * SS + sy + 0.5) / N;
          if (!inRounded(u, v)) continue;
          let col = bg;
          for (const f of faces) if (inPoly(f.poly, u, v)) { col = f.col; break; }
          R += col[0]; G += col[1]; B += col[2]; cov++;
        }
      }
      const o = (y * size + x) * 4;
      px[o] = cov ? R / cov : 0; px[o + 1] = cov ? G / cov : 0; px[o + 2] = cov ? B / cov : 0;
      px[o + 3] = Math.round((cov / (SS * SS)) * 255);
    }
  }
  return png(size, size, px);
}

fs.writeFileSync(path.join(out, 'icon-192.png'), render(192, { rounded: true, scale: 1 }));
fs.writeFileSync(path.join(out, 'icon-512.png'), render(512, { rounded: true, scale: 1 }));
fs.writeFileSync(path.join(out, 'icon-maskable-512.png'), render(512, { rounded: false, scale: 0.8 }));

fs.writeFileSync(path.join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="20" fill="#14171c"/>
  <polygon points="50,14 81,32 50,50 19,32" fill="#96c8ff"/>
  <polygon points="19,32 50,50 50,86 19,68" fill="#588ce1"/>
  <polygon points="50,50 81,32 81,68 50,86" fill="#3460b4"/>
</svg>
`);
console.log('icons written to', out);
