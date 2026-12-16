/* "View in 3D" for the Hunsterverse site: a tiny classic script; three.js and the models load only when the
   visitor presses the button.

     <script src="/js/hv-models/hv-models.js" data-base="https://<models site>/" defer></script>
     HvModels.button(parentElement, { slot: 'head', id: 1234 });          // armour piece (gender toggle shown)
     HvModels.button(parentElement, { slot: 'melee', id: 567 });           // weapon (melee|ranged)
     HvModels.button(parentElement, { set: { head: 1, chest: 2, arms: 3, waist: 4, legs: 5,
                                             weapon: ['melee', 567] } }, 'View set in 3D');

   viewer.js and vendor/ sit next to this file (their URL comes from this script's own src); data-base is
   where the models site serves armour/, weapon/ and manifest/ (default: the folder above this file). */
(function () {
  var script = document.currentScript;
  var here = script && script.src ? script.src.replace(/[^/]*$/, '') : '/';
  var base = (script && script.getAttribute('data-base')) || new URL('../', here).href;
  var viewerModule = null;
  var ARMOUR = { head: 1, chest: 1, arms: 1, waist: 1, legs: 1 };
  var CSS = '.hvm-panel{position:relative;width:100%;height:min(70vh,520px);margin:8px 0;border:1px solid #4a505c;' +
    'border-radius:6px;overflow:hidden;background:#1b1d22;color:#e8e2d0;font:13px system-ui,sans-serif}' +
    '.hvm-bar{position:absolute;top:6px;left:6px;right:6px;display:flex;flex-wrap:wrap;gap:6px;z-index:2}' +
    '.hvm-bar button{background:#2c3038;color:inherit;border:1px solid #4a505c;border-radius:4px;padding:6px 10px;' +
    'cursor:pointer;font:inherit}.hvm-bar button.on{background:#7a3b22;border-color:#c46a3a}' +
    '.hvm-close{margin-left:auto}.hvm-msg{position:absolute;bottom:6px;left:8px;right:8px;z-index:2;opacity:.85;' +
    'font-size:12px;pointer-events:none}.hvm-stage{position:absolute;inset:0}';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function style() {
    if (document.getElementById('hvm-style')) return;
    var s = el('style');
    s.id = 'hvm-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function load() {
    if (!viewerModule) viewerModule = import(here + 'viewer.js?v=2').catch(function (e) { viewerModule = null; throw e; });
    return viewerModule;
  }

  /** Opens a viewer panel after `anchor`; returns a Promise of { viewer, close }. */
  function open(anchor, spec, opts) {
    opts = opts || {};
    style();
    var panel = el('div', 'hvm-panel'), bar = el('div', 'hvm-bar'), stage = el('div', 'hvm-stage');
    var msg = el('div', 'hvm-msg', 'Loading the 3D viewer…');
    panel.appendChild(stage);
    panel.appendChild(bar);
    panel.appendChild(msg);
    anchor.insertAdjacentElement('afterend', panel);
    return load().then(function (m) {
      var v = m.createViewer(stage, { base: opts.base || base, gender: opts.gender });
      var genders = {};
      function report(r) {
        if (!r || r.message === 'superseded') return;
        msg.textContent = r.ok ? (r.message || 'Drag to turn, wheel or pinch to zoom.') : 'No 3D model: ' + r.message;
        genders.m && genders.m.classList.toggle('on', v.gender === 'm');
        genders.f && genders.f.classList.toggle('on', v.gender === 'f');
      }
      if (spec.set || ARMOUR[spec.slot]) {
        ['m', 'f'].forEach(function (g) {
          var b = el('button', null, g === 'm' ? 'Male' : 'Female');
          b.type = 'button';
          b.onclick = function () { v.setGender(g).then(report); };
          bar.appendChild(b);
          genders[g] = b;
        });
      }
      var reset = el('button', null, 'Reset view');
      reset.type = 'button';
      reset.onclick = function () { v.resetView(); };
      bar.appendChild(reset);
      var dl = el('button', null, 'Download for Blender (.glb)'), busy = false;
      dl.type = 'button';
      dl.title = 'The model on show as a .glb file: in Blender, File > Import > glTF 2.0';
      dl.onclick = function () {   // export-glb.js loads on the first press
        if (busy) return;
        busy = true;
        dl.textContent = 'Preparing…';
        var name = spec.set ? 'Set' : spec.slot + ' ' + spec.id + (ARMOUR[spec.slot] ? ' ' + v.gender : '');
        Promise.all([import(here + 'export-glb.js?v=1'), v.exportGlb({ name: name })]).then(function (r) {
          r[0].saveBlob(r[1], r[0].fileName(name), panel);
          msg.textContent = 'Saved ' + r[0].fileName(name) + '. In Blender: File > Import > glTF 2.0.';
        }, function (e) { msg.textContent = 'The file could not be made (' + e.message + ').'; })
          .then(function () { busy = false; dl.textContent = 'Download for Blender (.glb)'; });
      };
      bar.appendChild(dl);
      var close = el('button', 'hvm-close', 'Close');
      close.type = 'button';
      bar.appendChild(close);
      function shut() { v.dispose(); panel.remove(); if (opts.onClose) opts.onClose(); }
      close.onclick = shut;
      msg.textContent = 'Loading the model…';
      var p = spec.set ? v.showSet(spec.set) : ARMOUR[spec.slot] ? v.showPiece(spec.slot, spec.id, opts.gender)
        : v.showWeapon(spec.slot, spec.id);
      p.then(report, function (e) { msg.textContent = 'Could not load the model (' + e.message + ').'; });
      return { viewer: v, close: shut };
    }, function (e) {
      msg.textContent = 'Could not load the 3D viewer (' + e.message + ').';
      throw e;
    });
  }

  /** Adds a "View in 3D" button to parent; pressing it opens (or closes) the viewer below it. */
  function button(parent, spec, label, opts) {
    var b = el('button', 'hvm-open', label || 'View in 3D');
    b.type = 'button';
    var current = null;
    b.onclick = function () {
      if (current) { current.then(function (c) { c.close(); }); return; }
      b.disabled = true;
      current = open(b, spec, Object.assign({}, opts, { onClose: function () { current = null; } }));
      current.then(function () { b.disabled = false; }, function () { b.disabled = false; current = null; });
    };
    parent.appendChild(b);
    return b;
  }

  window.HvModels = { button: button, open: open, base: base };
})();
