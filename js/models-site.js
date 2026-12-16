// The models site's page (index.html): the viewer (viewer/viewer.js) and a picture grid to browse by slot.
//
// Address: ?slot=head|chest|arms|waist|legs&id=<piece id>&g=m|f   one armour piece (g: male or female hunter)
//          ?slot=melee|ranged&id=<weapon id>                         one weapon
//          ?slot=set&head=&chest=&arms=&waist=&legs=&melee=|ranged=&g=   a whole set (any part may be left out)
// The main site's "Open on the models site" links (frontier.hunsterverse.net js/models.js) use these.
// Names come from the main site's lists (best effort: GitHub Pages sends Access-Control-Allow-Origin: *); without
// them the grid shows ids.
import { createViewer, armourPath, weaponPath } from '../viewer/viewer.js?v=2';

const MAIN = 'https://frontier.hunsterverse.net/';
const ARMOUR = ['head', 'chest', 'arms', 'waist', 'legs'];
const KINDS = [['head', 'Head'], ['chest', 'Chest'], ['arms', 'Arms'], ['waist', 'Waist'], ['legs', 'Legs'],
  ['melee', 'Melee weapons'], ['ranged', 'Ranged weapons']];
const PAGE = 60;
const $ = (id) => document.getElementById(id);
const viewer = createViewer($('stage'), { base: './', background: 0x1b130d });
const isArmour = (k) => ARMOUR.includes(k);

// ---- data, loaded once -------------------------------------------------------------------------------------
const cache = new Map();
function json(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(url + ': ' + r.status); return r.json(); })
      .catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}
const manifest = (k) => json('manifest/' + (isArmour(k) ? 'armour-' + k : 'weapon') + '.json');
const names = {};   // kind -> list (index = id; [name, rarity, ...] or 0), or null when it could not be loaded
const naming = {};  // kind -> Promise, once asked for
function loadNames(k) {
  if (!naming[k]) {
    naming[k] = json(MAIN + 'data/equipment/' + k + '/names.json').then((d) => { names[k] = d.names; })
      .catch(() => { names[k] = null; });
  }
  return naming[k];
}
function nameOf(k, id) {
  const row = names[k] && names[k][id];
  return Array.isArray(row) ? row[0] : '';
}

// ---- the viewer --------------------------------------------------------------------------------------------
function state() {
  const q = new URLSearchParams(location.search);
  const kind = KINDS.some((x) => x[0] === q.get('slot')) || q.get('slot') === 'set' ? q.get('slot') : 'head';
  return { kind, id: +(q.get('id') || 1), g: q.get('g') === 'f' ? 'f' : 'm', q };
}

function pressed(on) {
  $('m').setAttribute('aria-pressed', String(on === 'm'));
  $('f').setAttribute('aria-pressed', String(on === 'f'));
}

let showing = 0;
let fileLabel = ''; // the download's name (without .glb) of what is on show
async function show(push) {
  const token = ++showing;
  const kind = $('kind').value, g = viewer.gender, id = +$('id').value;
  const q = new URLSearchParams({ slot: kind });
  const weapon = !isArmour(kind) && kind !== 'set';
  $('one').hidden = kind === 'set';
  $('set').hidden = kind !== 'set';
  $('genders').hidden = weapon;
  pressed(g);
  $('info').textContent = 'Loading…';
  let r, label;
  if (kind === 'set') {
    const set = { gender: g };
    for (const i of document.querySelectorAll('#set input[data-slot]')) {
      if (i.value !== '') { set[i.dataset.slot] = +i.value; q.set(i.dataset.slot, i.value); }
    }
    if ($('wid').value !== '') { set.weapon = [$('wkind').value, +$('wid').value]; q.set($('wkind').value, $('wid').value); }
    label = 'Whole set';
    r = await viewer.showSet(set);
  } else {
    q.set('id', id);
    await loadNames(kind);
    label = nameOf(kind, id) || (KINDS.find((x) => x[0] === kind)[1] + ' ' + id);
    r = weapon ? await viewer.showWeapon(kind, id) : await viewer.showPiece(kind, id, g);
  }
  if (!weapon) q.set('g', g);
  history[push ? 'pushState' : 'replaceState'](null, '', '?' + q);
  if (token !== showing || r.message === 'superseded') return;
  $('mv-what').textContent = label + (kind === 'set' || weapon ? '' : ' · ' + (viewer.gender === 'f' ? 'female' : 'male'));
  const gw = viewer.gender === 'f' ? 'female' : 'male';
  fileLabel = kind === 'set' ? 'Set (' + gw + [...q].filter(([k]) => k !== 'slot' && k !== 'g').map(([k, v]) => ', ' + k + ' ' + v).join('') + ')'
    : label + ' (' + kind + ' ' + id + (weapon ? '' : ', ' + gw) + ')';
  $('export').disabled = !r.ok;
  document.title = (kind === 'set' ? 'A set' : label) + ' in 3D · Hunsterverse models';
  $('info').textContent = r.ok ? 'Drag to turn it, the mouse wheel or a pinch to zoom. File: ' + r.files.join(', ') +
    (r.message ? ' (not shown: ' + r.message + ')' : '') : label + ': no 3D model (' + r.message + ').';
  document.body.dataset.ready = r.ok ? 'ok' : 'none';
}

function load() {
  const s = state();
  $('kind').value = s.kind;
  $('id').value = s.id;
  for (const i of document.querySelectorAll('#set input[data-slot]')) i.value = s.q.get(i.dataset.slot) || '';
  for (const k of ['melee', 'ranged']) if (s.q.get(k)) { $('wkind').value = k; $('wid').value = s.q.get(k); }
  viewer.setGender(s.g);
  show();
  if (s.kind !== 'set' && s.kind !== browse.kind) { browse.kind = s.kind; browse.page = 0; renderBrowse(); }
}

$('kind').onchange = () => show(true);
$('id').onchange = () => show(true);
$('prev').onclick = () => { $('id').value = Math.max(0, +$('id').value - 1); show(); };
$('next').onclick = () => { $('id').value = +$('id').value + 1; show(); };
$('go').onclick = () => show(true);
$('m').onclick = () => { viewer.setGender('m'); show(); };
$('f').onclick = () => { viewer.setGender('f'); show(); };
$('reset').onclick = () => viewer.resetView();
// Download for Blender: the model on show as a .glb (viewer/export-glb.js, loaded on the first press)
let exporting = false; // the button keeps the focus while it works; a second press waits for it
$('export').onclick = async () => {
  const b = $('export'), note = $('export-note'), text = b.textContent;
  if (exporting) return;
  exporting = true;
  b.setAttribute('aria-disabled', 'true'); b.textContent = 'Preparing…';
  note.hidden = false; note.textContent = 'Preparing the file…';
  try {
    const [{ fileName, saveBlob }, blob] = await Promise.all([import('../viewer/export-glb.js?v=1'), viewer.exportGlb({ name: fileLabel })]);
    const name = fileName(fileLabel);
    saveBlob(blob, name);
    note.textContent = 'Saved ' + name + ' (' + (blob.size / 1048576).toFixed(1) + ' MB). In Blender: File > Import > glTF 2.0.';
    document.body.dataset.exported = name;
  } catch (e) {
    note.textContent = 'The file could not be made (' + (e && e.message ? e.message : e) + ').';
    document.body.dataset.exported = 'error';
  } finally { exporting = false; b.removeAttribute('aria-disabled'); b.textContent = text; }
};
window.addEventListener('popstate', load);
window.viewer = viewer;

// ---- browse with pictures ----------------------------------------------------------------------------------
const browse = { kind: state().kind === 'set' ? 'head' : state().kind, g: 'm', page: 0 };

function chips() {
  const box = $('b-kinds');
  box.textContent = '';
  for (const [k, text] of KINDS) {
    const b = box.appendChild(document.createElement('button'));
    b.type = 'button';
    b.className = 'chip';
    b.textContent = text;
    b.setAttribute('aria-pressed', String(browse.kind === k));
    b.onclick = () => { browse.kind = k; browse.page = 0; renderBrowse(); };
  }
  for (const b of $('b-genders').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.g === browse.g));
  $('b-genders').hidden = !isArmour(browse.kind);
}

let drawing = 0;
async function renderBrowse() {
  const token = ++drawing;
  chips();
  const k = browse.kind, g = browse.g;
  const grid = $('b-grid');
  let man;
  try {
    [man] = await Promise.all([manifest(k), loadNames(k)]);
  } catch (e) {
    grid.textContent = '';
    $('b-note').textContent = 'The list could not be loaded (' + e.message + ').';
    return;
  }
  if (token !== drawing) return;
  const ids = isArmour(k) ? man[g] : man[k];
  const q = $('b-q').value.trim().toLowerCase();
  const rows = [];
  for (let id = 0; id < ids.length; id++) {
    if (ids[id] == null) continue;
    const name = nameOf(k, id);
    if (q && String(id) !== q && !name.toLowerCase().includes(q)) continue;
    rows.push({ id, name });
  }
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  browse.page = Math.min(browse.page, pages - 1);
  $('b-count').textContent = rows.length.toLocaleString('en-US') + (isArmour(k) ? (g === 'f' ? ' female' : ' male') : '') + ' models';
  $('b-note').textContent = names[k] === null ? 'Names could not be loaded: ids only.' : '';
  grid.textContent = '';
  for (const r of rows.slice(browse.page * PAGE, (browse.page + 1) * PAGE)) {
    const p = isArmour(k) ? armourPath(man, r.id, g) : weaponPath(man, k, r.id);
    const li = grid.appendChild(document.createElement('li'));
    const b = li.appendChild(document.createElement('button'));
    b.type = 'button';
    b.className = 'mv-tile';
    b.dataset.id = String(r.id);
    const img = b.appendChild(document.createElement('img'));
    img.alt = '';
    img.width = 128;
    img.height = 128;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = 'thumb/' + p.path.replace(/\.glb$/, '.webp');
    const n = b.appendChild(document.createElement('span'));
    n.className = 'mv-tile-name';
    n.textContent = r.name || 'Id ' + r.id;
    const i = b.appendChild(document.createElement('span'));
    i.className = 'mv-tile-id';
    i.textContent = '#' + r.id;
    b.onclick = () => {
      $('kind').value = k;
      $('id').value = r.id;
      if (isArmour(k)) viewer.setGender(g);
      show(true);
      $('content').querySelector('.mv-viewer').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }
  if (!rows.length) grid.appendChild(document.createElement('li')).textContent = 'Nothing matches.';
  $('b-pager').hidden = pages < 2;
  $('b-page').textContent = 'Page ' + (browse.page + 1) + ' of ' + pages;
  $('b-prev').disabled = browse.page === 0;
  $('b-next').disabled = browse.page >= pages - 1;
}

$('b-q').addEventListener('input', () => { browse.page = 0; renderBrowse(); });
for (const b of $('b-genders').querySelectorAll('button')) b.onclick = () => { browse.g = b.dataset.g; browse.page = 0; renderBrowse(); };
$('b-prev').onclick = () => { browse.page--; renderBrowse(); $('b-grid').scrollIntoView({ block: 'start' }); };
$('b-next').onclick = () => { browse.page++; renderBrowse(); $('b-grid').scrollIntoView({ block: 'start' }); };

renderBrowse();
load();
