// The models site's monster page (monsters.html): the viewer (js/monster-viewer.js, the same module the main site's
// 3D window imports), the address, and the list with pictures.
//
// Address: ?m=<key>&class=<quest class>&state=<n>&heat=<column>&boxes=1&ground=0&layers=0&hd=1&part=<n>&motion=<id, idle or still>
//          &look=<n> (the game's looks by phase, an entry that has them)
//   motion: without it the idle loop plays; motion=still = the still pose (the model as stored).
//   hd=1 / hd=0: High Grade (HD) on / off (without it: as the box was last left, else on). hdbase=<url of a folder of HD <key>.glb, with
//   manifest.json one level up>: only on a local server (localhost, 127.0.0.1), for tests.
//   key = manifest/monsters.json key (em011 = Rathalos, em011_e = Zenith Rathalos). The same in the hash works for
//   links: monsters.html#em011&motion=12 (or #m=em011&motion=12).
import { mountMonsterViewer, loadManifest, title } from './monster-viewer.js?v=9';

const $ = (id) => document.getElementById(id);

function linkParams() { // ?m=…&motion=…, and the same in the hash (#em011&motion=12) for links from other pages
  const q = new URLSearchParams(location.search);
  if (location.hash.length > 1) {
    for (const [k, v] of new URLSearchParams(location.hash.slice(1))) {
      if (v === '' && /^em\d{3}/.test(k)) q.set('m', k); else q.set(k, v);
    }
  }
  return q;
}
const q0 = linkParams();
let list = [];
const PICTURES = 2; // one more when the monster pictures are drawn again: browsers keep the old ones (the main site's js/models.js has the same)

const viewer = mountMonsterViewer(document.querySelector('.mm-viewer'), {
  pickLabel: 'Monster', heat: q0.get('heat'), boxes: q0.get('boxes') === '1', ground: q0.get('ground') !== '0',
  layers: q0.get('layers') !== '0',
  hd: q0.get('hd') === '1' ? true : q0.get('hd') === '0' ? false : undefined,
  hdBase: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && q0.get('hdbase') ? new URL(q0.get('hdbase'), location.href).href : undefined,
  dir: q0.get('dir') || undefined,
  status: document.body,
  onChange(q) { // the address, and the name in the panel's head and the tab
    history.replaceState(null, '', '?' + q);
    const e = viewer.entry();
    $('mm-what').textContent = title(e);
    document.title = title(e) + ' in 3D · Hunsterverse models';
  },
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
    img.src = 'thumb/monster/' + e.key + '.webp?v=' + PICTURES;
    b.appendChild(document.createElement('span')).className = 'mv-tile-name';
    b.lastChild.textContent = title(e);
    const i = b.appendChild(document.createElement('span'));
    i.className = 'mv-tile-id';
    i.textContent = '#' + e.id + (e.parts ? '' : ' · no parts');
    b.onclick = () => { viewer.show(e.key); $('content').querySelector('.mm-viewer').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  }
  if (!rows.length) grid.appendChild(document.createElement('li')).textContent = 'Nothing matches.';
}
$('b-q').addEventListener('input', renderBrowse);
for (const b of $('b-kinds').querySelectorAll('button')) b.onclick = () => { browse.k = b.dataset.k; renderBrowse(); };

// ---- start -------------------------------------------------------------------------------------------------
window.ready = loadManifest().then(async (man) => {
  list = man.monsters.slice().sort((a, b) => a.name.localeCompare(b.name) || a.form.localeCompare(b.form));
  viewer.setEntries(list);
  renderBrowse();
  return viewer.show(q0.get('m') || 'em011', { cls: q0.get('class'), state: q0.get('state'), part: q0.get('part'), motion: q0.get('motion'), look: q0.get('look') });
}).catch((e) => { viewer.info('The monster list could not be loaded (' + e.message + ').'); return false; });

window.addEventListener('hashchange', () => { // a link to another monster or motion on this page
  const q = linkParams();
  if (q.get('m') && list.length) viewer.show(q.get('m'), { motion: q.get('motion'), look: q.get('look') });
});

// for the screenshot and picture scripts: show, hoverAt, partPoint, setAnimate, setMotion, motions, current,
// stepAnimation, bones, bounds, view (and the rest of the viewer's API)
window.monsterPage = viewer;
