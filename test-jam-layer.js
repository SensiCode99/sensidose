/* Jam layer — headless stub harness.
   Drives the real jam-layer.js in a vm with a fake DOM and a fake
   WebAudio graph, and walks the contract: off by default (nothing
   but the pill, no audio context), on by the toggle (panel, room
   key lock, latency line), the musical math (degree -> midi per
   scale, snap-to-scale with no wrong notes), typing (tap = note,
   hold = chord bloom, ignored while typing in form fields and
   while the layer is off), the piano (off-scale keys snap), the
   mouse stage (bass / chord stab / percussion, per-trigger
   tuning), room defaults (PAGE-pinned rooms, hash rooms, moods,
   the lobby default), and the page wiring (the player pages and
   the VideoDose channel carry the module; the vh1 redirect stub
   does not). */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const PAGES_PRESENT = [
  'index.html',
  'weed/chill/index.html', 'weed/groovin/index.html', 'weed/thug-life/index.html',
  'ecstasy/dance/index.html', 'ecstasy/floored/index.html', 'ecstasy/rolling-balls/index.html',
  'shrooms/matrix/index.html', 'shrooms/shaman/index.html', 'shrooms/space/index.html',
  'lsd/calm/index.html', 'lsd/trippy/index.html', 'lsd/rockstar/index.html',
  'secret/negative-harmony/index.html', 'secret/hypnagogia/index.html',
  'secret/stillpoint/index.html', 'secret/second-wind/index.html',
  'stash/index.html', 'videodose/index.html'
];
/* vh1/index.html is a redirect stub to videodose/, not a page —
   it never renders, so it stays unwired on purpose. */
const PAGES_ABSENT = ['vh1/index.html'];

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('  FAIL ' + name); }
}

/* ---------------- fake DOM ---------------- */
class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.attrs = {};
    this._text = '';
    this.id = '';
    this.type = '';
    this.value = '';
    this.isContentEditable = false;
    this._handlers = {};
    const set = new Set();
    this._classSet = set;
    this.classList = {
      add: (...cs) => cs.forEach(c => set.add(c)),
      remove: (...cs) => cs.forEach(c => set.delete(c)),
      contains: c => set.has(c),
      toggle: (c, force) => {
        const want = (typeof force === 'boolean') ? force : !set.has(c);
        if (want) set.add(c); else set.delete(c);
        return want;
      }
    };
  }
  get className() { return [...this._classSet].join(' '); }
  set className(v) { this._classSet.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => this._classSet.add(c)); }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  remove() {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
      this.parentNode = null;
    }
  }
  addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); }
  removeEventListener(type, fn) { const a = this._handlers[type] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
  fire(type, ev) {
    ev = ev || {};
    if (!('target' in ev)) ev.target = this;
    if (!ev.stopPropagation) ev.stopPropagation = () => {};
    if (!ev.preventDefault) ev.preventDefault = () => {};
    (this._handlers[type] || []).slice().forEach(fn => fn(ev));
  }
}
function walk(el, pred, out) {
  out = out || [];
  if (pred(el)) out.push(el);
  (el.children || []).forEach(c => walk(c, pred, out));
  return out;
}
function byClass(root, cls) { return walk(root, e => e.classList && e.classList.contains(cls)); }
function byTag(root, tag) { return walk(root, e => e.tagName === tag); }

/* ---------------- fake WebAudio ---------------- */
function makeParam() {
  return {
    value: 0,
    setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; },
    cancelScheduledValues() {}
  };
}
class FakeAudioContext {
  constructor(opts) {
    this.opts = opts || {};
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.state = 'running';
    this.destination = {};
    this.outputLatency = 0.012;
    this.started = [];   /* { type, freq } per oscillator start */
    FakeAudioContext.instances.push(this);
  }
  resume() { this.state = 'running'; }
  createGain() { return { gain: makeParam(), connect() {}, disconnect() {} }; }
  createOscillator() {
    const osc = {
      type: 'sine',
      frequency: makeParam(),
      detune: makeParam(),
      connect() {},
      start: () => { this.started.push({ type: osc.type, freq: osc.frequency.value }); },
      stop() {}
    };
    return osc;
  }
  createBiquadFilter() { return { type: 'lowpass', frequency: makeParam(), Q: makeParam(), connect() {} }; }
  createDynamicsCompressor() {
    return { threshold: makeParam(), knee: makeParam(), ratio: makeParam(),
             attack: makeParam(), release: makeParam(), connect() {} };
  }
  createDelay() { return { delayTime: makeParam(), connect() {} }; }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { return { buffer: null, connect() {}, start() {}, stop() {} }; }
}
FakeAudioContext.instances = [];
const freqToMidi = f => Math.round(69 + 12 * Math.log2(f / 440));

/* ---------------- scenario runner ---------------- */
function loadJam(opts) {
  opts = opts || {};
  FakeAudioContext.instances = [];
  const body = new El('body'), head = new El('head');
  const documentStub = new El('#document');
  documentStub.body = body;
  documentStub.head = head;
  documentStub.fullscreenElement = null;
  documentStub.hidden = false;
  documentStub.createElement = tag => new El(tag);
  documentStub.createTextNode = text => { const n = new El('#text'); n._text = String(text); return n; };
  let nowMs = 0;
  const timers = [];
  const sandbox = {
    console,
    document: documentStub,
    location: { hash: opts.hash || '' },
    AudioContext: FakeAudioContext,
    performance: { now: () => nowMs },
    setTimeout(fn, ms) { const t = { fn, at: nowMs + (ms || 0), cleared: false }; timers.push(t); return t; },
    clearTimeout(t) { if (t) t.cleared = true; },
    _handlers: {},
    addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); },
    removeEventListener(type, fn) { const a = this._handlers[type] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    fire(type, ev) {
      ev = ev || {};
      if (!ev.stopPropagation) ev.stopPropagation = () => {};
      if (!ev.preventDefault) ev.preventDefault = () => {};
      (this._handlers[type] || []).slice().forEach(fn => fn(ev));
    }
  };
  sandbox.window = sandbox;
  if (opts.page) sandbox.PAGE = opts.page;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'jam-layer.js'), 'utf8'), sandbox);
  return {
    sandbox, document: documentStub, body,
    jam: sandbox.__sensidoseJam,
    ctx() { return FakeAudioContext.instances[0] || null; },
    advance(ms) {
      nowMs += ms;
      timers.filter(t => !t.cleared && t.at <= nowMs)
        .forEach(t => { t.cleared = true; t.fn(); });
    },
    midis() { const c = this.ctx(); return c ? c.started.map(s => freqToMidi(s.freq)) : []; }
  };
}
function keyEvent(code, target) {
  return { code, target: target || null, repeat: false, metaKey: false, ctrlKey: false, altKey: false,
           preventDefault() {}, stopPropagation() {} };
}

/* =============== scenario 1: off by default, room lock =============== */
console.log('scenario: boot on a room page — off, locked to the room');
{
  const s = loadJam({ page: { room: 'weed/chill', trackKey: 'weed/chill', path: 'weed/chill/' } });
  ok(byClass(s.body, 'sdj-toggle').length === 1, 'the Jam pill is mounted');
  const idlePanel = byClass(s.body, 'sdj-panel')[0];
  ok(idlePanel && idlePanel.style.display === 'none' && byClass(s.body, 'sdj-wkey').length === 0,
     'the panel sits hidden and unbuilt before first use');
  ok(s.jam.isEnabled() === false, 'the layer starts off');
  ok(FakeAudioContext.instances.length === 0, 'no audio context is created while off');
  s.sandbox.fire('keydown', keyEvent('KeyQ', s.body));
  ok(FakeAudioContext.instances.length === 0, 'typing does nothing while off');

  byClass(s.body, 'sdj-toggle')[0].fire('click');
  ok(s.jam.isEnabled() === true, 'the toggle turns the layer on');
  ok(FakeAudioContext.instances.length === 1, 'enabling creates the audio context');
  ok(s.ctx().opts.latencyHint === 'interactive', 'the context asks for interactive latency');
  const panel = byClass(s.body, 'sdj-panel')[0];
  ok(panel && panel.style.display === 'block', 'the panel opens');
  const lock = byClass(s.body, 'sdj-lock')[0];
  ok(lock.textContent.includes('A') && lock.textContent.includes('minor pentatonic'),
     'weed/chill locks to A minor pentatonic');
  ok(lock.textContent.includes('weed/chill'), 'the lock names the room');
  ok(byClass(s.body, 'sdj-lat')[0].textContent.includes('12 ms'), 'the latency readout is live');
  ok(byClass(s.body, 'sdj-wkey').length === 15, 'the piano shows two octaves of white keys');
  ok(byClass(s.body, 'sdj-k').length === 20, 'the typing map shows both rows');
}

/* =============== scenario 2: the musical math =============== */
console.log('scenario: degree mapping and snap-to-scale');
{
  const s = loadJam({});
  const j = s.jam;
  j.setKey(9, 'pent');
  ok([0, 1, 2, 3, 4, 5].map(d => j.degreeToMidi(d)).join(',') === '57,60,62,64,67,69',
     'A minor pentatonic degrees climb 57 60 62 64 67 69');
  ok(j.snapToScale(57) === 57 && j.snapToScale(60) === 60, 'in-scale notes pass through');
  ok(j.snapToScale(58) === 57, 'A# snaps down to A');
  ok(j.snapToScale(61) === 60, 'C# snaps down to C');
  ok(j.snapToScale(66) === 67, 'F# snaps up to G when that is nearer in the scale');
  j.setKey(9, 'nat');
  ok([0, 1, 2, 3, 4, 5, 6].map(d => j.degreeToMidi(d)).join(',') === '57,59,60,62,64,65,67',
     'A natural minor degrees climb 57 59 60 62 64 65 67');
  ok(j.snapToScale(61) === 60, 'natural minor snaps C# down to C');
  j.setKey(4, 'pent');
  ok(j.degreeToMidi(0) === 52, 'E minor pentatonic starts on E3 (52)');
}

/* =============== scenario 3: typing — tap, hold, guards =============== */
console.log('scenario: typing keyboard');
{
  const s = loadJam({ page: { room: 'weed/chill' } });
  byClass(s.body, 'sdj-toggle')[0].fire('click');
  s.sandbox.fire('keydown', keyEvent('KeyQ', s.body));
  ok(s.midis().includes(57), 'Q plays the tonic (57)');
  s.sandbox.fire('keyup', keyEvent('KeyQ', s.body));
  const before = s.midis().length;
  s.sandbox.fire('keydown', keyEvent('KeyW', s.body));
  s.advance(300);
  const bloom = s.midis().slice(before);
  ok(bloom.includes(60) && bloom.includes(64) && bloom.includes(69),
     'holding W blooms a chord above it (60 + 64 + 69)');
  s.sandbox.fire('keyup', keyEvent('KeyW', s.body));
  const input = new El('input');
  const n0 = s.midis().length;
  s.sandbox.fire('keydown', keyEvent('KeyQ', input));
  ok(s.midis().length === n0, 'typing in a form field is left alone');
  byClass(s.body, 'sdj-toggle')[0].fire('click');
  ok(s.jam.isEnabled() === false, 'the toggle turns the layer back off');
  s.sandbox.fire('keydown', keyEvent('KeyQ', s.body));
  ok(s.midis().length === n0, 'no notes after the layer is turned off');
  ok(byClass(s.body, 'sdj-panel')[0].style.display === 'none', 'the panel closes');
}

/* =============== scenario 4: the piano snaps =============== */
console.log('scenario: on-screen piano');
{
  const s = loadJam({ page: { room: 'weed/chill' } });
  byClass(s.body, 'sdj-toggle')[0].fire('click');
  const piano = byClass(s.body, 'sdj-piano')[0];
  const black = byClass(piano, 'sdj-bkey').filter(k =>
    byClass(k, 'sdj-nm')[0] && byClass(k, 'sdj-nm')[0].textContent === 'A#3');
  ok(black.length === 1, 'the A#3 black key is on the piano');
  black[0].fire('pointerdown', { button: 0 });
  ok(s.midis().includes(57) && !s.midis().includes(58), 'tapping A#3 plays A3 — snapped, no wrong note');
  s.sandbox.fire('pointerup', { button: 0 });
}

/* =============== scenario 5: the mouse stage + tuning =============== */
console.log('scenario: mouse instruments');
{
  const s = loadJam({ page: { room: 'weed/chill' } });
  byClass(s.body, 'sdj-toggle')[0].fire('click');
  byClass(s.body, 'sdj-mouse-btn')[0].fire('click');
  const stage = byClass(s.body, 'sdj-stage')[0];
  stage.fire('pointerdown', { button: 0 });
  ok(s.midis().includes(33), 'left click thumps the bass tonic (A1, 33)');
  s.sandbox.fire('pointerup', { button: 0 });
  const n0 = s.midis().length;
  stage.fire('pointerdown', { button: 2 });
  const stab = s.midis().slice(n0);
  ok(stab.includes(45) && stab.includes(50) && stab.includes(55),
     'right click stabs the scale chord on the tonic (45 50 55)');
  const tuners = byClass(s.body, 'sdj-tuner');
  const leftInput = byTag(tuners[0], 'INPUT')[0];
  leftInput.value = '3';
  leftInput.fire('input');
  stage.fire('pointerdown', { button: 0 });
  ok(s.midis().includes(36) && !s.midis().slice(n0).includes(33),
     'the left-click tuner bends the bass up 3 semitones');
  s.sandbox.fire('pointerup', { button: 0 });
}

/* =============== scenario 6: room defaults everywhere =============== */
console.log('scenario: room -> key mapping');
{
  const cases = [
    [{ page: { room: 'ecstasy/rolling-balls' } }, 'E', 'natural minor'],
    [{ page: { room: 'lsd/rockstar' } }, 'E', 'minor pentatonic'],
    [{ page: { room: 'secret/negative-harmony' } }, 'A#', 'natural minor'],
    [{ page: { room: 'stash' } }, 'A', 'minor pentatonic'],
    [{ hash: '#/shrooms/shaman' }, 'D', 'natural minor'],
    [{ hash: '#/mood/mellow' }, 'A', 'minor pentatonic'],
    [{}, 'A', 'minor pentatonic']
  ];
  cases.forEach(([opts, root, scale]) => {
    const s = loadJam(opts);
    byClass(s.body, 'sdj-toggle')[0].fire('click');
    const lock = byClass(s.body, 'sdj-lock')[0].textContent;
    ok(lock.includes(root + ' ') && lock.includes(scale),
       'locks to ' + root + ' ' + scale + ' for ' + JSON.stringify(opts));
  });
  const s = loadJam({});
  ok(Object.keys(s.jam.roomKeys).length === 17, 'all 16 rooms plus the stash carry a default key');
  ok(s.jam.moodRooms.mellow === 'weed/chill', 'moods resolve to their rooms');
}

/* =============== scenario 7: page wiring =============== */
console.log('scenario: page wiring');
{
  PAGES_PRESENT.forEach(p => {
    const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
    ok(html.includes('jam-layer.js') && html.includes('jam-layer.css'), p + ' carries the jam layer');
  });
  PAGES_ABSENT.forEach(p => {
    const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
    ok(!html.includes('jam-layer'), p + ' does not carry the jam layer');
  });
  const vd = fs.readFileSync(path.join(ROOT, 'videodose/index.html'), 'utf8');
  ok(vd.includes('href="../jam-layer.css"') && vd.includes('src="../jam-layer.js"'),
     'videodose links the module one level up, like the stash');
  ok(!vd.includes('window.PAGE'),
     'videodose pins no room — the channel opens on the default lock');
  const vh1 = fs.readFileSync(path.join(ROOT, 'vh1/index.html'), 'utf8');
  ok(vh1.includes("url=../videodose/"), 'vh1 is the redirect stub to videodose/');
  const css = fs.readFileSync(path.join(ROOT, 'jam-layer.css'), 'utf8');
  ok(!/\.sdm-/.test(css) && /\.sdj-/.test(css), 'jam styles stay in the sdj- namespace');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
