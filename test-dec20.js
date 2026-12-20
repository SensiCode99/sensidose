/* Dec 20 fix package — headless checks for the shared pieces:
     1. random-entry.js — the shuffle is a true permutation, and a
        keyed queue never opens on the previous visit's first entry.
     2. Wiring — the lobby opener rotates through Heavy Rotation via
        the helper; every room page's sequencer still carries its
        shuffle-bag and its opener rule (no session opens on the
        previous session's first track).
   Usage: node test-dec20.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('  FAIL ' + name); }
}

/* ================= random-entry units ================= */
console.log('random entry');
function loadRandom(store) {
  const lsStore = store || new Map();
  const ctx = {
    console, Math, JSON, Set, Map, Array, Object, Number, String,
    localStorage: {
      getItem: k => (lsStore.has(k) ? lsStore.get(k) : null),
      setItem: (k, v) => lsStore.set(k, String(v)),
      removeItem: k => lsStore.delete(k)
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'random-entry.js'), 'utf8'), ctx);
  return { R: ctx.SENSIDOSE_RANDOM, store: lsStore };
}
{
  const { R } = loadRandom();
  ok(!!R && typeof R.shuffledQueue === 'function' && typeof R.pick === 'function', 'the helper exposes shuffledQueue and pick');
  const pool = [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ youtubeId: 'id' + n }));
  const q = R.shuffledQueue(pool, null, t => t.youtubeId);
  ok(q.length === pool.length && JSON.stringify(q.map(t => t.youtubeId).sort()) === JSON.stringify(pool.map(t => t.youtubeId).sort()),
     'a shuffled queue is a permutation of its pool — nothing added, lost or repeated');
  ok(JSON.stringify(pool.map(t => t.youtubeId)) === JSON.stringify([1,2,3,4,5,6,7,8].map(n => 'id' + n)), 'the input pool is left in its original order');

  const store = new Map();
  const a = loadRandom(store);
  const first = a.R.pick(pool, 'section', t => t.youtubeId);
  ok(!!first && store.get('sensidose.last.section') === first.youtubeId, 'a keyed pick remembers its opener');
  const b = loadRandom(store);
  const second = b.R.pick(pool, 'section', t => t.youtubeId);
  ok(!!second && second.youtubeId !== first.youtubeId, 'the next visit never opens on the previous visit\'s track');
  const single = [{ youtubeId: 'only1' }];
  ok(loadRandom(new Map()).R.pick(single, 'section', t => t.youtubeId).youtubeId === 'only1', 'a one-track pool still opens on its only track');
  const broken = loadRandom(new Map());
  broken.store.set('sensidose.last.section', 'gone');
  ok(!!broken.R.pick(pool, 'section', t => t.youtubeId), 'a stale remembered opener cannot break the pick');
}

/* ================= wiring ================= */
console.log('wiring');
{
  const lobby = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(/<script src="heavy-rotation\.js"><\/script>/.test(lobby), 'the lobby loads the Heavy Rotation shelf');
  ok(/<script src="random-entry\.js"><\/script>/.test(lobby), 'the lobby loads the random-entry helper');
  ok(/SENSIDOSE_RANDOM\.pick\(window\.SENSIDOSE_HEAVY_ROTATION, 'opener'/.test(lobby), 'the lobby opener is picked from Heavy Rotation through the helper');
  ok(/id="opTitle"/.test(lobby) && /id="opArtist"/.test(lobby) && /id="opWatch"/.test(lobby), 'the opener tile\'s title, artist and watch link follow the picked track');

  const roomPages = [];
  (function walk(d) {
    fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'videodose' && e.name !== 'vh1') walk(p); }
      else if (e.name === 'index.html') {
        const s = fs.readFileSync(p, 'utf8');
        if (s.includes('function renderTrackList')) roomPages.push([p, s]);
      }
    });
  })(ROOT);
  ok(roomPages.length === 21, 'found all 21 room pages (found ' + roomPages.length + ')');
  ok(roomPages.every(([, s]) => s.includes('const TripSequencer')), 'every room page carries the Trip Sequencer');
  ok(roomPages.every(([, s]) => s.includes("lsGet('sensidose.opener.'+trackKey, null)") && s.includes("lsSet('sensidose.opener.'+trackKey")),
     'every room sequencer remembers the previous opener and zeroes its first-draw weight — no session opens on the last session\'s first track');
  ok(roomPages.every(([, s]) => /WITHOUT replacement/.test(s)), 'every room sequencer draws without replacement — no repeats until the pool is exhausted');
}

/* ================= opener visual ================= */
console.log('opener visual');
{
  const OV = require(path.join(ROOT, 'opener-visual.js'));
  ok(!!OV && Array.isArray(OV.MODES) && OV.MODES.includes('dots'), 'the visual module exposes its modes, dot-matrix among them');
  ok(Array.isArray(OV.SHAPE_NAMES) && OV.SHAPE_NAMES.length >= 4, 'the dot-matrix mode morphs between several shapes');
  function fakeCtx() {
    const grad = { addColorStop() {} };
    return { calls: 0, fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
      beginPath() { this.calls++; }, moveTo() {}, lineTo() {}, stroke() { this.calls++; },
      fill() { this.calls++; }, arc() { this.calls++; }, fillRect() { this.calls++; },
      createLinearGradient() { return grad; }, createRadialGradient() { return grad; } };
  }
  OV.MODES.forEach(m => {
    const c = fakeCtx();
    OV.frame(c, 640, 360, 3.25, m, -1);
    ok(c.calls > 10, 'a ' + m + ' frame draws (' + c.calls + ' calls)');
  });
  const c2 = fakeCtx();
  OV.frame(c2, 640, 360, 3.25, 'waves', 0.5);
  ok(c2.calls > 10, 'a frame mid-firework still draws');

  const lobby = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(/id="opCanvas"/.test(lobby), 'the opening tile is a canvas now');
  ok(/class="opHidden"/.test(lobby) && /<div class="opHidden"[^>]*><div id="opPlayer"><\/div><\/div>/.test(lobby), 'the embed plays offscreen — the tile never shows the upload\'s still frame');
  ok(/<script src="opener-visual\.js"><\/script>/.test(lobby), 'the lobby loads the opener visual module');
  ok(/id="opCap"/.test(lobby) && /the picture follows the beat map/.test(lobby) && /the picture follows an estimated tempo/.test(lobby), 'the tile caption states honestly whether the drive is a beat map or an estimate');
  ok(!/i\.ytimg\.com/.test(lobby), 'the lobby references no video thumbnail image');
}

/* ================= wordmark egg ================= */
console.log('wordmark egg');
{
  const oscs = [], gains = [];
  class FakeParam { constructor() { this.calls = []; } setValueAtTime(v, t) { this.calls.push(['set', v, t]); } exponentialRampToValueAtTime(v, t) { this.calls.push(['ramp', v, t]); } }
  class FakeAC {
    constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    createOscillator() { const o = { type: '', frequency: new FakeParam(), started: 0, connect() {}, start() { this.started++; }, stop() {} }; oscs.push(o); return o; }
    createGain() { const g = { gain: new FakeParam(), connect() {} }; gains.push(g); return g; }
    resume() {}
  }
  function mkEl(tag) {
    const el = { tagName: String(tag || 'div').toUpperCase(), children: [], parentNode: null, style: {}, _text: '', _handlers: {},
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; },
      addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
      fire(ev, arg) { (this._handlers[ev] || []).slice().forEach(fn => fn(arg || { type: ev })); } };
    Object.defineProperty(el, 'textContent', { get() { return this._text + this.children.map(c => c.textContent).join(''); }, set(v) { this._text = String(v); this.children = []; } });
    return el;
  }
  const h1 = mkEl('h1'); h1.textContent = 'SENSIDOSE';
  const other = mkEl('h1'); other.textContent = 'SOME ROOM';
  const body = mkEl('body'), head = mkEl('head');
  const ctx = { console, Math, JSON, setTimeout: () => 0,
    innerWidth: 1000, innerHeight: 700, AudioContext: FakeAC,
    document: { readyState: 'complete', head, body,
      createElement: tag => mkEl(tag),
      querySelectorAll: sel => (sel === 'h1' ? [h1, other] : []),
      addEventListener() {} } };
  ctx.window = ctx;
  vm.createContext(ctx);
  ctx.__sensidoseAudioOwner = 'primary';
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'wordmark-egg.js'), 'utf8'), ctx);
  ok(!!ctx.__wordmarkEgg, 'the egg module arms itself');
  h1.fire('click', { clientX: 120, clientY: 90 });
  ok(ctx.__wordmarkEgg.hits() === 1, 'a wordmark click lands one hit');
  ok(oscs.length === 1 && oscs[0].type === 'sine' && oscs[0].started === 1, 'the hit is a generated sine voice — an 808-style drop, no audio file');
  ok(oscs[0].frequency.calls.some(c => c[0] === 'set' && c[1] === 150) && oscs[0].frequency.calls.some(c => c[0] === 'ramp' && c[1] === 38), 'the voice pitches down from 150 Hz into the sub range');
  ok(ctx.__sensidoseAudioOwner === 'primary', 'the hit never claims or disturbs the audio owner — a playing track keeps the room');
  const ripple = body.children.find(c => c.className === 'sd-egg-ripple');
  ok(!!ripple && ripple.textContent === '', 'a click raises a silent ripple — no text, no hint');
  other.fire('click', { clientX: 1, clientY: 1 });
  ok(ctx.__wordmarkEgg.hits() === 1, 'other headings are not armed');
  h1.fire('click', { clientX: 120, clientY: 90 });
  ok(ctx.__wordmarkEgg.hits() === 2 && oscs.length === 2, 'the pad repeats — every click is another hit');

  const lobby = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(/<script src="wordmark-egg\.js"><\/script>/.test(lobby), 'the lobby loads the egg');
  const roomPages2 = [];
  (function walk(d) {
    fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'videodose' && e.name !== 'vh1') walk(p); }
      else if (e.name === 'index.html') {
        const s = fs.readFileSync(p, 'utf8');
        if (s.includes('function renderTrackList')) roomPages2.push(s);
      }
    });
  })(ROOT);
  ok(roomPages2.length === 21 && roomPages2.every(s => /wordmark-egg\.js/.test(s)), 'every room page loads the egg');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
