/* Resynthesis saver forms — headless stub harness for the Pulse
   screensaver's morphing layer in the two Pulse rooms
   (ecstasy/dance, shrooms/matrix). Drives the pages' real inline
   scripts in a vm with a fake DOM and walks the contract:
   the layer ships in both Pulse rooms and nowhere else (negative
   control: a non-Pulse room), the sampler is a pure function of
   (track, phase) — same track and phase, same sky, every time —
   the estimated cap holds at 0.45 whenever the live clock is not
   a verified beat map, the adaptive-quality EMA sheds density on
   sustained slow frames, the saver still toggles by hand and exits
   on any input, a full idle minute while a track plays engages
   it on its own, the honesty caption appears exactly while the
   clock is unmapped, and the forms actually paint while the saver
   is on. Reduced-motion mode (SENSI_RM=1): the saver never
   auto-engages, and a manual entry paints one still frame and
   never animates.
   Usage: node test-saver-forms.js  ·  SENSI_RM=1 node test-saver-forms.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const RM = process.env.SENSI_RM === '1';
const DANCE = path.join(ROOT, 'ecstasy', 'dance', 'index.html');
const MATRIX = path.join(ROOT, 'shrooms', 'matrix', 'index.html');
const CHILL = path.join(ROOT, 'weed', 'chill', 'index.html');
const LIB = path.join(ROOT, 'library.js');

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('  FAIL ' + name); }
}

/* ---------------- static checks ---------------- */
function inlineScripts(html) {
  const out = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
  let m; while ((m = re.exec(html))) out.push(m[1]);
  return out;
}
const danceHtml = fs.readFileSync(DANCE, 'utf8');
const matrixHtml = fs.readFileSync(MATRIX, 'utf8');
const chillHtml = fs.readFileSync(CHILL, 'utf8');

for (const [label, html] of [['dance', danceHtml], ['matrix', matrixHtml]]) {
  ok(html.includes('id="saverForms"'), label + ': the forms canvas is in the page');
  ok(html.includes('id="saverMode"'), label + ': the honesty line element is in the page');
  ok(html.includes('PULSE SCREENSAVER — RESYNTHESIS FORMS'), label + ': the forms module ships');
  ok(html.includes('SAVER_IDLE_MS = 60000'), label + ': the idle threshold is one minute');
  ok(html.includes('estimated tempo — not beat-mapped'), label + ': the house honesty wording ships');
  ok(html.includes('function saverFormsStill'), label + ': the reduced-motion still frame ships');
}
{
  const norm = s => s.replace(/window\.PAGE = \{[^}]*\};/, 'window.PAGE = {};');
  ok(JSON.stringify(inlineScripts(danceHtml).map(norm)) === JSON.stringify(inlineScripts(matrixHtml).map(norm)),
     'dance and matrix carry the identical saver code');
}
ok(!chillHtml.includes('saverForms'), 'negative control: a non-Pulse room page carries none of it');

/* ---------------- fake DOM ---------------- */
function makeCtx() {
  const calls = [];
  const grad = { addColorStop() {} };
  return {
    calls, fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', globalAlpha: 1,
    font: '', textAlign: '', globalCompositeOperation: 'source-over',
    save() {}, restore() {}, setTransform() {},
    beginPath() { calls.push('beginPath'); },
    closePath() { calls.push('closePath'); },
    moveTo() {}, lineTo() {},
    stroke() { calls.push('stroke'); },
    fill() { calls.push('fill'); },
    arc() { calls.push('arc'); },
    ellipse() { calls.push('ellipse'); },
    fillRect() { calls.push('fillRect'); },
    clearRect() { calls.push('clearRect'); },
    fillText() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; }
  };
}
class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = { setProperty() {}, getPropertyValue() { return ''; }, removeProperty() {} };
    this.attrs = {};
    this.dataset = {};
    this._text = '';
    this._html = '';
    this.id = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.width = 0; this.height = 0;
    this._handlers = {};
    this._ctx = makeCtx();
    this._qs = {};
    const set = new Set();
    this._classSet = set;
    this.classList = {
      add: (...cs) => cs.forEach(c => set.add(c)),
      remove: (...cs) => cs.forEach(c => set.delete(c)),
      contains: c => set.has(c),
      toggle: (c, force) => {
        const want = force === undefined ? !set.has(c) : !!force;
        if (want) set.add(c); else set.delete(c);
        return want;
      }
    };
  }
  get className() { return [...this._classSet].join(' '); }
  set className(v) { this._classSet.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => this._classSet.add(c)); }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); if (v === '') this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c) { c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); return c; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); }
  removeEventListener() {}
  fire(ev, arg) { (this._handlers[ev] || []).slice().forEach(fn => fn(arg || { type: ev, preventDefault() {}, stopPropagation() {} })); }
  click() { this.fire('click'); }
  focus() {} blur() {}
  querySelector(sel) { return this._qs[sel] || (this._qs[sel] = new El('div')); }
  querySelectorAll() { return []; }
  getContext() { return this._ctx; }
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; }
  closest() { return null; }
  scrollIntoView() {}
}

/* ---------------- the world ---------------- */
function buildWorld(pageFile) {
  const byId = {};
  const mk = (id, tag) => { const el = new El(tag); el.id = id; byId[id] = el; return el; };
  const body = mk('__body', 'body'); body.id = '';
  const docEl = mk('__html', 'html'); docEl.id = '';
  const docListeners = {};
  const document = {
    body, documentElement: docEl,
    fullscreenElement: null, hidden: false, title: '',
    getElementById(id) { return byId[id] || mk(id, /bg|npc|saverForms|rideCv/.test(id) ? 'canvas' : 'div'); },
    querySelector(sel) {
      if (sel === 'body') return body;
      if (sel.startsWith('#')) return document.getElementById(sel.slice(1));
      return byId['q:' + sel] || mk('q:' + sel, 'div');
    },
    querySelectorAll() { return []; },
    createElement(tag) { return new El(tag); },
    addEventListener(ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); },
    removeEventListener() {}
  };
  const intervals = [], timeouts = [];
  let rafCb = null;
  const store = () => {
    const m = {};
    return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, clear: () => { Object.keys(m).forEach(k => delete m[k]); } };
  };
  const sandbox = {
    console, document,
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    localStorage: store(), sessionStorage: store(),
    location: { href: 'https://sensidose.sensicode99.com/ecstasy/dance/', search: '', hash: '', reload() {} },
    history: { replaceState() {}, pushState() {} },
    navigator: { userAgent: 'node-harness', language: 'en' },
    URLSearchParams, URL,
    performance: { now: () => sandbox.__perfNow },
    matchMedia: q => ({ matches: RM && /reduced/.test(q), addEventListener() {}, addListener() {} }),
    requestAnimationFrame: cb => { rafCb = cb; return 1; },
    cancelAnimationFrame() {},
    setTimeout: (fn, ms) => { timeouts.push({ fn, ms, cleared: false }); return timeouts.length; },
    clearTimeout: id => { if (timeouts[id - 1]) timeouts[id - 1].cleared = true; },
    setInterval: (fn, ms) => { intervals.push({ fn, ms, cleared: false }); return intervals.length; },
    clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].cleared = true; },
    fetch: () => Promise.resolve({ ok: true, json: async () => ({}), text: async () => '' }),
    WebSocket: class { constructor() { this.readyState = 0; } addEventListener() {} send() {} close() {} },
    Image: class { constructor() { this.style = {}; } },
    addEventListener() {}, removeEventListener() {},
    __fakeNow: 1000000, __perfNow: 0
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  const run = code => vm.runInContext(code, ctx, { filename: 'page.js' });
  run('Date.now = function(){ return __fakeNow; };');

  const html = fs.readFileSync(pageFile, 'utf8');
  run(fs.readFileSync(LIB, 'utf8'));
  const loadErrors = [];
  inlineScripts(html).forEach((b, i) => {
    try { run(b); } catch (e) { loadErrors.push('block ' + i + ': ' + e.message); }
  });
  return {
    sandbox, run, byId, intervals, timeouts, loadErrors,
    fireDoc(ev, arg) { (docListeners[ev] || []).slice().forEach(fn => fn(arg || { type: ev, preventDefault() {}, stopPropagation() {} })); },
    fireIntervals() { intervals.filter(t => !t.cleared).forEach(t => { try { t.fn(); } catch (e) { loadErrors.push('interval ' + t.ms + 'ms: ' + e.message); } }); },
    stepFrame(ts) { sandbox.__perfNow = ts; const cb = rafCb; rafCb = null; if (cb) cb(ts); },
    saverCtx() { return document.getElementById('saverForms')._ctx; }
  };
}

/* ---------------- behavioral suite ---------------- */
const W = buildWorld(DANCE);
const run = W.run;
ok(W.loadErrors.length === 0, 'the dance page scripts load clean' + (W.loadErrors.length ? ' — ' + W.loadErrors.join(' · ') : ''));
ok(run('PULSE_ON') === true, 'Pulse is on in the dance room');
ok(run("document.getElementById('saverBtn').style.display") === '', 'the saver button is shown in a Pulse room');

/* the sampler: pure, deterministic, beat-driven */
run("var F = saverFormsBuild({ id: 'harness-track', title: 'T', artist: 'A', phase: 'peak', energy: 3 });");
ok(run('!!F') === true, 'forms build from a track');
{
  const a = run("JSON.stringify(saverFormsSample(F, 100.3, true))");
  const b = run("JSON.stringify(saverFormsSample(F, 100.3, true))");
  ok(a === b, 'same track, same phase: the sample is identical');
  run("var F2 = saverFormsBuild({ id: 'harness-track', title: 'T', artist: 'A', phase: 'peak', energy: 3 });");
  ok(run("JSON.stringify(saverFormsSample(F2, 100.3, true))") === a, 'a rebuild from the same track key is identical');
  ok(run("JSON.stringify(saverFormsSample(F, 101.3, true))") !== a, 'one beat later the forms have moved');
  ok(run('saverFormsSample(F, null, true)') === null, 'no phase, no sample');
}
/* the estimated cap */
{
  const mapped = run('saverFormsSample(F, 100.3, true)');
  const est = run('saverFormsSample(F, 100.3, false)');
  ok(est.cap === 0.45, 'unmapped sample carries the estimated cap 0.45');
  ok(est.intensity <= 0.45, 'unmapped intensity never exceeds the cap');
  ok(mapped.intensity > est.intensity, 'a beat-mapped track runs at fuller drama than the cap allows');
}
/* adaptive quality: sustained slow frames shed density */
run('var Q = saverFormsBuild({ id: "harness-track", phase: "peak", energy: 3 }); for (let i = 0; i < 45; i++) saverFormsNoteFrame(Q, 40);');
ok(run('Q.quality') === 0.6, 'sustained 40ms frames step quality down to 0.6');
ok(run('saverFormsSample(Q, 100.3, true).counts.cloud') < run('saverFormsSample(F, 100.3, true).counts.cloud'),
   'lower quality draws fewer cloud points — counts only, positions untouched');

if (!RM) {
  /* manual toggle + instant exit on input */
  run("document.getElementById('saverBtn').click()");
  ok(run('saverOn') === true, 'the saver button engages the saver');
  ok(run("document.body.classList.contains('saver')") === true, 'the body wears the saver class');
  W.fireDoc('keydown');
  ok(run('saverOn') === false, 'any keypress exits the saver at once');

  /* idle auto-engage: a full minute of quiet while a track plays */
  run("state.order = [{ title: 'T', artist: 'A', id: 'harness-track', phase: 'peak', energy: 3, bpm: 120, beatOffset: 0 }]; state.idx = 0; state.playing = true;");
  W.fireDoc('pointerdown');                       /* a touch: the idle clock restarts */
  W.sandbox.__fakeNow += 30000; W.fireIntervals();
  ok(run('saverOn') === false, 'thirty idle seconds is not enough');
  W.sandbox.__fakeNow += 31000; W.fireIntervals();
  ok(run('saverOn') === true, 'a full idle minute while playing engages the saver');

  /* honesty caption: unmapped clock → the line shows; mapped → it clears */
  ok(run("document.getElementById('saverMode').textContent") === 'estimated tempo — not beat-mapped',
     'unmapped clock: the caption says estimated tempo — not beat-mapped');
  run('beatAnchor.bpm = 120; beatAnchor.offset = 0; beatAnchor.pos = 5; beatAnchor.at = performance.now();');
  W.stepFrame(1000); W.stepFrame(1016);
  ok(run('beatPhaseMapped') === true, 'the beat clock reports a verified map once anchored');
  W.fireIntervals();
  ok(run("document.getElementById('saverMode').textContent") === '', 'mapped clock: the caption clears');

  /* the forms actually paint while the saver is on */
  W.stepFrame(1032); W.stepFrame(1048);
  const calls = W.saverCtx().calls;
  ok(calls.includes('arc'), 'the point cloud paints (arc calls on the forms canvas)');
  ok(calls.includes('stroke'), 'the wireframe forms paint (stroke calls on the forms canvas)');

  /* pause: the clock settles and the forms hold their pose */
  run('state.playing = false;');
  W.stepFrame(1064); W.stepFrame(1080);
  const held = run('saverForms && saverForms.lastPhase');
  W.stepFrame(1096);
  ok(run('saverForms && saverForms.lastPhase') === held && held !== null, 'paused: the forms hold the last beat pose');

  /* tap exits, past the engage grace */
  W.sandbox.__fakeNow += 1000;
  W.fireDoc('pointerdown');
  ok(run('saverOn') === false, 'a tap exits the saver');
} else {
  /* reduced motion: never self-engages; manual entry = one still frame */
  run("state.order = [{ title: 'T', artist: 'A', id: 'harness-track', phase: 'peak', energy: 3, bpm: 120, beatOffset: 0 }]; state.idx = 0; state.playing = true;");
  W.sandbox.__fakeNow += 180000; W.fireIntervals();
  ok(run('saverOn') === false, 'reduced motion: three idle minutes never engage the saver');
  run("document.getElementById('saverBtn').click()");
  ok(run('saverOn') === true, 'reduced motion: the saver still opens by hand');
  const calls = W.saverCtx().calls;
  ok(calls.includes('arc') && calls.includes('stroke'), 'reduced motion: one still frame of the forms is painted');
  const n = calls.length;
  W.fireIntervals(); W.stepFrame(2000); W.stepFrame(2016);
  ok(W.saverCtx().calls.length === n, 'reduced motion: nothing animates — the frame stays exactly as painted');
  W.fireDoc('keydown');
  ok(run('saverOn') === false, 'reduced motion: a keypress still exits at once');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed' + (RM ? ' (reduced motion)' : ''));
process.exit(failed ? 1 : 0);
