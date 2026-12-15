// The models site's monster page (monsters.html): a monster's glb, its hit parts and hitzone values.
//
// Address: ?m=<key>&class=<quest class>&state=<n>&heat=<column>&boxes=1&part=<n>
//   key = manifest/monsters.json key (em011 = Rathalos, em011_e = Zenith Rathalos).
// Files (hvmhfz_re tools/models/build_monsters.py): monster/<key>.glb carries each vertex's hit part in COLOR_0
// red x 255 (not a real colour: read back, then vertex colours off); monster/<key>.json lists the parts (the game's
// hurtbox capsules grouped by hitzone row and break part), the hitzone rows per quest class and state, the break
// values and the capsules. Hover (mouse) or tap (touch) a part or a list row to light it up and read its values.
import * as THREE from '../viewer/vendor/three/three.module.min.js';
import { OrbitControls } from '../viewer/vendor/three/addons/controls/OrbitControls.js';
import { GLTFLoader } from '../viewer/vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../viewer/vendor/three/addons/libs/meshopt_decoder.module.js';

const COLS = ['cut', 'impact', 'shot', 'fire', 'water', 'ice', 'thunder', 'dragon', 'stun'];
const LABEL = { cut: 'Cut', impact: 'Impact', shot: 'Shot', fire: 'Fire', water: 'Water', ice: 'Ice', thunder: 'Thunder', dragon: 'Dragon', stun: 'Stun' };
const WEAK = { cut: 45, impact: 45, shot: 45, fire: 20, water: 20, ice: 20, thunder: 20, dragon: 20, stun: 1000 };
const TOP = { cut: 70, impact: 70, shot: 70, fire: 35, water: 35, ice: 35, thunder: 35, dragon: 35, stun: 100 };
const CLASSES = { 0: 'Low Rank', 1: 'High Rank', 3: 'HR100+ and Hardcore', 7: 'G Rank', 9: 'Zenith' };
const MAIN = 'https://frontier.hunsterverse.net/';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---- the stage ---------------------------------------------------------------------------------------------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.style.display = 'block';
renderer.domElement.style.touchAction = 'none';
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b130d);
scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3028, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.0); sun.position.set(3, 5, 4); scene.add(sun);
const rim = new THREE.DirectionalLight(0xbcd0ff, 0.9); rim.position.set(-4, 2, -5); scene.add(rim);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 500);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
const clock = new THREE.Clock();
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

// ---- state -------------------------------------------------------------------------------------------------
let list = [], entry = null, info = null, root = null, meshes = [], boxes = [], mixer = null, action = null, home = null;
let hover = -1, pinned = -1, showing = 0, animOn = false, mouse = null, frameNo = 0, frozen = false;
const bindWorld = new Map(); // node id -> [bone, its model-space matrix in the still pose]
const q0 = new URLSearchParams(location.search);

// a per-vertex tint (rgb + amount) mixed over the lit colour
function addTint(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 hlc;\nvarying vec4 vHlc;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHlc = hlc;');
    sh.fragmentShader = 'varying vec4 vHlc;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
      'gl_FragColor.rgb = mix(gl_FragColor.rgb, vHlc.rgb, vHlc.a);\n#include <dithering_fragment>');
  };
  mat.customProgramCacheKey = () => 'hlc';
}

function heatColour(v, col) { // 0 blue (resists) -> orange -> red (weak)
  const t = Math.max(0, Math.min(1, v / TOP[col]));
  return new THREE.Color().setHSL((1 - t) * 0.62, 0.85, 0.5);
}

const cls = () => info.by_class[$('cls').value];
function rows() { const c = cls(); return c ? c.rows[Math.min(+$('state').value, c.rows.length - 1)] : null; }
function values(g) {
  const r = rows(), row = r && r[g.hitzone];
  return row ? Object.fromEntries(COLS.map((k, i) => [k, row[i]])) : null;
}
const active = () => (pinned >= 0 ? pinned : hover);

function paint() {
  if (!info) return;
  const heat = $('heat').value, a = active();
  const gc = info.groups.map((g) => { const v = heat && values(g); return v ? heatColour(v[heat], heat) : null; });
  for (const m of meshes) {
    const hg = m.geometry.getAttribute('_hitgroup'), t = m.geometry.getAttribute('hlc');
    for (let i = 0; i < t.count; i++) {
      const g = hg ? hg.getX(i) : -1;
      if (g === a && a >= 0) t.setXYZW(i, 1.0, 0.62, 0.1, 0.6);
      else if (gc[g]) t.setXYZW(i, gc[g].r, gc[g].g, gc[g].b, a >= 0 ? 0.25 : 0.55);
      else t.setXYZW(i, 0, 0, 0, a >= 0 ? 0.25 : 0); // dim the rest while a part is lit
    }
    t.needsUpdate = true;
  }
  for (const b of boxes) b.material.opacity = b.userData.group === a ? 0.45 : 0.16;
  for (const li of $('parts').children) {
    const on = +li.dataset.g === a;
    li.classList.toggle('on', on);
    li.querySelector('button').setAttribute('aria-pressed', String(+li.dataset.g === pinned));
  }
  $('card').innerHTML = a >= 0 ? card(info.groups[a]) :
    '<p class="mm-hint">' + (info.groups.length ? 'Point at a part of the monster (or tap it, or a row below).' :
      'This model has no hit parts to show.') + '</p>';
}

function card(g) {
  const v = values(g), c = cls();
  const br = c && c.breaks ? c.breaks[g.break_part] : null;
  const hz = /^hitzone \d+$/.test(g.hitzone_name) ? 'hitzone row ' + g.hitzone : esc(g.hitzone_name) + ' hitzone (row ' + g.hitzone + ')';
  let h = `<p class="mm-card-head"><b>${esc(label(g))}</b> <span>${hz}</span></p>`;
  if (!v) return h + '<p class="mm-hint">No hitzone values for this quest class.</p>';
  h += '<table class="mm-hz"><tbody>';
  for (const k of COLS) {
    const x = v[k];
    if (x == null) continue;
    const w = Math.min(100, 100 * x / TOP[k]);
    h += `<tr><th scope="row">${LABEL[k]}</th><td class="${x >= WEAK[k] ? 'weak' : ''}">${x}</td>` +
      `<td class="mm-bar-cell"><span class="mm-bar"><i style="width:${w}%;background:#${heatColour(x, k).getHexString()}"></i></span></td></tr>`;
  }
  h += `<tr><th scope="row">Break</th><td>${br ?? '–'}</td><td class="mm-small">${br != null ? 'break part ' + g.break_part : ''}</td></tr></tbody></table>`;
  return h;
}

function partsList() {
  const el = $('parts');
  el.textContent = '';
  info.groups.forEach((g, i) => {
    if (!g.vertices) return;
    const li = el.appendChild(document.createElement('li'));
    li.dataset.g = i;
    const b = li.appendChild(document.createElement('button'));
    b.type = 'button';
    b.innerHTML = `<span>${esc(label(g))}</span><small>${/^hitzone \d+$/.test(g.hitzone_name) ? 'row ' + g.hitzone : esc(g.hitzone_name)}</small>`;
    b.onmouseenter = () => { hover = i; paint(); };
    b.onmouseleave = () => { hover = -1; paint(); };
    b.onclick = () => { pinned = pinned === i ? -1 : i; address(); paint(); };
  });
}

// the game's capsules, each hung on its bone (they follow the bone while the idle loop plays)
function drawBoxes() {
  for (const b of boxes) { b.parent.remove(b); b.geometry.dispose(); b.material.dispose(); }
  boxes = [];
  if (!$('boxes').checked || !info) return;
  for (const b of info.boxes) {
    const [p1, p2] = b.world_m.map((p) => new THREE.Vector3(...p));
    const len = p1.distanceTo(p2);
    const geo = len > 1e-4 ? new THREE.CapsuleGeometry(b.radius_m, len, 4, 12) : new THREE.SphereGeometry(b.radius_m, 16, 10);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL((b.group * 0.137) % 1, 0.8, 0.55), transparent: true, opacity: 0.16, depthWrite: false }));
    mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
    if (len > 1e-4) mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
    mesh.userData.group = b.group;
    const bone = bindWorld.get(b.node);
    if (bone) { mesh.applyMatrix4(bone[1].clone().invert()); bone[0].add(mesh); } else root.add(mesh);
    boxes.push(mesh);
  }
  paint();
}

function centre() { root.updateMatrixWorld(true); return new THREE.Box3().setFromObject(root, true).getCenter(new THREE.Vector3()); }

// Animate: the idle loop from the game's motion bank; off = back to the still (bind) pose
function setAnimate(on) {
  if (!mixer || on === animOn) return;
  const before = centre();
  animOn = on;
  $('animate').setAttribute('aria-pressed', String(on));
  if (on) { action.reset().play(); mixer.update(0); } else { action.stop(); frozen = false; }
  const d = centre().sub(before); // keep the monster where it was on the screen (the loop stands it up)
  camera.position.add(d); controls.target.add(d); controls.update();
  if (home) { home.pos.add(d); home.target.add(d); }
}

function fit() {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const mid = box.getCenter(new THREE.Vector3());
  const r = box.getBoundingSphere(new THREE.Sphere()).radius;
  const half = Math.min(THREE.MathUtils.degToRad(camera.fov / 2),
    Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect));
  const dir = new THREE.Vector3(...(q0.get('dir') || '0.9,0.45,1.0').split(',').map(Number)).normalize();
  camera.position.copy(mid).addScaledVector(dir, r / Math.sin(half) * 0.8);
  camera.near = r / 50; camera.far = r * 20; camera.updateProjectionMatrix();
  controls.target.copy(mid); controls.update();
  home = { pos: camera.position.clone(), target: mid.clone() };
}

function address() {
  const q = new URLSearchParams({ m: entry.key });
  if ($('cls').value && $('cls').value !== info.class) q.set('class', $('cls').value);
  if (+$('state').value) q.set('state', $('state').value);
  if ($('heat').value) q.set('heat', $('heat').value);
  if ($('boxes').checked) q.set('boxes', '1');
  if (pinned >= 0) q.set('part', pinned);
  history.replaceState(null, '', '?' + q);
}

function states(want) {
  const c = cls(), n = c ? c.rows.length : 1;
  $('state').innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i}">${i === 0 ? 'Normal' : 'State ' + i}</option>`).join('');
  $('state').value = String(Math.min(+(want || 0), n - 1));
  $('state').disabled = n < 2;
}

const unnamed = (n) => /^(part|hitzone) \d+$/.test(n);
// a part's label: the break part's community name, else its hitzone row's, else "part N"
const label = (g) => (unnamed(g.break_name) && !unnamed(g.hitzone_name) ? g.hitzone_name : g.break_name);
const title = (e) => (e.form ? e.form + ' ' : '') + e.name;

async function show(key, keep) {
  const token = ++showing;
  const e = list.find((x) => x.key === key) || list[0];
  $('mon').value = e.key;
  $('info').textContent = 'Loading ' + title(e) + '…';
  document.body.dataset.ready = '';
  let doc, gltf;
  try {
    [doc, gltf] = await Promise.all([
      fetch('monster/' + e.key + '.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('monster/' + e.key + '.glb')]);
  } catch (err) {
    if (token === showing) { $('info').textContent = title(e) + ': the model could not be loaded (' + err.message + ').'; document.body.dataset.ready = 'none'; }
    return false;
  }
  if (token !== showing) return false;
  if (root) { scene.remove(root); root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
  entry = e; info = doc; root = gltf.scene; meshes = []; boxes = []; hover = -1; pinned = -1; animOn = false;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const col = o.geometry.getAttribute('color');
    if (col) {
      const a = new Uint16Array(col.count);
      for (let i = 0; i < col.count; i++) a[i] = Math.round(col.getX(i) * 255);
      o.geometry.setAttribute('_hitgroup', new THREE.BufferAttribute(a, 1));
      o.geometry.deleteAttribute('color');
    }
    o.material = o.material.clone();
    o.material.vertexColors = false;
    o.material.metalness = 0; o.material.roughness = Math.max(o.material.roughness, 0.75);
    addTint(o.material);
    o.geometry.setAttribute('hlc', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count * 4), 4));
    o.frustumCulled = false;
    meshes.push(o);
  });
  scene.add(root);
  root.updateMatrixWorld(true);
  bindWorld.clear();
  root.traverse((o) => { const m = /bone(\d+)$/.exec(o.name); if (o.isBone && m) bindWorld.set(+m[1], [o, o.matrixWorld.clone()]); });
  const clip = gltf.animations && gltf.animations[0];
  mixer = clip ? new THREE.AnimationMixer(root) : null;
  action = clip ? mixer.clipAction(clip) : null;
  $('animate').hidden = !clip;
  $('animate').setAttribute('aria-pressed', 'false');
  fit();
  const ks = Object.keys(info.by_class).sort((a, b) => a - b);
  $('cls').innerHTML = ks.map((k) => `<option value="${k}">${CLASSES[k] || info.by_class[k].name}</option>`).join('') ||
    '<option value="">No values</option>';
  $('cls').disabled = ks.length < 2;
  const wantCls = keep && keep.cls != null && ks.includes(String(keep.cls)) ? String(keep.cls) : info.class;
  if (wantCls != null) $('cls').value = wantCls;
  states(keep && keep.state);
  if (keep && keep.part != null && info.groups[keep.part]) pinned = +keep.part;
  partsList();
  $('m-name').textContent = title(e);
  $('m-sub').innerHTML = esc('Monster ' + e.id + (e.official ? ' · official name: ' + e.official : '') + ' · ' + e.file) +
    (e.page ? ` · <a href="${MAIN}monster.html?m=${encodeURIComponent(e.page)}">drops and data</a>` : '');
  $('m-note').textContent = (info.groups.length ? 'Parts: the game\'s hit capsules (' + (info.list || '') + '), grouped by hitzone row and break part; part names are community labels where known. ' : '') +
    (e.note ? e.note + ' ' : '') + (info.idle ? 'Still pose: the model as stored; Animate plays its standing loop ' +
      '(motion ' + info.idle.motion + ' of its motion bank, chosen by rule as the idle; the capsules follow their bones).'
      : 'Still pose: the model as stored (no idle loop found in its motion bank).');
  $('mm-what').textContent = title(e);
  document.title = title(e) + ' in 3D · Hunsterverse models';
  $('info').textContent = 'Drag to turn it, the mouse wheel or a pinch to zoom. ' + (info.groups.length ?
    info.groups.filter((g) => g.vertices).length + ' hit parts.' : 'No hit parts for this model.');
  drawBoxes();
  paint();
  address();
  document.body.dataset.ready = 'ok';
  return true;
}

// ---- pointer: hover with a mouse, tap on touch -------------------------------------------------------------
function pick(x, y) {
  const rect = renderer.domElement.getBoundingClientRect();
  ptr.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(meshes, false)[0]; // SkinnedMesh raycasts against the current pose
  if (!hit) return -1;
  const hg = hit.object.geometry.getAttribute('_hitgroup');
  return hg ? hg.getX(hit.face.a) : -1;
}
const tip = $('tip');
function hoverAt(m) {
  if (animOn) for (const o of meshes) if (o.isSkinnedMesh) o.computeBoundingSphere(); // the moving pose
  const g = pick(m.x, m.y);
  if (g >= 0) {
    tip.hidden = false;
    tip.style.left = Math.min(m.ox + 14, stage.clientWidth - 230) + 'px';
    tip.style.top = Math.min(m.oy + 14, stage.clientHeight - 290) + 'px';
    tip.innerHTML = card(info.groups[g]);
  } else tip.hidden = true;
  if (g !== hover) { hover = g; paint(); }
}
renderer.domElement.addEventListener('pointermove', (ev) => {
  if (!info || ev.buttons || ev.pointerType === 'touch') return;
  mouse = { x: ev.clientX, y: ev.clientY, ox: ev.offsetX, oy: ev.offsetY };
  hoverAt(mouse);
});
renderer.domElement.addEventListener('pointerleave', () => { mouse = null; tip.hidden = true; if (hover !== -1) { hover = -1; paint(); } });
let down = null;
renderer.domElement.addEventListener('pointerdown', (ev) => { down = [ev.clientX, ev.clientY]; });
renderer.domElement.addEventListener('pointerup', (ev) => {
  if (!info || !down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 6) return;
  if (animOn) for (const o of meshes) if (o.isSkinnedMesh) o.computeBoundingSphere();
  const g = pick(ev.clientX, ev.clientY);
  pinned = g === pinned ? -1 : g;
  if (ev.pointerType === 'touch') tip.hidden = true;
  address(); paint();
});

// ---- controls ----------------------------------------------------------------------------------------------
$('heat').innerHTML += COLS.map((c) => `<option value="${c}">${LABEL[c]}</option>`).join('');
$('mon').onchange = () => show($('mon').value);
$('cls').onchange = () => { states($('state').value); address(); paint(); };
$('state').onchange = () => { address(); paint(); };
$('heat').onchange = () => { address(); paint(); };
$('boxes').onchange = () => { address(); drawBoxes(); };
$('reset').onclick = () => { if (home) { camera.position.copy(home.pos); controls.target.copy(home.target); controls.update(); } };
$('animate').onclick = () => setAnimate(!animOn);

renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (animOn && !frozen) {
    mixer.update(dt);
    if (mouse && ++frameNo % 3 === 0) hoverAt(mouse); // the part under a still mouse changes as it moves
  }
  controls.update();
  renderer.render(scene, camera);
});

// ---- the list with pictures --------------------------------------------------------------------------------
const browse = { k: 'all' };
function renderBrowse() {
  const q = $('b-q').value.trim().toLowerCase();
  for (const b of $('b-kinds').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.k === browse.k));
  const rows = list.filter((e) => (browse.k !== 'zenith' || e.form) && (browse.k !== 'parts' || e.parts) &&
    (!q || String(e.id) === q || e.key === q || title(e).toLowerCase().includes(q) || (e.official || '').toLowerCase().includes(q)));
  $('b-count').textContent = rows.length + ' models';
  const grid = $('b-grid');
  grid.textContent = '';
  for (const e of rows) {
    const li = grid.appendChild(document.createElement('li'));
    const b = li.appendChild(document.createElement('button'));
    b.type = 'button';
    b.className = 'mv-tile';
    b.dataset.key = e.key;
    const img = b.appendChild(document.createElement('img'));
    img.alt = ''; img.width = 128; img.height = 128; img.loading = 'lazy'; img.decoding = 'async';
    img.src = 'thumb/monster/' + e.key + '.webp';
    b.appendChild(document.createElement('span')).className = 'mv-tile-name';
    b.lastChild.textContent = title(e);
    const i = b.appendChild(document.createElement('span'));
    i.className = 'mv-tile-id';
    i.textContent = '#' + e.id + (e.parts ? '' : ' · no parts');
    b.onclick = () => { show(e.key); $('content').querySelector('.mm-viewer').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  }
  if (!rows.length) grid.appendChild(document.createElement('li')).textContent = 'Nothing matches.';
}
$('b-q').addEventListener('input', renderBrowse);
for (const b of $('b-kinds').querySelectorAll('button')) b.onclick = () => { browse.k = b.dataset.k; renderBrowse(); };

// ---- start -------------------------------------------------------------------------------------------------
window.ready = fetch('manifest/monsters.json').then((r) => r.json()).then(async (man) => {
  list = man.monsters.slice().sort((a, b) => a.name.localeCompare(b.name) || a.form.localeCompare(b.form));
  $('mon').innerHTML = list.map((e) => `<option value="${e.key}">${esc(title(e))}</option>`).join('');
  $('heat').value = COLS.includes(q0.get('heat')) ? q0.get('heat') : '';
  $('boxes').checked = q0.get('boxes') === '1';
  renderBrowse();
  resize();
  return show(q0.get('m') || 'em011', { cls: q0.get('class'), state: q0.get('state'), part: q0.get('part') });
}).catch((e) => { $('info').textContent = 'The monster list could not be loaded (' + e.message + ').'; return false; });

// for the screenshot and picture scripts
window.monsterPage = {
  show,
  hoverAt(x, y) {
    const rect = renderer.domElement.getBoundingClientRect();
    renderer.domElement.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + x, clientY: rect.top + y, offsetX: x, offsetY: y, bubbles: true, pointerType: 'mouse' }));
  },
  partPoint(g) { // a stage pixel where part g is the visible surface (centre-most), or null
    const rect = renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(), pts = [];
    for (const m of meshes) {
      const hg = m.geometry.getAttribute('_hitgroup');
      if (!hg) continue;
      for (let i = 0; i < hg.count; i += 3) {
        if (hg.getX(i) !== g) continue;
        m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld).project(camera);
        if (Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95) pts.push([v.x, v.y]);
      }
    }
    if (!pts.length) return null;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    pts.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    for (const [x, y] of pts.slice(0, 400)) {
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      const hit = ray.intersectObjects(meshes, false)[0];
      const hg = hit && hit.object.geometry.getAttribute('_hitgroup');
      if (hg && hg.getX(hit.face.a) === g) return [(x + 1) / 2 * rect.width, (1 - y) / 2 * rect.height];
    }
    return null;
  },
  setAnimate,
  stepAnimation(t) { if (mixer) { setAnimate(true); frozen = true; mixer.setTime(t); root.updateMatrixWorld(true); } }, // a still frame
  bounds() { return new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3()).length(); }, // m, diagonal
  view(dir) { const d = new THREE.Vector3(...dir).normalize(); const r = camera.position.distanceTo(controls.target); camera.position.copy(controls.target).addScaledVector(d, r); controls.update(); },
};
