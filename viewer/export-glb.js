// "Download for Blender": the model on show as one self-contained .glb that Blender's glTF importer (File > Import >
// glTF 2.0) reads as it is. Loaded only when the button is pressed (import('./export-glb.js?v=1'), from viewer.js and
// js/monster-viewer.js), with the exporter of the same three.js r170 build as the viewer.
//
//   const blob = await exportGlb(root, { name, keep, rest, clips });   // a Blob (model/gltf-binary)
//   saveBlob(blob, fileName('Rathalos (em011) HG'));                   // the browser's download
//
// What the file holds: the meshes on show (keep(mesh), default: visible) with their materials, the bones and skins,
// and clips as animations. What it leaves out: lights, the ground grid, hit capsules and any other mesh keep() says
// no to, the viewer's own vertex data (the hit-part numbers in COLOR_0, the tint), userData.
// The model files are packed (meshopt, KHR_mesh_quantization, KHR_texture_transform); the copy is plain: float
// vertices, a skinned mesh's vertices in model space (the dequantizing node transform glTF ignores on a skinned mesh is
// baked in), the texture transform baked into the UVs, every texture a PNG (the HD WebP ones too).
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFExporter } from './vendor/three/addons/exporters/GLTFExporter.js';

const KEEP = ['position', 'normal', 'tangent', 'uv', 'skinIndex', 'skinWeight'];
const GET = ['getX', 'getY', 'getZ', 'getW'];
const TEXTURE_KEYS = ['map', 'normalMap', 'specularColorMap', 'specularIntensityMap', 'emissiveMap', 'alphaMap',
  'roughnessMap', 'metalnessMap', 'aoMap'];

/** A file name with safe characters only: "Zenith Rathalos (em011_e) HG" -> "Zenith Rathalos (em011_e) HG.glb". */
export function fileName(text) {
  const s = String(text).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ._()+,-]+/g, ' ')
    .replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 120);
  return (s || 'model') + '.glb';
}

/** The browser's download of a blob (an <a download> clicked inside host, default the page's body). */
export function saveBlob(blob, name, host) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  (host || document.body).appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

// a plain copy of an attribute: floats (quantized and normalized ints read back), joints as 16-bit ints
function plain(a, joints) {
  const n = a.count, k = a.itemSize, out = joints ? new Uint16Array(n * k) : new Float32Array(n * k);
  for (let j = 0; j < k; j++) { const get = a[GET[j]]; for (let i = 0; i < n; i++) out[i * k + j] = get.call(a, i); }
  return new THREE.BufferAttribute(out, k);
}

// the geometry with only what Blender uses: matrix (a skinned mesh's bind matrix) moved into the vertices, uvMatrix
// (the texture transform) into the UVs, weights summing to 1
function plainGeometry(src, matrix, uvMatrix) {
  const g = new THREE.BufferGeometry();
  g.name = src.name;
  if (src.index) g.setIndex(new THREE.BufferAttribute(src.index.array.slice(0, src.index.count), 1));
  const nm = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null, v = new THREE.Vector3();
  for (const name of KEEP) {
    const a0 = src.getAttribute(name);
    if (!a0) continue;
    const a = plain(a0, name === 'skinIndex');
    if (name === 'position' && matrix) a.applyMatrix4(matrix);
    if (name === 'normal') {
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i);
        if (nm) v.applyMatrix3(nm);
        if (v.lengthSq() < 1e-12) v.set(0, 0, 1);
        v.normalize(); a.setXYZ(i, v.x, v.y, v.z);
      }
    }
    if (name === 'tangent') {
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i);
        if (matrix) v.transformDirection(matrix);
        if (v.lengthSq() < 1e-12) v.set(1, 0, 0);
        v.normalize(); a.setXYZ(i, v.x, v.y, v.z); a.setW(i, a.getW(i) < 0 ? -1 : 1);
      }
    }
    if (name === 'uv' && uvMatrix) a.applyMatrix3(uvMatrix);
    if (name === 'skinWeight') {
      for (let i = 0; i < a.count; i++) {
        const w = [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)], s = w[0] + w[1] + w[2] + w[3];
        if (s > 0) a.setXYZW(i, w[0] / s, w[1] / s, w[2] / s, w[3] / s); else a.setXYZW(i, 1, 0, 0, 0);
      }
    }
    g.setAttribute(name, a);
  }
  for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  return g;
}

// Fewer keys: a key the straight line between its neighbours' keys gives back within eps (each component) is left out,
// so a motion sampled at every frame keeps only the keys that shape it. Spans of at most SPAN keys bound the work.
const SPAN = 30;
const EPS = { quaternion: 1e-3, position: 1e-3, scale: 2e-3 }; // quaternion components (about 0.1 degree), metres, factor
function thin(t, eps) {
  const T = t.times, V = t.values, n = T.length, k = V.length / n;
  if (n <= 2 || !eps) return t;
  const keep = [0];
  let a = 0;
  for (let b = 2; b < n; b++) {
    let ok = b - a <= SPAN;
    for (let i = a + 1; ok && i < b; i++) {
      const u = (T[i] - T[a]) / (T[b] - T[a]);
      for (let c = 0; c < k; c++) {
        if (Math.abs(V[a * k + c] + (V[b * k + c] - V[a * k + c]) * u - V[i * k + c]) > eps) { ok = false; break; }
      }
    }
    if (!ok) { a = b - 1; keep.push(a); }
  }
  keep.push(n - 1);
  if (keep.length === n) return t;
  const times = new Float32Array(keep.length), values = new Float32Array(keep.length * k);
  keep.forEach((i, j) => { times[j] = T[i]; for (let c = 0; c < k; c++) values[j * k + c] = V[i * k + c]; });
  return new t.constructor(t.name, times, values);
}

/**
 * root: the Object3D on show (not changed). opts:
 *   name   the top node's name in Blender
 *   keep(mesh)  which meshes go in (default: those shown now; a hidden parent hides them too)
 *   rest   [[bone, position, quaternion, scale]]: the bones' still pose (a motion may be playing on screen)
 *   clips  AnimationClips on root's bones (tracks by bone name or uuid): one Blender action each
 * -> Promise<Blob> of the .glb
 */
export async function exportGlb(root, opts = {}) {
  root.updateMatrixWorld(true);
  const shown = (o) => { for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return false; return true; };
  const keep = opts.keep || shown;
  const out = root.clone(true);
  out.name = opts.name || root.name || 'model';
  out.position.set(0, 0, 0); out.quaternion.identity(); out.scale.set(1, 1, 1);
  const copy = new Map(); // original -> its copy
  (function walk(a, b) { copy.set(a, b); a.children.forEach((c, i) => walk(c, b.children[i])); })(root, out);
  for (const [bone, p, q, s] of opts.rest || []) {
    const b = copy.get(bone);
    if (b) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s); }
  }

  out.updateMatrixWorld(true); // the bones' still pose, in the file's space

  const textures = new Map(); // a texture -> its copy with no transform, saved as PNG
  const plainTexture = (t) => {
    if (!textures.has(t)) {
      const c = t.clone();
      c.offset.set(0, 0); c.repeat.set(1, 1); c.rotation = 0; c.center.set(0, 0); c.updateMatrix();
      c.userData = { mimeType: 'image/png' };
      textures.set(t, c);
    }
    return textures.get(t);
  };
  const plainMaterial = (m) => {
    const c = m.clone();
    c.userData = {};
    c.vertexColors = false;
    for (const k of TEXTURE_KEYS) if (c[k] && c[k].isTexture) c[k] = plainTexture(c[k]);
    return c;
  };
  const uvMatrixOf = (mats) => {
    for (const m of mats) for (const k of TEXTURE_KEYS) {
      const t = m[k];
      if (t && t.isTexture) { t.updateMatrix(); return t.matrix.clone(); }
    }
    return null;
  };

  const bare = new THREE.Matrix4();
  const skinned = [];
  for (const [src, dst] of copy) {
    if (src === root) continue;
    if (!(src.isMesh || src.isLine || src.isPoints || src.isLight || src.isCamera || src.isSprite)) continue;
    const parent = dst.parent;
    dst.removeFromParent();
    let holder = null; // what takes the node's children (a node under a mesh): the new mesh, else an empty node
    const adopt = (h) => { holder = h; for (const k of [...dst.children]) h.add(k); };
    if (dst.children.length) {
      const h = new THREE.Object3D();
      h.name = dst.name; h.position.copy(dst.position); h.quaternion.copy(dst.quaternion); h.scale.copy(dst.scale);
      parent.add(h); adopt(h);
    }
    if (!src.isMesh || src.isInstancedMesh || !src.geometry.getAttribute('position') || !keep(src)) continue;
    const mats = [].concat(src.material);
    const uvM = uvMatrixOf(mats);
    const material = Array.isArray(src.material) ? mats.map(plainMaterial) : plainMaterial(src.material);
    if (src.isSkinnedMesh) {
      // Model space. The files keep the vertices as packed integers and fold the unpacking (scale, offset) into the
      // inverse bind matrices, so Blender would take the bind pose for 1000 times the size. D = what the first bone's
      // still pose and inverse bind matrix do to a vertex: the vertices go through D, every inverse bind matrix loses
      // it (IBM' = IBM x bindMatrix x D^-1), the same skinning for every bone, and true bind matrices.
      const bones = src.skeleton.bones.map((b) => copy.get(b));
      if (!bones.length || bones.some((b) => !b)) continue; // a bone outside what is exported (not in these models)
      const D = bones[0].matrixWorld.clone().multiply(src.skeleton.boneInverses[0]).multiply(src.bindMatrix);
      const unD = D.clone().invert();
      const m = new THREE.SkinnedMesh(plainGeometry(src.geometry, D, uvM), material);
      m.name = (mats[0] && mats[0].name) || src.name || 'mesh';
      m.bind(new THREE.Skeleton(bones, src.skeleton.boneInverses.map((x) => x.clone().multiply(src.bindMatrix).multiply(unD))), bare);
      skinned.push(m);
    } else {
      const m = new THREE.Mesh(plainGeometry(src.geometry, null, uvM), material);
      m.name = (mats[0] && mats[0].name) || src.name || 'mesh';
      if (holder) holder.add(m); // already in place
      else { m.position.copy(src.position); m.quaternion.copy(src.quaternion); m.scale.copy(src.scale); parent.add(m); }
    }
  }
  // no empty helper nodes: drop what holds neither a bone nor a mesh
  (function prune(o) {
    for (const c of [...o.children]) {
      prune(c);
      if (!c.isBone && !c.isMesh && !c.children.length) c.removeFromParent();
    }
  })(out);
  out.traverse((o) => { o.userData = {}; });
  // the skinned meshes as root nodes beside the skeleton's top node (glTF: a skinned mesh's own place is not used)
  const scene = new THREE.Scene();
  scene.name = out.name;
  scene.add(out, ...skinned);

  // the clips on the copies of the bones
  const byKey = new Map();
  for (const [src, dst] of copy) { byKey.set(src.uuid, dst); if (src.name && !byKey.has(src.name)) byKey.set(src.name, dst); }
  const animations = [];
  let t0 = performance.now();
  for (const clip of opts.clips || []) {
    const tracks = [];
    for (const t of clip.tracks) {
      const p = THREE.PropertyBinding.parseTrackName(t.name), dst = byKey.get(p.nodeName);
      if (!dst || !dst.parent) continue;
      const c = t.clone();
      c.name = dst.uuid + '.' + p.propertyName;
      c.optimize();
      tracks.push(c.getInterpolation() === THREE.InterpolateLinear ? thin(c, EPS[p.propertyName]) : c);
    }
    if (tracks.length) animations.push(new THREE.AnimationClip(clip.name, clip.duration, tracks));
    if (performance.now() - t0 > 30) { await new Promise((r) => setTimeout(r)); t0 = performance.now(); } // the page stays responsive
  }

  const buf = await new GLTFExporter().parseAsync(scene, { binary: true, animations, onlyVisible: true, trs: true });
  return new Blob([buf], { type: 'model/gltf-binary' });
}
