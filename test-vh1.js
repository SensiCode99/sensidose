/* VideoDose — headless checks for the videos-only channel.
   Three layers:
     1. DATA — the library's `video: true` flag matches an independent
        reimplementation of the stated mechanical criteria, entry by
        entry (title markers + the known-ID list, youtubeId required).
     2. LOGIC — vh1.js: the filter admits flagged tracks only, the
        blocklist still wins, the channel queue dedupes by YouTube ID
        and wraps at both ends.
     3. PAGE — the channel page driven in a vm with a fake DOM and a
        fake YouTube API: queue contents, muted start, the first-touch
        swell at the slider level, pause-by-hand disarming the swell,
        auto-advance on track end, wrap-around, list jumps, and the
        reduced-motion mode (SENSI_RM=1: no autoplay).
   Plus static checks that all 21 room pages carry the "Videos only"
   filter wiring and the lobby links the channel.
   Usage: node test-vh1.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const LIBFILE = process.env.VH1_LIB || path.join(ROOT, 'library.js');
const PAGEFILE = process.env.VH1_PAGE || path.join(ROOT, 'videodose', 'index.html');
const LOBBYFILE = process.env.VH1_LOBBY || path.join(ROOT, 'index.html');
const RM = process.env.SENSI_RM === '1';

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('  FAIL ' + name); }
}

/* ================= 1. DATA ================= */
console.log('data flag');
const libCtx = {};
vm.createContext(libCtx);
vm.runInContext(fs.readFileSync(LIBFILE, 'utf8') + ';this.LIB = LIBRARY; this.BL = BLOCKLIST;', libCtx);
const LIB = libCtx.LIB, BLOCKLIST = libCtx.BL;
ok(Array.isArray(LIB) && LIB.length > 1000, 'library loads (' + LIB.length + ' entries)');

const KNOWN_VIDEO_IDS = new Set([
  'cg07l_gHAAw',
  'WOvSSC0UsPI', 'XduzQHGQ-Ug', 'lPUk7AQuoLM', 'ItFcvavfPZU', 'CKSI0XQ6z4c',
  'pb8yga8kygU', 's0sOHofIiw0', 'nz_zu-ihmk0', 'j3YPIamA49c', 'OKM7GCSdk6A',
]);
const NON_VIDEO_IDS = new Set([
  'aiOuD-9r7kk', '_rTvMLvjtUM', 'RswcTUQ91Ns', '1VpfzcQWhN0', 'Gj9Y61TV_Fo',
  'PnQpYiGddM0', '242kmV49xCU', 'QXV2boAi3sc', 'naZYKtrj0_s', 'ziQSNGFzlp4',
  'x5faT66jmG4',
]);
function expectedVideo(t) {
  if (!t.youtubeId) return false;
  if (NON_VIDEO_IDS.has(t.youtubeId)) return false;
  if (KNOWN_VIDEO_IDS.has(t.youtubeId)) return true;
  const s = String(t.title || '');
  return /official (music )?video/i.test(s)
    || /music video/i.test(s)
    || /official visuali[sz]er/i.test(s)
    || /(^|[\(\[\|–—-]\s*)live\b/i.test(s)
    || /\blive (at|from|on)\b/i.test(s)
    || /\blive session/i.test(s);
}
let mismatches = 0, flaggedLines = 0;
LIB.forEach(t => {
  const want = expectedVideo(t);
  if (!!t.video !== want) mismatches++;
  if (t.video) {
    flaggedLines++;
    if (t.video !== true) mismatches++;
    if (!t.youtubeId) mismatches++;
  }
});
ok(mismatches === 0, 'every entry\'s flag matches the stated criteria exactly (' + mismatches + ' mismatches)');
const flaggedIds = new Set(LIB.filter(t => t.video).map(t => t.youtubeId));
console.log('  ·   flagged lines: ' + flaggedLines + ' / ' + LIB.length + ' · unique videos: ' + flaggedIds.size);
ok(!flaggedIds.has('aiOuD-9r7kk'), 'a frame-verified static upload (Chillhop Live Session) is not flagged');
ok(!flaggedIds.has('x5faT66jmG4'), 'In Motion is not flagged — its upload is a static cover image (frame-verified)');
ok(flaggedIds.has('WOvSSC0UsPI'), 'a frame-verified video the markers miss (Could You Be Loved) is flagged');
ok(!LIB.some(t => 'video' in t && t.video !== true), 'the flag is only ever emitted as video: true — unflagged entries carry no key');

/* ================= 2. LOGIC ================= */
console.log('queue logic');
const V = require(path.join(ROOT, 'vh1.js'));
ok(V && typeof V.buildQueue === 'function', 'vh1.js exposes buildQueue');
const queue = V.buildQueue(LIB, BLOCKLIST);
ok(queue.length === flaggedIds.size, 'channel queue holds each flagged video once (' + queue.length + ' tracks)');
ok(queue.every(t => V.isVideoTrack(t)), 'queue admits flagged tracks only');
ok(queue.every(t => !V.isBlocked(t, BLOCKLIST)), 'no blocked track reaches the queue');
ok(new Set(queue.map(t => t.youtubeId)).size === queue.length, 'queue is deduped by YouTube ID');
const blockedId = queue.length ? queue[0].youtubeId : null;
ok(blockedId && V.buildQueue(LIB, [blockedId]).length === queue.length - 1, 'a blocklist ID removes its track from the queue');
const blockedTitle = queue.length ? queue[0].title : null;
ok(blockedTitle && V.buildQueue(LIB, [blockedTitle]).length === queue.length - 1, 'a blocklist title removes its track from the queue');
ok(V.nextIndex(queue.length - 1, queue.length) === 0, 'next after the last track wraps to the first');
ok(V.prevIndex(0, queue.length) === queue.length - 1, 'previous before the first track wraps to the last');
ok(V.nextIndex(0, 0) === -1 && V.prevIndex(0, 0) === -1, 'an empty set has no next or previous');
ok(V.buildQueue([], []).length === 0, 'an empty library yields an empty queue');

/* ================= 3. PAGE ================= */
function makeEl(tag) {
  const set = new Set();
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    children: [], parentNode: null, style: {}, attrs: {}, _text: '', innerHTML: '', id: '', value: '',
    _handlers: {}, _qs: {},
    classList: {
      add: (...cs) => cs.forEach(c => set.add(c)),
      remove: (...cs) => cs.forEach(c => set.delete(c)),
      contains: c => set.has(c),
      toggle: (c, force) => { const on = force === undefined ? !set.has(c) : !!force; if (on) set.add(c); else set.delete(c); return on; }
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    insertBefore(c) { c.parentNode = this; this.children.push(c); return c; },
    addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
    removeEventListener() {},
    fire(ev, arg) { (this._handlers[ev] || []).slice().forEach(fn => fn(arg || { type: ev })); },
    click() { this.fire('click'); },
    querySelector(sel) { return this._qs[sel] || (this._qs[sel] = makeEl('span')); }
  };
  Object.defineProperty(el, 'className', {
    get() { return [...set].join(' '); },
    set(v) { set.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => set.add(c)); }
  });
  Object.defineProperty(el, 'textContent', {
    get() { return this._text + this.children.map(c => c.textContent).join(''); },
    set(v) { this._text = String(v); this.children = []; }
  });
  return el;
}

function buildWorld(store) {
  const byId = {};
  const lsStore = store || new Map();
  const mk = (id, tag) => { const el = makeEl(tag); el.id = id; byId[id] = el; return el; };
  mk('playBtn', 'button'); mk('prevBtn', 'button'); mk('nextBtn', 'button'); mk('volBtn', 'button');
  const slider = mk('volSlider', 'input'); slider.value = '80';
  mk('trkTitle', 'p'); mk('trkArtist', 'p'); mk('chanCap', 'p'); mk('chanList', 'ol'); mk('stagePlayer', 'div');

  const winListeners = {};
  const calls = [];
  let playerCfg = null;
  const fakePlayer = {
    _state: 2,
    mute() { calls.push('mute'); },
    unMute() { calls.push('unMute'); },
    setVolume(v) { calls.push('setVolume:' + v); },
    playVideo() { calls.push('playVideo'); this._state = 1; if (playerCfg) playerCfg.events.onStateChange({ data: 1 }); },
    pauseVideo() { calls.push('pauseVideo'); this._state = 2; if (playerCfg) playerCfg.events.onStateChange({ data: 2 }); },
    loadVideoById(id) { calls.push('load:' + id); this._state = 1; if (playerCfg) playerCfg.events.onStateChange({ data: 1 }); },
    cueVideoById(id) { calls.push('cue:' + id); },
    getPlayerState() { return this._state; }
  };
  const documentStub = {
    hidden: false,
    head: makeEl('head'),
    getElementById: id => byId[id] || null,
    createElement: tag => makeEl(tag),
    getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }]
  };
  const ctx = {
    console, Math, JSON, Date, Set, Map, Array, Object, Number, String, Boolean, RegExp, Error,
    localStorage: {
      getItem: k => (lsStore.has(k) ? lsStore.get(k) : null),
      setItem: (k, v) => lsStore.set(k, String(v)),
      removeItem: k => lsStore.delete(k)
    },
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    document: documentStub,
    navigator: { userAgent: 'test-vh1' },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    matchMedia: q => ({ matches: RM && /reduce/.test(q), addEventListener() {}, addListener() {} }),
    addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    removeEventListener() {},
    YT: {
      Player: class { constructor(id, cfg) { playerCfg = cfg; return fakePlayer; } },
      PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0, BUFFERING: 3, CUED: 5 }
    }
  };
  ctx.window = ctx;
  return {
    ctx, byId, calls, fakePlayer, lsStore,
    get playerCfg() { return playerCfg; },
    fireWin(ev, arg) { (winListeners[ev] || []).slice().forEach(fn => fn(arg || { type: ev })); }
  };
}

const pageHtml = fs.readFileSync(PAGEFILE, 'utf8');
console.log('static page');
ok(!/mini-player(\.js|\.css|-rotation)/.test(pageHtml), 'channel page carries no mini-player module (the page is the player)');
ok(/aspect-ratio:16\/9/.test(pageHtml), 'the stage presents the video large, 16:9');
ok(/class="transport"/.test(pageHtml), 'the transport controls sit in a page-laid-out centered cluster');
ok(/data-icon="play"/.test(pageHtml) && /data-icon="pause"/.test(pageHtml) && /data-icon="prev"/.test(pageHtml) && /data-icon="next"/.test(pageHtml), 'the channel uses the house inline SVG icon set (play, pause, previous, next)');
ok(!/[⏮⏭▶⏸]/.test(pageHtml), 'no text-glyph transport icons remain — layout never depends on embed-rendered controls');
ok(/<script src="\.\.\/library\.js"><\/script>/.test(pageHtml) && /<script src="\.\.\/vh1\.js"><\/script>/.test(pageHtml), 'page loads the library and the shared vh1 logic');
ok(/<script src="\.\.\/random-entry\.js"><\/script>/.test(pageHtml), 'page loads the shared random-entry helper');

function loadWorld(store) {
  const w = buildWorld(store);
  vm.createContext(w.ctx);
  vm.runInContext(fs.readFileSync(LIBFILE, 'utf8'), w.ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'random-entry.js'), 'utf8'), w.ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vh1.js'), 'utf8'), w.ctx);
  const scripts = [];
  pageHtml.replace(/<script>([\s\S]*?)<\/script>/g, (m, body) => { scripts.push(body); return m; });
  scripts.forEach(s => vm.runInContext(s, w.ctx));
  return { w, nScripts: scripts.length };
}

console.log(RM ? 'channel behaviour (reduced motion)' : 'channel behaviour');
const { w, nScripts } = loadWorld();
ok(nScripts === 1, 'page runs exactly one inline script');
const H = w.ctx.__vh1 || { queue: [], index: () => -1, jumpTo() {}, state: () => ({}) };
ok(!!H && Array.isArray(H.queue), 'page exposes its queue for checks');
ok(H && H.queue.length === queue.length, 'page queue holds the full verified set (' + (H && H.queue.length) + ')');
ok(H && JSON.stringify(H.queue.map(x => x.youtubeId).sort()) === JSON.stringify(queue.map(x => x.youtubeId).sort()), 'page queue is a permutation of the verified queue — shuffled, nothing added or lost');
ok(H && H.queue.every(t => t.video === true && !!t.youtubeId), 'page queue contains flagged tracks only');
ok(w.byId.chanList.children.length === queue.length, 'browse list renders one row per queued video');
ok(w.byId.chanCap.textContent.indexOf(String(queue.length)) !== -1, 'caption states the set size');
ok(w.byId.trkTitle.textContent === H.queue[0].title, 'bar names the first video');

if (typeof w.ctx.onYouTubeIframeAPIReady === 'function') w.ctx.onYouTubeIframeAPIReady();
ok(!!w.playerCfg, 'player is created when the API lands');
ok(!!w.playerCfg && w.playerCfg.videoId === H.queue[0].youtubeId, 'player opens on the first queued video');
if (w.playerCfg) w.playerCfg.events.onReady();
const muteAt = w.calls.indexOf('mute');
ok(muteAt !== -1, 'player is muted before anything else');
if (!RM) {
  const playAt = w.calls.indexOf('playVideo');
  ok(playAt > muteAt, 'autoplay follows the mute (muted start)');
  w.fireWin('pointerdown');
  ok(w.calls.includes('unMute') && w.calls.includes('setVolume:80'), 'first touch swells the sound in at the slider level (80)');
  ok(H.state().soundOn === true, 'state records the sound as on after the touch');
  /* end of track → the channel moves on by itself */
  if (w.playerCfg) w.playerCfg.events.onStateChange({ data: 0 });
  ok(H.index() === 1 && w.calls.includes('load:' + H.queue[1].youtubeId), 'track end auto-advances to the next video');
  /* wrap-around at the end of the set */
  H.jumpTo(queue.length - 1);
  if (w.playerCfg) w.playerCfg.events.onStateChange({ data: 0 });
  ok(H.index() === 0, 'the set loops: after the last video comes the first');
  /* browse-list jump */
  if (w.byId.chanList.children[2]) w.byId.chanList.children[2].click();
  ok(H.index() === 2 && w.calls.includes('load:' + H.queue[2].youtubeId), 'tapping a browse row plays that video now');
  /* next / previous buttons */
  w.byId.nextBtn.click();
  ok(H.index() === 3, 'next button advances the channel');
  w.byId.prevBtn.click();
  ok(H.index() === 2, 'previous button steps back');
} else {
  ok(!w.calls.includes('playVideo'), 'reduced motion: no autoplay — the channel waits for a press');
  w.byId.playBtn.click();
  ok(w.calls.includes('playVideo'), 'reduced motion: pressing play starts the video');
}

/* pause-by-hand disarms the swell — a fresh world, no touch yet */
if (!RM) {
  console.log('pause disarm');
  const fresh = loadWorld().w;
  if (typeof fresh.ctx.onYouTubeIframeAPIReady === 'function') fresh.ctx.onYouTubeIframeAPIReady();
  if (fresh.playerCfg) fresh.playerCfg.events.onReady();
  fresh.byId.playBtn.click(); /* the viewer pauses by hand before ever touching elsewhere */
  ok(fresh.calls.includes('pauseVideo'), 'pause by hand pauses');
  ok((fresh.ctx.__vh1 || { state: () => ({}) }).state().userStopped === true, 'the pause is recorded as the viewer\'s choice');
  fresh.fireWin('pointerdown');
  ok(!fresh.calls.includes('unMute'), 'a later touch does not swell the sound over a hand-made pause');
}

/* ================= randomized entry: no repeat opener ================= */
console.log('randomized entry');
{
  const first = loadWorld();
  const fq = (first.w.ctx.__vh1 || {}).queue || [];
  ok(fq.length > 1, 'first visit deals a full channel queue');
  const second = loadWorld(first.w.lsStore);
  const sq = (second.w.ctx.__vh1 || {}).queue || [];
  ok(sq.length === fq.length, 'second visit deals the same-sized queue');
  ok(sq.length > 1 && fq.length > 1 && sq[0].youtubeId !== fq[0].youtubeId,
     'the second visit opens on a different video than the first (no repeat opener)');
  ok(JSON.stringify(sq.map(x => x.youtubeId).sort()) === JSON.stringify(fq.map(x => x.youtubeId).sort()),
     'both visits hold the same verified set, in a fresh order');
}

/* ================= room filter wiring ================= */
console.log('room filter');
const roomPages = [];
(function walk(d) {
  fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'vh1') walk(p); }
    else if (e.name === 'index.html') {
      const s = fs.readFileSync(p, 'utf8');
      if (s.includes('function renderTrackList')) roomPages.push([p, s]);
    }
  });
})(ROOT);
ok(roomPages.length === 21, 'found all 21 room pages (found ' + roomPages.length + ')');
ok(roomPages.every(([, s]) => s.includes('id="videoBtn"') && s.includes('id="videoCount"')), 'every room page carries the Videos only toggle');
ok(roomPages.every(([, s]) => s.includes('window.__videoOnly && !t.video')), 'every room list hides unflagged rows while the filter is on');
ok(roomPages.every(([, s]) => s.includes('video:!!t.video')), 'every room sequencer mapping carries the flag');
ok(roomPages.every(([, s]) => s.includes('libVideoFlag')), 'every stash mapping looks the flag up by ID');
ok(roomPages.every(([, s]) => s.includes('<span class="ph video">VIDEO</span>')), 'flagged rows wear a VIDEO badge');

const lobby = fs.readFileSync(LOBBYFILE, 'utf8');
ok(/href="videodose\/"/.test(lobby), 'the lobby links the channel');
ok(!/VH1/.test(lobby), 'the lobby carries no trace of the old channel name');
const stub = fs.readFileSync(path.join(ROOT, 'vh1', 'index.html'), 'utf8');
ok(/http-equiv="refresh"/.test(stub) && /\.\.\/videodose\//.test(stub), 'the old route is a redirect stub to the new channel page');
ok(!/VH1/.test(stub), 'the redirect stub carries no trace of the old channel name');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
