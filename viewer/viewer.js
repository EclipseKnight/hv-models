// Hunsterverse 3D model viewer (ES module). Loads the meshopt glb files and manifests of the models site
// and shows one armour piece, one weapon or a whole set with orbit/zoom (mouse or touch).
//
//   import { createViewer } from './viewer.js';
//   const v = createViewer(element, { base: 'https://<models site>/' });
//   await v.showPiece('head', 1234, 'm');           // armour: slot head|chest|arms|waist|legs, piece id, m|f
//   await v.showWeapon('melee', 567);               // weapon: melee|ranged, weapon id
//   await v.showSet({ gender: 'f', head: 1, chest: 2, arms: 3, waist: 4, legs: 5, weapon: ['melee', 567] });
//   v.setGender('f'); v.resetView(); v.dispose();
//   const blob = await v.exportGlb({ name });       // what is on show as a .glb for Blender (export-glb.js, loaded then)
//
// Each show* resolves to { ok, message, files } (ok false: no model; message says why). Ids are the game's,
// as on /equipment.html?slot=&id=. three.js r170 (MIT, vendor/three/LICENSE) is imported from ./vendor/.
import * as THREE from './vendor/three/three.module.min.js';
import { OrbitControls } from './vendor/three/addons/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/addons/libs/meshopt_decoder.module.js';

export const SLOTS = ['head', 'chest', 'arms', 'waist', 'legs'];
const manifests = new Map(); // url -> Promise<json>, shared by every viewer on the page

function fetchJson(url) {
  if (!manifests.has(url)) {
    manifests.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
      return r.json();
    }).catch((e) => { manifests.delete(url); throw e; }));
  }
  return manifests.get(url);
}

/** The model file name of a weapon model id: 24 -> "we024" ('e' + id / 1000, id % 1000). */
export function weaponFile(model) {
  return 'w' + String.fromCharCode(101 + Math.floor(model / 1000)) + String(model % 1000).padStart(3, '0');
}

/** { path, message } of an armour piece for a gender ('m'|'f'), from its slot manifest. */
export function armourPath(man, id, gender) {
  const model = (man[gender] || [])[id];
  if (model == null) {
    const other = gender === 'm' ? 'f' : 'm';
    let why = 'no model';
    if ((man.missing[gender] || []).includes(id)) why = 'its model is not in the game files';
    else if ((man.failed[gender] || []).includes(id)) why = 'its model could not be converted';
    else if ((man[other] || [])[id] != null) why = (gender === 'm' ? 'male' : 'female') + ' hunters cannot wear it';
    return { path: null, message: why };
  }
  const p = man.path.replace('{g}', gender).replace('{model}', model);
  return { path: man.alias[p] || p, message: '' };
}

/** { path, message } of a weapon (kind 'melee'|'ranged'), from manifest/weapon.json. */
export function weaponPath(man, kind, id) {
  const model = (man[kind] || [])[id];
  if (model == null) {
    const why = (man.missing[kind] || []).includes(id) ? 'its model is not in the game files'
      : (man.failed[kind] || []).includes(id) ? 'its model could not be converted' : 'no model';
    return { path: null, message: why };
  }
  const p = 'weapon/' + weaponFile(model) + '.glb';
  return { path: man.alias[p] || p, message: '' };
}

export function createViewer(container, options = {}) {
  const base = (options.base || './').replace(/\/?$/, '/');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.background ?? 0x1b1d22);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444450, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const back = new THREE.DirectionalLight(0xffffff, 0.8);
  back.position.set(-2, 1, -3);
  scene.add(back);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  let root = null; // the group on show
  let request = 0; // a later show* wins over a slower earlier one
  let spec = null; // what is on show, for setGender
  let gender = options.gender === 'f' ? 'f' : 'm';

  function load(path) {
    return new Promise((resolve, reject) => loader.load(base + path, (g) => resolve(g.scene), undefined, reject));
  }

  function fit() {
    if (!root) return;
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    // fit the taller of height and width-over-aspect (portrait phones are width-bound)
    const span = Math.max(size.y, Math.max(size.x, size.z) / camera.aspect);
    const dist = span / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15 + Math.max(size.x, size.z) / 2;
    controls.target.copy(mid);
    camera.position.copy(mid).add(new THREE.Vector3(0.45, 0.2, 1).normalize().multiplyScalar(dist));
    camera.near = r / 100;
    camera.far = r * 20;
    camera.updateProjectionMatrix();
    controls.minDistance = r / 20;
    controls.maxDistance = r * 6;
    controls.update();
  }

  function clear() {
    if (!root) return;
    scene.remove(root);
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        for (const k of Object.keys(m)) if (m[k] && m[k].isTexture) m[k].dispose();
        m.dispose();
      }
    });
    root = null;
  }

  // [{ path } | { message }] -> on show; weapon (in a set) stands beside the body
  async function present(token, parts, label) {
    const files = parts.filter((p) => p.path).map((p) => p.path);
    if (!files.length) {
      if (token === request) { clear(); }
      return { ok: false, message: parts.map((p) => p.message).filter(Boolean)[0] || 'no model', files };
    }
    const scenes = await Promise.all(parts.map((p) => (p.path ? load(p.path) : null)));
    if (token !== request) return { ok: false, message: 'superseded', files };
    clear();
    root = new THREE.Group();
    root.name = label;
    let body = null;
    scenes.forEach((s, i) => {
      if (!s) return;
      if (parts[i].beside && body) {
        // not held: the attachment to the hand is not decoded; stand it up next to the hunter
        const b0 = new THREE.Box3().setFromObject(s), size = b0.getSize(new THREE.Vector3());
        if (size.z > size.y) s.rotation.x = -Math.PI / 2;
        s.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(s), bb = body;
        s.position.x += bb.max.x + 0.25 - b.min.x;
        s.position.y += (bb.min.y + bb.max.y) / 2 - (b.min.y + b.max.y) / 2;
        s.position.z -= (b.min.z + b.max.z) / 2;
      }
      root.add(s);
      if (!parts[i].beside) body = new THREE.Box3().setFromObject(root);
    });
    scene.add(root);
    fit();
    const skipped = parts.filter((p) => !p.path && p.message).map((p) => p.message);
    return { ok: true, message: skipped.join('; '), files };
  }

  async function armourPart(slot, id, g) {
    const man = await fetchJson(base + 'manifest/armour-' + slot + '.json');
    return armourPath(man, id, g);
  }

  async function weaponPart(kind, id) {
    const man = await fetchJson(base + 'manifest/weapon.json');
    return weaponPath(man, kind, id);
  }

  const api = {
    THREE, scene, camera, controls, renderer,
    get gender() { return gender; },
    async showPiece(slot, id, g) {
      if (g) gender = g;
      spec = { piece: [slot, id] };
      const token = ++request;
      return present(token, [await armourPart(slot, +id, gender)], slot + ' ' + id);
    },
    async showWeapon(kind, id) {
      spec = { weapon: [kind, id] };
      const token = ++request;
      return present(token, [await weaponPart(kind, +id)], kind + ' ' + id);
    },
    /** set: { gender, head, chest, arms, waist, legs: piece id or null, weapon: [kind, id] or null } */
    async showSet(set) {
      if (set.gender) gender = set.gender;
      spec = { set };
      const token = ++request;
      const parts = await Promise.all(SLOTS.filter((s) => set[s] != null && set[s] !== '')
        .map((s) => armourPart(s, +set[s], gender).then((p) => (p.path ? p : { message: s + ': ' + p.message }))));
      if (set.weapon) {
        const w = await weaponPart(set.weapon[0], +set.weapon[1]);
        parts.push(w.path ? { ...w, beside: true } : { message: 'weapon: ' + w.message });
      }
      return present(token, parts, 'set');
    },
    /** Shows what is on show for the other gender (weapons do not change). */
    setGender(g) {
      gender = g === 'f' ? 'f' : 'm';
      if (spec && spec.piece) return api.showPiece(spec.piece[0], spec.piece[1], gender);
      if (spec && spec.set) return api.showSet({ ...spec.set, gender });
      return Promise.resolve(null);
    },
    resetView: fit,
    /** What is on show as one .glb Blender imports (textures as PNG, skin kept): Promise<Blob>; rejects with nothing on show. */
    async exportGlb(opts = {}) {
      const shown = root;
      if (!shown) throw new Error('no model on show');
      const { exportGlb } = await import('./export-glb.js?v=1');
      return exportGlb(shown, { name: opts.name || shown.name });
    },
    dispose() {
      request++;
      clear();
      ro.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };

  function resize() {
    const w = container.clientWidth || 300, h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
  return api;
}
