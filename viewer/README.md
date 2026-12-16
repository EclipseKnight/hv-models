# The viewer, ready to drop into the main site

The main site uses its own `js/models.js` (pictures in its lists, a 3D window in its modal) and imports `viewer.js`
from this site (`viewer/viewer.js?v=2`), so this folder is not copied there. To use the drop-in elsewhere:

1. Copy this folder (`hv-models.js`, `viewer.js`, `vendor/`) to the main site, e.g. `/js/hv-models/`. (It can also
   be loaded from the models site directly: ES modules cross-origin need CORS, which GitHub Pages sends. Hosting
   the code on the main site keeps it versioned with the pages that use it.)
2. On a page: `<script src="/js/hv-models/hv-models.js" data-base="https://<models site>/" defer></script>`
   (a 5 KB classic script; nothing else loads until a button is pressed).
3. Add a button where the 3D view should open below it:
   - `/equipment.html?slot=<head|chest|arms|waist|legs>&id=<id>`: `HvModels.button(el, { slot, id })`
     (Male / Female toggle, Reset view, Close);
   - `/equipment.html?slot=<melee|ranged>&id=<id>`: `HvModels.button(el, { slot, id })`;
   - the set builder (later): `HvModels.button(el, { set: { gender: 'm', head, chest, arms, waist, legs,
     weapon: [kind, id] } })` with the chosen piece ids (null for an empty slot). The armour pieces sit together on one
     skeleton; the weapon stands beside the hunter (the hand attachment is not decoded).
   - Or open it directly: `HvModels.open(anchorElement, spec, { gender })` -> Promise of `{ viewer, close }`.
   The panel has Male / Female, Reset view, "Download for Blender (.glb)" (`export-glb.js`, loaded on the first press)
   and Close.

The ids are the game's ids the site already uses (`data/equipment/<slot>/`, `data/weapons/ids.json`,
`data/armor/<slot>.json`); the models site's `manifest/` maps them to files. A piece with no model for the chosen
gender shows "No 3D model: female hunters cannot wear it" (or that its model is not in the game files).

`viewer.js` API (ES module, used by `hv-models.js` and the models site's `index.html`; `exportGlb` resolves to a Blob of the
model on show as a plain .glb for Blender, see the site README's "Download for Blender"):
`createViewer(element, { base, gender, background })` -> `{ showPiece(slot, id, gender), showWeapon(kind, id),
showSet(set), setGender(g), resetView(), exportGlb({ name }), dispose(), scene, camera, controls, renderer }`; each `show*` resolves to
`{ ok, message, files }`. Orbit with mouse or one finger, zoom with the wheel or a pinch (OrbitControls; panning
off); renders at the device pixel ratio up to 2; resizes with its element (ResizeObserver).

## Sizes (bytes, raw / gzip -9)

| File | Raw | gzip |
|---|---|---|
| `hv-models.js` (loaded with the page) | 6,279 | 2,446 |
| `viewer.js` | 9,917 | 3,646 |
| `vendor/three/three.module.min.js` (three.js r170) | 691,648 | 170,759 |
| `vendor/three/addons/loaders/GLTFLoader.js` | 110,293 | 23,556 |
| `vendor/three/addons/controls/OrbitControls.js` | 32,154 | 6,822 |
| `vendor/three/addons/utils/BufferGeometryUtils.js` (GLTFLoader needs it) | 31,788 | 6,927 |
| `vendor/three/addons/libs/meshopt_decoder.module.js` | 24,850 | 6,460 |
| **on the first press** | **~901 KB** | **~218 KB** |
| `export-glb.js` ("Download for Blender", loaded on its first press) | 11,867 | 4,719 |
| `vendor/three/addons/exporters/GLTFExporter.js` (with it) | 81,904 | 17,736 |

Then a model: armour about 28 KB, a weapon about 29 KB, a set about 170 KB (meshopt; gzip saves little more).
The browser caches all of it for the next page.

## three.js

three.js r170 (npm `three@0.170.0`), MIT licence, `vendor/three/LICENSE` (copyright the three.js authors). The five
addon files (`GLTFExporter.js` added 16 Dec 2026 for `export-glb.js`) are unchanged except their `from 'three'` imports, rewritten to `from '../../three.module.min.js'` so
no import map is needed:
`sed -i "s#^} from 'three';#} from '../../three.module.min.js';#" vendor/three/addons/*/*.js`.
