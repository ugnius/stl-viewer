// Writes sample STL files (binary torus knot-ish ring and ASCII cube) to ./samples
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '..', 'samples');
fs.mkdirSync(dir, { recursive: true });

function normal(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return n.map((x) => x / l);
}

// Torus (binary STL)
const tris = [];
const R = 20, r = 7, U = 64, V = 24;
const P = (i, j) => {
  const u = (i / U) * 2 * Math.PI, v = (j / V) * 2 * Math.PI;
  return [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)];
};
for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
  const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
  tris.push([a, b, c], [a, c, d]);
}
const buf = Buffer.alloc(84 + tris.length * 50);
buf.write('binary torus', 0);
buf.writeUInt32LE(tris.length, 80);
tris.forEach((t, k) => {
  const o = 84 + k * 50;
  const n = normal(...t);
  [n, ...t].forEach((vec, m) => vec.forEach((x, q) => buf.writeFloatLE(x, o + m * 12 + q * 4)));
});
fs.writeFileSync(path.join(dir, 'torus-binary.stl'), buf);

// Cube (ASCII STL)
const c = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 10], [10, 0, 10], [10, 10, 10], [0, 10, 10]];
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]];
let s = 'solid cube\n';
for (const q of quads) for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
  const p = t.map((i) => c[i]), n = normal(...p);
  s += ` facet normal ${n.join(' ')}\n  outer loop\n${p.map((v) => `   vertex ${v.join(' ')}\n`).join('')}  endloop\n endfacet\n`;
}
s += 'endsolid cube\n';
fs.writeFileSync(path.join(dir, 'cube-ascii.stl'), s);
console.log('samples written to', dir);
