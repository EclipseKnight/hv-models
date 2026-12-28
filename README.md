# Hunsterverse models

3D models of every armour piece (male and female), every weapon and every monster of Monster Hunter Frontier ZZ, as web-ready
glTF binary (`.glb`) files, for the Hunsterverse community site
[frontier.hunsterverse.net](https://frontier.hunsterverse.net/). Served as a static GitHub Pages site of its own
(the main site has its own 1 GB limit). `index.html` is the browser, in the main site's look: pick an armour slot or weapon
kind and the game's id, or a whole set, or browse every model by its picture.

**Licence note.** The models and textures are game assets © CAPCOM CO., LTD., converted from the game client and
shown for the Hunsterverse community; they are not covered by any licence of this repository. The viewer code in
`viewer/` is the Hunsterverse project's; three.js (`viewer/vendor/three/`) is MIT-licensed
(`viewer/vendor/three/LICENSE`).

`NODE_PATH=<folder with playwright> node dev/check-monsters.js` checks the monster page (what it opens with, links, reduced motion).

## Layout

| Path | What |
|---|---|
| `armour/m/<slot>/<model>.glb`, `armour/f/<slot>/<model>.glb` | one armour model; slot = `head`, `chest`, `arms`, `waist`, `legs`; `<model>` = the model id from the armour record (not the piece id: many pieces share a model) |
| `weapon/w<letter><nnn>.glb` | one weapon model, named as in the client: model id 24 = `we024` (letter `e` + id / 1000, nnn = id % 1000) |
| `manifest/armour-<slot>.json` | piece id -> model id per gender |
| `manifest/weapon.json` | melee / ranged weapon id -> model id, and class |
| `manifest/summary.json` | build counts, sizes, models the client lacks, failures |
| `thumb/armour/m/<slot>/<model>.webp`, `thumb/armour/f/<slot>/<model>.webp`, `thumb/weapon/<name>.webp` | a picture of each model file: 256 x 256 WebP, transparent background (see "Pictures") |
| `manifest/thumbs.json` | picture size, format, the camera rule of each kind, counts, failures |
| `monster/<key>.glb`, `monster/<key>.json` | one monster model with its hit parts (see "Monsters"); key `em011` = monster id 11, `em011_e` = its Zenith form |
| `manifest/monsters.json` | the monster list: key, id, form, names, hit parts, idle loop (`idle_motion`, `idle_from`, `idle_frame`), notes; and the client files not shown |
| `thumb/monster/<key>.webp` | a picture of each monster model |
| `manifest/motions.json` (the motion files themselves are on https://eclipseknight.github.io/hv-models-motions/ , repo hv-models-motions) | every motion of each monster model (see "Monsters"): the list of an entry, and the game's keyframes it plays from (gzip; entries with the same motion bank share one file) |
| `monsters.html`, `js/monsters-site.js` | the monster page: the viewer, its address, list with pictures |
| `js/monster-viewer.js`, `css/monster-viewer.css` | the monster viewer (ES module): hit parts, hitzone values, heat map, capsules, motions and all their controls, built by `mountMonsterViewer(container, {entries, key, quest, state, motion, heat, boxes, ground, layers, hd, hdBase, compact, idPrefix, onChange})`; its "Download for Blender (.glb)" button (API `exportGlb()`) saves the model on show with every motion (see "Download for Blender"). Used by `monsters.html` and imported cross-origin by the main site's 3D window (frontier.hunsterverse.net `js/models.js`, `?v=` there); every file it loads is an absolute URL from its own `import.meta.url`, and it links its css itself unless the page has `link[data-mm-css]`. Bump its `?v=` in `js/monsters-site.js` and on the main site together |
| `viewer/` | the viewer: `viewer.js` (ES module), `export-glb.js` ("Download for Blender": the model on show as a plain .glb, loaded on the first press), `hv-models.js` (lazy "View in 3D" button for the main site), `demo.html`, vendored three.js |
| `index.html` | the browser: the viewer, and a picture grid by slot (`js/models-site.js`) |
| `css/site.css`, `assets/` | the main site's look, copied (not linked) from frontier.hunsterverse.net `css/styles.css` (theme, site bar, footer, panels, buttons, forms, chips), its logo and tab icon; copy again when its look changes |
| `css/models.css` | this site's own parts |

Counts (build of 14 Dec 2026, live client data v1.46, mhfdat SHA-256 `fe1eb4cf…`): 21,570 files (8,509 male
armour, 8,541 female armour, 4,520 weapons), 611.5 MB; 476 more model ids are byte-identical to one of those and
point at it through `alias`. 43 referenced models are in no client we have (only placeholder rows use them; every
piece and weapon the main site lists has a model).

## Manifests

`manifest/armour-<slot>.json`:

```json
{"slot": "head", "path": "armour/{g}/head/{model}.glb",
 "m": [null, 15, 15, 16, ...], "f": [null, 17, 17, 18, ...],
 "missing": {"m": [7482, ...], "f": []}, "failed": {"m": [], "f": []},
 "alias": {"armour/m/head/1234.glb": "armour/m/head/1200.glb"}, "source": {...}, "_about": "..."}
```

`m[id]` / `f[id]` is the model the male / female hunter wears for piece `id` (the game's id, as on
`/equipment.html?slot=head&id=<id>`), or `null`: that gender cannot wear it (armour record +4 bit 0 male, bit 1
female), or its model is in `missing` (not in the client) or `failed` (did not convert). File = `path` with `{g}`
and `{model}` filled in, then `alias[file]` if there is one.

`manifest/weapon.json`: `melee[id]` / `ranged[id]` = model id or `null` (`missing`, `failed` as above);
file = `weapon/` + `w` + chr(101 + model / 1000) + (model % 1000, 3 digits) + `.glb`, then `alias`.
`class[kind][id]` indexes `classes` (Great Sword ... Magnet Spike, the client's class order).

`viewer/viewer.js` exports `armourPath(manifest, id, gender)`, `weaponPath(manifest, kind, id)` and
`weaponFile(model)` that do exactly this.

## What the files are

- Armour pieces are seated on that gender's full 21-bone hunter skeleton (from the client's base legs file), so the
  five pieces of a set loaded into one scene line up with no gaps; T-pose (bind pose), metres, Y up, front +Z.
  Bare skin inside a piece uses skin tone 0. Each glb keeps its skin (joints and weights) for later animation.
- Weapons are as the client stores them. Multi-part weapons are one file holding every part the weapon file has,
  each placed as held: Lance and Sword and Shield = weapon + shield (2 meshes), Dual Swords and Tonfa = the pair,
  Switch Axe F, Magnet Spike = 1-5 meshes. Gunlance files hold the gunlance only (one mesh): the shield the game
  draws with it is not in the weapon file (where it comes from is not traced). Bowguns are one model (the ranged
  record's parts byte is not followed); Bows are one mesh.
- Textures are the game's own 128 x 128 (some 64 x 64) palette PNGs, unchanged. No dyes.
- Geometry is meshopt-compressed (`gltfpack -cc -kn -km`); three.js needs `MeshoptDecoder` (vendored).
- The Khronos glTF validator reports 0 errors (324 sampled files: 300 random, the first file of every weapon class,
  the weapons with the most parts) and 2 warnings per file from gltfpack's quantized skinned-mesh node
  (`NODE_SKINNED_MESH_NON_ROOT`, `NODE_SKINNED_MESH_LOCAL_TRANSFORMS`); three.js renders them correctly.

## How it is built

From the private client-research repository (hvmhfz_re), with the game client and a decoded mhfdat.bin:

```sh
python3 tools/models/build_models.py --out /path/to/this/repo      # incremental; --max-seconds S to split a run
python3 tools/models/build_models.py --out DIR --sample 300 sample.txt && node tools/models/validate_glb.js sample.txt
```

It converts each model with `tools/models/fmod.py`, packs it with gltfpack, writes the manifests and
`manifest/summary.json`, and keeps `.build-state.json` (git-ignored) so a re-run rebuilds only what changed. A full
build took about 37 minutes with 2 worker processes on a 4-CPU machine.

## Pictures

Every model file has a picture for lists and item pages: `thumb/` + the glb path with `.webp` instead of `.glb`
(`armour/m/head/21.glb` -> `thumb/armour/m/head/21.webp`, `weapon/we024.glb` -> `thumb/weapon/we024.webp`).
Aliases have none of their own: resolve an item through its manifest and `alias` to the glb path first, then take
that path's picture. 256 x 256 WebP (quality 80) with a transparent background, made for a dark page; show it at
96-128 CSS px in lists and 256 px on an item page. 21,570 pictures, 164.5 MB.

Monsters stand in a frame of their idle loop (`idle_motion` and `idle_frame` of `manifest/monsters.json`, picked by eye in
hvmhfz_re's `tools/models/idle_picks.py`), framed on that pose. When they are drawn again raise `PICTURES` in
`js/monsters-site.js` and the website's number (its `dev/make-og.py` says where), or browsers keep the old ones.

Angles: armour pieces alone from the front three-quarter (32 degrees to the side, 12 from above; arms hang down,
both shown), weapons diagonal with the tip to the top right (bowguns from the side, bows facing, tonfas as a
pair), each framed to fill the picture with a small margin. Drawn by hvmhfz_re's `tools/models/render_thumbs.py`
with this site's three.js in headless Chromium (incremental; `.thumb-state.json` is git-ignored).

## Monsters

`monsters.html`: every monster id's model (160) and every Zenith form (22), 182 files, 90.0 MB, from the client's
`dat/emmodel/em%03d.pac` (SD; Berserk Raviente from its first stage file `em149_1.pac`). The 13 ids whose packs are
not monsters (rocks, a cactus, fixtures, a cart, NPCs, the Bento Event boulder, the MezFes target: hvmhfz_re part
396) are left out; the manifest's `not_shown` gives each reason. Point at a part (or tap
it) and it lights up with its hitzone values (cut, impact, shot, the five elements, stun) and break value for the
quest class (Low Rank, High Rank, HR100+ and Hardcore, G Rank; Zenith forms: Zenith) and monster state picked;
"Colour by" tints the whole body by one column (blue resists, red weak); "Show hit capsules" draws the game's
capsules. The parts are the game's own: the hurtbox list the game uses for the monster (bone, capsule, hitzone
row, break part), each vertex in the part of the capsule that holds it; names are community labels where known,
else "part N". 181 of the 182 have hit parts; Costumed Uruki (173) builds its list at run time, so it is a model
only. 174 carry the game's standing loop as the glTF animation
`idle`; the still pose is the model as stored. Cut pieces (tail tips) that the files keep apart are put back on
the tail (a piece a file already keeps in place hangs from its tail bone: Zenith Gasurabazura, part 396).

**Glow layers, ground, zoom** (hvmhfz_re part 395): meshes the game draws with another blend than plain alpha (glow
shells, Zenith glows, White Fatalis' neck marks: 78 entries) carry it in their material's `extras.blend`
([source, destination, op] as Direct3D names) and are drawn that way; "Show glow layers" turns them off. "Show
ground": a see-through grid at the level the monster stands on (moves that dig in go under it). - / + beside Reset
view zoom; the wheel over the viewer never scrolls the page behind it.

**Motions** (hvmhfz_re part 392): the Motion bar under the viewer lists every motion of the monster from the game's
own motion files (13,474 for 194 of the 195 entries of part 392; numbered as in the game, their names are not known): the
still pose first, then the idle loop, which plays when a monster opens (its picture's pose standing still for a
visitor who asked for reduced motion; the still pose when the motion file does not load), then "Motion N (length, loop, partial)"; Play/Pause, Loop, Follow (the camera
moves with the monster), speed 0.25x-2x and a frame scrubber; hover and the capsules follow the moving pose.
`motion/<key>.json` (the list: `file`, `idle`, `motions` [[id, frames, flags 1 loop 2 partial 4 idle 8 float keys,
bones driven]]) loads with the model, `motion/<file>.bin` (the game's keyframes, gzip, 96.7 MB in all) only when a
motion is picked, and each motion becomes a three.js clip in the browser. Built by hvmhfz_re's
`tools/models/build_motions.py --out DIR` (2 minutes; `manifest/motions.json` lists every entry).

**HD** (hvmhfz_re part 397): the HD box (off by default; remembered in the browser, `hd=1` in the address) shows
the game's HD model of the entry from a third Pages site, https://eclipseknight.github.io/hv-models-hd/ (repo
hv-models-hd: `monster/<key>.glb|json`, `manifest.json` with the `keys` it has): about twice the vertices, the
textures as WebP, and each material's normal map and specular mask. Same skeleton nodes, so the same motion files
and capsules; switching keeps the motion and its frame, the camera, the part and the boxes. An entry without an HD
file (Yamatsukami) shows its SD model with a note. On a local server `?hdbase=<folder URL>` points the viewer at
local HD files (`mountMonsterViewer(..., {hd, hdBase})`); built by `tools/models/build_monsters.py --hd`.

Files: in each glb the vertex's part is `COLOR_0` red x 255 (not a colour: read it back, then turn vertex colours
off); `monster/<key>.json` holds `groups` (parts: hitzone row, break part, names), `by_class` (class -> `rows`
[state][hitzone row] = 9 values, `breaks`), `boxes` (capsules in metres, bind pose, with their bone), `idle`,
`layers` (only where there are any: mesh, blend, vertices).
Built by hvmhfz_re's `tools/models/build_monsters.py --out DIR` (incremental, `.monster-state.json` git-ignored;
about 11 minutes for all with 2 workers), pictures by `render_thumbs.py --only monster`. Address:
`monsters.html?m=em011&class=7&state=0&heat=cut&boxes=1&part=2&motion=12` (without `motion=` the idle loop plays, `motion=still` is the still pose;
`ground=0`, `layers=0` turn those off);
links from other pages can put it in the hash: `monsters.html#em011&motion=12`. The other client files (`_b`, `_c`, `_d` looks,
Raviente stage copies, 108 files, about 65 MB more) and the HD packs are not shown (`not_shown` in the manifest).

## Download for Blender

Every viewer (index.html, monsters.html, and the main site's 3D windows, which use the same modules) has a
"Download for Blender (.glb)" button: the model on show as one self-contained `.glb` that Blender's glTF importer
(File > Import > glTF 2.0) reads as it is. `viewer/export-glb.js` makes it with three.js r170's `GLTFExporter`
(`vendor/three/addons/exporters/`); both load only when the button is pressed (about 22 KB gzipped).

- What is on show: SD or High Grade as ticked, the Look's pieces (hidden ones left out), glow layers as ticked; for
  armour and weapons the piece, weapon or set (the set's weapon standing beside the hunter as in the viewer).
- Plain glTF: float vertices (the files' meshopt packing and quantization undone), the texture transform baked into
  the UVs, every texture a PNG (the HD WebP ones re-encoded), the HD normal map and the specular mask
  (`KHR_materials_specular`, which Blender reads). A skinned mesh's vertices are put in model space and its inverse
  bind matrices made true inverses of the bones' still pose (the files fold the unpacking scale into them, which
  Blender would take for bones 1000 times too long); the skinning is the same.
- Left out: the hit-part numbers in `COLOR_0`, the viewer's tint, capsules, the ground, lights, userData and empty
  helper nodes. Mesh names are the material names (`body/mat5`), bones keep theirs.
- Monsters: every motion of the entry as an animation, one Blender action each (`motion 012`, the idle loop
  `motion 001 idle`), the bones in the still pose. Each motion is sampled at 30 fps as in the viewer, then a key
  the straight line between its neighbours gives back within 0.001 (quaternion components, about 0.1 degree;
  metres for positions) is dropped: the animations 55-80% smaller (Rathalos 11.7 to 5.2 MB, Raviente 46.5 to 10.2 MB),
  nothing you can see. Building the clips yields to the page
  every 30 ms.
- File name: `<English name> (<key>)[ HG].glb`, `<piece name> (head 29, male).glb`, `Set (female, head 29, ...).glb`;
  safe characters only.

Sizes (16 Dec 2026): Rathalos 8.1 MB (97 motions; High Grade 14.4 MB), Taikun Zamuza 12.5 MB (124 motions; HG 23.4 MB),
Duremudira (2nd) 14.1 MB (77), Raviente 18.1 MB (51; HG 122 MB, of which 107 MB are its 57 HD textures as PNG); an
armour piece or weapon 0.06-0.1 MB, a set about 0.5 MB. The Khronos glTF validator reports 0 errors and 0 warnings
on them; Blender 4.2 imports them (one armature, one action per motion, the textures, normal maps).

## CORS

GitHub Pages answers every request with `Access-Control-Allow-Origin: *` (checked on frontier.hunsterverse.net's
own Pages responses, 14 Dec 2026; GitHub's documentation does not mention the header), so the main site can fetch
the manifests and glb files from this site. GitHub Pages limits: published site at most 1 GB, soft 100 GB/month
bandwidth, deployments time out after 10 minutes
([docs](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)). With the monster
motions (15 Dec 2026) the site is about 966 MB, so little more fits: the motion files can move to a site of their
own (copy `motion/` and `manifest/motions.json`, point `MOTIONS` in `js/monster-viewer.js` at its address; Pages'
CORS header makes that work).

## Addresses (deep links)

`index.html` opens what its address names; the main site's "Open on the models site" links use these:

- `?slot=head|chest|arms|waist|legs&id=<piece id>&g=m|f`: one armour piece for a male or female hunter;
- `?slot=melee|ranged&id=<weapon id>`: one weapon;
- `?slot=set&head=&chest=&arms=&waist=&legs=&melee=<id>|ranged=<id>&g=m|f`: a whole set (any part may be left out).

The main site (`js/models.js` there) loads `viewer/viewer.js?v=2` from this site on a visitor's first "View in 3D"
and the manifests and pictures from here; its address of this site is one constant (`BASE`), for the move to
models.hunsterverse.net. Keep `viewer.js`'s `createViewer` API and the manifests' format, or bump `?v=` on both sides.

## Serve locally

```sh
python3 -m http.server 8382    # then http://127.0.0.1:8382/, /monsters.html and /viewer/demo.html
```
