/* Mini player — headless stub harness.
   Drives the real mini-player.js + mini-player-rotation.js in a vm
   with a fake DOM and a fake YouTube API, and walks the whole state
   machine: bar (muted autoplay, first-touch swell, pause disarm,
   next-on-end) -> ✕ -> sad panda -> ask (smiling panda + bubble)
   -> click elsewhere (sad again) -> bubble click (bar back, sound
   on). Also covers the volume control (default swell, slider,
   speaker toggle, session persistence, the panda cycle), the
   visual panel (open/close, beat-map vs estimated drive, pause /
   hidden freeze, reduced-motion still frame), the session-
   persisted dismissal and the reduced-motion contract, and checks
   that the target pages carry the module while the excluded pages
   do not. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const PAGES_PRESENT = ['index.html'];
const PAGES_ABSENT = ['ecstasy/dance/index.html'];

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
    save() {}, restore() {},
    beginPath() { calls.push('beginPath'); },
    moveTo() {}, lineTo() {},
    stroke() { calls.push('stroke'); },
    fill() { calls.push('fill'); },
    arc() { calls.push('arc'); },
    fillRect() { calls.push('fillRect'); },
    clearRect() {},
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
    this.type = '';
    this._handlers = {};
    const set = new Set();
    this._classSet = set;
    this.classList = {
      add: (...cs) => cs.forEach(c => set.add(c)),
      remove: (...cs) => cs.forEach(c => set.delete(c)),
      contains: c => set.has(c),
      toggle: c => (set.has(c) ? set.delete(c) : set.add(c))
    };
  }
  get className() { return [...this._classSet].join(' '); }
  set className(v) { this._classSet.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => this._classSet.add(c)); }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) {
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
  contains(node) { let n = node; while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); }
  removeEventListener(type, fn) { const a = this._handlers[type] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
  fire(type, ev) {
    ev = ev || {};
    if (!('target' in ev)) ev.target = this;
    if (!ev.stopPropagation) ev.stopPropagation = () => {};
    if (!ev.preventDefault) ev.preventDefault = () => {};
    (this._handlers[type] || []).slice().forEach(fn => fn(ev));
  }
  getContext() { if (!this._ctx) this._ctx = makeCtx(); return this._ctx; }
}
function walk(el, pred, out) {
  out = out || [];
  if (pred(el)) out.push(el);
  (el.children || []).forEach(c => walk(c, pred, out));
  return out;
}
function byClass(root, cls) { return walk(root, e => e.classList && e.classList.contains(cls)); }

/* ---------------- fake YouTube API ---------------- */
function makeYT(log, players) {
  function Player(id, opts) {
    this.id = id; this.opts = opts; this._state = -1; this._time = 0;
    players.push(this);
    log.push('new Player ' + opts.videoId);
  }
  Player.prototype.mute = function () { log.push('mute'); };
  Player.prototype.unMute = function () { log.push('unMute'); };
  Player.prototype.setVolume = function (v) { log.push('setVolume ' + v); };
  Player.prototype.playVideo = function () { log.push('playVideo'); this._state = 1; };
  Player.prototype.pauseVideo = function () { log.push('pauseVideo'); this._state = 2; };
  Player.prototype.stopVideo = function () { log.push('stopVideo'); this._state = 2; };
  Player.prototype.destroy = function () { log.push('destroy'); };
  Player.prototype.loadVideoById = function (id) { log.push('loadVideoById ' + id); this._state = -1; };
  Player.prototype.seekTo = function (sec) { log.push('seekTo ' + sec); this._time = sec; };
  Player.prototype.getPlayerState = function () { return this._state; };
  Player.prototype.getCurrentTime = function () { return this._time || 0; };
  return { Player };
}

/* ---------------- scenario runner ---------------- */
function loadPlayer(opts) {
  opts = opts || {};
  const log = [], players = [];
  const body = new El('body'), head = new El('head');
  const documentStub = new El('#document');
  documentStub.body = body;
  documentStub.head = head;
  documentStub.fullscreenElement = null;
  documentStub.hidden = false;
  documentStub.createElement = tag => new El(tag);
  documentStub.getElementsByTagName = () => [];
  const store = new Map(Object.entries(opts.storage || {}));
  const dispatched = [];
  const rafQueue = [];
  const sandbox = {
    console,
    CustomEvent: class { constructor(type) { this.type = type; } },
    dispatchEvent(e) { dispatched.push(e.type); return true; },
    document: documentStub,
    sessionStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    },
    matchMedia: q => ({ matches: !!opts.reducedMotion, media: q }),
    requestAnimationFrame(cb) { rafQueue.push(cb); return rafQueue.length; },
    cancelAnimationFrame() {},
    _handlers: {},
    addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); },
    removeEventListener() {},
    fire(type, ev) {
      ev = ev || {};
      if (!ev.stopPropagation) ev.stopPropagation = () => {};
      if (!ev.preventDefault) ev.preventDefault = () => {};
      (this._handlers[type] || []).slice().forEach(fn => fn(ev));
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'mini-player-rotation.js'), 'utf8'), sandbox);
  if (opts.miniRotation) sandbox.SENSIDOSE_MINI_ROTATION = opts.miniRotation;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'mini-player.js'), 'utf8'), sandbox);
  return { sandbox, document: documentStub, body, log, players, store, dispatched,
           pump(n) { for (let i = 0; i < (n || 1); i++) { rafQueue.splice(0).forEach(cb => cb(0)); } },
           apiReady() { sandbox.YT = makeYT(log, players); sandbox.onYouTubeIframeAPIReady(); } };
}

/* =============== scenario 1: the full state machine =============== */
console.log('scenario: bar -> panda -> ask -> restore');
{
  const s = loadPlayer();
  ok(typeof s.sandbox.onYouTubeIframeAPIReady === 'function', 'module chains the YouTube API ready callback');
  let bars = byClass(s.body, 'sdm-bar');
  ok(bars.length === 1, 'bar is mounted on load');
  ok(byClass(s.body, 'sdm-title')[0].textContent.length > 0, 'bar shows a track title from the rotation');
  s.apiReady();
  ok(s.players.length === 1, 'player is created when the API lands');
  const ids = s.sandbox.SENSIDOSE_MINI_ROTATION.map(t => t.videoId);
  ok(ids.includes(s.players[0].opts.videoId), 'player opens on a rotation track');
  s.players[0].opts.events.onReady();
  ok(s.log.indexOf('mute') >= 0 && s.log.indexOf('mute') < s.log.indexOf('playVideo'), 'mute precedes play (muted autoplay)');
  ok(s.log.includes('playVideo'), 'autoplay starts on arrival (non-reduced-motion)');

  s.sandbox.fire('pointerdown');
  ok(s.log.includes('unMute') && s.log.includes('setVolume 80'), 'first touch anywhere turns the sound up');
  s.players[0].opts.events.onStateChange({ data: 1 }); /* the API reports PLAYING */

  const playBtn = byClass(s.body, 'sdm-btn')[0];
  playBtn.fire('click');
  ok(s.log.includes('pauseVideo'), 'pause button pauses');
  s.players[0].opts.events.onStateChange({ data: 2 });
  playBtn.fire('click');
  ok(s.log.filter(x => x === 'playVideo').length >= 2, 'play button resumes');

  const before = s.players[0].opts.videoId;
  s.players[0].opts.events.onStateChange({ data: 0 });
  const loaded = s.log.filter(x => x.startsWith('loadVideoById ')).pop();
  ok(!!loaded && loaded !== 'loadVideoById ' + before, 'track end deals a different next track');

  const closeBtn = byClass(s.body, 'sdm-close')[0];
  closeBtn.fire('click');
  ok(s.log.includes('stopVideo') && s.log.includes('destroy'), '✕ stops and destroys the player');
  ok(byClass(s.body, 'sdm-bar').length === 0, '✕ unmounts the bar completely');
  const pandaBtn = byClass(s.body, 'sdm-panda')[0];
  ok(!!pandaBtn, 'a panda takes the corner after dismissal');
  const face = () => byClass(s.body, 'sdm-panda')[0].children[0].innerHTML;
  ok(face().includes('#7cc4ff') && !face().includes('#ffb3c2'), 'the panda is sad');
  ok(s.store.get('sensidose-mini-player') === 'off', 'dismissal is remembered for the session');

  pandaBtn.fire('click');
  const bubble = byClass(s.body, 'sdm-bubble')[0];
  ok(bubble.style.display === 'block', 'clicking the panda opens the speech bubble');
  ok(bubble.textContent.includes('want the music to come back??'), 'the bubble asks the question');
  ok(face().includes('#ffb3c2'), 'the panda smiles while asking');

  s.document.fire('pointerdown', { target: s.body });
  ok(bubble.style.display === 'none' && face().includes('#7cc4ff'), 'clicking elsewhere closes the bubble, panda sad again');

  pandaBtn.fire('click');
  ok(bubble.style.display === 'block', 'the panda asks again on the next click');
  const playersBefore = s.players.length;
  bubble.fire('click');
  ok(byClass(s.body, 'sdm-bar').length === 1, 'clicking the bubble brings the bar back');
  ok(byClass(s.body, 'sdm-panda').length === 0, 'the panda leaves when the music returns');
  ok(s.players.length === playersBefore + 1, 'a fresh player is created on restore');
  const p2 = s.players[s.players.length - 1];
  const logAt = s.log.length;
  p2.opts.events.onReady();
  ok(s.log.slice(logAt).includes('unMute'), 'restored music comes back with sound (it was a click)');
  ok(!s.store.has('sensidose-mini-player'), 'restore clears the session dismissal');
}

/* =============== scenario 1b: one audible player per page =============== */
console.log('scenario: audio ownership shared with a primary player');
{
  const s = loadPlayer();
  s.sandbox.__sensidoseAudioOwner = 'primary';
  s.apiReady();
  s.players[0].opts.events.onReady();
  s.sandbox.fire('pointerdown');
  ok(!s.log.includes('unMute'), 'first touch does not swell over the primary player');
  byClass(s.body, 'sdm-btn')[0].fire('click'); /* deliberate play */
  ok(s.log.includes('unMute') && s.sandbox.__sensidoseAudioOwner === 'mini',
     'deliberate use of the bar re-claims the audio');
  ok(s.dispatched.includes('sensidose:mini-sound'), 'the claim is announced to the page');
  s.players[0].opts.events.onStateChange({ data: 1 });
  const at = s.log.length;
  s.sandbox.fire('sensidose:primary-sound');
  ok(s.log.slice(at).includes('pauseVideo'), 'the bar yields when the primary player claims the audio');
}

/* =============== scenario 1c: volume =============== */
console.log('scenario: volume control');
{
  const s = loadPlayer();
  s.apiReady();
  const p = s.players[0];
  p.opts.events.onReady();
  p.opts.events.onStateChange({ data: 1 });
  const slider = byClass(s.body, 'sdm-vol-slider')[0];
  ok(!!slider, 'the bar carries a volume slider');
  ok(Number(slider.value) === 80, 'the slider starts at the house default 80');
  s.sandbox.fire('pointerdown');
  ok(s.log.includes('setVolume 80'), 'the first-touch swell rises to the default before the slider is touched');

  slider.value = '45';
  slider.fire('input');
  ok(s.log.includes('setVolume 45'), 'dragging the slider sets the player volume');
  const saved = JSON.parse(s.store.get('sensidose-mini-player-volume') || '{}');
  ok(saved.v === 45 && saved.set === true, 'the chosen level is kept for the session');

  const volBtn = byClass(s.body, 'sdm-vol-btn')[0];
  let at = s.log.length;
  volBtn.fire('click');
  ok(s.log.slice(at).includes('mute'), 'the speaker toggle mutes');
  at = s.log.length;
  volBtn.fire('click');
  const seg = s.log.slice(at);
  ok(seg.includes('unMute') && seg.includes('setVolume 45') && !seg.includes('setVolume 80'),
     'the speaker toggle restores sound at the chosen level, not the default');

  byClass(s.body, 'sdm-close')[0].fire('click');
  byClass(s.body, 'sdm-panda')[0].fire('click');
  byClass(s.body, 'sdm-bubble')[0].fire('click');
  const p2 = s.players[s.players.length - 1];
  at = s.log.length;
  p2.opts.events.onReady();
  const seg2 = s.log.slice(at);
  ok(seg2.includes('setVolume 45') && !seg2.includes('setVolume 80'),
     'the chosen level survives the panda dismiss/restore cycle');
  ok(Number(byClass(s.body, 'sdm-vol-slider')[0].value) === 45,
     'the restored bar shows the chosen level on the slider');
}
console.log('scenario: volume remembered from earlier in the session');
{
  const s = loadPlayer({ storage: { 'sensidose-mini-player-volume': JSON.stringify({ v: 30, set: true }) } });
  s.apiReady();
  s.players[0].opts.events.onReady();
  s.players[0].opts.events.onStateChange({ data: 1 });
  s.sandbox.fire('pointerdown');
  ok(s.log.includes('setVolume 30') && !s.log.includes('setVolume 80'),
     'a level chosen earlier in the session is the swell target on the next page');
  ok(Number(byClass(s.body, 'sdm-vol-slider')[0].value) === 30,
     'the slider opens at the remembered level');
}

/* =============== scenario 1d: the visual panel =============== */
console.log('scenario: visual panel — beat-mapped drive');
{
  const s = loadPlayer({ miniRotation: [{ videoId: 'Kpm1l0HfkV0', title: 'Resynthesis', artist: 'Max Cooper', bpm: 120, beatOffset: 0 }] });
  s.apiReady();
  const p = s.players[0];
  p.opts.events.onReady();
  p.opts.events.onStateChange({ data: 1 });
  const vizBtn = byClass(s.body, 'sdm-viz-btn')[0];
  ok(!!vizBtn, 'the bar carries a visual toggle');
  vizBtn.fire('click');
  const panel = byClass(s.body, 'sdm-viz')[0];
  ok(!!panel && panel.style.display === 'block', 'the visual panel opens above the bar');
  const canvas = walk(panel, e => e.tagName === 'CANVAS')[0];
  ok(!!canvas && canvas.width === 280 && canvas.height === 280, 'the panel holds a 280px square canvas');
  p._time = 10;
  s.pump(3);
  ok(panel._viz && panel._viz.drive === 'beat' && panel._viz.bpm === 120,
     'a beat-mapped track drives the visual from its beat map');
  ok(Math.abs(panel._viz.beat - 20) < 1e-9, 'the beat phase tracks the song position (10s at 120bpm is beat 20)');
  ok(panel._viz.frames >= 3, 'frames draw while the track plays');
  ok(byClass(panel, 'sdm-viz-cap')[0].textContent.includes('beat map'), 'the panel labels the beat-map drive');

  p.opts.events.onStateChange({ data: 2 });
  const beatAtPause = panel._viz.beat;
  s.pump(3);
  ok(panel._viz.beat === beatAtPause, 'the visual freezes when playback pauses');

  p._time = 12.5;
  p.opts.events.onStateChange({ data: 1 });
  s.pump(2);
  ok(Math.abs(panel._viz.beat - 25) < 1e-9, 'the visual resumes on the beat clock');

  s.document.hidden = true;
  const framesBeforeHide = panel._viz.frames;
  s.pump(2);
  ok(panel._viz.frames === framesBeforeHide, 'the visual freezes while the page is hidden');
  s.document.hidden = false;

  vizBtn.fire('click');
  ok(panel.style.display === 'none', 'the toggle closes the panel');
  const framesAtClose = panel._viz.frames;
  s.pump(3);
  ok(panel._viz.frames === framesAtClose, 'closing the panel stops the visual loop');
}
console.log('scenario: visual panel — estimated drive');
{
  const s = loadPlayer({ miniRotation: [{ videoId: 'x5faT66jmG4', title: 'In Motion', artist: 'Trent Reznor & Atticus Ross', bpmEstimate: 124 }] });
  s.apiReady();
  const p = s.players[0];
  p.opts.events.onReady();
  p.opts.events.onStateChange({ data: 1 });
  byClass(s.body, 'sdm-viz-btn')[0].fire('click');
  const panel = byClass(s.body, 'sdm-viz')[0];
  p._time = 30;
  s.pump(2);
  ok(panel._viz.drive === 'estimated' && panel._viz.bpm === 124,
     'an unmapped track flows at the estimated tempo from the rotation data');
  ok(Math.abs(panel._viz.beat - 62) < 1e-9, 'the estimated phase tracks position (30s at 124bpm is beat 62)');
  ok(byClass(panel, 'sdm-viz-cap')[0].textContent.includes('estimated tempo'),
     'the panel labels the estimated drive');
}
console.log('scenario: visual panel — no tempo data');
{
  const s = loadPlayer({ miniRotation: [{ videoId: 'Tx9zMFodNtA', title: 'Innerbloom', artist: 'RÜFÜS DU SOL' }] });
  s.apiReady();
  const p = s.players[0];
  p.opts.events.onReady();
  p.opts.events.onStateChange({ data: 1 });
  byClass(s.body, 'sdm-viz-btn')[0].fire('click');
  const panel = byClass(s.body, 'sdm-viz')[0];
  s.pump(2);
  ok(panel._viz.drive === 'estimated' && panel._viz.bpm === 100,
     'a track with no tempo data falls back to a gentle estimated flow');
}
console.log('scenario: visual panel — reduced motion');
{
  const s = loadPlayer({ reducedMotion: true,
    miniRotation: [{ videoId: 'Kpm1l0HfkV0', title: 'Resynthesis', artist: 'Max Cooper', bpm: 120, beatOffset: 0 }] });
  s.apiReady();
  s.players[0].opts.events.onReady();
  byClass(s.body, 'sdm-viz-btn')[0].fire('click');
  const panel = byClass(s.body, 'sdm-viz')[0];
  ok(!!panel && panel.style.display === 'block', 'the panel still opens under reduced motion');
  ok(panel._viz.frames === 1, 'reduced motion draws a single still frame');
  s.pump(4);
  ok(panel._viz.frames === 1, 'no animation loop runs under reduced motion');
}
console.log('scenario: visual panel — panda regression');
{
  const s = loadPlayer();
  s.apiReady();
  const p = s.players[0];
  p.opts.events.onReady();
  p.opts.events.onStateChange({ data: 1 });
  byClass(s.body, 'sdm-viz-btn')[0].fire('click');
  ok(byClass(s.body, 'sdm-viz').length === 1, 'the panel is up before dismissal');
  byClass(s.body, 'sdm-close')[0].fire('click');
  ok(byClass(s.body, 'sdm-viz').length === 0 && byClass(s.body, 'sdm-panda').length === 1,
     'dismissal takes the panel down with the bar; the panda remains');
  byClass(s.body, 'sdm-panda')[0].fire('click');
  byClass(s.body, 'sdm-bubble')[0].fire('click');
  ok(byClass(s.body, 'sdm-bar').length === 1 && byClass(s.body, 'sdm-viz').length === 0,
     'restore brings the bar back with the panel closed');
}
console.log('scenario: stylesheet guards');
{
  const css = fs.readFileSync(path.join(ROOT, 'mini-player.css'), 'utf8');
  ok(/\.sdm-viz\s*\{[^}]*min\(280px, calc\(100vw/.test(css),
     'the visual panel never exceeds the viewport width');
  ok(css.includes('.sdm-vol-slider'), 'the stylesheet carries the volume slider');
}

/* =============== scenario 2: session-persisted dismissal =============== */
console.log('scenario: dismissed earlier in the session');
{
  const s = loadPlayer({ storage: { 'sensidose-mini-player': 'off' } });
  ok(byClass(s.body, 'sdm-bar').length === 0, 'no bar when the session already dismissed it');
  ok(byClass(s.body, 'sdm-panda').length === 1, 'the panda is simply there');
  s.apiReady();
  ok(s.players.length === 0, 'no player is created behind the panda');
}

/* =============== scenario 3: reduced motion =============== */
console.log('scenario: reduced motion');
{
  const s = loadPlayer({ reducedMotion: true });
  s.apiReady();
  s.players[0].opts.events.onReady();
  ok(!s.log.includes('playVideo'), 'no autoplay under reduced motion — press play');
  const playBtn = byClass(s.body, 'sdm-btn')[0];
  s.players[0]._state = 2;
  playBtn.fire('click');
  ok(s.log.includes('playVideo'), 'the play button still plays under reduced motion');
  byClass(s.body, 'sdm-close')[0].fire('click');
  ok(!byClass(s.body, 'sdm-panda')[0].classList.contains('sdm-bob'), 'the panda does not bob under reduced motion');
}

/* =============== page wiring =============== */
console.log('scenario: page wiring');
PAGES_PRESENT.forEach(p => {
  const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
  ok(html.includes('mini-player.css') && html.includes('mini-player-rotation.js') && html.includes('mini-player.js'),
     p + ' carries the mini player');
});
PAGES_ABSENT.forEach(p => {
  const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
  ok(!html.includes('mini-player'), p + ' does not carry the mini player');
});

/* =============== scenario: continuity across page loads =============== */
console.log('scenario: continuity across page loads');
{
  const s1 = loadPlayer();
  s1.apiReady();
  const p1 = s1.players[0];
  p1.opts.events.onReady();
  p1.opts.events.onStateChange({ data: 1 });
  p1._time = 42;
  s1.sandbox.fire('pagehide');
  const saved = JSON.parse(s1.store.get('sensidose-mini-player-state') || 'null');
  ok(!!saved && saved.videoId === p1.opts.videoId, 'leaving the page keeps the playing track');
  ok(!!saved && saved.pos === 42, 'leaving the page keeps the position (42s)');
  ok(!!saved && Array.isArray(saved.queue)
     && JSON.stringify(saved.queue.slice().sort()) === JSON.stringify(s1.sandbox.SENSIDOSE_MINI_ROTATION.map(x => x.videoId).sort()),
     'leaving the page keeps the whole queue');
  ok(!!saved && saved.paused === false, 'a playing track is saved as playing');

  const s2 = loadPlayer({ storage: Object.fromEntries(s1.store) });
  s2.apiReady();
  const p2 = s2.players[0];
  ok(p2.opts.videoId === p1.opts.videoId, 'the next page opens on the same track — no new deal');
  p2.opts.events.onReady();
  ok(s2.log.includes('seekTo 42'), 'playback resumes from the saved position');
  p2.opts.events.onStateChange({ data: 0 });
  const loaded2 = s2.log.filter(x => x.startsWith('loadVideoById ')).pop();
  ok(!!loaded2 && loaded2 !== 'loadVideoById ' + p1.opts.videoId, 'the restored track still advances on its natural end');

  const s3 = loadPlayer();
  s3.apiReady();
  const p3 = s3.players[0];
  p3.opts.events.onReady();
  p3.opts.events.onStateChange({ data: 1 });
  byClass(s3.body, 'sdm-btn')[0].fire('click'); /* pause by hand */
  p3.opts.events.onStateChange({ data: 2 });
  p3._time = 7;
  s3.sandbox.fire('pagehide');
  const saved3 = JSON.parse(s3.store.get('sensidose-mini-player-state') || 'null');
  ok(!!saved3 && saved3.paused === true && saved3.pos === 7, 'a hand-made pause is remembered, with its position');
  const s4 = loadPlayer({ storage: Object.fromEntries(s3.store) });
  s4.apiReady();
  const p4 = s4.players[0];
  ok(p4.opts.videoId === p3.opts.videoId, 'the paused track itself is the one restored');
  const at4 = s4.log.length;
  p4.opts.events.onReady();
  ok(!s4.log.slice(at4).includes('playVideo'), 'a track left paused stays paused on the next page');
  ok(s4.log.slice(at4).includes('seekTo 7'), 'the paused track restores at its position');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
