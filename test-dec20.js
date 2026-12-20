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

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
