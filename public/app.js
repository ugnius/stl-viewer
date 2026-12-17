import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { STLLoader } from './vendor/STLLoader.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const canvas = $('canvas');

// ---------- Scene ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (err) {
  $('empty').querySelector('div').textContent = 'WebGL is not available in this browser, so 3D models cannot be displayed.';
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
camera.up.set(0, 0, 1); // STL files are conventionally Z-up
camera.position.set(80, -80, 60);
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.2));
const headlight = new THREE.DirectionalLight(0xffffff, 2.2);
headlight.position.set(0.5, 0.3, 1);
camera.add(headlight);
const fill = new THREE.DirectionalLight(0xffffff, 0.8);
fill.position.set(-1, 1, -0.5);
scene.add(fill);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.addEventListener('change', () => (dirty = true));

const material = new THREE.MeshStandardMaterial({
  color: 0x6aa9ff, metalness: 0.1, roughness: 0.55, side: THREE.DoubleSide,
});
const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x0b1220 });

const modelGroup = new THREE.Group();
scene.add(modelGroup);

let grid = null;
const axes = new THREE.AxesHelper(1);
axes.visible = false;
scene.add(axes);

let dirty = true;
let current = null; // currently displayed entry
let mesh = null;
let edges = null;

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  dirty = true;
}
new ResizeObserver(resize).observe(stage);

renderer.setAnimationLoop(() => {
  const changed = controls.update();
  if (changed || dirty) {
    dirty = false;
    renderer.render(scene, camera);
  }
});

// ---------- Geometry stats ----------
function computeStats(geometry) {
  const pos = geometry.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  let volume = 0, area = 0;
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    volume += a.dot(ab.crossVectors(b, c)) / 6;
    area += ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
  }
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  return { triangles: Math.floor(pos.count / 3), volume: Math.abs(volume), area, size };
}

// ---------- Loading ----------
const loader = new STLLoader();
const entries = [];
let nextId = 1;

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
const num = (n) => (Math.abs(n) >= 1000 ? n.toFixed(0) : n.toPrecision(4).replace(/\.?0+$/, ''));

async function addFile(file) {
  const buffer = await file.arrayBuffer();
  let geometry;
  try {
    geometry = loader.parse(buffer);
  } catch (err) {
    throw new Error(`${file.name}: not a valid STL file`);
  }
  const count = geometry.attributes.position?.count ?? 0;
  if (count < 3 || !Number.isFinite(geometry.attributes.position.array[0])) {
    geometry.dispose();
    throw new Error(`${file.name}: no triangles found`);
  }

  // Center on X/Y and rest the model on the Z=0 plane.
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  geometry.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -bb.min.z);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const entry = {
    id: nextId++, name: file.name, bytes: file.size, geometry,
    stats: computeStats(geometry),
  };
  entries.push(entry);
  return entry;
}

async function openFiles(files) {
  const list = [...files].filter(Boolean);
  if (!list.length) return;
  $('loading').hidden = false;
  // Let the loading indicator paint before the (synchronous) parse.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
  let last = null;
  const errors = [];
  for (const file of list) {
    try {
      last = await addFile(file);
    } catch (err) {
      errors.push(err.message);
    }
  }
  $('loading').hidden = true;
  if (last) show(last);
  renderFileList();
  if (errors.length) toast(errors.join('\n'));
}

function show(entry) {
  current = entry;
  if (mesh) modelGroup.remove(mesh);
  if (edges) { modelGroup.remove(edges); edges.geometry.dispose(); edges = null; }

  const g = entry.geometry;
  material.vertexColors = !!g.hasColors;
  material.color.set(g.hasColors ? 0xffffff : $('colorInput').value);
  material.needsUpdate = true;
  mesh = new THREE.Mesh(g, material);
  modelGroup.add(mesh);
  applyEdges();

  buildGrid(entry.stats.size);
  fitCamera();
  renderInfo(entry);
  renderFileList();
  $('empty').hidden = true;
  document.title = `${entry.name} — STL Viewer`;
}

function clearView() {
  current = null;
  if (mesh) modelGroup.remove(mesh);
  if (edges) { modelGroup.remove(edges); edges.geometry.dispose(); edges = null; }
  mesh = null;
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); grid = null; }
  $('empty').hidden = false;
  document.title = 'STL Viewer';
  renderInfo(null);
  dirty = true;
}

function removeEntry(entry) {
  const i = entries.indexOf(entry);
  if (i < 0) return;
  entries.splice(i, 1);
  entry.geometry.dispose();
  if (entry === current) {
    const next = entries[Math.min(i, entries.length - 1)];
    next ? show(next) : clearView();
  }
  renderFileList();
}

function buildGrid(size) {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
  const extent = Math.max(size.x, size.y, size.z, 1e-6);
  const step = 10 ** Math.floor(Math.log10(extent / 4));
  const total = Math.max(step * 2, Math.ceil((extent * 2) / step / 2) * 2 * step);
  const divisions = Math.min(100, Math.round(total / step));
  const light = stage.classList.contains('light');
  grid = new THREE.GridHelper(total, divisions, light ? 0x666666 : 0x66707f, light ? 0xaaaaaa : 0x3a414d);
  grid.rotation.x = Math.PI / 2; // GridHelper is Y-up; lay it on the XY plane
  grid.visible = $('gridInput').checked;
  scene.add(grid);
  axes.scale.setScalar(Math.max(size.x, size.y) / 2 || 1);
  axes.position.set(-size.x / 2, -size.y / 2, 0);
}

function applyEdges() {
  if (edges) { modelGroup.remove(edges); edges.geometry.dispose(); edges = null; }
  if (current && $('edgesInput').checked) {
    edges = new THREE.LineSegments(new THREE.EdgesGeometry(current.geometry, 30), edgeMaterial);
    modelGroup.add(edges);
  }
  dirty = true;
}

// ---------- Camera ----------
function setView(dir) {
  if (!current) return;
  const sphere = current.geometry.boundingSphere;
  const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov) / 2)) * 1.05;
  const dirs = {
    iso: new THREE.Vector3(1, -1, 0.8),
    top: new THREE.Vector3(0, -0.0001, 1),
    front: new THREE.Vector3(0, -1, 0),
    right: new THREE.Vector3(1, 0, 0),
  };
  const v = (dirs[dir] || dirs.iso).clone().normalize();
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(v, dist);
  camera.near = dist / 1000;
  camera.far = dist * 100;
  camera.updateProjectionMatrix();
  controls.minDistance = sphere.radius * 0.05;
  controls.maxDistance = dist * 20;
  controls.update();
  dirty = true;
}
const fitCamera = () => setView('iso');

// ---------- UI ----------
function renderInfo(entry) {
  const dl = $('info');
  dl.replaceChildren();
  const rows = entry ? [
    ['Name', entry.name],
    ['File size', formatBytes(entry.bytes)],
    ['Triangles', entry.stats.triangles.toLocaleString()],
    ['Size X', num(entry.stats.size.x)],
    ['Size Y', num(entry.stats.size.y)],
    ['Size Z', num(entry.stats.size.z)],
    ['Surface area', num(entry.stats.area)],
    ['Volume', num(entry.stats.volume)],
  ] : [['—', '']];
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    dl.append(dt, dd);
  }
}

function renderFileList() {
  const ul = $('fileList');
  ul.replaceChildren();
  $('fileListEmpty').hidden = entries.length > 0;
  for (const entry of entries) {
    const li = document.createElement('li');
    li.className = entry === current ? 'active' : '';
    li.title = entry.name;
    const name = document.createElement('span');
    name.className = 'name'; name.textContent = entry.name;
    const close = document.createElement('button');
    close.className = 'close'; close.type = 'button';
    close.textContent = '×'; close.setAttribute('aria-label', `Close ${entry.name}`);
    close.addEventListener('click', (e) => { e.stopPropagation(); removeEntry(entry); });
    li.addEventListener('click', () => entry !== current && show(entry));
    li.append(name, close);
    ul.append(li);
  }
}

let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.style.whiteSpace = 'pre-line';
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 6000);
}

$('openBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', (e) => {
  openFiles(e.target.files);
  e.target.value = '';
});

$('colorInput').addEventListener('input', (e) => {
  if (!material.vertexColors) material.color.set(e.target.value);
  dirty = true;
});
$('wireframeInput').addEventListener('change', (e) => { material.wireframe = e.target.checked; dirty = true; });
$('edgesInput').addEventListener('change', applyEdges);
$('gridInput').addEventListener('change', (e) => { if (grid) grid.visible = e.target.checked; dirty = true; });
$('axesInput').addEventListener('change', (e) => { axes.visible = e.target.checked && !!current; dirty = true; });
$('rotateInput').addEventListener('change', (e) => { controls.autoRotate = e.target.checked; });
$('bgInput').addEventListener('change', (e) => {
  stage.classList.toggle('light', e.target.value === 'light');
  edgeMaterial.color.set(e.target.value === 'light' ? 0x111111 : 0x0b1220);
  if (current) buildGrid(current.stats.size);
  dirty = true;
});
controls.autoRotateSpeed = 2;
document.querySelectorAll('[data-view]').forEach((b) =>
  b.addEventListener('click', () => setView(b.dataset.view)));
$('fitBtn').addEventListener('click', fitCamera);
$('shotBtn').addEventListener('click', () => {
  if (!current) return;
  renderer.render(scene, camera);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = current.name.replace(/\.stl$/i, '') + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
});

// Drag & drop
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth++; $('dropOverlay').hidden = false;
});
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  if (--dragDepth <= 0) { dragDepth = 0; $('dropOverlay').hidden = true; }
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; $('dropOverlay').hidden = true;
  openFiles(e.dataTransfer.files);
});

// ---------- File association (PWA file handling) ----------
if ('launchQueue' in window) {
  // Called when the installed app is launched by double-clicking a registered file.
  window.launchQueue.setConsumer(async (params) => {
    if (!params.files?.length) return;
    const files = await Promise.all(params.files.map((h) => h.getFile()));
    openFiles(files);
  });
}

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('installBtn').hidden = false;
  $('installBtn2').hidden = false;
  updateAssocStatus();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  $('installBtn').hidden = true;
  $('installBtn2').hidden = true;
  updateAssocStatus();
  toast('Installed. Double-click an .stl file to open it here.');
});
async function install() {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $('installBtn').hidden = true;
  $('installBtn2').hidden = true;
}
$('installBtn').addEventListener('click', install);
$('installBtn2').addEventListener('click', install);

const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches ||
  navigator.standalone === true;

function updateAssocStatus() {
  const items = [
    [window.isSecureContext, 'Secure context (HTTPS or localhost)', 'Needs HTTPS or localhost'],
    ['launchQueue' in window, 'Browser supports file handling', 'This browser does not support file handling (use Chrome, Edge or Opera)'],
    [isInstalled(), 'Running as an installed app', 'Not installed yet'],
  ];
  const ul = $('assocStatus');
  ul.replaceChildren();
  for (const [ok, yes, no] of items) {
    const li = document.createElement('li');
    li.className = ok ? 'ok' : 'no';
    li.textContent = ok ? yes : no;
    ul.append(li);
  }
}
$('assocBtn').addEventListener('click', () => {
  updateAssocStatus();
  $('assocDialog').showModal();
});

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

renderInfo(null);
renderFileList();
resize();

// Exposed for automated testing / debugging.
window.__stlviewer = { openFiles, entries, camera, controls };
