/* ================= VIDEO MODE — shared room-player module =================
   Loaded by every catalog room page, after the player scripts.
   The toggle in the player controls restages the room: the current
   track's YouTube video becomes the room's full-bleed background at
   tuned opacity under a dark shade, and a generative wave layer —
   the mini-player panel's line-field language, re-derived here for
   the room — renders over it and answers the pointer.

   One player, one sound: the module never creates a second player
   or embed. It moves the room's own #ytWrap element into a fixed
   stage (the iframe inside it is untouched, so playback, position
   and the audio-owner arbitration carry on exactly as they were)
   and moves it back to its marked home when the mode turns off.
   Off means off: stage removed, wrap restored, body class gone,
   layout identical to the room as it shipped.

   The wave layer is synthetic, like the panel's: nothing reads the
   waveform (the embed is cross-origin). Its phase is a pure
   function of playback position and tempo — the room's Pulse beat
   anchor when one is live, the track's beat map or estimated tempo
   otherwise — so a pause freezes the field where the music stopped.
   Reduced motion draws a single still frame and starts no loop. */
(function () {
  'use strict';

  var btn = document.getElementById('videoModeBtn');
  var wrap = document.getElementById('ytWrap');
  if (!btn || !wrap) return;

  var RM = false;
  try {
    RM = (typeof reducedMotion !== 'undefined')
      ? !!reducedMotion
      : !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {
    try { RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e2) { RM = false; }
  }

  var rafFn = window.requestAnimationFrame
    ? function (cb) { return window.requestAnimationFrame(cb); }
    : function (cb) { return setTimeout(function () { cb(Date.now()); }, 50); };

  /* ---- the room's own state, read through its globals ---- */
  function pageState() { try { return (typeof state !== 'undefined') ? state : null; } catch (e) { return null; } }
  function curTrack() { try { return (typeof currentTrack === 'function') ? currentTrack() : null; } catch (e) { return null; } }
  function curStage() { try { return (typeof stageMode !== 'undefined') ? stageMode : 'youtube'; } catch (e) { return 'youtube'; } }
  function isPlaying() { var s = pageState(); return !!(s && s.playing); }
  function playerPos() {
    try {
      if (typeof ytPlayer !== 'undefined' && ytPlayer && ytPlayer.getCurrentTime) {
        var p = ytPlayer.getCurrentTime();
        if (typeof p === 'number' && isFinite(p)) return p;
      }
    } catch (e) {}
    return -1;
  }

  function driveFor(t) {
    if (t && t.bpm > 0) return { drive: 'beat', bpm: t.bpm, offset: t.beatOffset || 0 };
    if (t && t.bpmEstimate > 0) return { drive: 'estimated', bpm: t.bpmEstimate, offset: 0 };
    return { drive: 'estimated', bpm: 100, offset: 0 };
  }

  /* free-running beat phase for when the player reports no position
     (the fallback embed): advances only while the room is playing */
  var freeBeats = 0, lastTick = 0;
  function beatNow(now) {
    var dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0;
    lastTick = now;
    try {
      if (typeof PULSE_ON !== 'undefined' && PULSE_ON &&
          typeof beatAnchor !== 'undefined' && beatAnchor && beatAnchor.bpm > 0) {
        var pos = beatAnchor.pos;
        if (isPlaying() && beatAnchor.at) pos += (Date.now() - beatAnchor.at) / 1000;
        return { beats: Math.max(0, (pos - (beatAnchor.offset || 0))) * beatAnchor.bpm / 60, bpm: beatAnchor.bpm, drive: 'beat' };
      }
    } catch (e) {}
    var d = driveFor(curTrack());
    var p = playerPos();
    if (p >= 0) return { beats: Math.max(0, (p - d.offset)) * d.bpm / 60, bpm: d.bpm, drive: d.drive };
    if (isPlaying()) freeBeats += dt * d.bpm / 60;
    return { beats: freeBeats, bpm: d.bpm, drive: d.drive };
  }

  /* ---- the stage ---- */
  var on = false, run = 0;
  var stage = null, shade = null, canvas = null, ctx = null, marker = null;
  var vm = { frames: 0, beat: 0, bpm: 0, drive: '', pulse: 0 };
  var ptr = { x: 0.5, y: 0.5, energy: 0, active: false };

  function buildStage() {
    stage = document.createElement('div');
    stage.className = 'vm-stage';
    stage.id = 'vmStage';
    shade = document.createElement('div');
    shade.className = 'vm-shade';
    canvas = document.createElement('canvas');
    canvas.id = 'vmCanvas';
    canvas.className = 'vm-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    stage.appendChild(shade);
    stage.appendChild(canvas);
    canvas._vm = vm;
    try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
  }

  function sizeCanvas() {
    if (!canvas) return;
    var w = window.innerWidth || 960, h = window.innerHeight || 640;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  function drawFrame(now) {
    if (!ctx || !canvas) return;
    var W = canvas.width, H = canvas.height;
    if (!W || !H) return;
    var b = beatNow(now || Date.now());
    var frac = b.beats - Math.floor(b.beats);
    var pulse = (1 - frac) * (1 - frac);
    vm.beat = b.beats; vm.bpm = b.bpm; vm.drive = b.drive; vm.pulse = pulse; vm.frames++;

    ctx.clearRect(0, 0, W, H);

    /* soft house-mint glow, leaning toward the pointer when it stirs */
    var gx = (ptr.active ? ptr.x : 0.5) * W, gy = (ptr.active ? ptr.y : 0.5) * H;
    var rg = ctx.createRadialGradient(gx, gy, 8, gx, gy, W * (0.42 + 0.10 * pulse));
    rg.addColorStop(0, 'rgba(126,226,168,' + (0.08 + 0.10 * pulse + 0.08 * ptr.energy).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(126,226,168,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

    /* the line-field: five flowing lines in the house palette; the
       pointer raises a swell in the field that travels with the hand */
    var colors = ['#7ee2a8', '#7cc4ff', '#ffb3c2', '#9fb0c7', '#e9eefb'];
    ctx.lineWidth = Math.max(1.5, W / 560);
    var step = W < 900 ? 10 : 7;
    var px = ptr.x * W, sigma = W * 0.09;
    for (var i = 0; i < 5; i++) {
      var midY = H * (0.22 + 0.14 * i);
      var amp = (6 + 2 * i) * (H / 280) * (0.65 + 0.55 * pulse);
      var speed = 0.9 + 0.22 * i;
      ctx.beginPath();
      for (var x = 0; x <= W; x += step) {
        var ph = (x / W) * Math.PI * (2.2 + 0.3 * i) + b.beats * speed + i * 1.7;
        var y = midY + Math.sin(ph) * amp + Math.sin(ph * 0.37 + b.beats * 0.5) * amp * 0.35;
        if (ptr.energy > 0.01) {
          var dx = x - px;
          y += ptr.energy * H * 0.055 * Math.exp(-(dx * dx) / (2 * sigma * sigma)) * Math.sin(b.beats * 2 + x * 0.012 + i * 0.9);
        }
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = colors[i];
      ctx.globalAlpha = 0.26 + 0.09 * i + 0.22 * pulse * (i === 1 ? 1 : 0.3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    /* drifting motes, denser on larger rooms */
    var motes = W < 900 ? 16 : 30;
    ctx.fillStyle = '#e9eefb';
    for (var p = 0; p < motes; p++) {
      var seed = Math.sin(p * 127.1) * 43758.5453;
      var fx = seed - Math.floor(seed);
      var drift = (b.beats * (0.008 + 0.01 * (p % 5)) + fx) % 1;
      var mx = drift * W;
      var my = H * (0.5 + 0.42 * Math.sin(p * 2.39 + b.beats * (0.6 + (p % 3) * 0.23)));
      ctx.globalAlpha = 0.10 + 0.20 * pulse * ((p % 4) / 3);
      ctx.beginPath(); ctx.arc(mx, my, Math.max(1.2, W / 700), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    ptr.energy *= 0.94;
  }

  function loop(r) {
    if (r !== run || !on) return;
    var hidden = false;
    try { hidden = !!document.hidden; } catch (e) {}
    if (!hidden) drawFrame(Date.now());
    rafFn(function () { loop(r); });
  }

  function enable() {
    if (on) return;
    if (!stage) buildStage();
    /* mark the wrap's home, then restage it — the element (and the
       player inside it) is moved, never rebuilt */
    marker = document.createElement('div');
    marker.id = 'vmHome';
    marker.style.display = 'none';
    if (wrap.parentNode) wrap.parentNode.insertBefore(marker, wrap);
    stage.appendChild(wrap);
    document.body.appendChild(stage);
    document.body.classList.add('vm-on');
    on = true;
    btn.setAttribute('aria-pressed', 'true');
    sizeCanvas();
    run++;
    if (RM) { drawFrame(Date.now()); return; } /* one still frame, no loop */
    var r = run;
    rafFn(function () { loop(r); });
  }

  function disable() {
    if (!on) return;
    on = false;
    run++;
    if (marker && marker.parentNode) {
      marker.parentNode.insertBefore(wrap, marker);
      marker.remove();
    }
    marker = null;
    if (stage) stage.remove();
    document.body.classList.remove('vm-on');
    btn.setAttribute('aria-pressed', 'false');
  }

  /* ---- availability: the mode belongs to a playing YouTube-stage
     track with a video; anything else dims the toggle, and a mode
     left on when its track gives way to a video-less or Spotify
     track politely restores the room ---- */
  function available() {
    var s = pageState(), t = curTrack();
    /* a track whose catalog entry is flagged as carrying no real
       video (an audio upload wearing a video id) is out, exactly
       like a track with no id at all */
    return !!(s && s.started && t && t.id && t.video !== false && curStage() === 'youtube');
  }
  function sync() {
    var avail = available();
    btn.disabled = !avail;
    btn.classList.toggle('vm-unavail', !avail);
    btn.title = avail
      ? "Fill the room with this track's video"
      : 'Video mode joins in once a YouTube track with a video is playing';
    if (!avail && on) disable();
  }

  btn.addEventListener('click', function () {
    if (!available()) { sync(); return; }
    if (on) disable(); else enable();
  });
  window.addEventListener('pointermove', function (e) {
    if (!on) return;
    var w = window.innerWidth || 1, h = window.innerHeight || 1;
    if (typeof e.clientX === 'number') { ptr.x = e.clientX / w; ptr.active = true; }
    if (typeof e.clientY === 'number') { ptr.y = e.clientY / h; }
    ptr.energy = Math.min(1, ptr.energy + 0.35);
    if (RM) drawFrame(Date.now()); /* a still that answers the hand, once per stir */
  });
  window.addEventListener('resize', function () { if (on) { sizeCanvas(); if (RM) drawFrame(Date.now()); } });

  sync();
  setInterval(sync, 600);

  window.SensiDoseVideoMode = {
    on: function () { return on; },
    enable: enable,
    disable: disable,
    sync: sync,
    available: available,
    state: vm,
    reducedMotion: RM
  };
})();
