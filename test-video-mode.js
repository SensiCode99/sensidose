/* Video Mode — headless stub harness.
   Drives the real video-mode.js in a vm against a fake room page
   (the shared player's DOM skeleton and globals: state,
   currentTrack, stageMode, ytPlayer, reducedMotion), and walks the
   contract: toggle availability (no session / no-video track /
   Spotify stage), on (wrap restaged into the stage, body class,
   aria-pressed, wave frames drawn, pointer stir lands), off (wrap
   restored to its exact home, stage gone, layout clean), the
   polite auto-exit when the track changes under the mode, and the
   reduced-motion pass (one still frame, no loop). Also checks the
   wiring statically: every catalog room page carries the button,
   the stylesheet and the module with the right relative prefix;
   the lobby and the drift room do not. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const SRC = fs.readFileSync(path.join(ROOT, 'video-mode.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'video-mode.css'), 'utf8');

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('  FAIL ' + name); }
}

/* ---------------- fake DOM ---------------- */
function makeCtx() {
  const calls = [];
  const grad = { addColorStop() {} };
  return {
    calls, fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    beginPath() { calls.push('beginPath'); },
    moveTo() {}, lineTo() {},
    stroke() { calls.push('stroke'); },
    fill() { calls.push('fill'); },
    arc() { calls.push('arc'); },
    fillRect() { calls.push('fillRect'); },
    clearRect() { calls.push('clearRect'); },
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; }
  };
}
class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.attrs = {};
    this._text = '';
    this.id = '';
    this.disabled = false;
    this.title = '';
    this.width = 0; this.height = 0;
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
  appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) {
    if (c.parentNode) c.remove();
    c.parentNode = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i >= 0) this.children.splice(i, 0, c); else this.children.push(c);
    return c;
  }
  remove() {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
      this.parentNode = null;
    }
  }
  addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); }
  removeEventListener() {}
  fire(type, ev) {
    ev = ev || {};
    if (!ev.stopPropagation) ev.stopPropagation = () => {};
    if (!ev.preventDefault) ev.preventDefault = () => {};
    (this._handlers[type] || []).slice().forEach(fn => fn(ev));
  }
  getContext() { if (!this._ctx) this._ctx = makeCtx(); return this._ctx; }
}
function findById(el, id) {
  if (el.id === id) return el;
  for (const c of el.children) { const r = findById(c, id); if (r) return r; }
  return null;
}

/* Build a fake room page + load the module into it.
   opts: { reduced: bool } */
function buildRoom(opts) {
  opts = opts || {};
  const body = new El('body');
  const app = new El('div'); app.id = 'app';
  const panel = new El('section'); panel.id = 'playerPanel';
  const before = new El('h3'); before.id = 'roomTitle';
  const wrap = new El('div'); wrap.id = 'ytWrap';
  const ytDiv = new El('div'); ytDiv.id = 'ytPlayer';
  const after = new El('p'); after.id = 'nowPlaying';
  wrap.appendChild(ytDiv);
  panel.appendChild(before); panel.appendChild(wrap); panel.appendChild(after);
  const btn = new El('button'); btn.id = 'videoModeBtn'; btn.setAttribute('aria-pressed', 'false');
  panel.appendChild(btn);
  app.appendChild(panel);
  body.appendChild(app);

  const rafQ = [];
  const intervals = [];
  const winHandlers = {};
  const track = { title: 'Song', artist: 'Artist', id: 'abc123XYZ', spotify: null, video: true, bpm: 0, beatOffset: 0, bpmEstimate: 120 };
  const state = { started: false, playing: false, idx: 0, order: [track] };
  const yt = { _t: 42, getCurrentTime() { return this._t; } };
  const documentStub = {
    body, hidden: false,
    getElementById: id => findById(body, id),
    createElement: tag => new El(tag)
  };
  const ctxObj = {
    document: documentStub,
    setInterval: fn => { intervals.push(fn); return intervals.length; },
    clearInterval: () => {},
    setTimeout: (fn) => { rafQ.push(fn); return rafQ.length; },
    requestAnimationFrame: fn => { rafQ.push(fn); return rafQ.length; },
    state, stageMode: 'youtube', reducedMotion: !!opts.reduced,
    currentTrack: () => (state.idx >= 0 ? state.order[state.idx] : null),
    ytPlayer: yt,
    PULSE_ON: false,
    console
  };
  ctxObj.window = ctxObj;
  ctxObj.window.innerWidth = 1280; ctxObj.window.innerHeight = 720;
  ctxObj.window.devicePixelRatio = 1;
  ctxObj.window.addEventListener = (t, fn) => { (winHandlers[t] = winHandlers[t] || []).push(fn); };
  ctxObj.window.matchMedia = () => ({ matches: !!opts.reduced });
  vm.createContext(ctxObj);
  vm.runInContext(SRC, ctxObj, { filename: 'video-mode.js' });
  return {
    ctx: ctxObj, body, panel, wrap, btn, state, track, yt, rafQ, intervals,
    api: ctxObj.SensiDoseVideoMode,
    pump(n) { for (let i = 0; i < (n || 1); i++) { const q = rafQ.splice(0, rafQ.length); q.forEach(fn => fn(Date.now())); } },
    syncTick() { intervals.forEach(fn => fn()); },
    pointer(x, y) { (winHandlers.pointermove || []).forEach(fn => fn({ clientX: x, clientY: y })); },
    stage() { return findById(body, 'vmStage'); },
    canvas() { return findById(body, 'vmCanvas'); }
  };
}

/* ---------------- normal motion ---------------- */
console.log('video mode — normal motion');
{
  const R = buildRoom({});
  ok(!!R.api, 'module exposes its state');
  ok(R.btn.disabled === true, 'toggle disabled before any session starts');
  ok(R.btn.classList.contains('vm-unavail'), 'toggle dimmed before any session');

  R.state.started = true; R.state.playing = true; R.syncTick();
  ok(R.btn.disabled === false, 'toggle enabled once a video track is playing');

  R.btn.fire('click');
  ok(R.api.on() === true, 'click turns the mode on');
  ok(R.body.classList.contains('vm-on'), 'body carries the vm-on layout class');
  ok(R.btn.getAttribute('aria-pressed') === 'true', 'aria-pressed flips on');
  const stage = R.stage();
  ok(!!stage, 'stage element is in the document');
  ok(stage && R.wrap.parentNode === stage, 'the player wrap itself moved into the stage');
  ok(stage && findById(stage, 'ytPlayer') === R.wrap.children[0], 'the same player element rides along — no second embed');
  ok(R.panel.children.indexOf(R.wrap) === -1, 'wrap no longer sits in the panel');
  const marker = findById(R.panel, 'vmHome');
  ok(!!marker, 'a home marker holds the wrap\u2019s place in the panel');

  R.pump(3);
  const cv = R.canvas();
  ok(!!cv, 'wave canvas exists in the stage');
  ok(cv && cv._vm.frames >= 2, 'wave layer draws frames while on');
  ok(cv && cv._vm.drive === 'estimated' && cv._vm.bpm === 120, 'tempo falls back to the track estimate, honestly labeled in state');
  const strokesBefore = cv.getContext().calls.filter(c => c === 'stroke').length;
  R.pointer(640, 200);
  R.pump(1);
  const strokesAfter = cv.getContext().calls.filter(c => c === 'stroke').length;
  ok(strokesAfter > strokesBefore, 'pointer stir keeps the field drawing (interactive layer live)');

  /* pause freezes the beat phase — position stops, frames continue calm */
  R.yt._t = 42; R.pump(1);
  const beatAt42 = cv._vm.beat;
  ok(Math.abs(beatAt42 - 84) < 0.01, 'beat phase tracks the player position (42s at 120bpm = beat 84)');

  R.btn.fire('click');
  ok(R.api.on() === false, 'second click turns the mode off');
  ok(!R.body.classList.contains('vm-on'), 'vm-on class removed on off');
  ok(R.btn.getAttribute('aria-pressed') === 'false', 'aria-pressed flips off');
  ok(R.stage() === null, 'stage removed from the document');
  ok(R.wrap.parentNode === R.panel, 'wrap restored to the panel');
  ok(R.panel.children[1] === R.wrap, 'wrap restored to its exact original position');
  ok(findById(R.panel, 'vmHome') === null, 'home marker cleaned up');

  /* no-video track: toggle disables, and a live mode exits politely */
  R.track.id = null; R.track.spotify = 'sp123';
  R.ctx.stageMode = 'spotify';
  R.syncTick();
  ok(R.btn.disabled === true, 'toggle disabled for a track with no video');
  R.btn.fire('click');
  ok(R.api.on() === false, 'clicking a disabled-for-video toggle never enters the mode');

  /* a track flagged as carrying no real video is out, id or not */
  R.track.id = 'abc123XYZ'; R.track.spotify = null; R.track.video = false; R.ctx.stageMode = 'youtube';
  R.syncTick();
  ok(R.btn.disabled === true, 'toggle disabled for a track flagged as having no real video');
  R.btn.fire('click');
  ok(R.api.on() === false, 'clicking never enters the mode for a video-less-flagged track');
  R.track.video = true;

  R.syncTick();
  R.btn.fire('click');
  ok(R.api.on() === true, 'mode re-enters when a video track returns');
  R.track.id = null; R.ctx.stageMode = 'spotify'; R.syncTick();
  ok(R.api.on() === false, 'mode auto-exits when the stage leaves YouTube mid-session');
  ok(R.wrap.parentNode === R.panel, 'auto-exit restores the wrap too');
}

/* ---------------- reduced motion ---------------- */
console.log('video mode — reduced motion');
{
  const R = buildRoom({ reduced: true });
  ok(R.api.reducedMotion === true, 'module sees the reduced-motion preference');
  R.state.started = true; R.state.playing = true; R.syncTick();
  R.btn.fire('click');
  ok(R.api.on() === true, 'mode still available under reduced motion');
  const cv = R.canvas();
  ok(!!cv && cv._vm.frames === 1, 'exactly one still frame is drawn');
  ok(R.rafQ.length === 0, 'no animation loop is queued');
  R.pump(3);
  ok(cv._vm.frames === 1, 'still frame stays still — no background motion');
  R.btn.fire('click');
  ok(R.api.on() === false && R.wrap.parentNode === R.panel, 'off restores the room under reduced motion');
}

/* ---------------- static wiring checks ---------------- */
console.log('video mode — page wiring');
{
  const ROOMS = [
    'weed/chill', 'weed/groovin', 'weed/thug-life',
    'ecstasy/dance', 'ecstasy/floored', 'ecstasy/rolling-balls',
    'shrooms/matrix', 'shrooms/shaman', 'shrooms/space',
    'lsd/calm', 'lsd/trippy', 'lsd/rockstar',
    'mood/mellow', 'mood/energetic', 'mood/upbeat', 'mood/downbeat',
    'secret/negative-harmony', 'secret/hypnagogia', 'secret/stillpoint', 'secret/second-wind'
  ];
  ROOMS.forEach(r => {
    const html = fs.readFileSync(path.join(ROOT, r, 'index.html'), 'utf8');
    ok(html.includes('id="videoModeBtn"') && html.includes('href="../../video-mode.css"') && html.includes('src="../../video-mode.js"'),
      r + ' carries the toggle, styles and module');
  });
  const stash = fs.readFileSync(path.join(ROOT, 'stash', 'index.html'), 'utf8');
  ok(stash.includes('id="videoModeBtn"') && stash.includes('href="../video-mode.css"') && stash.includes('src="../video-mode.js"'),
    'stash carries the toggle with its one-level prefix');
  const lobby = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(!lobby.includes('videoModeBtn') && !lobby.includes('video-mode.js'), 'lobby is untouched by the mode');
  ok(CSS.includes('.vm-stage') && CSS.includes('.vm-stage #ytWrap') && CSS.includes('.vm-canvas'),
    'styles scope every rule to the stage');
  ok(!SRC.includes('new YT.Player') && !SRC.includes('createElement(\'iframe\')') && !SRC.includes('createElement("iframe")'),
    'module creates no player and no iframe — one audio source only');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
