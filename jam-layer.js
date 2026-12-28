/* SensiDose jam layer — play along with whatever is playing.
   A toggleable instrument that sits beside the player: a typing
   keyboard and an on-screen piano locked to a key and scale (so
   there are no wrong notes), plus mouse instruments on a small
   stage. Tap a note to play it; hold it and the note blooms into
   a chord built from the same scale. Everything is synthesized
   live with WebAudio — no samples, no downloads.

   The layer is OFF by default. The only thing it adds to a page
   is a small "Jam" pill in the bottom-left corner; nothing is
   captured, created or played until the listener turns it on.
   Turning it off again releases every held note and takes the
   keyboard back. Playback, rooms and the catalog are untouched
   either way — the jam layer only ever adds its own sounds on
   top of the song.

   Keys: the catalog does not carry per-song keys yet, so each
   room carries a default key and scale, chosen for the room's
   character (energy and mood, from rooms-meta). The listener can
   re-lock to any key and either scale from the panel; changing
   rooms re-locks to the new room's default.

     weed/chill              A  minor pentatonic
     weed/groovin            G  minor pentatonic
     weed/thug-life          C  minor pentatonic
     ecstasy/dance           F# natural minor
     ecstasy/floored         D  minor pentatonic
     ecstasy/rolling-balls   E  natural minor
     shrooms/matrix          F# minor pentatonic
     shrooms/shaman          D  natural minor
     shrooms/space           C  natural minor
     lsd/calm                G  natural minor
     lsd/trippy              A  natural minor
     lsd/rockstar            E  minor pentatonic
     secret/negative-harmony A# natural minor
     secret/hypnagogia       F  natural minor
     secret/stillpoint       C  minor pentatonic
     secret/second-wind      B  natural minor
     stash                   A  minor pentatonic
     (no room — the lobby)   A  minor pentatonic
     (no room — VideoDose)   A  minor pentatonic

   VideoDose is a channel, not a room: its tracks come from every
   room, so it carries no room pin and opens on the same default
   as the lobby until the listener re-locks from the panel. The
   old vh1 path is a redirect stub, not a page, and stays unwired.

   Latency is the primary spec, as in the prototype this was
   ported from: the AudioContext is created with
   latencyHint "interactive", voices are built on the spot from
   oscillators, there is one light shared echo and nothing else
   in the chain. The panel shows the latency the browser reports.

   Pair with jam-layer.css. No dependencies. */
(function () {
  'use strict';
  if (window.__sensidoseJamLayer) return;
  window.__sensidoseJamLayer = true;

  /* ---------------- musical state ---------------- */
  var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var SCALES = {
    pent: { label: 'Minor Pentatonic', iv: [0, 3, 5, 7, 10] },
    nat: { label: 'Natural Minor', iv: [0, 2, 3, 5, 7, 8, 10] }
  };
  var ROOM_KEYS = {
    'weed/chill': { root: 9, scale: 'pent' },
    'weed/groovin': { root: 7, scale: 'pent' },
    'weed/thug-life': { root: 0, scale: 'pent' },
    'ecstasy/dance': { root: 6, scale: 'nat' },
    'ecstasy/floored': { root: 2, scale: 'pent' },
    'ecstasy/rolling-balls': { root: 4, scale: 'nat' },
    'shrooms/matrix': { root: 6, scale: 'pent' },
    'shrooms/shaman': { root: 2, scale: 'nat' },
    'shrooms/space': { root: 0, scale: 'nat' },
    'lsd/calm': { root: 7, scale: 'nat' },
    'lsd/trippy': { root: 9, scale: 'nat' },
    'lsd/rockstar': { root: 4, scale: 'pent' },
    'secret/negative-harmony': { root: 10, scale: 'nat' },
    'secret/hypnagogia': { root: 5, scale: 'nat' },
    'secret/stillpoint': { root: 0, scale: 'pent' },
    'secret/second-wind': { root: 11, scale: 'nat' },
    'stash': { root: 9, scale: 'pent' }
  };
  var DEFAULT_KEY = { root: 9, scale: 'pent' };
  var MOOD_ROOMS = {
    mellow: 'weed/chill', energetic: 'ecstasy/dance',
    upbeat: 'weed/groovin', downbeat: 'ecstasy/floored'
  };

  var enabled = false;
  var keyPc = DEFAULT_KEY.root;
  var scaleKey = DEFAULT_KEY.scale;
  var instrument = 'keys';
  var roomNow = null; /* room key the current lock came from */

  function scaleIv() { return SCALES[scaleKey].iv; }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function noteName(m) { return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  function keyDiff() { var d = (keyPc - 9 + 12) % 12; if (d > 6) d -= 12; return d; }
  function keyBaseMidi() { return 57 + keyDiff(); } /* A3 in the home key */
  function degreeToMidi(deg) {
    var iv = scaleIv(), len = iv.length;
    var oct = Math.floor(deg / len);
    var step = iv[((deg % len) + len) % len];
    return keyBaseMidi() + oct * 12 + step;
  }
  function snapToScale(midi) {
    var iv = scaleIv();
    var rel = ((midi - keyBaseMidi()) % 12 + 12) % 12;
    if (iv.indexOf(rel) >= 0) return midi;
    for (var d = 1; d <= 6; d++) {
      var lo = ((midi - d - keyBaseMidi()) % 12 + 12) % 12;
      if (iv.indexOf(lo) >= 0) return midi - d;
      var hi = ((midi + d - keyBaseMidi()) % 12 + 12) % 12;
      if (iv.indexOf(hi) >= 0) return midi + d;
    }
    return midi;
  }

  /* ---------------- which room is this? ---------------- */
  function roomFromLocation() {
    if (window.PAGE && window.PAGE.room) return String(window.PAGE.room);
    var h = (window.location.hash || '').replace(/^#\/?/, '');
    if (h.indexOf('mood/') === 0) return MOOD_ROOMS[h.slice(5)] || null;
    return h || null;
  }
  function applyRoom(room, force) {
    if (!force && room === roomNow) return;
    roomNow = room;
    var def = (room && ROOM_KEYS[room]) || DEFAULT_KEY;
    keyPc = def.root;
    scaleKey = def.scale;
    if (panelBuilt) refreshMusical();
  }

  /* ---------------- audio engine ----------------
     Lean on purpose: one master gain into one gentle compressor,
     one shared echo send, voices built from oscillators on the
     spot. Nothing is created until the layer is first enabled,
     which happens on a click — a user gesture — so the context
     starts running instead of suspended. */
  var actx = null, master = null, delaySend = null, noiseBuf = null;
  function ensureAudio() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      actx = new AC({ latencyHint: 'interactive' });
      master = actx.createGain();
      master.gain.value = 0.72;
      var comp = actx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 20; comp.ratio.value = 4;
      comp.attack.value = 0.004; comp.release.value = 0.18;
      master.connect(comp); comp.connect(actx.destination);
      var delay = actx.createDelay(1.0); delay.delayTime.value = 0.27;
      var fb = actx.createGain(); fb.gain.value = 0.22;
      var wet = actx.createGain(); wet.gain.value = 0.15;
      delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);
      delaySend = actx.createGain(); delaySend.gain.value = 1; delaySend.connect(delay);
      noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      syncLatency();
    }
    if (actx.state === 'suspended') actx.resume();
    return true;
  }
  function syncLatency() {
    if (!latEl || !actx) return;
    var lat = (actx.outputLatency || actx.baseLatency || 0) * 1000;
    latEl.textContent = lat > 0
      ? 'audio latency ~' + lat.toFixed(0) + ' ms — low-latency mode is on'
      : 'low-latency mode is on';
  }

  function makeHandle(g, nodes, release) {
    var stopped = false;
    return {
      stop: function (when) {
        if (stopped) return; stopped = true;
        var t = (typeof when === 'number') ? when : actx.currentTime;
        try {
          g.gain.cancelScheduledValues(t);
          g.gain.setTargetAtTime(0.0001, t, Math.max(0.03, release / 3));
        } catch (e) {}
        for (var i = 0; i < nodes.length; i++) {
          try { nodes[i].stop(t + release + 0.4); } catch (e) {}
        }
      }
    };
  }

  /* Start a synth voice. Returns a handle with .stop(when). */
  function noteStart(voice, midi, vel, when) {
    if (!actx) return null;
    vel = (vel == null) ? 0.9 : vel;
    var t = (typeof when === 'number') ? when : actx.currentTime;
    var f = mtof(midi);
    var g = actx.createGain(); g.gain.value = 0;
    g.connect(master);
    var oscs = [];
    function echo(amt) {
      var s = actx.createGain(); s.gain.value = amt;
      g.connect(s); s.connect(delaySend);
    }
    if (voice === 'bass') {
      var fltB = actx.createBiquadFilter(); fltB.type = 'lowpass'; fltB.frequency.value = 540; fltB.Q.value = 0.8;
      var o1 = actx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
      var o2 = actx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f;
      var g2 = actx.createGain(); g2.gain.value = 0.38;
      o1.connect(fltB); o2.connect(g2); g2.connect(fltB); fltB.connect(g);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel * 0.95, t + 0.008);
      g.gain.setTargetAtTime(vel * 0.58, t + 0.008, 0.10);
      o1.start(t); o2.start(t); oscs.push(o1, o2);
      return makeHandle(g, oscs, 0.16);
    }
    if (voice === 'keys') {
      var fltK = actx.createBiquadFilter(); fltK.type = 'lowpass'; fltK.frequency.value = 1750; fltK.Q.value = 0.4;
      var k1 = actx.createOscillator(); k1.type = 'triangle'; k1.frequency.value = f; k1.detune.value = -5;
      var k2 = actx.createOscillator(); k2.type = 'triangle'; k2.frequency.value = f; k2.detune.value = 5;
      k1.connect(fltK); k2.connect(fltK); fltK.connect(g);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel * 0.5, t + 0.012);
      g.gain.setTargetAtTime(vel * 0.30, t + 0.012, 0.24);
      echo(0.4);
      k1.start(t); k2.start(t); oscs.push(k1, k2);
      return makeHandle(g, oscs, 0.45);
    }
    /* lead */
    var fltL = actx.createBiquadFilter(); fltL.type = 'lowpass'; fltL.frequency.value = 2500; fltL.Q.value = 0.6;
    var o = actx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    var lfo = actx.createOscillator(); lfo.frequency.value = 5.6;
    var lfoG = actx.createGain();
    lfoG.gain.setValueAtTime(0, t);
    lfoG.gain.linearRampToValueAtTime(6, t + 0.28);
    lfo.connect(lfoG); lfoG.connect(o.detune);
    o.connect(fltL); fltL.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.42, t + 0.02);
    g.gain.setTargetAtTime(vel * 0.34, t + 0.02, 0.18);
    echo(0.65);
    o.start(t); lfo.start(t); oscs.push(o, lfo);
    return makeHandle(g, oscs, 0.28);
  }
  /* Trigger a note that releases itself after dur seconds. */
  function notePlay(voice, midi, vel, when, dur) {
    var h = noteStart(voice, midi, vel, when);
    if (h && typeof when === 'number' && typeof dur === 'number') h.stop(when + dur);
    return h;
  }
  /* The wheel-click percussion: a tuned sine drop with a noise
     tick, synthesized like everything else here. */
  function percHit(t, vel, tuneSemis) {
    var mult = Math.pow(2, (tuneSemis || 0) / 12);
    var o = actx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(175 * mult, t);
    o.frequency.exponentialRampToValueAtTime(85 * mult, t + 0.14);
    var g = actx.createGain();
    g.gain.setValueAtTime(vel * 0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.22);
    var src = actx.createBufferSource(); src.buffer = noiseBuf;
    var hp = actx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000;
    var ng = actx.createGain();
    ng.gain.setValueAtTime(vel * 0.20, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(hp); hp.connect(ng); ng.connect(master);
    src.start(t); src.stop(t + 0.06);
  }

  /* ---------------- the panel ---------------- */
  var root = null, toggleBtn = null, panel = null, panelBuilt = false;
  var lockEl = null, latEl = null, kbUpperEl = null, kbLowerEl = null;
  var pianoEl = null, stageEl = null, mouseBtn = null;
  var keySel = null, scaleSel = null;
  var pianoKeys = {};   /* midi -> element */
  var flashTimers = {};

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function buildChrome() {
    root = el('div', 'sdj-root');
    panel = el('div', 'sdj-panel');
    panel.style.display = 'none';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Jam layer — play along');
    root.appendChild(panel);
    toggleBtn = el('button', 'sdj-toggle', '🎹 Jam');
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('aria-pressed', 'false');
    toggleBtn.setAttribute('aria-label', 'Turn the jam layer on or off');
    toggleBtn.addEventListener('click', function () { setEnabled(!enabled); });
    root.appendChild(toggleBtn);
    document.body.appendChild(root);
  }

  function buildPanel() {
    /* header */
    var head = el('div', 'sdj-head');
    head.appendChild(el('span', 'sdj-title', '🎹 Jam along'));
    var closeBtn = el('button', 'sdj-x', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Turn the jam layer off');
    closeBtn.addEventListener('click', function () { setEnabled(false); });
    head.appendChild(closeBtn);
    panel.appendChild(head);
    lockEl = el('div', 'sdj-lock');
    panel.appendChild(lockEl);

    /* controls: instrument, key, scale, volume */
    var ctl = el('div', 'sdj-ctl');
    var seg = el('div', 'sdj-seg');
    var segBtns = [];
    [['bass', 'Bass'], ['keys', 'Keys'], ['lead', 'Lead']].forEach(function (pair) {
      var b = el('button', 'sdj-seg-btn' + (pair[0] === instrument ? ' on' : ''), pair[1]);
      b.type = 'button';
      b.addEventListener('click', function () {
        instrument = pair[0];
        segBtns.forEach(function (x) { x.classList.toggle('on', x === b); });
      });
      segBtns.push(b);
      seg.appendChild(b);
    });
    ctl.appendChild(seg);

    var keyWrap = el('label', 'sdj-field');
    keyWrap.appendChild(el('span', null, 'Key'));
    keySel = el('select', 'sdj-select');
    NAMES.forEach(function (n, i) {
      var opt = el('option', null, n);
      opt.value = String(i);
      keySel.appendChild(opt);
    });
    keySel.addEventListener('change', function () {
      keyPc = parseInt(keySel.value, 10) || 0;
      refreshMusical();
    });
    keyWrap.appendChild(keySel);
    ctl.appendChild(keyWrap);

    var scaleWrap = el('label', 'sdj-field');
    scaleWrap.appendChild(el('span', null, 'Scale'));
    scaleSel = el('select', 'sdj-select');
    [['pent', 'Minor Pentatonic'], ['nat', 'Natural Minor']].forEach(function (pair) {
      var opt = el('option', null, pair[1]);
      opt.value = pair[0];
      scaleSel.appendChild(opt);
    });
    scaleSel.addEventListener('change', function () {
      scaleKey = scaleSel.value;
      refreshMusical();
    });
    scaleWrap.appendChild(scaleSel);
    ctl.appendChild(scaleWrap);

    var volWrap = el('label', 'sdj-field sdj-grow');
    volWrap.appendChild(el('span', null, 'Jam volume'));
    var vol = el('input', 'sdj-vol');
    vol.type = 'range'; vol.min = '0'; vol.max = '100'; vol.value = '80';
    vol.setAttribute('aria-label', 'Jam volume');
    vol.addEventListener('input', function () {
      if (master) master.gain.value = (Number(vol.value) / 100) * 0.9;
    });
    volWrap.appendChild(vol);
    ctl.appendChild(volWrap);
    panel.appendChild(ctl);

    latEl = el('div', 'sdj-lat', 'audio wakes up when the jam starts');
    panel.appendChild(latEl);

    /* typing keyboard map */
    panel.appendChild(el('div', 'sdj-hint',
      'Type to play — letter row low, number row high. Tap for a note, hold for a chord.'));
    kbUpperEl = el('div', 'sdj-kbmap');
    kbLowerEl = el('div', 'sdj-kbmap');
    panel.appendChild(kbUpperEl);
    panel.appendChild(kbLowerEl);

    /* piano */
    pianoEl = el('div', 'sdj-piano');
    panel.appendChild(pianoEl);
    panel.appendChild(el('div', 'sdj-hint',
      'Keys with a dot are in the scale. Any key you tap snaps to the nearest in-key note — no wrong notes.'));

    /* mouse stage */
    var mrow = el('div', 'sdj-ctl');
    mouseBtn = el('button', 'sdj-mouse-btn', 'Mouse mode: OFF');
    mouseBtn.type = 'button';
    mouseBtn.addEventListener('click', function () {
      mouseOn = !mouseOn;
      mouseBtn.textContent = 'Mouse mode: ' + (mouseOn ? 'ON' : 'OFF');
      stageEl.classList.toggle('on', mouseOn);
      fillStage();
      if (mouseOn) ensureAudio();
    });
    mrow.appendChild(mouseBtn);
    panel.appendChild(mrow);
    stageEl = el('div', 'sdj-stage');
    fillStage();
    panel.appendChild(stageEl);
    var tuners = el('div', 'sdj-tuners');
    TUNERS.forEach(function (t) {
      var box = el('div', 'sdj-tuner');
      var lab = el('label', null, t.label);
      lab.setAttribute('for', 'sdj-tune-' + t.id);
      var input = el('input');
      input.type = 'range'; input.id = 'sdj-tune-' + t.id;
      input.min = '-12'; input.max = '12'; input.step = '1'; input.value = '0';
      var val = el('span', 'sdj-tune-val', '+0 st');
      input.addEventListener('input', function () {
        var v = parseInt(input.value, 10) || 0;
        val.textContent = (v > 0 ? '+' : '') + v + ' st';
      });
      box.appendChild(lab); box.appendChild(input); box.appendChild(val);
      tuners.appendChild(box);
      t.input = input;
    });
    panel.appendChild(tuners);
    panel.appendChild(el('div', 'sdj-hint',
      'Tune your mouse: each slider bends that one trigger up or down by semitones.'));

    wireStage();
    panelBuilt = true;
    refreshMusical();
    syncLatency();
  }

  /* ---------------- typing keyboard ---------------- */
  var ROW_LOWER_CODES = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'];
  var ROW_UPPER_CODES = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
  var ROW_LOWER_TXT = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'];
  var ROW_UPPER_TXT = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  var HOLD_MS = 250;
  var keyMap = {};   /* code -> scale degree */
  var held = {};     /* code -> { handles, timer, degree } */

  function buildKeyMap() {
    keyMap = {};
    var len = scaleIv().length;
    ROW_LOWER_CODES.forEach(function (c, i) { keyMap[c] = i; });
    ROW_UPPER_CODES.forEach(function (c, i) { keyMap[c] = i + len; });
  }
  var kbEls = {};   /* code -> map element */
  function renderKbMap() {
    kbEls = {};
    function mk(rowEl, codes, txt, base) {
      rowEl.textContent = '';
      codes.forEach(function (c, i) {
        var k = el('div', 'sdj-k');
        k.appendChild(document.createTextNode(txt[i]));
        k.appendChild(el('small', null, String(base + i + 1)));
        rowEl.appendChild(k);
        kbEls[c] = k;
      });
    }
    mk(kbUpperEl, ROW_UPPER_CODES, ROW_UPPER_TXT, scaleIv().length);
    mk(kbLowerEl, ROW_LOWER_CODES, ROW_LOWER_TXT, 0);
  }
  function flashKb(code, on) {
    var elm = kbEls[code];
    if (elm) elm.classList.toggle('hit', on);
  }
  function onKeyDown(e) {
    if (!enabled || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.target && e.target.isContentEditable) return;
    var deg = keyMap[e.code];
    if (deg === undefined) return;
    e.preventDefault();
    if (!ensureAudio()) return;
    if (held[e.code]) return;
    var midi = degreeToMidi(deg);
    var h = noteStart(instrument, midi, 0.9);
    flashNote(midi);
    flashKb(e.code, true);
    var st = { handles: h ? [h] : [], degree: deg, timer: null };
    held[e.code] = st;
    st.timer = setTimeout(function () {
      if (!held[e.code]) return;
      [2, 4].forEach(function (sd) {
        var m2 = degreeToMidi(deg + sd);
        var hh = noteStart(instrument, m2, 0.5);
        if (hh) st.handles.push(hh);
        flashNote(m2);
      });
    }, HOLD_MS);
  }
  function onKeyUp(e) {
    var st = held[e.code];
    if (!st) return;
    delete held[e.code];
    if (st.timer) clearTimeout(st.timer);
    st.handles.forEach(function (h) { try { h.stop(); } catch (err) {} });
    flashKb(e.code, false);
  }
  function releaseAllKeys() {
    Object.keys(held).forEach(function (code) {
      var st = held[code];
      if (st.timer) clearTimeout(st.timer);
      st.handles.forEach(function (h) { try { h.stop(); } catch (err) {} });
      flashKb(code, false);
    });
    held = {};
  }

  /* ---------------- on-screen piano ---------------- */
  function flashNote(midi) {
    var elm = pianoKeys[midi];
    if (!elm) return;
    elm.classList.add('active');
    if (flashTimers[midi]) clearTimeout(flashTimers[midi]);
    flashTimers[midi] = setTimeout(function () { elm.classList.remove('active'); }, 170);
  }
  function buildPiano() {
    pianoEl.textContent = '';
    pianoKeys = {};
    var start = keyBaseMidi(), end = keyBaseMidi() + 24;
    function isBlack(m) { return [1, 3, 6, 8, 10].indexOf(((m % 12) + 12) % 12) >= 0; }
    var letterFor = {};
    ROW_LOWER_CODES.forEach(function (c, i) { letterFor[degreeToMidi(i)] = ROW_LOWER_TXT[i]; });
    ROW_UPPER_CODES.forEach(function (c, i) { letterFor[degreeToMidi(i + scaleIv().length)] = ROW_UPPER_TXT[i]; });
    var iv = scaleIv();
    function inScale(m) { return iv.indexOf(((m - start) % 12 + 12) % 12) >= 0; }
    function mkKey(m, black) {
      var elm = el('div', black ? 'sdj-bkey' : 'sdj-wkey');
      if (letterFor[m]) elm.appendChild(el('span', 'sdj-bdg', letterFor[m]));
      if (inScale(m)) elm.appendChild(el('span', 'sdj-dot'));
      elm.appendChild(el('span', 'sdj-nm', noteName(m)));
      elm.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        if (!ensureAudio()) return;
        var m2 = snapToScale(m);
        var h = noteStart(instrument, m2, 0.9);
        flashNote(m2);
        function up() {
          if (h) { try { h.stop(); } catch (err) {} }
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
        }
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      });
      pianoKeys[m] = elm;
      return elm;
    }
    var whites = [];
    for (var m = start; m <= end; m++) if (!isBlack(m)) whites.push(m);
    whites.forEach(function (wm) { pianoEl.appendChild(mkKey(wm, false)); });
    var wPct = 100 / whites.length;
    whites.forEach(function (wm, i) {
      var nxt = wm + 1;
      if (nxt <= end && isBlack(nxt)) {
        var b = mkKey(nxt, true);
        b.style.left = ((i + 1) * wPct) + '%';
        b.style.width = (wPct * 0.62) + '%';
        b.style.transform = 'translateX(-50%)';
        pianoEl.appendChild(b);
      }
    });
  }

  /* ---------------- mouse instruments ---------------- */
  var TUNERS = [
    { id: 'left', label: 'Left click — bass note' },
    { id: 'right', label: 'Right click — chord stab' },
    { id: 'wheel', label: 'Wheel click — percussion' },
    { id: 'scrUp', label: 'Scroll up — arp up' },
    { id: 'scrDn', label: 'Scroll down — arp down' }
  ];
  var mouseOn = false;
  var stageBass = null;
  var arpIdx = null;
  var lastWheel = 0;
  function tuneVal(id) {
    for (var i = 0; i < TUNERS.length; i++) {
      if (TUNERS[i].id === id && TUNERS[i].input) return parseInt(TUNERS[i].input.value, 10) || 0;
    }
    return 0;
  }
  function fillStage() {
    if (!stageEl) return;
    stageEl.textContent = '';
    var wrap = el('div');
    wrap.appendChild(el('span', 'sdj-stage-big', mouseOn ? 'Play here' : 'The stage'));
    wrap.appendChild(document.createTextNode(mouseOn
      ? 'Left click = bass · right click = chord stab · wheel click = percussion · scroll = arp'
      : 'Mouse mode is off. Flip it on and click, right-click, wheel-click and scroll right here.'));
    stageEl.appendChild(wrap);
  }
  function wireStage() {
    stageEl.addEventListener('pointerdown', function (e) {
      if (!mouseOn) return;
      e.preventDefault();
      if (!ensureAudio()) return;
      var t = actx.currentTime;
      if (e.button === 0) {
        if (stageBass) { try { stageBass.stop(); } catch (err) {} }
        var m = keyBaseMidi() - 24 + tuneVal('left');
        stageBass = noteStart('bass', m, 0.95);
        flashNote(m);
      } else if (e.button === 2) {
        [0, 2, 4].forEach(function (deg) {
          var mm = degreeToMidi(deg) - 12 + tuneVal('right');
          notePlay('keys', mm, 0.5, t, 0.32);
          flashNote(mm);
        });
      } else if (e.button === 1) {
        percHit(t, 0.9, tuneVal('wheel'));
      }
    });
    window.addEventListener('pointerup', function (e) {
      if (e.button === 0 && stageBass) {
        try { stageBass.stop(); } catch (err) {}
        stageBass = null;
      }
    });
    stageEl.addEventListener('contextmenu', function (e) { if (mouseOn) e.preventDefault(); });
    stageEl.addEventListener('wheel', function (e) {
      if (!mouseOn) return;
      e.preventDefault();
      if (!ensureAudio()) return;
      var now = performance.now();
      if (now - lastWheel < 55) return;
      lastWheel = now;
      var len = scaleIv().length;
      if (arpIdx === null) arpIdx = len;
      var up = e.deltaY < 0;
      arpIdx = clamp(arpIdx + (up ? 1 : -1), 0, len * 2 + 4);
      var m = degreeToMidi(arpIdx) + (up ? tuneVal('scrUp') : tuneVal('scrDn'));
      notePlay(instrument, m, 0.7, actx.currentTime, 0.3);
      flashNote(m);
    }, { passive: false });
  }

  /* ---------------- shared refresh / toggle ---------------- */
  function refreshMusical() {
    if (!panelBuilt) return;
    buildKeyMap();
    renderKbMap();
    buildPiano();
    if (keySel) keySel.value = String(keyPc);
    if (scaleSel) scaleSel.value = scaleKey;
    var roomLabel = roomNow ? roomNow : 'no room';
    lockEl.textContent = 'Locked to ' + NAMES[keyPc] + ' ' + SCALES[scaleKey].label.toLowerCase()
      + ' — ' + scaleIv().length + ' notes that always fit. Room: ' + roomLabel + '.';
  }
  function setEnabled(on) {
    if (on === enabled) return;
    enabled = on;
    toggleBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    toggleBtn.classList.toggle('on', on);
    if (on) {
      if (!panelBuilt) buildPanel();
      panel.style.display = 'block';
      ensureAudio();
      syncLatency();
    } else {
      releaseAllKeys();
      if (stageBass) { try { stageBass.stop(); } catch (e) {} stageBass = null; }
      if (panel) panel.style.display = 'none';
    }
  }

  /* ---------------- go ---------------- */
  buildChrome();
  applyRoom(roomFromLocation(), true);
  buildKeyMap();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('hashchange', function () { applyRoom(roomFromLocation(), false); });
  window.addEventListener('pagehide', function () { releaseAllKeys(); });
  document.addEventListener('fullscreenchange', function () {
    if (root) root.style.display = document.fullscreenElement ? 'none' : '';
  });

  /* exposed for the headless tests — the module's musical core */
  window.__sensidoseJam = {
    roomKeys: ROOM_KEYS,
    moodRooms: MOOD_ROOMS,
    roomFromLocation: roomFromLocation,
    setKey: function (pc, sc) { keyPc = pc; scaleKey = sc; refreshMusical(); },
    degreeToMidi: degreeToMidi,
    snapToScale: snapToScale,
    isEnabled: function () { return enabled; },
    setEnabled: setEnabled
  };
})();
