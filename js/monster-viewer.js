// The monster viewer, one ES module for both sites: the models site's monsters.html (js/monsters-site.js) and the
// main site's 3D window (frontier.hunsterverse.net js/models.js imports it from GitHub Pages, cross-origin).
//
//   import { mountMonsterViewer } from 'https://eclipseknight.github.io/hv-models/js/monster-viewer.js?v=1';
//   const v = mountMonsterViewer(container, { entries, key, ... });   // see mountMonsterViewer below
//
// It builds its own controls in a <div class="mmv"> appended to container: the stage (orbit, hover / tap a part:
// its hitzone card; a ground grid at the standing level), zoom - / +, Reset view, the Motion bar (every motion of the
// model, Play / Pause, Loop, Follow, speed, frame scrubber), the entry picker (Monster or Form), Quest, State, Look (the
// game's phases: Taikun Zamuza's shell stages, ...; only for an entry with looks), Colour by (heat map), Show hit capsules, Show ground, Show glow layers, HD, Download for Blender (.glb), the parts list.
// Styles: css/monster-viewer.css beside it (linked once by this module unless the page has link[data-mm-css]).
// Every file is fetched by an absolute URL made from this module's own URL (import.meta.url): the models site's
// manifest, monster/<key>.json and .glb, three.js beside it; the motions from their own Pages site (MOTIONS).
//
// Files (hvmhfz_re tools/models/build_monsters.py): monster/<key>.glb carries each vertex's hit part in COLOR_0
// red x 255 (not a real colour: read back, then vertex colours off); monster/<key>.json lists the parts (the game's
// hurtbox capsules grouped by hitzone row and break part), the hitzone rows per quest class and state, the break
// values and the capsules. Hover (mouse) or tap (touch) a part or a list row to light it up and read its values.
// Motions (hvmhfz_re tools/models/build_motions.py, part 392): motion/<key>.json lists an entry's motions and names
// the motion/<file>.bin with the game's keyframes (gzip); the .bin is fetched only when a motion is picked and each
// motion becomes a three.js clip (sampled at 30 fps, as the game) only then. A monster opens standing in its idle loop:
// the manifest entry's idle_motion (picked in hvmhfz_re tools/models/idle_picks.py; its picture is frame idle_frame of
// the same motion). Where the glb's own animation is that motion it plays without the .bin.
// HD (hvmhfz_re part 397): the same entries from the game's HD packs (2x the vertices, 512 px textures as WebP, the
// normal map and specular mask of every material) on their own Pages site (HD_BASE, manifest.json there lists the keys);
// an entry without an HD file shows its SD file. Same skeleton node numbers, so the same motion files and capsules.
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
export const BASE = new URL('../', import.meta.url).href; // the models site (this file is js/monster-viewer.js in it)
const MOTIONS = 'https://eclipseknight.github.io/hv-models-motions/motion/'; // the motion files live on their own Pages site (hv-models-motions, hvmhfz_re part 392): GitHub Pages sends CORS headers
/** The HD models' folder (hv-models-hd, a third Pages site: the models site is near Pages' 1 GB); opts.hdBase overrides it. */
export const HD_BASE = 'https://eclipseknight.github.io/hv-models-hd/monster/';
const HD_STORE = 'mm-hd'; // localStorage: '0' when the High Grade (HD) box was last unticked, '1' when ticked (default on)
const hdLists = new Map(); // HD base -> Promise of the Set of keys with an HD file (its ../manifest.json), shared by every viewer
function hdKeys(base) {
  if (!hdLists.has(base)) {
    hdLists.set(base, fetch(new URL('../manifest.json', base).href).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((m) => new Set(m.keys || [])).catch((e) => { hdLists.delete(base); throw e; }));
  }
  return hdLists.get(base);
}
function storedHd() { try { return localStorage.getItem(HD_STORE) !== '0'; } catch (e) { return true; } }
const FPS = 30, ROT = 2 * Math.PI / 16384, POS = 1 / 16, SCALE = 0.01; // the game's units (hvmhfz_re motion.py; rotation 2 pi / 16384 since part 393, the DLL's own)
const F_LOOP = 1, F_PARTIAL = 2, LINEAR = 16, FINE = 32;
const STILL = 'still'; // motion=still in an address: the model as stored (without motion= the idle loop plays)
const BANK_WAIT = 8000; // ms a model waits for its motion file before it shows in the still pose (the motion starts when it comes)
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const EXPORT_MOTIONS = 'all'; // Download for Blender: every motion of the model as an action
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// the styles, once per page (the module's ?v= on the file too, so one bump refreshes both)
if (typeof document !== 'undefined' && !document.querySelector('link[data-mm-css]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('../css/monster-viewer.css' + new URL(import.meta.url).search, import.meta.url).href;
  l.dataset.mmCss = '';
  document.head.appendChild(l);
}

const banks = new Map(); // motion file -> Promise of its motions (Map id -> motion), shared by every viewer on the page
// The bones of the viewer that builds a clip: clipFor() sets them just before makeClip() (the block below is kept as
// it was in js/monsters-site.js, so fixes to it apply here unchanged).
let bindWorld = new Map(), rest = [];

// ---- motions ------------------------------------------------------------------------------------------------
async function gunzip(buf) {
  const u = new Uint8Array(buf, 0, 2);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf; // already plain (a server that unpacked it)
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// motion.encode's file: a directory, then one block per motion, decoded only when that motion is picked.
// parseBank -> {get(id): {id, frames, flags, tracks: [{node, ch (bit index 0-8), lin, v, f, ti, to}]}} (values in the
// game's int units; scale tracks from float keys are stored in 1/256 and divided back here)
function parseBank(buf) {
  const d = new DataView(buf), u8 = new Uint8Array(buf);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'HVMT' || d.getUint16(4, true) !== 1) throw new Error('not a motion file');
  const nm = d.getUint16(6, true), start = d.getUint32(8, true), dir = new Map(), done = new Map();
  for (let i = 0, p = 16; i < nm; i++, p += 16) {
    dir.set(d.getUint16(p, true), [d.getUint16(p + 2, true), d.getUint16(p + 4, true), d.getUint16(p + 6, true), d.getUint32(p + 8, true)]);
  }
  function motion(id) {
    const [frames, flags, nt, off] = dir.get(id);
    let p = start + off;
    const nodes = u8.subarray(p, p + nt), codes = u8.subarray(p + nt, p + 2 * nt);
    p += 2 * nt;
    const varints = (n) => { // signed zigzag LEB128
      const a = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let x = 0, mul = 1, c;
        do { c = u8[p++]; x += (c & 0x7f) * mul; mul *= 128; } while (c >= 0x80);
        a[i] = x % 2 ? -(x + 1) / 2 : x / 2;
      }
      return a;
    };
    const counts = varints(nt), nk = counts.reduce((s, x) => s + x, 0);
    const vals = varints(nk), fr = varints(nk), tin = varints(nk), tdiff = varints(nk);
    const tracks = [];
    for (let t = 0, k = 0; t < nt; t++) {
      const n = counts[t], div = codes[t] & FINE ? 16 : 1;
      const v = new Float32Array(n), f = new Float32Array(n), ti = new Float32Array(n), to = new Float32Array(n);
      let pv = 0, pf = 0;
      for (let i = 0; i < n; i++, k++) {
        pv += vals[k]; pf += fr[k];
        v[i] = pv / div; f[i] = pf; ti[i] = tin[k] / div; to[i] = (tin[k] + tdiff[k]) / div;
      }
      tracks.push({ node: nodes[t], ch: codes[t] & 15, lin: !!(codes[t] & LINEAR), v, f, ti, to });
    }
    return { id, frames, flags, tracks };
  }
  return { get(id) { if (!dir.has(id)) return undefined; if (!done.has(id)) done.set(id, motion(id)); return done.get(id); } };
}

function bank(file) {
  if (!banks.has(file)) {
    banks.set(file, fetch(MOTIONS + file + '.bin').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
      .then(gunzip).then(parseBank).catch((e) => { banks.delete(file); throw e; }));
  }
  return banks.get(file);
}

// a track's value at frame x: cubic Hermite with tangents per frame (straight lines for linear tracks)
function keyAt(tr, x) {
  const { v, f } = tr, n = v.length;
  if (x <= f[0]) return v[0];
  for (let i = 0; i < n - 1; i++) {
    if (f[i] <= x && x <= f[i + 1]) {
      const h = f[i + 1] - f[i];
      if (h <= 0) return v[i + 1];
      const t = (x - f[i]) / h;
      if (tr.lin) return v[i] + (v[i + 1] - v[i]) * t;
      const m0 = tr.to[i] * h, m1 = tr.ti[i + 1] * h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * v[i] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * v[i + 1] + (t3 - t2) * m1;
    }
  }
  return v[n - 1];
}

const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
// one motion -> a three.js clip on this model's bones: translation = still-pose offset + the channel, rotation =
// Euler X, Y, Z (q = qz qy qx) replacing the still rotation, scale = value / 16; a loop ends on its first frame
function makeClip(m) {
  const count = Math.max(2, m.frames + 1), times = new Float32Array(count);
  for (let i = 0; i < count; i++) times[i] = i / FPS;
  const byNode = new Map();
  for (const tr of m.tracks) { if (!byNode.has(tr.node)) byNode.set(tr.node, []); byNode.get(tr.node)[tr.ch] = tr; }
  const tracks = [], q = new THREE.Quaternion(), qa = new THREE.Quaternion(), prev = new THREE.Quaternion();
  const loop = (m.flags & F_LOOP) && count > 2;
  for (const [node, ch] of byNode) {
    const bone = bindWorld.get(node), r = bone && rest.find((x) => x[0] === bone[0]);
    if (!r) continue;
    const at = (c, i) => (ch[c] ? keyAt(ch[c], i) : null);
    if (ch[6] || ch[7] || ch[8]) {
      const a = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = r[1].getComponent(k) + (at(6 + k, i) ?? 0) * POS * SCALE;
      if (loop) a.copyWithin((count - 1) * 3, 0, 3);
      tracks.push(new THREE.VectorKeyframeTrack(bone[0].uuid + '.position', times, a));
    }
    if (ch[3] || ch[4] || ch[5]) {
      const a = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        q.identity();
        for (let k = 0; k < 3; k++) { const e = (at(3 + k, i) ?? 0) * ROT; if (e) q.premultiply(qa.setFromAxisAngle(AX[k], e)); }
        if (i && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        prev.copy(q);
        q.toArray(a, i * 4);
      }
      if (loop) a.copyWithin((count - 1) * 4, 0, 4);
      tracks.push(new THREE.QuaternionKeyframeTrack(bone[0].uuid + '.quaternion', times, a));
    }
    if (ch[0] || ch[1] || ch[2]) {
      const a = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { const x = at(k, i); a[i * 3 + k] = x == null ? 1 : x / 16; }
      if (loop) a.copyWithin((count - 1) * 3, 0, 3);
      tracks.push(new THREE.VectorKeyframeTrack(bone[0].uuid + '.scale', times, a));
    }
  }
  return new THREE.AnimationClip('motion ' + m.id, times[count - 1], tracks);
}

function clipFor(m, bones, pose) { bindWorld = bones; rest = pose; return makeClip(m); }

// The idle loop from a motion: from frame `from` on (the manifest's idle_from: the fish first settle into their
// stance), and a motion that ends in another pose than it starts eased into its first over the last EASE frames, so
// it goes round without a jump. The clip's tracks hold one sample per frame.
const EASE = 15;
function idleClip(clip, from, loops) {
  const a = new THREE.Quaternion(), b = new THREE.Quaternion();
  const tracks = clip.tracks.map((tr) => {
    const size = tr.getValueSize(), times = tr.times.slice(0, tr.times.length - from), v = tr.values.slice(from * size);
    const n = times.length, ease = loops || from ? 0 : Math.min(EASE, n - 1); // from: the loop's ends are the same pose
    for (let i = n - ease; i < n; i++) {
      const t = THREE.MathUtils.smoothstep(i, n - 1 - ease, n - 1), at = i * size;
      if (size === 4) a.fromArray(v, at).slerp(b.fromArray(v, 0), t).toArray(v, at);
      else for (let k = 0; k < size; k++) v[at + k] += (v[k] - v[at + k]) * t;
    }
    return new tr.constructor(tr.name, times, v);
  });
  return new THREE.AnimationClip(clip.name, clip.duration - from / FPS, tracks);
}

function heatColour(v, col) { // 0 blue (resists) -> orange -> red (weak)
  const t = Math.max(0, Math.min(1, v / TOP[col]));
  return new THREE.Color().setHSL((1 - t) * 0.62, 0.85, 0.5);
}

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

// A layer the game draws with another blend than plain alpha (glow over the body; White Fatalis' neck marks):
// the glb's material extras.blend = [source, destination, op], Direct3D's names (hvmhfz_re fmod.read_blend, part 395)
const FACTOR = { ZERO: THREE.ZeroFactor, ONE: THREE.OneFactor, SRCALPHA: THREE.SrcAlphaFactor, INVSRCALPHA: THREE.OneMinusSrcAlphaFactor,
  DESTALPHA: THREE.DstAlphaFactor, INVDESTALPHA: THREE.OneMinusDstAlphaFactor, SRCCOLOR: THREE.SrcColorFactor,
  INVSRCCOLOR: THREE.OneMinusSrcColorFactor, DESTCOLOR: THREE.DstColorFactor, INVDESTCOLOR: THREE.OneMinusDstColorFactor };
const EQUATION = { ADD: THREE.AddEquation, SUBTRACT: THREE.SubtractEquation, REVSUBTRACT: THREE.ReverseSubtractEquation };
function gameBlend(mat) {
  const b = mat.userData && mat.userData.blend;
  if (!Array.isArray(b) || !(b[0] in FACTOR) || !(b[1] in FACTOR)) return false;
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = FACTOR[b[0]]; mat.blendDst = FACTOR[b[1]]; mat.blendEquation = EQUATION[b[2]] ?? THREE.AddEquation;
  mat.blendEquationAlpha = THREE.MaxEquation; // coverage: never less than what is under it (a picture's clear background)
  mat.transparent = true; mat.depthWrite = false; mat.alphaTest = 0;
  return true;
}

// a model's meshes with their materials and textures (an HD model holds three 512 px maps per material)
function disposeModel(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    for (const m of [].concat(o.material)) {
      for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
      m.dispose();
    }
  });
}

const secs = (frames) => (frames / FPS).toFixed(frames < 300 ? 1 : 0) + ' s';
function motionLabel(row, idle) { // row: [id, frames, flags, bones driven]
  const [id, frames, flags, nodes] = row, bits = [secs(frames)];
  if (flags & F_LOOP) bits.push('loop');
  if (flags & F_PARTIAL) bits.push('partial, ' + nodes + ' bones');
  if (id === idle) bits.push('idle');
  return 'Motion ' + id + ' (' + bits.join(', ') + ')';
}

const unnamed = (n) => /^(part|hitzone) \d+$/.test(n);
// a part's label: the break part's community name, else its hitzone row's, else "part N"
const label = (g) => (unnamed(g.break_name) && !unnamed(g.hitzone_name) ? g.hitzone_name : g.break_name);
/** A manifest entry's name: "Zenith Rathalos". */
export const title = (e) => (e.form ? e.form + ' ' : '') + e.name;

/** The manifest (manifest/monsters.json) of the models site: Promise of its JSON. */
export function loadManifest() {
  return fetch(BASE + 'manifest/monsters.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}

// the viewer's markup; every id gets the page's prefix (none on the models site, where scripts use #motion, #parts …)
function markup(P, o) {
  return `<div class="mm-layout">
  <div class="mm-main">
    <div class="mm-stage-box">
      <div id="${P}stage" class="mv-stage"></div>
      <div id="${P}tip" class="mm-tip" hidden></div>
      <span class="mm-stage-buttons">
        <button type="button" class="ghost-btn small dark mm-zoom" id="${P}zoom-out" aria-label="Zoom out" title="Zoom out">&minus;</button>
        <button type="button" class="ghost-btn small dark mm-zoom" id="${P}zoom-in" aria-label="Zoom in" title="Zoom in">+</button>
        <button type="button" class="ghost-btn small dark mm-reset" id="${P}reset">Reset view</button>
        <button type="button" class="ghost-btn small dark mm-zoom mm-full-btn" id="${P}full" aria-pressed="false" aria-label="Full screen" title="Full screen"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path class="mm-full-on" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path class="mm-full-off" d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg></button>
      </span>
    </div>
    <div class="mm-motion" role="group" aria-label="Motion">
      <label class="mv-field mm-motion-pick"><span class="search-label">Motion</span>
        <select id="${P}motion"><option value="">Still pose</option></select></label>
      <div class="mm-motion-row">
        <button type="button" class="ghost-btn small mm-play" id="${P}play" aria-pressed="false" disabled>Play</button>
        <label class="mm-check mm-loop"><input type="checkbox" id="${P}loop" checked> Loop</label>
        <label class="mm-check mm-loop" title="The camera moves with the monster when a motion carries it away"><input type="checkbox" id="${P}follow" checked> Follow</label>
        <label class="mm-speed"><span class="search-label">Speed</span>
          <select id="${P}speed"><option value="0.25">0.25x</option><option value="0.5">0.5x</option><option value="0.75">0.75x</option><option value="1" selected>1x</option><option value="1.5">1.5x</option><option value="2">2x</option></select></label>
        <input type="range" id="${P}scrub" class="mm-scrub" min="0" max="0" step="1" value="0" aria-label="Frame" disabled>
        <span class="mm-frame" id="${P}frame" aria-live="off">–</span>
      </div>
      <p class="mm-hint" id="${P}motion-note"></p>
    </div>
  </div>
  <div class="mm-side">
    <h3 class="mm-name" id="${P}m-name">Loading…</h3>
    <p class="mm-sub" id="${P}m-sub"></p>
    <div class="mm-controls">
      <label class="mv-field mm-pick"><span class="search-label">${esc(o.pickLabel)}</span><select id="${P}mon" aria-label="${esc(o.pickLabel)}"></select></label>
      <label class="mv-field"><span class="search-label">Quest</span><select id="${P}cls"></select></label>
      <label class="mv-field"><span class="search-label">State</span><select id="${P}state"></select></label>
      <label class="mv-field mm-wide" id="${P}look-row" title="What the game draws in each phase of the fight (the parts of the model it shows or hides)" hidden><span class="search-label">Look</span><select id="${P}look"></select></label>
      <label class="mv-field"><span class="search-label">Colour by</span><select id="${P}heat"><option value="">Nothing</option></select></label>
      <label class="mm-check"><input type="checkbox" id="${P}boxes"> Show hit capsules</label>
      <label class="mm-check" title="The level the monster stands on: moves that dig in go below it"><input type="checkbox" id="${P}ground" checked> Show ground</label>
      <label class="mm-check" id="${P}layers-row" title="Layers the game draws over the body with their own blending (glow, charge, cloak); some show only in some states in the game" hidden><input type="checkbox" id="${P}layers" checked> Show glow layers</label>
      <label class="mm-check" title="The game's High Grade (HD) model: sharper textures and surface detail (normal and specular maps). Untick it for the lighter standard model on a slow connection"><input type="checkbox" id="${P}hd"> High Grade <small class="mm-hd-note" id="${P}hd-note"></small></label>
      <div class="mm-export"><button type="button" class="ghost-btn small" id="${P}export" title="The model as shown (High Grade or not, the Look) with its motions as a .glb file: in Blender, File > Import > glTF 2.0" disabled>Download for Blender (.glb)</button>
        <small class="mm-export-note" id="${P}export-note" role="status"></small></div>
    </div>
    <div id="${P}card" class="mm-card" aria-live="polite"></div>
    <ul id="${P}parts" class="mm-parts" aria-label="Parts"></ul>
    <p class="mm-note" id="${P}m-note"></p>
  </div>
</div>
<p id="${P}info" class="note-text mv-info" role="status">Loading…</p>`;
}
const IDS = ['stage', 'tip', 'reset', 'full', 'zoom-in', 'zoom-out', 'ground', 'layers', 'layers-row', 'hd', 'hd-note', 'export', 'export-note', 'motion', 'play', 'loop', 'follow', 'speed', 'scrub', 'frame', 'motion-note', 'm-name', 'm-sub',
  'mon', 'cls', 'state', 'look', 'look-row', 'heat', 'boxes', 'card', 'parts', 'm-note', 'info'];

/**
 * Builds the viewer in container (appended: a <div class="mmv">) and returns its API.
 * opts:
 *   entries      manifest entries (manifest/monsters.json monsters[]) the picker offers; or later: setEntries(list)
 *   key          an entry to show at once (then quest, state, part, motion, look: its quest class, state, pinned
 *                part, motion 'idle' | '' or 'still' (the still pose) | id, look number; no motion = the idle loop, or
 *                its picture's frame standing still for a visitor who asked for reduced motion); without it, call
 *                show(key, keep) yourself
 *   heat, boxes  Colour by column ('cut' … 'stun', '' = nothing) and Show hit capsules at the start
 *   ground       Show ground at the start (default true)
 *   layers       Show glow layers at the start (default true; the box shows only for a model that has them)
 *   hd           High Grade (HD) at the start (true / false; default: as the box was last left on this site, else on)
 *   hdBase       where the HD models are (default HD_BASE; a local server for tests), the folder of <key>.glb / .json
 *                with manifest.json one level up
 *   pickLabel    the picker's label ('Monster'); optionLabel(entry) its rows (default the entry's name)
 *   compact      true: for a window (no name heading, no link to the main site's page, a smaller stage)
 *   idPrefix     put before every id of the viewer's elements (default '')
 *   status       the element whose data-ready ('', 'ok', 'none'), data-motion ('', 'loading', 'ok', 'error') and data-hd
 *                ('hd' or 'sd': the files on show) tell scripts the state (default the viewer's own root)
 *   dir          the camera's direction at the start, [x, y, z] or 'x,y,z'
 *   onChange(params)  called when what is on show changes: params = URLSearchParams m, class, state, heat, boxes,
 *                ground, layers (0 when off), hd (0 when off), part, motion ('still' or an id; none = idle), look (when not the first) as the models
 *                site's address takes them
 *                (monsters.html?<params>)
 * API: show(key, keep) -> Promise<bool>, setMotion(value) -> Promise<bool>, setAnimate(on), params(), entry(),
 *   motions(), current(), stepAnimation(t), hoverAt(x, y), partPoint(g), bones(), bounds(), view(dir), resetView(), zoom(f),
 *   setEntries(list), info(text), setHd(on) -> Promise<bool>, hd() -> {on, shown: 'hd' | 'sd'}, setLook(n), look() ->
 *   {n, names: [the entry's looks]} (the game's looks by phase: the JSON's looks, hvmhfz_re part 398), exportGlb(o) ->
 *   Promise<{blob, name, motions}> (what is on show as a .glb for Blender, see exportGlb below; the Download button
 *   calls it), dispose(); root,
 *   renderer, scene, camera, ready (Promise of the first show).
 */
export function mountMonsterViewer(container, opts = {}) {
  const P = opts.idPrefix || '';
  const root = container.appendChild(document.createElement('div'));
  root.className = 'mmv' + (opts.compact ? ' mm-compact' : '');
  root.innerHTML = markup(P, { pickLabel: opts.pickLabel || 'Monster' });
  const E = {};
  for (const id of IDS) E[id] = root.querySelector('#' + CSS.escape(P + id));
  const $ = (id) => E[id];
  const status = opts.status || root;
  const optionLabel = opts.optionLabel || title;
  const onChange = opts.onChange || (() => {});
  const hdBase = opts.hdBase || HD_BASE;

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

  // the ground: the level the monster stands on (model y 0: the motions' root height is measured from it, the
  // still pose stands there), a grid fading out from the middle, see-through so parts below it (a burrowing move)
  // still show; not in the hover list, so it never takes the pointer
  const ground = new THREE.Group();
  ground.name = 'ground';
  scene.add(ground);
  let cell = 1;
  function makeGround(r) {
    for (const o of [...ground.children]) { ground.remove(o); o.geometry.dispose(); o.material.dispose(); }
    const R = Math.max(2, r * 1.8), steps = [0.25, 0.5, 1, 2, 5, 10, 20];
    cell = steps.find((c) => R / c <= 8) || 20;
    const n = Math.ceil(R / cell), half = n * cell, fade = (x, z) => Math.max(0, 1 - Math.hypot(x, z) / half);
    const pos = [], col = [];
    const seg = (x1, z1, x2, z2) => { // a line in short pieces, each end as clear as its distance from the middle
      const k = 2 * n;
      for (let i = 0; i < k; i++) {
        for (const t of [i / k, (i + 1) / k]) {
          const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
          pos.push(x, 0, z); col.push(0.85, 0.74, 0.52, 0.55 * fade(x, z));
        }
      }
    };
    for (let i = -n; i <= n; i++) { seg(i * cell, -half, i * cell, half); seg(-half, i * cell, half, i * cell); }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    ground.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })));
    const disc = new THREE.CircleGeometry(half, 64).rotateX(-Math.PI / 2), dp = disc.attributes.position;
    const dc = new Float32Array(dp.count * 4);
    for (let i = 0; i < dp.count; i++) dc.set([0.55, 0.47, 0.34, 0.22 * fade(dp.getX(i), dp.getZ(i))], i * 4);
    disc.setAttribute('color', new THREE.BufferAttribute(dc, 4));
    ground.add(new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
    for (const o of ground.children) { o.renderOrder = 1; o.frustumCulled = false; }
  }

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stage);

  // ---- state -------------------------------------------------------------------------------------------------
  let list = [], entry = null, info = null, root3 = null, meshes = [], boxes = [], mixer = null, home = null;
  let hover = -1, pinned = -1, showing = 0, mouse = null, frameNo = 0, scrubbing = false, gone = false;
  let idleId = null, glbIdle = null, motionList = null, act = null, cur = null, motionTok = 0, pose = [], followAt = null, shownHd = false;
  // cur: the motion playing ({value: 'idle' or the id as a string, frames}) or null for the still pose
  let still = false; // the visitor (or the address) chose the still pose; false with no cur = the motion could not load
  const bones = new Map(); // node id -> [bone, its model-space matrix in the still pose]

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
      if (m.userData.layer) continue;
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
    const cardEl = $('card');
    if (!cardEl.dataset.minH && info.groups.length && cardEl.offsetParent) { // size the box for a full card up front
      cardEl.innerHTML = card(info.groups[0]); cardEl.dataset.minH = cardEl.offsetHeight;
      cardEl.style.minHeight = cardEl.dataset.minH + 'px';
    }
    cardEl.innerHTML = a >= 0 ? card(info.groups[a]) :
      '<p class="mm-hint">' + (info.groups.length ? 'Point at a part of the monster (or tap it, or a row below).' :
        'This model has no hit parts to show.') + '</p>';
    // the card's box only grows (to the tallest card shown), so hovering parts never resizes the panel or a modal
    const ch = cardEl.offsetHeight;
    if (ch > (+cardEl.dataset.minH || 0)) { cardEl.dataset.minH = ch; cardEl.style.minHeight = ch + 'px'; }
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
      b.onclick = () => { pinned = pinned === i ? -1 : i; changed(); paint(); };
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
      const bone = bones.get(b.node);
      if (bone) { mesh.applyMatrix4(bone[1].clone().invert()); bone[0].add(mesh); } else root3.add(mesh);
      boxes.push(mesh);
    }
    paint();
  }

  function groundUnder() { // the grid moves with the monster a whole cell at a time, so its lines stay put
    const r = bones.get(2);
    if (!r || !root3) { ground.position.set(0, 0, 0); return; }
    const p = r[0].getWorldPosition(new THREE.Vector3());
    ground.position.set(Math.round(p.x / cell) * cell, 0, Math.round(p.z / cell) * cell);
  }

  function centre() { root3.updateMatrixWorld(true); return new THREE.Box3().setFromObject(root3, true).getCenter(new THREE.Vector3()); }

  // ---- motions (the decoding is the block above) ---------------------------------------------------------------
  // the id of a model's idle loop (null: none): the manifest's pick, else the one motion.py's rule found
  function idleOf(e, doc, ml) {
    return e.idle_motion != null ? e.idle_motion : ml && ml.idle != null ? ml.idle : doc.idle ? doc.idle.motion : null;
  }
  const bakedIdle = (id, e, doc, gltf) => id != null && !e.idle_from && !!doc.idle && doc.idle.motion === id && !!(gltf.animations && gltf.animations[0]);
  const hasMotion = (ml, id) => !!ml && ml.motions.some((r) => r[0] === id);

  function motionsUi() {
    const sel = $('motion'), idle = idleId;
    const rowOf = (id) => motionList && motionList.motions.find((r) => r[0] === id);
    let h = '<option value="">Still pose</option>';
    if (canIdle()) {
      const r = rowOf(idle), frames = r ? r[1] - (entry.idle_from || 0) : info.idle.frames;
      h += `<option value="idle">Idle loop: motion ${idle} (${secs(frames)})</option>`;
    }
    if (motionList) h += '<optgroup label="All motions (' + motionList.motions.length + ')">' +
      motionList.motions.map((r) => `<option value="${r[0]}">${motionLabel(r, idle)}</option>`).join('') + '</optgroup>';
    sel.innerHTML = h;
    sel.value = cur ? cur.value : '';
    const n = motionList ? motionList.motions.length : 0;
    $('motion-note').textContent = motionList ? n + ' motions from the game\'s files, numbered as in the game (their names are ' +
      'not known). A loop ends where it starts; a partial motion moves only some bones (the rest keep the still pose).' +
      ((motionList.not_shown.static || []).length ? ' Not shown: ' + motionList.not_shown.static.length + ' stored poses not decoded.' : '')
      : (glbIdle ? 'Only the idle loop: the list of motions could not be loaded.' : 'No motions for this model.');
  }

  function canIdle() { return !!glbIdle || hasMotion(motionList, idleId); }

  function motionUiState() {
    const on = !!act;
    $('play').disabled = !(glbIdle || motionList);
    const playing = on && !act.paused;
    $('play').textContent = playing ? 'Pause' : 'Play';
    $('play').setAttribute('aria-pressed', String(playing));
    $('scrub').disabled = !on;
    $('scrub').max = on ? String(cur.frames) : '0';
    if (!on) { $('scrub').value = '0'; $('frame').textContent = '–'; }
  }

  // Follow: the camera moves with the root bone (node 2: the motions carry the body on it) while a motion plays
  function moveView(d) {
    camera.position.add(d); controls.target.add(d); controls.update();
    if (home) { home.pos.add(d); home.target.add(d); }
  }
  function follow() {
    const r = bones.get(2);
    if (!act || !r) { followAt = null; return; }
    root3.updateMatrixWorld(true);
    const p = r[0].getWorldPosition(new THREE.Vector3());
    if (followAt && $('follow').checked) moveView(p.clone().sub(followAt));
    followAt = p;
  }

  function frameUi() { // the scrubber and the frame number follow the playing motion
    if (!act || scrubbing) return;
    const f = Math.min(cur.frames, Math.round(act.time * FPS));
    if (+$('scrub').value !== f) $('scrub').value = String(f);
    const txt = 'frame ' + f + ' / ' + cur.frames;
    if ($('frame').textContent !== txt) $('frame').textContent = txt;
  }

  function resetPose() { for (const [b, p, q, s] of pose) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s); } }

  // play a clip from its start; the camera follows the jump (the motions stand the monster up from the stored pose)
  function startClip(clip, c) {
    const before = centre();
    mixer.stopAllAction();
    resetPose();
    cur = c;
    act = mixer.clipAction(clip);
    act.setLoop($('loop').checked ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    act.clampWhenFinished = true;
    act.reset().play();
    mixer.update(0);
    moveView(centre().sub(before));
    followAt = null; follow();
    $('motion').value = c.value;
    motionUiState();
  }

  function stopMotion() {
    ++motionTok;
    if (!act) return;
    const before = centre();
    mixer.stopAllAction();
    resetPose();
    act = null; cur = null; followAt = null;
    moveView(centre().sub(before));
    $('motion').value = '';
    motionUiState();
  }

  // value: '' or 'still' (still pose), 'idle' or a motion id. Resolves true when it plays. quiet: the opening idle loop,
  // which nobody asked for by name: when its file does not load the still pose stays, without a word.
  async function setMotion(value, quiet) {
    value = value == null || value === STILL ? '' : String(value);
    still = !value;
    if (!value) { stopMotion(); changed(); return true; }
    const tok = ++motionTok, key = entry.key;
    let clip, c;
    if (value === 'idle' && glbIdle) { clip = glbIdle; c = { value, frames: info.idle.frames }; }
    else {
      if (!motionList) return false;
      const id = value === 'idle' ? idleId : +value;
      const row = motionList.motions.find((r) => r[0] === id);
      if (!row) return false;
      status.dataset.motion = 'loading';
      $('frame').textContent = 'loading…';
      let m;
      try { m = (await bank(motionList.file)).get(id); } catch (e) {
        if (tok === motionTok && quiet) { $('frame').textContent = '–'; status.dataset.motion = ''; }
        else if (tok === motionTok) { $('frame').textContent = 'could not load'; $('motion-note').textContent = 'The motion file could not be loaded (' + e.message + ').'; status.dataset.motion = 'error'; }
        return false;
      }
      if (tok !== motionTok || !entry || entry.key !== key || !m || gone) return false;
      clip = clipFor(m, bones, pose); c = { value, frames: m.frames };
      if (value === 'idle') { const from = entry.idle_from || 0; clip = idleClip(clip, from, m.flags & F_LOOP); c.frames -= from; }
    }
    startClip(clip, c);
    status.dataset.motion = 'ok';
    changed();
    return true;
  }

  function playPause() {
    if (!act) { setMotion(canIdle() ? 'idle' : (motionList && motionList.motions[0] ? motionList.motions[0][0] : '')); return; }
    if (act.paused && act.loop === THREE.LoopOnce && act.time >= act.getClip().duration - 1e-6) act.reset().play();
    else act.paused = !act.paused;
    motionUiState();
  }

  // old name, kept for scripts: on = the idle loop, off = the still pose
  function setAnimate(on) { return on ? setMotion('idle') : setMotion(''); }

  function fit(posed) { // posed: around the pose on show (each vertex as the bones move it), not the still one
    root3.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root3, !!posed);
    const mid = box.getCenter(new THREE.Vector3());
    const r = box.getBoundingSphere(new THREE.Sphere()).radius;
    const half = Math.min(THREE.MathUtils.degToRad(camera.fov / 2),
      Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect));
    const d0 = Array.isArray(opts.dir) ? opts.dir : (opts.dir || '0.9,0.45,1.0').split(',').map(Number);
    const dir = new THREE.Vector3(...d0).normalize();
    camera.position.copy(mid).addScaledVector(dir, r / Math.sin(half) * 0.8);
    camera.near = r / 50; camera.far = r * 20; camera.updateProjectionMatrix();
    controls.minDistance = r * 0.1; controls.maxDistance = r * 8;
    controls.target.copy(mid); controls.update();
    makeGround(r);
    home = { pos: camera.position.clone(), target: mid.clone() };
  }

  // what is on show, as the models site's address takes it
  function params() {
    const q = new URLSearchParams(entry ? { m: entry.key } : {});
    if (!info) return q;
    if ($('cls').value && $('cls').value !== info.class) q.set('class', $('cls').value);
    if (+$('state').value) q.set('state', $('state').value);
    if ($('heat').value) q.set('heat', $('heat').value);
    if ($('boxes').checked) q.set('boxes', '1');
    if (!$('ground').checked) q.set('ground', '0');
    if (!$('layers').checked && !$('layers-row').hidden) q.set('layers', '0');
    if (!$('hd').checked) q.set('hd', '0'); // High Grade is the default
    if (pinned >= 0) q.set('part', pinned);
    if (still) q.set('motion', STILL); else if (cur && cur.value !== 'idle') q.set('motion', cur.value); // the idle loop is the default
    if (+$('look').value) q.set('look', $('look').value);
    return q;
  }
  function changed() { if (entry && !gone) onChange(params()); }

  function states(want) {
    const c = cls(), n = c ? c.rows.length : 1;
    $('state').innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i}">${i === 0 ? 'Normal' : 'State ' + i}</option>`).join('');
    $('state').value = String(Math.min(+(want || 0), n - 1));
    $('state').disabled = n < 2;
  }

  function setEntries(l) {
    list = l.slice();
    $('mon').innerHTML = list.map((e) => `<option value="${esc(e.key)}">${esc(optionLabel(e))}</option>`).join('');
    $('mon').closest('label').hidden = list.length < 2 && !!opts.compact;
  }

  async function show(key, keep) {
    const token = ++showing;
    const e = list.find((x) => x.key === key) || list[0];
    $('mon').value = e.key;
    $('info').textContent = 'Loading ' + title(e) + '…';
    status.dataset.ready = '';
    let doc, gltf, list_, hd = false, hdNote = '';
    const files = (base) => Promise.all([
      fetch(base + e.key + '.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(base + e.key + '.glb')]);
    const motionsP = fetch(MOTIONS + e.key + '.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if ($('hd').checked) { // the HD files where there are any, else (or when they fail) the SD ones
      try {
        if ((await hdKeys(hdBase)).has(e.key)) { [doc, gltf] = await files(hdBase); hd = true; } else hdNote = 'no High Grade file for this one: standard shown';
      } catch (err) { hdNote = 'High Grade files not loaded (' + err.message + '): standard shown'; }
      if (token !== showing || gone) return false;
    }
    try {
      if (!hd) [doc, gltf] = await files(BASE + 'monster/');
      list_ = await motionsP;
    } catch (err) {
      if (token === showing && !gone) { $('info').textContent = title(e) + ': the model could not be loaded (' + err.message + ').'; status.dataset.ready = 'none'; }
      return false;
    }
    if (token !== showing || gone) return false;
    // what it opens with: the motion asked for, else the idle loop; its keyframes are here before the model shows, so it
    // never flashes up in the still pose first
    const idle = idleOf(e, doc, list_), baked = bakedIdle(idle, e, doc, gltf), asked = keep && keep.motion != null ? String(keep.motion) : null;
    let opens = asked === STILL ? '' : asked != null ? asked : 'idle';
    if (opens && opens !== 'idle' && !hasMotion(list_, +opens)) opens = 'idle'; // no such motion on this model
    let late = false;
    if (opens && !(opens === 'idle' && baked) && list_ && list_.file) {
      await Promise.race([bank(list_.file).catch(() => null), new Promise((r) => setTimeout(r, BANK_WAIT)).then(() => { late = true; })]);
      if (token !== showing || gone) return false;
    }
    if (root3) { scene.remove(root3); disposeModel(root3); }
    if (mixer) mixer.stopAllAction();
    ++motionTok;
    entry = e; info = doc; root3 = gltf.scene; meshes = []; boxes = []; hover = -1; pinned = -1; act = null; cur = null;
    shownHd = hd; status.dataset.hd = hd ? 'hd' : 'sd'; $('hd-note').textContent = hdNote ? '(' + hdNote + ')' : '';
    motionList = list_ && list_.file ? list_ : null;
    root3.traverse((o) => {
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
      o.userData.layer = gameBlend(o.material); // a glow layer: drawn as the game blends it, never tinted
      const slot = /\/m(\d+)s(\d+)$/.exec(o.material.name || ''); // a slot the game shows or hides by phase (looks)
      o.userData.slot = slot ? slot[1] + '.' + slot[2] : null;
      if (!o.userData.layer) addTint(o.material);
      o.geometry.setAttribute('hlc', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count * 4), 4));
      o.frustumCulled = false;
      meshes.push(o);
    });
    scene.add(root3);
    $('layers-row').hidden = !meshes.some((m) => m.userData.layer);
    const looks = info.looks || [];
    $('look').innerHTML = looks.map((l, i) => `<option value="${i}">${esc(l.name)}</option>`).join('');
    $('look').value = String(Math.max(0, Math.min(+((keep && keep.look) || 0) || 0, looks.length - 1)));
    $('look-row').hidden = looks.length < 2;
    showMeshes();
    root3.updateMatrixWorld(true);
    bones.clear();
    root3.traverse((o) => { const m = /bone(\d+)$/.exec(o.name); if (o.isBone && m) bones.set(+m[1], [o, o.matrixWorld.clone()]); });
    pose = [...bones.values()].map(([b]) => [b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
    idleId = idle; still = false;
    glbIdle = baked ? gltf.animations[0] : null;
    mixer = new THREE.AnimationMixer(root3);
    mixer.timeScale = +$('speed').value;
    mixer.addEventListener('finished', () => motionUiState());
    resize(); // a window that has just opened
    fit();
    const view = keep && keep.view; // the same view after switching HD on or off
    const ks = Object.keys(info.by_class).sort((a, b) => a - b);
    $('cls').innerHTML = ks.map((k) => `<option value="${k}">${CLASSES[k] || esc(info.by_class[k].name)}</option>`).join('') ||
      '<option value="">No values</option>';
    $('cls').disabled = ks.length < 2;
    const wantCls = keep && keep.cls != null && ks.includes(String(keep.cls)) ? String(keep.cls) : info.class;
    if (wantCls != null) $('cls').value = wantCls;
    states(keep && keep.state);
    if (keep && keep.part != null && info.groups[keep.part]) pinned = +keep.part;
    partsList();
    $('m-name').textContent = title(e);
    $('m-sub').innerHTML = esc('Monster ' + e.id + (e.official ? ' · official name: ' + e.official : '') + ' · ' + e.file) +
      (e.page && !opts.compact ? ` · <a href="${MAIN}monster.html?m=${encodeURIComponent(e.page)}">drops and data</a>` : '');
    $('m-note').textContent = (info.groups.length ? 'Parts: the game\'s hit capsules (' + (info.list || '') + '), grouped by hitzone row and break part; part names are community labels where known. ' : '') +
      (e.note ? e.note + ' ' : '') + (hd ? 'High Grade: the game\'s HD model, with its normal and specular maps. ' : '') + 'Still pose: the model as stored. Motions: the game\'s own keyframes; the capsules ' +
      'follow their bones while one plays' + (canIdle() ? '; the idle loop is the ' +
        'standing loop picked from them by eye (the game\'s own idle id was not traced).' : '.');
    $('info').textContent = 'Drag to turn it, the mouse wheel or a pinch to zoom; click it, then W A S D or the arrow keys move, Q / E turn, R / F up and down, Shift faster. ' + (info.groups.length ?
      info.groups.filter((g) => g.vertices).length + ' hit parts.' : 'No hit parts for this model.');
    motionsUi();
    motionUiState();
    status.dataset.motion = '';
    drawBoxes();
    paint();
    changed();
    const begin = async () => {
      if (!opens) return setMotion('');
      if (!await setMotion(opens, asked !== opens) || opens !== 'idle' || token !== showing || gone) return false;
      if (asked == null && calm()) { // reduced motion: the pose of its picture, standing still until Play
        act.paused = true; act.time = Math.min(((e.idle_frame || 0) - (e.idle_from || 0)) / FPS, act.getClip().duration); mixer.update(0);
        followAt = null; motionUiState(); frameUi();
      }
      if (!view) fit(true); // the camera frames the monster as it stands
      return true;
    };
    if (late) begin(); // a slow line: the still pose now, the motion when its file is here
    else await begin(); // ready once it plays
    if (token !== showing || gone) return false;
    if (act && keep && keep.time != null) { // the same frame, playing or paused, after switching HD
      act.time = Math.min(keep.time, act.getClip().duration); act.paused = !!keep.paused; mixer.update(0);
      followAt = null; follow(); motionUiState(); frameUi();
    }
    if (view) { camera.position.copy(view.pos); controls.target.copy(view.target); controls.update(); }
    status.dataset.ready = 'ok';
    $('export').disabled = false;
    return true;
  }

  // what plays now, for show(): the still pose only when it was chosen, the motion at its frame, playing or paused
  function playing() {
    return { motion: cur ? cur.value : still ? STILL : null, time: act ? act.time : null, paused: act ? act.paused : false };
  }

  // the picker: another form of the same monster keeps what plays; another monster keeps the idle loop or the still
  // pose (its other motions are other monsters' numbers)
  function pickEntry(key) {
    const to = list.find((x) => x.key === key), now = playing();
    const same = !!to && !!entry && to.id === entry.id;
    return show(key, same ? now : { motion: now.motion === STILL ? STILL : null });
  }

  // HD on or off: the entry again from the other files, keeping what is on show (quest, state, pinned part, the
  // motion at its frame, the camera); Colour by, capsules, ground and glow layers are the boxes' own state
  async function setHd(on) {
    on = !!on;
    if ($('hd').checked !== on) $('hd').checked = on;
    try { localStorage.setItem(HD_STORE, on ? '1' : '0'); } catch (e) { /* storage off: not remembered */ }
    if (!entry) { changed(); return true; }
    if (!on) $('hd-note').textContent = '';
    if (on === shownHd) { changed(); return true; } // off, or an entry with no HD file switched off: nothing to load
    const keep = { cls: $('cls').value, state: $('state').value, look: $('look').value, part: pinned >= 0 ? pinned : null,
      ...playing(),
      view: { pos: camera.position.clone(), target: controls.target.clone() } };
    return show(entry.key, keep);
  }

  // raycasts test a skinned mesh's bounding sphere and box: while a motion plays, the sphere is refitted to the pose
  // and the box dropped (three.js keeps the still pose's box from the first fit, which would cut rays off)
  function posedBounds() {
    if (act) for (const o of meshes) if (o.isSkinnedMesh) { o.computeBoundingSphere(); o.boundingBox = null; }
  }

  // ---- pointer: hover with a mouse, tap on touch -------------------------------------------------------------
  function pick(x, y) {
    const rect = renderer.domElement.getBoundingClientRect();
    ptr.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(meshes.filter((m) => m.visible), false)[0]; // SkinnedMesh raycasts against the current pose
    if (!hit) return -1;
    const hg = hit.object.geometry.getAttribute('_hitgroup');
    return hg ? hg.getX(hit.face.a) : -1;
  }
  const tip = $('tip');
  function hoverAt(m) {
    posedBounds(); // the moving pose
    const g = pick(m.x, m.y);
    if (g >= 0) {
      tip.hidden = false;
      tip.style.left = Math.min(m.ox + 14, stage.clientWidth - 230) + 'px';
      tip.style.top = Math.min(m.oy + 14, stage.clientHeight - 290) + 'px';
      tip.innerHTML = card(info.groups[g]);
    } else tip.hidden = true;
    if (g !== hover) { hover = g; paint(); }
  }
  const dom = renderer.domElement;
  dom.addEventListener('pointermove', (ev) => {
    if (!info || ev.buttons || ev.pointerType === 'touch') return;
    mouse = { x: ev.clientX, y: ev.clientY, ox: ev.offsetX, oy: ev.offsetY };
    hoverAt(mouse);
  });
  dom.addEventListener('pointerleave', () => { mouse = null; tip.hidden = true; if (hover !== -1) { hover = -1; paint(); } });
  let down = null;
  dom.addEventListener('pointerdown', (ev) => { down = [ev.clientX, ev.clientY]; });
  dom.addEventListener('pointerup', (ev) => {
    if (!info || !down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 6) return;
    posedBounds();
    const g = pick(ev.clientX, ev.clientY);
    pinned = g === pinned ? -1 : g;
    if (ev.pointerType === 'touch') tip.hidden = true;
    changed(); paint();
  });

  // ---- controls ----------------------------------------------------------------------------------------------
  function resetView() { if (home) { camera.position.copy(home.pos); controls.target.copy(home.target); controls.update(); } }
  // the - / + buttons: the camera farther from or nearer to what it looks at, within the wheel's limits
  function zoom(f) {
    const off = camera.position.clone().sub(controls.target), d = off.length();
    const to = THREE.MathUtils.clamp(d * f, controls.minDistance, controls.maxDistance);
    if (d > 0) { camera.position.copy(controls.target).addScaledVector(off, to / d); controls.update(); }
  }
  // keys, while the 3D view has focus (click it, or Tab to it): W A S D or the arrows move the camera and the point it
  // looks at across the ground, Q / E turn around that point, R / F (or Page Up / Down) move up and down, + / - zoom,
  // 0 or Home resets the view; Shift goes 3x faster. The speed follows the camera's distance, so small and huge
  // monsters feel alike. Held keys move every frame (keyMove, from the render loop); nothing reacts while focus is
  // anywhere else on the page.
  const held = new Set();
  const HELD_KEYS = new Set(['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', 'KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight',
    'KeyQ', 'KeyE', 'KeyR', 'PageUp', 'KeyF', 'PageDown', 'ShiftLeft', 'ShiftRight']);
  dom.tabIndex = 0;
  dom.style.outline = 'none';
  dom.setAttribute('aria-label', '3D view: W A S D or the arrow keys move, Q and E turn, R and F go up and down, plus and minus zoom, 0 resets');
  dom.addEventListener('pointerdown', () => dom.focus({ preventScroll: true }));
  dom.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (HELD_KEYS.has(ev.code)) { held.add(ev.code); if (ev.key === 'Shift') return; }
    else if (ev.key === '+' || ev.key === '=') zoom(0.8);
    else if (ev.key === '-' || ev.key === '_') zoom(1.25);
    else if (ev.key === '0' || ev.code === 'Home') resetView();
    else return;
    ev.preventDefault(); // no page scrolling under the arrows, Page Up / Down or Home
    ev.stopPropagation(); // and no page shortcuts for the same keys
  });
  dom.addEventListener('keyup', (ev) => { held.delete(ev.code); });
  dom.addEventListener('blur', () => held.clear());
  const UP = new THREE.Vector3(0, 1, 0);
  function keyMove(dt) {
    if (!held.size) return;
    const k = (c) => (held.has(c) ? 1 : 0);
    const fwd = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown');
    const side = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft');
    const rise = k('KeyR') + k('PageUp') - k('KeyF') - k('PageDown');
    const turn = k('KeyE') - k('KeyQ');
    if (!fwd && !side && !rise && !turn) return;
    const step = Math.min(dt, 0.1) * (k('ShiftLeft') || k('ShiftRight') ? 3 : 1);
    const off = camera.position.clone().sub(controls.target);
    const dist = Math.max(off.length(), 0.1);
    if (turn) { // 90 degrees a second around the point the camera looks at
      off.applyAxisAngle(UP, -turn * step * Math.PI / 2);
      camera.position.copy(controls.target).add(off);
    }
    if (fwd || side || rise) {
      const f = off.clone().negate().setY(0); // the way the camera faces, flat on the ground
      if (f.lengthSq() < 1e-8) f.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
      f.normalize();
      const d = new THREE.Vector3().crossVectors(f, UP).multiplyScalar(side).addScaledVector(f, fwd).addScaledVector(UP, rise);
      if (d.lengthSq() > 1) d.normalize();
      d.multiplyScalar(dist * 0.5 * step); // half the camera's distance a second
      camera.position.add(d); controls.target.add(d);
    }
    controls.update();
  }
  // the wheel over the stage zooms and never scrolls the page or a window behind it (the main site shows the viewer
  // in a scrolling window): OrbitControls skips the wheel while a drag is on, and the buttons have no zoom of their own
  stage.parentElement.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    if (ev.target !== renderer.domElement && ev.deltaY) zoom(ev.deltaY > 0 ? 1.15 : 1 / 1.15);
  }, { passive: false });
  $('heat').innerHTML += COLS.map((c) => `<option value="${c}">${LABEL[c]}</option>`).join('');
  $('heat').value = COLS.includes(opts.heat) ? opts.heat : '';
  $('boxes').checked = !!opts.boxes;
  $('mon').onchange = () => pickEntry($('mon').value);
  $('cls').onchange = () => { states($('state').value); changed(); paint(); };
  $('state').onchange = () => { changed(); paint(); };
  $('heat').onchange = () => { changed(); paint(); };
  $('boxes').onchange = () => { changed(); drawBoxes(); };
  $('reset').onclick = resetView;
  // Full screen: the whole viewer (the 3D view and every control beside and under it) fills the screen. The real
  // Fullscreen API where there is one; elsewhere (iPhone Safari has none for page elements) the same layout as a
  // fixed layer over the page, with the page's own scrolling held while it is up. Esc or the button leaves it.
  let fakeFull = false;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function fullUi() {
    const on = root.classList.contains('mm-full');
    $('full').setAttribute('aria-pressed', String(on));
    $('full').setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
    $('full').title = on ? 'Leave full screen (Esc)' : 'Full screen';
  }
  function setFull(on) {
    if (on === root.classList.contains('mm-full')) return;
    if (on) {
      root.classList.add('mm-full');
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req) {
        Promise.resolve(req.call(root)).catch(() => { fakeFull = true; document.documentElement.classList.add('mm-full-page'); });
      } else { fakeFull = true; document.documentElement.classList.add('mm-full-page'); }
    } else {
      root.classList.remove('mm-full');
      if (fakeFull) { fakeFull = false; document.documentElement.classList.remove('mm-full-page'); }
      else if (fsEl() === root) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    }
    fullUi();
  }
  const onFsChange = () => { if (!fakeFull && fsEl() !== root && root.classList.contains('mm-full')) setFull(false); };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  const onFakeEsc = (ev) => { if (fakeFull && ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); setFull(false); } };
  document.addEventListener('keydown', onFakeEsc, true);
  $('full').onclick = () => setFull(!root.classList.contains('mm-full'));
  $('zoom-in').onclick = () => zoom(0.8);
  $('zoom-out').onclick = () => zoom(1.25);
  $('ground').checked = opts.ground !== false;
  ground.visible = $('ground').checked;
  $('ground').onchange = () => { ground.visible = $('ground').checked; changed(); };
  $('layers').checked = opts.layers !== false;
  // a mesh shows unless it is a glow layer with the box off or a slot the look picked hides
  function showMeshes() {
    const l = info && info.looks && info.looks[+$('look').value];
    const hide = new Set(l ? l.hide.map((p) => p[0] + '.' + p[1]) : []);
    for (const m of meshes) m.visible = (!m.userData.layer || $('layers').checked) && !hide.has(m.userData.slot);
  }
  function setLook(n) {
    const k = info && info.looks ? info.looks.length : 0;
    $('look').value = String(Math.max(0, Math.min(+n || 0, k - 1)));
    showMeshes();
    if (mouse) hoverAt(mouse);
    changed();
  }
  $('layers').onchange = () => { showMeshes(); changed(); };
  $('look').onchange = () => setLook($('look').value);
  $('hd').checked = opts.hd != null ? !!opts.hd : storedHd();
  $('hd').onchange = () => setHd($('hd').checked);
  $('motion').onchange = () => setMotion($('motion').value);
  $('play').onclick = playPause;
  $('loop').onchange = () => {
    if (!act) return;
    const t = act.time;
    act.setLoop($('loop').checked ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    if ($('loop').checked && act.paused && t >= act.getClip().duration - 1e-6) { act.reset().play(); }
    motionUiState();
  };
  $('speed').onchange = () => { if (mixer) mixer.timeScale = +$('speed').value; };
  $('scrub').addEventListener('input', () => {
    if (!act) return;
    scrubbing = true;
    act.paused = true;
    act.time = Math.min(+$('scrub').value / FPS, act.getClip().duration);
    mixer.update(0);
    follow();
    $('frame').textContent = 'frame ' + $('scrub').value + ' / ' + cur.frames;
    motionUiState();
    if (mouse) hoverAt(mouse);
  });
  $('scrub').addEventListener('change', () => { scrubbing = false; });

  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    if (act && !act.paused) {
      mixer.update(dt);
      follow();
      if (mouse && ++frameNo % 3 === 0) hoverAt(mouse); // the part under a still mouse changes as it moves
    }
    frameUi();
    keyMove(dt);
    if (ground.visible) groundUnder();
    controls.update();
    renderer.render(scene, camera);
  });

  // ---- Download for Blender --------------------------------------------------------------------------------------
  // The model as shown (SD or High Grade, the Look's pieces, glow layers as ticked; no capsules, ground or lights) with
  // the motions as animations (one Blender action each; o.motions: 'all' (default), 'current' (the one playing, if
  // any) or 'none'), the bones in the still pose. viewer/export-glb.js does the file; it loads on the first press.
  async function exportGlb(o = {}) {
    if (!entry || !root3 || !info) throw new Error('no model on show');
    const tok = showing, e = entry, hd = shownHd, model = root3, keepMeshes = new Set(meshes.filter((m) => m.visible)), still = pose; // what shows now (Look, glow layers)
    const progress = o.onProgress || (() => {});
    const stale = () => tok !== showing || gone;
    const want = o.motions || EXPORT_MOTIONS;
    const clips = [];
    if (motionList && want !== 'none') {
      const idle = idleId, b = await bank(motionList.file);
      const ids = want === 'current' ? (cur ? [cur.value === 'idle' ? idle : +cur.value] : []) : motionList.motions.map((r) => r[0]);
      let t0 = performance.now();
      for (let i = 0; i < ids.length; i++) {
        if (stale()) throw new Error('the model on show changed meanwhile');
        const m = b.get(ids[i]);
        if (!m) continue;
        const clip = clipFor(m, bones, still);
        clip.name = 'motion ' + String(ids[i]).padStart(3, '0') + (ids[i] === idle ? ' idle' : '');
        clips.push(clip);
        if (performance.now() - t0 > 30) { progress(i + 1, ids.length); await new Promise((r) => setTimeout(r)); t0 = performance.now(); } // the page stays responsive
      }
    } else if (glbIdle && want !== 'none' && (want === 'all' || (cur && cur.value === 'idle'))) {
      const clip = glbIdle.clone();
      clip.name = 'motion ' + String(idleId).padStart(3, '0') + ' idle';
      clips.push(clip);
    }
    progress(-1, 0);
    const X = await import('../viewer/export-glb.js?v=1');
    if (stale()) throw new Error('the model on show changed meanwhile');
    const name = title(e) + ' (' + e.key + ')' + (hd ? ' HG' : '');
    const blob = await X.exportGlb(model, { name: title(e), keep: (m) => keepMeshes.has(m), rest: still, clips });
    if (stale()) throw new Error('the model on show changed meanwhile');
    return { blob, name: X.fileName(name), motions: clips.length, save: X.saveBlob };
  }
  let exporting = false; // the button stays enabled (and keeps the focus) while it works; a second press waits for it
  $('export').onclick = async () => {
    const b = $('export'), note = $('export-note');
    if (exporting) return;
    exporting = true;
    b.setAttribute('aria-disabled', 'true'); b.textContent = 'Preparing…'; status.dataset.exported = '';
    note.textContent = 'Preparing the file…';
    try {
      const r = await exportGlb({ onProgress(i, n) { note.textContent = i < 0 ? 'Writing the file…' : 'Preparing the motions: ' + i + ' / ' + n + '…'; } });
      r.save(r.blob, r.name, root);
      note.textContent = 'Saved ' + r.name + ' (' + (r.blob.size / 1048576).toFixed(1) + ' MB' + (r.motions ? ', ' + r.motions + ' motions' : '') +
        '). In Blender: File > Import > glTF 2.0.';
      status.dataset.exported = r.name;
    } catch (err) {
      if (!gone) { note.textContent = 'The file could not be made (' + (err && err.message ? err.message : err) + ').'; status.dataset.exported = 'error'; }
    } finally { exporting = false; b.removeAttribute('aria-disabled'); b.textContent = 'Download for Blender (.glb)'; }
  };

  function dispose() {
    if (gone) return;
    gone = true; showing++; motionTok++;
    renderer.setAnimationLoop(null);
    setFull(false);
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('webkitfullscreenchange', onFsChange);
    document.removeEventListener('keydown', onFakeEsc, true);
    ro.disconnect();
    controls.dispose();
    if (mixer) mixer.stopAllAction();
    if (root3) disposeModel(root3);
    for (const b of boxes) { b.geometry.dispose(); b.material.dispose(); }
    for (const o of ground.children) { o.geometry.dispose(); o.material.dispose(); }
    renderer.dispose();
    renderer.forceContextLoss();
    root.remove();
  }

  if (opts.entries) setEntries(opts.entries);
  const api = {
    root, renderer, scene, camera,
    show, setEntries, setMotion, setAnimate, params, resetView, zoom, setFull, setHd, setLook, exportGlb, dispose,
    look() { return { n: +$('look').value || 0, names: info && info.looks ? info.looks.map((l) => l.name) : [] }; },
    hd() { return { on: $('hd').checked, shown: shownHd ? 'hd' : 'sd' }; },
    entry() { return entry; },
    info(text) { $('info').textContent = text; },
    hoverAt(x, y) {
      const rect = renderer.domElement.getBoundingClientRect();
      renderer.domElement.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + x, clientY: rect.top + y, offsetX: x, offsetY: y, bubbles: true, pointerType: 'mouse' }));
    },
    partPoint(g) { // a stage pixel where part g is the visible surface (centre-most), or null
      const rect = renderer.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(), pts = [];
      camera.updateMatrixWorld(); root3.updateMatrixWorld(true); // the camera may have followed the motion since the last frame
      posedBounds(); // the moving pose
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
        const hit = ray.intersectObjects(meshes.filter((m) => m.visible), false)[0];
        const hg = hit && hit.object.geometry.getAttribute('_hitgroup');
        if (hg && hg.getX(hit.face.a) === g) return [(x + 1) / 2 * rect.width, (1 - y) / 2 * rect.height];
      }
      return null;
    },
    motions() { return motionList ? motionList.motions.map((r) => r.slice()) : []; },
    current() { return cur ? { value: cur.value, frames: cur.frames, time: act.time, paused: act.paused } : null; },
    // a still frame of the playing motion (the idle loop when none plays and the glb has it as its own animation)
    stepAnimation(t) {
      if (!act && glbIdle) startClip(glbIdle, { value: 'idle', frames: info.idle.frames });
      if (!act) return;
      act.paused = true; act.time = Math.min(t, act.getClip().duration); mixer.update(0); follow(); root3.updateMatrixWorld(true);
      motionUiState(); frameUi();
    },
    bones() { root3.updateMatrixWorld(true); return [...bones].map(([n, [b]]) => [n, ...b.getWorldPosition(new THREE.Vector3()).toArray()]); }, // m
    bounds() { return new THREE.Box3().setFromObject(root3, true).getSize(new THREE.Vector3()).length(); }, // m, diagonal
    view(dir) { const d = new THREE.Vector3(...dir).normalize(); const r = camera.position.distanceTo(controls.target); camera.position.copy(controls.target).addScaledVector(d, r); controls.update(); },
  };
  api.ready = opts.key && list.length ? show(opts.key, { cls: opts.quest, state: opts.state, part: opts.part, motion: opts.motion, look: opts.look }) : Promise.resolve(false);
  return api;
}
