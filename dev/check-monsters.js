/* Checks monsters.html: what a monster opens with (its idle loop), in headless Chromium at 1280 and 390 px.
 *
 *   NODE_PATH=<folder with playwright> node dev/check-monsters.js
 *   MOTIONS=../hv-models-motions  HD=../hv-models-hd   checkouts that answer for the two other Pages sites
 *   WIDTH=390                                          one width only (run the two side by side: 2 minutes less)
 *   SHOTS=<folder>                                     keep a picture of each width
 *
 * Without a browser: every manifest entry has a picture, and its idle_motion is in its motion list with idle_from
 * and idle_frame inside it. In the browser: the idle loop plays from the start and is not in the address; the still
 * pose can be picked and linked (motion=still) and stays through a change of form; a link to a motion plays it, and
 * High Grade, Look and form keep it; another monster starts with its own idle loop; a fish loops from idle_from
 * without a jump, a motion that ends elsewhere is eased; reduced motion shows the picture's pose standing still, and
 * Play plays it; a motion file that does not load leaves the still pose and no error; no sideways scrolling.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const MOTIONS = path.resolve(process.env.MOTIONS || path.join(ROOT, '../hv-models-motions'));
const HD = path.resolve(process.env.HD || path.join(ROOT, '../hv-models-hd'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp',
  '.png': 'image/png', '.glb': 'model/gltf-binary' };
let failed = 0, passed = 0;
function check(ok, msg) { if (ok) passed++; else { failed++; console.log('FAIL ' + msg); } }
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
function file(dir, rel) {
  const f = path.resolve(dir, '.' + decodeURIComponent(rel));
  return f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
}

const entries = json(path.join(ROOT, 'manifest/monsters.json')).monsters;
for (const e of entries) {
  check(fs.existsSync(path.join(ROOT, 'thumb/monster', e.key + '.webp')), e.key + ': no picture');
  if (e.idle_motion == null) continue;
  const row = json(path.join(MOTIONS, 'motion', e.key + '.json')).motions.find((r) => r[0] === e.idle_motion);
  check(row && e.idle_from >= 0 && e.idle_from <= e.idle_frame && e.idle_frame < row[1], e.key + ': idle ' + [e.idle_motion, e.idle_from, e.idle_frame]);
}
check(entries.filter((e) => e.idle_motion == null).map((e) => e.key).join() === 'em056', 'only the Great Thunderbug (a swarm, one stored pose) has no idle loop');

(async () => {
  const { chromium } = require('playwright');
  const server = http.createServer((q, r) => {
    const p = new URL(q.url, 'http://x').pathname, f = file(ROOT, p);
    r.writeHead(f ? 200 : 404, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
    if (f) fs.createReadStream(f).pipe(r); else r.end();
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const PAGE = 'http://127.0.0.1:' + server.address().port + '/monsters.html';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  async function open(width, opts = {}) { // opts: reduced (motion), noBank (the keyframe files do not load)
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
    const pg = await ctx.newPage(), errors = [];
    pg.on('pageerror', (e) => errors.push(e.message));
    for (const [name, dir] of [['hv-models-motions', MOTIONS], ['hv-models-hd', HD]]) {
      await ctx.route('https://eclipseknight.github.io/' + name + '/**', (r) => {
        const p = new URL(r.request().url()).pathname, f = file(dir, p.slice(name.length + 1));
        if (!f || (opts.noBank && /\.bin$/.test(p))) return r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' });
        return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }, body: fs.readFileSync(f) });
      });
    }
    return { ctx, pg, errors };
  }
  // (a busy machine: a motion file later than the viewer's BANK_WAIT starts after 'ready')
  const ready = (pg) => pg.waitForFunction(() => document.body.dataset.ready === 'ok' && document.body.dataset.motion !== 'loading', null, { timeout: 60000 });
  const go = async (pg, q) => { await pg.goto('about:blank'); await pg.goto(PAGE + q + '&hd=0'); await ready(pg); }; // hd=0: the light models, drawn without a GPU here
  // what plays, the address, the picked option, and how far the bones are from the pose as stored
  const now = (pg) => pg.evaluate(() => {
    const v = window.monsterPage, q = new URLSearchParams(location.search);
    return { cur: v.current(), motion: q.get('motion'), key: q.get('m'), pick: document.getElementById('motion').value,
      play: document.getElementById('play').textContent, hd: v.hd().shown, look: v.look().n, frame: document.getElementById('frame').textContent,
      note: document.getElementById('motion-note').textContent, reach: v.bounds() };
  });
  const change = async (pg, id, value) => { // a control that loads files: until the viewer is ready again
    await pg.evaluate(() => { document.body.dataset.ready = ''; });
    if (typeof value === 'boolean') await pg.setChecked('#' + id, value); else await pg.selectOption('#' + id, value);
    await ready(pg);
  };

  for (const width of process.env.WIDTH ? [+process.env.WIDTH] : [1280, 390]) {
    const W = width + ' px: ';
    const { ctx, pg, errors } = await open(width);
    await go(pg, '?m=em011');
    const a = await now(pg);
    await pg.waitForTimeout(600);
    const b = await now(pg);
    check(a.cur && a.cur.value === 'idle' && a.cur.frames === 180 && !a.cur.paused && a.play === 'Pause' && b.cur.time !== a.cur.time, W + 'Rathalos opens with the idle loop playing: ' + JSON.stringify([a, b]));
    check(a.pick === 'idle' && a.motion === null, W + 'the list says so, the address needs no motion=: ' + a.pick + ' ' + a.motion);
    check(await pg.evaluate(() => /^Still pose$/.test(document.querySelector('#motion option').textContent)), W + 'the still pose is in the list');
    check(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), W + 'no sideways scrolling');
    check(await pg.evaluate(() => /\/em\w+\.webp\?v=\d+$/.test(document.querySelector('#b-grid img').src)), W + 'the pictures carry their version');
    if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'monsters-' + width + '.png') });

    await pg.selectOption('#motion', '');
    const s = await now(pg);
    check(!s.cur && s.motion === 'still' && Math.abs(s.reach - a.reach) > 0.5, W + 'the still pose can be picked: ' + JSON.stringify(s));
    await change(pg, 'mon', 'em011_e');
    const s2 = await now(pg);
    check(!s2.cur && s2.key === 'em011_e' && s2.motion === 'still', W + 'it stays through a change of form: ' + JSON.stringify(s2));
    await go(pg, '?m=em011&motion=still');
    check(!(await now(pg)).cur && (await now(pg)).pick === '', W + 'motion=still opens the still pose');

    await go(pg, '?m=em011&motion=12');
    const m = await now(pg);
    check(m.cur && m.cur.value === '12' && !m.cur.paused && m.motion === '12', W + 'a link to motion 12 plays it: ' + JSON.stringify(m));
    await change(pg, 'hd', m.hd !== 'hd');
    const h = await now(pg);
    check(h.cur && h.cur.value === '12' && h.hd !== m.hd, W + 'High Grade on or off keeps it: ' + JSON.stringify(h));
    await change(pg, 'mon', 'em011_e');
    const f = await now(pg);
    check(f.cur && f.cur.value === '12' && f.key === 'em011_e', W + 'another form keeps it: ' + JSON.stringify(f));
    await change(pg, 'mon', 'em001');
    const o = await now(pg);
    check(o.cur && o.cur.value === 'idle' && o.motion === null, W + 'another monster starts with its idle loop: ' + JSON.stringify(o));
    await go(pg, '?m=em011&motion=999');
    check(((await now(pg)).cur || {}).value === 'idle', W + 'a motion this monster has not: the idle loop');

    await go(pg, '?m=em103&motion=51');
    await pg.selectOption('#look', '1');
    const l = await now(pg);
    check(l.look === 1 && l.cur && l.cur.value === '51', W + 'another look keeps the motion: ' + JSON.stringify(l));

    // the loop's last frame is its first: Cephadrome from frame 90, Shagaru Magala eased
    for (const [key, frames] of [['em008', 360], ['em164', 128]]) {
      await go(pg, '?m=' + key);
      const d = await pg.evaluate(() => {
        const v = window.monsterPage, at = (t) => { v.stepAnimation(t); const r = v.bones(); const o = r.find((x) => x[0] === 2); return r.map((x) => [x[1] - o[1], x[2] - o[2], x[3] - o[3]]); };
        const n = v.current().frames, p = at(0), q = at(n / 30);
        return { n, gap: Math.max(...p.map((x, i) => Math.hypot(x[0] - q[i][0], x[1] - q[i][1], x[2] - q[i][2]))) };
      });
      check(d.n === frames && d.gap < 0.01, W + key + ' loops without a jump: ' + JSON.stringify(d));
    }
    check(!errors.length, W + 'no script errors: ' + errors.join(' / '));
    await ctx.close();

    const r = await open(width, { reduced: true });
    for (const key of ['em011', 'em008', 'em063']) {
      const e = entries.find((x) => x.key === key);
      await go(r.pg, '?m=' + key);
      await r.pg.waitForTimeout(300);
      const c = await now(r.pg);
      check(c.cur && c.cur.paused && Math.abs(c.cur.time * 30 - (e.idle_frame - e.idle_from)) < 0.01 && c.play === 'Play', W + key + ', reduced motion: the picture\'s pose, standing still: ' + JSON.stringify(c));
    }
    await r.pg.click('#play');
    check(!(await now(r.pg)).cur.paused, W + 'reduced motion: Play plays it');
    check(!r.errors.length, W + 'reduced motion: no script errors: ' + r.errors.join(' / '));
    await r.ctx.close();

    const n = await open(width, { noBank: true });
    await go(n.pg, '?m=em008');
    const c = await now(n.pg);
    check(!c.cur && c.pick === '' && c.motion === null && c.frame === '–' && !/could not/.test(c.note) && !n.errors.length, W + 'no motion file: the still pose, no error: ' + JSON.stringify([c, n.errors]));
    await n.ctx.close();
  }
  await browser.close();
  server.close();
  console.log(failed ? failed + ' failed, ' + passed + ' passed' : 'monsters OK (' + passed + ' checks)');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
