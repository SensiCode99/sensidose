/* Drift — headless stub harness for the hidden room at
   secret/drift/. Drives the page's real inline script in a vm
   with a fake DOM and a fake YouTube API and walks the contract:
   page-local config (estimated tempo only — the track carries no
   Pulse beat map), muted autoplay, the first-touch swell at the
   house default, pause-by-hand disarming the swell, the volume
   slider and speaker toggle, the beat phase as a pure function
   of song position (frozen while paused), the pointer stirring
   the field, the lobby's fifth gem link, and the reduced-motion
   mode (SENSI_RM=1: no autoplay, one still frame, press play).
   Usage: node test-secret-drift.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const PAGEFILE = process.env.DRIFT_PAGE || path.join(ROOT, 'secret', 'drift', 'index.html');
const LOBBYFILE = process.env.DRIFT_LOBBY || path.join(ROOT, 'index.html');
const RM = process.env.SENSI_RM === '1';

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
    save() {}, restore() {}, setTransform() {},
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
    this.innerHTML = '';
    this.id = '';
    this.value = '';
    this.width = 0; this.height = 0;
    this._handlers = {};
    const set = new Set();
    this._classSet = set;
    this.classList = {
      add: (...cs) => cs.forEach(c => set.add(c)),
      remove: (...cs) => cs.forEach(c => set.delete(c)),
      contains: c => set.has(c),
      toggle: c => (set.has(c) ? set.delete(c) : set.add(c))
    };
    if (this.tagName === 'CANVAS') { this._ctx = makeCtx(); }
  }
  get className() { return [...this._classSet].join(' '); }
  set className(v) { this._classSet.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => this._classSet.add(c)); }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c) { c.parentNode = this; this.children.push(c); return c; }
  addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); }
  removeEventListener() {}
  fire(ev, arg) { (this._handlers[ev] || []).slice().forEach(fn => fn(arg || { type: ev })); }
  click() { this.fire('click'); }
  getContext() { return this._ctx; }
}

function buildWorld() {
  const byId = {};
  const mk = (id, tag) => { const el = new El(tag); el.id = id; byId[id] = el; return el; };
  mk('playBtn', 'button'); mk('volBtn', 'button');
  const slider = mk('volSlider', 'input'); slider.value = '80';
  mk('vizCap', 'p'); mk('poster', 'div');
  mk('trkTitle', 'p'); mk('trkArtist', 'p');
  mk('bgPlayer', 'div'); mk('field', 'canvas');

  const winListeners = {};
  const calls = []; /* ordered player call log */
  let playerCfg = null, playerTarget = null;
  const fakePlayer = {
    _state: 2, _time: 0,
    mute() { calls.push('mute'); },
    unMute() { calls.push('unMute'); },
    setVolume(v) { calls.push('setVolume:' + v); },
    playVideo() { calls.push('playVideo'); this._state = 1; if (playerCfg) playerCfg.events.onStateChange({ data: 1 }); },
    pauseVideo() { calls.push('pauseVideo'); this._state = 2; if (playerCfg) playerCfg.events.onStateChange({ data: 2 }); },
    getPlayerState() { return this._state; },
    getCurrentTime() { return this._time; },
    getDuration() { return 213; }
  };
  const rafQueue = [];
  const documentStub = {
    hidden: false,
    head: new El('head'),
    getElementById: id => byId[id] || null,
    createElement: tag => new El(tag),
    getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }]
  };
  const ctx = {
    console, Math, JSON, Date, Set, Map, Array, Object, Number, String, Boolean, RegExp, Error,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    document: documentStub,
    navigator: { userAgent: 'test-secret-drift' },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    matchMedia: q => ({ matches: RM && /reduce/.test(q), addEventListener() {}, addListener() {} }),
    addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    removeEventListener() {},
    requestAnimationFrame(cb) { rafQueue.push(cb); return rafQueue.length; },
    cancelAnimationFrame() {},
    YT: {
      Player: class { constructor(id, cfg) { playerTarget = id; playerCfg = cfg; return fakePlayer; } },
      PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0, BUFFERING: 3, CUED: 5 }
    }
  };
  ctx.window = ctx;
  return {
    ctx, byId, calls, fakePlayer,
    get playerCfg() { return playerCfg; },
    get playerTarget() { return playerTarget; },
    fireWin(ev, arg) { (winListeners[ev] || []).slice().forEach(fn => fn(arg || { type: ev })); },
    pump(ts) { const q = rafQueue.splice(0); q.forEach(cb => cb(ts)); }
  };
}

function loadPage(world, html) {
  const scripts = [];
  html.replace(/<script>([\s\S]*?)<\/script>/g, (m, body) => { scripts.push(body); return m; });
  vm.createContext(world.ctx);
  scripts.forEach(s => vm.runInContext(s, world.ctx));
  return scripts.length;
}

const html = fs.readFileSync(PAGEFILE, 'utf8');
const lobby = fs.readFileSync(LOBBYFILE, 'utf8');

/* ---------- static page checks ---------- */
console.log('static page');
ok(!/mini-player(\.js|\.css|-rotation)/.test(html), 'page carries no mini-player module (the page is the player)');
ok(/class="bgwrap"/.test(html) && /opacity:\.5/.test(html), 'video backdrop sits at tuned opacity');
ok(/\.bgwrap\{[^}]*pointer-events:none/.test(html), 'backdrop never takes pointer events');
ok(/min-width:177\.78vh/.test(html) && /min-height:100vh/.test(html), 'backdrop uses cover-fit sizing');
ok(/href="\.\.\/\.\.\/"/.test(html), 'a quiet way back to the lobby exists');

console.log('lobby routing');
const gemLinks = lobby.match(/class="gemLink"/g) || [];
ok(gemLinks.length === 6, 'lobby footer now carries six gem links (found ' + gemLinks.length + ')');
ok(/<a class="gemLink" href="secret\/drift\/" title="✦" aria-label="a hidden room">✦<\/a>/.test(lobby), 'the fifth gem leads to secret/drift/ with no label');
ok(/<a class="gemLink" href="secret\/grove\/" title="✦" aria-label="a hidden room">✦<\/a>/.test(lobby), 'the sixth gem leads to secret/grove/ with no label');

/* ---------- behaviour ---------- */
const w = buildWorld();
const nScripts = loadPage(w, html);
console.log(RM ? 'behaviour (reduced motion)' : 'behaviour');
ok(nScripts === 1, 'page runs exactly one inline script');
const CFG = w.ctx.SENSIDOSE_DRIFT;
ok(!!CFG && CFG.videoId === 'cg07l_gHAAw', 'page-local config names the video');
ok(!!CFG && CFG.title === 'Just Another Moment' && CFG.artist === 'Michael Kiwanuka', 'config carries the identified title and artist');
ok(!!CFG && !('bpm' in CFG) && CFG.bpmEstimate > 0, 'config holds an estimated tempo only — no beat map claimed');
ok(w.byId.trkTitle.textContent === 'Just Another Moment', 'bar shows the track title');
ok(w.byId.vizCap.textContent === 'visuals follow an estimated tempo · 100 bpm', 'caption names the drive honestly: estimated tempo');

ok(typeof w.ctx.onYouTubeIframeAPIReady === 'function', 'page registers the YouTube API callback');
w.ctx.onYouTubeIframeAPIReady();
ok(w.playerTarget === 'bgPlayer', 'player mounts into the backdrop');
ok(!!w.playerCfg && w.playerCfg.videoId === 'cg07l_gHAAw', 'player loads the configured video');
ok(!!w.playerCfg && w.playerCfg.playerVars.loop === 1 && w.playerCfg.playerVars.playlist === 'cg07l_gHAAw', 'backdrop loops the one song');
ok(!!w.playerCfg && w.playerCfg.playerVars.controls === 0, 'backdrop carries no YouTube chrome of its own');

w.playerCfg.events.onReady();
const mi = w.calls.indexOf('mute'), pi = w.calls.indexOf('playVideo');
if (!RM) {
  ok(mi >= 0 && pi > mi, 'on ready: mute first, then play (muted autoplay)');
  ok(w.byId.poster.classList.contains('off'), 'poster fades once playback starts');
} else {
  ok(mi >= 0 && pi === -1, 'reduced motion: muted and cued, never autoplays');
  const viz0 = w.byId.field._viz;
  ok(!!viz0 && viz0.frames === 1, 'reduced motion: exactly one still frame of the field');
  w.pump(1000); w.pump(1016);
  ok(w.byId.field._viz.frames === 1, 'reduced motion: no animation loop runs');
  w.byId.playBtn.click();
  ok(w.calls.includes('playVideo') && w.calls.includes('unMute'), 'reduced motion: press play starts the song, with sound');
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}

/* phase is a pure function of song position */
w.fakePlayer._time = 30;
w.pump(1000); w.pump(1016);
let viz = w.byId.field._viz;
ok(Math.abs(viz.beat - 50) < 0.001, 'beat phase follows song position (30s at 100bpm = beat 50, got ' + viz.beat + ')');
ok(viz.drive === 'estimated' && viz.bpm === 100, 'field reports the estimated drive');
const ctxCalls = w.byId.field._ctx.calls;
ok(ctxCalls.includes('stroke') && ctxCalls.includes('arc'), 'field draws line-fields and motes');
const frozenBeat = viz.beat, frozenFrames = viz.frames;
w.pump(1032); w.pump(1048);
ok(viz.beat === frozenBeat && viz.frames > frozenFrames, 'position frozen (paused) freezes the phase while frames continue');

/* pointer stirs the field */
w.fireWin('pointermove', { clientX: 400, clientY: 300 });
w.fireWin('pointermove', { clientX: 470, clientY: 310 });
w.pump(1064);
ok(w.byId.field._viz.ripples > 0, 'pointer movement raises ripples in the field');

/* first-touch swell */
w.fireWin('pointerdown');
const ui = w.calls.indexOf('unMute'), svi = w.calls.indexOf('setVolume:80');
ok(ui >= 0 && svi > ui, 'first touch: unMute, then volume to the house 80');
const unMutes = () => w.calls.filter(c => c === 'unMute').length;
const before = unMutes();
w.fireWin('pointerdown');
ok(unMutes() === before, 'second touch does not swell again');

/* pause by hand disarms the swell */
w.byId.volBtn.click(); /* mute by hand */
ok(w.calls[w.calls.length - 1] === 'mute', 'speaker toggle mutes');
w.byId.playBtn.click(); /* pause by hand */
ok(w.calls.includes('pauseVideo'), 'pause button pauses');
const beforeDisarm = unMutes();
w.fireWin('pointerdown');
ok(unMutes() === beforeDisarm, 'after a manual pause, a touch does not swell (disarmed)');
w.byId.playBtn.click(); /* resume by hand */
ok(w.calls[w.calls.length - 1] === 'setVolume:80' || unMutes() > beforeDisarm, 'pressing play again brings the sound back with the song');

/* volume slider */
w.byId.volSlider.value = '40';
w.byId.volSlider.fire('input');
ok(w.calls.includes('setVolume:40'), 'slider sets the level live');
w.byId.volSlider.value = '0';
w.byId.volSlider.fire('input');
ok(w.byId.volBtn.getAttribute('aria-label') === 'Sound on', 'slider at zero reads as muted on the toggle');
w.byId.volSlider.value = '65';
w.byId.volSlider.fire('input');
ok(w.calls.includes('setVolume:65'), 'raising the slider from zero sets the new level');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
