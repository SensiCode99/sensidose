/* Mini player — headless stub harness.
   Drives the real mini-player.js + mini-player-rotation.js in a vm
   with a fake DOM and a fake YouTube API, and walks the whole state
   machine: bar (muted autoplay, first-touch swell, pause disarm,
   next-on-end) -> ✕ -> sad panda -> ask (smiling panda + bubble)
   -> click elsewhere (sad again) -> bubble click (bar back, sound
   on). Also covers the session-persisted dismissal and the
   reduced-motion contract, and checks that the target pages carry
   the module while the excluded pages do not. */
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
    this.id = id; this.opts = opts; this._state = -1;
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
  Player.prototype.getPlayerState = function () { return this._state; };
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
  documentStub.createElement = tag => new El(tag);
  documentStub.getElementsByTagName = () => [];
  const store = new Map(Object.entries(opts.storage || {}));
  const dispatched = [];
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'mini-player.js'), 'utf8'), sandbox);
  return { sandbox, document: documentStub, body, log, players, store, dispatched,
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

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
