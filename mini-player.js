/* SensiDose mini player — a small fixed play bar for the corner of
   the page. Plays a random rotation of tracks through the YouTube
   IFrame API. Browsers block autoplay with sound, so the bar starts
   MUTED on arrival and the first touch anywhere on the page (or any
   control on the bar) turns the sound up — the same contract as the
   SensiDose lobby's opening track. A pause by hand disarms the
   first-touch swell so the page never talks over a choice.
   Reduced-motion devices get no autoplay at all — press play.

   Continuity: the playing track, its position, the queue order
   and the paused state are kept in sessionStorage, and a page load
   anywhere in the session restores them — the same track resumes
   from the same position instead of a new one being dealt. A
   track changes only when it ends or the listener presses next.

   The speaker button and slider set the level (0–100, house
   default 80). The choice is kept for the session — across track
   changes, page loads, and the panda's dismiss/restore cycle —
   and once the slider has been touched, the first-touch swell
   rises to the chosen level instead of the default.

   The bars button opens a small visual panel above the bar —
   flowing lines and soft ribbons on a canvas, in the house
   palette. The embed's audio is cross-origin and cannot be
   analyzed, so the visual is synthetic by design: for a track
   with a Pulse beat map it is driven by that beat clock (song
   position against the map's bpm and beatOffset); for an
   unmapped track it flows at the estimated tempo carried in
   the rotation data. It freezes when playback pauses or the
   page hides, and reduced-motion devices get a single still
   frame instead of the loop.

   The ✕ closes the bar for real: playback stops, the bar unmounts,
   and a panda moves into the corner for the rest of the session.
   Clicking the panda asks whether the music should come back;
   clicking the offer brings the bar back (with sound — it was a
   click), clicking anywhere else leaves the panda as he is.

   Data: the page supplies the rotation before this script loads —
     window.SENSIDOSE_MINI_ROTATION = [{ videoId, title, artist }]
   Entries keyed with youtubeId instead of videoId are accepted too,
   and window.SENSIDOSE_HEAVY_ROTATION is read as a fallback so the
   canonical Heavy Rotation file can drive the bar unchanged.
   Pair with mini-player.css. No dependencies. */
(function () {
  'use strict';
  if (window.__sensidoseMiniPlayer) return;
  window.__sensidoseMiniPlayer = true;

  function normalize(list) {
    var out = [];
    if (!list || !list.length) return out;
    for (var i = 0; i < list.length; i++) {
      var t = list[i] || {};
      var id = t.videoId || t.youtubeId || '';
      if (/^[A-Za-z0-9_-]{11}$/.test(id) && t.title) {
        out.push({ videoId: id, title: String(t.title), artist: String(t.artist || ''),
          bpm: Number(t.bpm) || 0,
          beatOffset: Number(t.beatOffset) || 0,
          bpmEstimate: Number(t.bpmEstimate) || 0 });
      }
    }
    return out;
  }
  var TRACKS = normalize(window.SENSIDOSE_MINI_ROTATION);
  if (!TRACKS.length) TRACKS = normalize(window.SENSIDOSE_HEAVY_ROTATION);
  if (!TRACKS.length) return;

  var RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var STORE_KEY = 'sensidose-mini-player';
  function storeGet() { try { return window.sessionStorage.getItem(STORE_KEY); } catch (e) { return null; } }
  function storeSet(v) { try { if (v) window.sessionStorage.setItem(STORE_KEY, v); else window.sessionStorage.removeItem(STORE_KEY); } catch (e) {} }

  /* ---------------- volume ---------------- */
  var VOL_KEY = 'sensidose-mini-player-volume';
  var volume = 80, volSet = false;
  try {
    var savedVol = JSON.parse(window.sessionStorage.getItem(VOL_KEY) || 'null');
    if (savedVol && isFinite(savedVol.v)) {
      volume = Math.max(0, Math.min(100, Math.round(savedVol.v)));
      volSet = !!savedVol.set;
    }
  } catch (e) {}
  function volStore() {
    try { window.sessionStorage.setItem(VOL_KEY, JSON.stringify({ v: volume, set: volSet })); } catch (e) {}
  }
  function speakerSVG(muted) {
    var detail = muted
      ? '<path d="M16.5 9.5 L22 15 M22 9.5 L16.5 15" stroke="#9fb0c7" stroke-width="2" stroke-linecap="round" fill="none" transform="translate(0,1.5)"/>'
      : '<path d="M16 9.8 Q18.8 12 16 14.2 M18.6 7.2 Q22.8 12 18.6 16.8" stroke="#7ee2a8" stroke-width="2" stroke-linecap="round" fill="none"/>';
    return '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">'
      + '<path d="M4 9.5 v5 h3.5 L13 19 V5 L7.5 9.5 Z" fill="#e9eefb"/>' + detail + '</svg>';
  }

  /* ---------------- panda art (original inline SVG) ---------------- */
  function pandaSVG(mood) {
    var mouth = mood === 'smile'
      ? '<path d="M26 40 Q32 46 38 40" fill="none" stroke="#26303e" stroke-width="2.4" stroke-linecap="round"/>'
      : '<path d="M26 44 Q32 39 38 44" fill="none" stroke="#26303e" stroke-width="2.4" stroke-linecap="round"/>';
    var eyes = mood === 'smile'
      ? '<path d="M20 29 Q23 25.5 26 29" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'
        + '<path d="M38 29 Q41 25.5 44 29" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'
      : '<circle cx="23" cy="28" r="2.1" fill="#fff"/><circle cx="41" cy="28" r="2.1" fill="#fff"/>'
        + '<path d="M46.5 33 q2.6 3.4 0 5.2 q-2.6 -1.8 0 -5.2" fill="#7cc4ff"/>';
    var cheeks = mood === 'smile'
      ? '<circle cx="17" cy="38" r="3" fill="#ffb3c2" opacity=".8"/><circle cx="47" cy="38" r="3" fill="#ffb3c2" opacity=".8"/>'
      : '';
    return '<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" focusable="false">'
      + '<circle cx="13" cy="13" r="9" fill="#26303e"/><circle cx="51" cy="13" r="9" fill="#26303e"/>'
      + '<circle cx="13" cy="13" r="4" fill="#46536a"/><circle cx="51" cy="13" r="4" fill="#46536a"/>'
      + '<ellipse cx="32" cy="34" rx="25" ry="23" fill="#f7f9fc" stroke="#26303e" stroke-width="2"/>'
      + '<ellipse cx="21" cy="28" rx="6.4" ry="7.6" fill="#26303e" transform="rotate(-16 21 28)"/>'
      + '<ellipse cx="43" cy="28" rx="6.4" ry="7.6" fill="#26303e" transform="rotate(16 43 28)"/>'
      + eyes
      + '<ellipse cx="32" cy="36.5" rx="3.2" ry="2.3" fill="#26303e"/>'
      + mouth + cheeks
      + '</svg>';
  }

  /* ---------------- playback continuity ----------------
     Saved on track changes, on play/pause, when the page hides or
     unloads, and every few seconds while a track plays. Restored
     at boot below: same track, same position, same queue, same
     paused state. Dismissing the bar clears it — the panda means
     the music is off, not paused. */
  var STATE_KEY = 'sensidose-mini-player-state';
  var queueOrder = null;       /* TRACKS indices in play order */
  var pendingPos = 0, pendingPaused = false;
  function shuffledRest(first) {
    var rest = [];
    for (var i = 0; i < TRACKS.length; i++) if (i !== first) rest.push(i);
    for (var j = rest.length - 1; j > 0; j--) {
      var k = Math.floor(Math.random() * (j + 1));
      var tmp = rest[j]; rest[j] = rest[k]; rest[k] = tmp;
    }
    return rest;
  }
  function freshQueue(first) { return [first].concat(shuffledRest(first)); }
  function stateSave(posOverride) {
    if (current < 0 || !TRACKS[current]) return;
    var pos = (typeof posOverride === 'number') ? posOverride : 0;
    if (typeof posOverride !== 'number' && ready && player) {
      try { pos = player.getCurrentTime() || 0; } catch (e) {}
    }
    var q = (queueOrder && queueOrder.length === TRACKS.length)
      ? queueOrder.map(function (i) { return TRACKS[i].videoId; })
      : TRACKS.map(function (tr) { return tr.videoId; });
    try {
      window.sessionStorage.setItem(STATE_KEY, JSON.stringify({
        videoId: TRACKS[current].videoId, pos: pos, queue: q,
        paused: !!userStopped || !playing, ts: Date.now()
      }));
    } catch (e) {}
  }
  function stateLoad() {
    try {
      var s = JSON.parse(window.sessionStorage.getItem(STATE_KEY) || 'null');
      return (s && s.videoId) ? s : null;
    } catch (e) { return null; }
  }
  function stateClear() {
    try { window.sessionStorage.removeItem(STATE_KEY); } catch (e) {}
  }

  /* ---------------- state ---------------- */
  var state = 'bar';           /* bar | panda-sad | panda-ask */
  var player = null, ready = false, playerRequested = false;
  var soundOn = false, userStopped = false, playing = false, wantSound = false;
  var current = -1, errorStreak = 0;

  var root = document.createElement('div');
  root.className = 'sdm-root';
  document.body.appendChild(root);

  var bar = null, titleEl = null, artistEl = null, playBtn = null;
  var volBtn = null, volSlider = null;
  var mountId = 'sdm-yt-' + Math.floor(Math.random() * 1e9);
  var pandaWrap = null, pandaFace = null, bubble = null;

  function deal(exclude) {
    if (TRACKS.length === 1) return 0;
    var i;
    do { i = Math.floor(Math.random() * TRACKS.length); } while (i === exclude);
    return i;
  }
  function syncPlayBtn() { if (playBtn) { playBtn.textContent = playing ? '⏸' : '▶'; playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play'); } }
  function showTrack() {
    var t = TRACKS[current];
    if (!t) return;
    if (titleEl) titleEl.textContent = t.title;
    if (artistEl) artistEl.textContent = t.artist;
    syncVizCap();
  }
  function claimAudio() {
    window.__sensidoseAudioOwner = 'mini';
    try { window.dispatchEvent(new CustomEvent('sensidose:mini-sound')); } catch (e) {}
  }
  function syncVolIcon() {
    if (volBtn) volBtn.innerHTML = speakerSVG(!soundOn || volume === 0);
    if (volSlider && Number(volSlider.value) !== volume) volSlider.value = String(volume);
  }
  function soundUp() {
    if (!ready || !player || soundOn) return;
    try { player.unMute(); player.setVolume(volume); } catch (e) { return; }
    soundOn = true;
    claimAudio();
    syncVolIcon();
  }
  function setVolume(v, fromUser) {
    if (!isFinite(v)) return;
    volume = Math.max(0, Math.min(100, Math.round(v)));
    if (fromUser) { volSet = true; volStore(); }
    if (ready && player) {
      try {
        player.setVolume(volume);
        if (volume > 0 && playing && !soundOn) { player.unMute(); soundOn = true; claimAudio(); }
      } catch (e) {}
    }
    syncVolIcon();
  }

  /* ---------------- the visual panel ----------------
     A synthetic generative visual — flowing line-fields and soft
     ribbons in the house palette, drawn on a canvas. It is NOT an
     audio analysis: the embed is cross-origin, so nothing here
     reads the waveform. The animation phase is a pure function of
     the song position reported by the player and the current
     track's tempo data — a verified Pulse beat map when the track
     carries one (drive 'beat'), the rotation's estimated tempo
     otherwise (drive 'estimated'). Because the phase comes from
     the playback position, a paused or hidden page freezes the
     visual exactly where the music stopped. */
  var vizBtn = null, vizPanel = null, vizCanvas = null, vizCtx = null, vizCap = null;
  var vizOpen = false, vizRun = 0;
  var vizState = { drive: '', bpm: 0, beat: 0, pulse: 0, frames: 0 };
  var rafFn = window.requestAnimationFrame
    ? function (cb) { return window.requestAnimationFrame(cb); }
    : function (cb) { return setTimeout(function () { cb(Date.now()); }, 50); };

  function driveFor(t) {
    if (t && t.bpm > 0) return { drive: 'beat', bpm: t.bpm, offset: t.beatOffset || 0 };
    if (t && t.bpmEstimate > 0) return { drive: 'estimated', bpm: t.bpmEstimate, offset: 0 };
    return { drive: 'estimated', bpm: 100, offset: 0 };
  }
  function drawVizFrame() {
    if (!vizCtx || !vizCanvas) return;
    var ctx = vizCtx, W = vizCanvas.width, H = vizCanvas.height;
    var d = driveFor(TRACKS[current]);
    var pos = 0;
    if (ready && player) { try { pos = player.getCurrentTime() || 0; } catch (e) {} }
    var beats = (pos - d.offset) * d.bpm / 60;
    if (beats < 0) beats = 0;
    var frac = beats - Math.floor(beats);
    var pulse = (1 - frac) * (1 - frac);
    vizState.drive = d.drive; vizState.bpm = d.bpm;
    vizState.beat = beats; vizState.pulse = pulse; vizState.frames++;
    if (vizPanel) vizPanel._viz = vizState;

    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1526'); g.addColorStop(1, '#070b16');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    var rg = ctx.createRadialGradient(W / 2, H / 2, 8, W / 2, H / 2, W * (0.42 + 0.10 * pulse));
    rg.addColorStop(0, 'rgba(126,226,168,' + (0.10 + 0.13 * pulse).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(126,226,168,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

    var colors = ['#7ee2a8', '#7cc4ff', '#ffb3c2', '#9fb0c7', '#e9eefb'];
    ctx.lineWidth = 2;
    for (var i = 0; i < 5; i++) {
      var midY = H * (0.22 + 0.14 * i);
      var amp = (6 + 2 * i) * (0.65 + 0.55 * pulse);
      var speed = 0.9 + 0.22 * i;
      ctx.beginPath();
      for (var x = 0; x <= W; x += 7) {
        var ph = (x / W) * Math.PI * (2.2 + 0.3 * i) + beats * speed + i * 1.7;
        var y = midY + Math.sin(ph) * amp + Math.sin(ph * 0.37 + beats * 0.5) * amp * 0.35;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = colors[i];
      ctx.globalAlpha = 0.28 + 0.10 * i + 0.25 * pulse * (i === 1 ? 1 : 0.3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#e9eefb';
    for (var p = 0; p < 26; p++) {
      var seed = Math.sin(p * 127.1) * 43758.5453;
      var fx = seed - Math.floor(seed);
      var drift = (beats * (0.008 + 0.01 * (p % 5)) + fx) % 1;
      var px = drift * W;
      var py = H * (0.5 + 0.42 * Math.sin(p * 2.39 + beats * (0.6 + (p % 3) * 0.23)));
      ctx.globalAlpha = 0.10 + 0.20 * pulse * ((p % 4) / 3);
      ctx.beginPath(); ctx.arc(px, py, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function vizLoop(run) {
    if (run !== vizRun || !vizOpen) return;
    if (!document.hidden) drawVizFrame();
    rafFn(function () { vizLoop(run); });
  }
  function startViz() {
    vizRun++;
    if (RM) { drawVizFrame(); return; } /* a single still frame */
    var run = vizRun;
    rafFn(function () { vizLoop(run); });
  }
  function stopViz() { vizRun++; }
  function syncVizCap() {
    if (!vizCap) return;
    var d = driveFor(TRACKS[current]);
    vizCap.textContent = d.drive === 'beat'
      ? 'visuals follow the beat map · ' + d.bpm + ' bpm'
      : 'visuals follow an estimated tempo · ' + d.bpm + ' bpm';
  }
  function buildVizPanel() {
    vizPanel = document.createElement('div');
    vizPanel.className = 'sdm-viz';
    vizPanel.style.display = 'none';
    vizCanvas = document.createElement('canvas');
    vizCanvas.width = 280;
    vizCanvas.height = 280;
    vizCanvas.className = 'sdm-viz-canvas';
    vizPanel.appendChild(vizCanvas);
    vizCap = document.createElement('div');
    vizCap.className = 'sdm-viz-cap';
    vizPanel.appendChild(vizCap);
    vizPanel._viz = vizState;
    try { vizCtx = vizCanvas.getContext('2d'); } catch (e) { vizCtx = null; }
    root.insertBefore(vizPanel, bar);
  }
  function openViz() {
    if (!vizPanel) buildVizPanel();
    vizOpen = true;
    vizPanel.style.display = 'block';
    if (vizBtn) vizBtn.setAttribute('aria-label', 'Hide the visual');
    syncVizCap();
    startViz();
  }
  function closeViz() {
    vizOpen = false;
    stopViz();
    if (vizPanel) vizPanel.style.display = 'none';
    if (vizBtn) vizBtn.setAttribute('aria-label', 'Show the visual');
  }
  function vizSVG() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">'
      + '<rect x="4" y="10" width="3" height="7" rx="1" fill="#7cc4ff"/>'
      + '<rect x="10.5" y="5" width="3" height="12" rx="1" fill="#7ee2a8"/>'
      + '<rect x="17" y="8" width="3" height="9" rx="1" fill="#ffb3c2"/></svg>';
  }
  /* One audible player per page: pages that also run a primary
     player (the SensiDose lobby's opening track) claim the shared
     owner flag when their sound comes up, and yield when the other
     side claims it. Deliberate use of this bar's own controls
     always re-claims. */
  window.addEventListener('sensidose:primary-sound', function () {
    if (!ready || !player) return;
    if (playing) { try { player.pauseVideo(); } catch (e) {} }
    soundOn = false;
    syncVolIcon();
  });
  function firstTouch() {
    if (window.__sensidoseAudioOwner && window.__sensidoseAudioOwner !== 'mini') return;
    if (state !== 'bar' || userStopped || soundOn || !ready || !player) return;
    var st = -1;
    try { st = player.getPlayerState(); } catch (e) {}
    if (st !== 1) return; /* swell in only if it is actually playing */
    soundUp();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, firstTouch, { passive: true });
  });

  function loadTrack(i) {
    current = i;
    showTrack();
    if (ready && player) { try { player.loadVideoById(TRACKS[i].videoId); } catch (e) {} }
    stateSave(0);
  }
  function nextTrack() {
    if (!queueOrder || queueOrder.length !== TRACKS.length) queueOrder = freshQueue(current);
    var at = queueOrder.indexOf(current);
    if (at >= 0 && at + 1 < queueOrder.length) { loadTrack(queueOrder[at + 1]); return; }
    /* the bag is empty: deal a fresh one that does not open on the
       track that just finished */
    queueOrder = freshQueue(deal(current));
    loadTrack(queueOrder[0]);
  }

  function createPlayer() {
    if (playerRequested || state !== 'bar' || !bar || current < 0) return;
    playerRequested = true;
    player = new YT.Player(mountId, {
      videoId: TRACKS[current].videoId,
      width: '200', height: '113',
      playerVars: { playsinline: 1, rel: 0, controls: 0, modestbranding: 1, disablekb: 1 },
      events: {
        onReady: function () {
          ready = true;
          try { player.mute(); } catch (e) {}
          try { player.setVolume(volume); } catch (e) {}
          if (pendingPaused) {
            /* the track was left paused: restore it paused, at its
               position — a page load must not restart it or start
               it talking */
            userStopped = true;
            if (pendingPos > 0 && player.seekTo) { try { player.seekTo(pendingPos, true); } catch (e) {} }
            pendingPos = 0; pendingPaused = false;
          } else {
            if (!RM || wantSound) { try { player.playVideo(); } catch (e) {} }
            if (pendingPos > 0 && player.seekTo) { try { player.seekTo(pendingPos, true); } catch (e) {} }
            pendingPos = 0;
            if (wantSound) { soundUp(); wantSound = false; }
          }
          syncPlayBtn();
        },
        onStateChange: function (e) {
          if (e.data === 1) { playing = true; errorStreak = 0; }
          if (e.data === 2) playing = false;
          if (e.data === 0) { playing = false; nextTrack(); return; }
          syncPlayBtn();
          stateSave();
        },
        onError: function () {
          errorStreak++;
          if (errorStreak < TRACKS.length) nextTrack();
        }
      }
    });
  }
  function apiReady() { createPlayer(); }

  /* ---------------- the bar ---------------- */
  function buildBar() {
    bar = document.createElement('div');
    bar.className = 'sdm-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'SensiDose mini player');

    var meta = document.createElement('div');
    meta.className = 'sdm-meta';
    var note = document.createElement('span');
    note.className = 'sdm-note';
    note.textContent = '♪';
    var text = document.createElement('div');
    text.className = 'sdm-text';
    titleEl = document.createElement('div');
    titleEl.className = 'sdm-title';
    artistEl = document.createElement('div');
    artistEl.className = 'sdm-artist';
    text.appendChild(titleEl);
    text.appendChild(artistEl);
    meta.appendChild(note);
    meta.appendChild(text);
    bar.appendChild(meta);

    playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'sdm-btn';
    playBtn.textContent = '▶';
    playBtn.setAttribute('aria-label', 'Play');
    playBtn.addEventListener('click', function () {
      if (!ready || !player) return;
      if (playing) { userStopped = true; try { player.pauseVideo(); } catch (e) {} }
      else {
        userStopped = false;
        try { player.playVideo(); } catch (e) {}
        soundUp();
      }
    });
    bar.appendChild(playBtn);

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'sdm-btn';
    nextBtn.textContent = '⏭';
    nextBtn.setAttribute('aria-label', 'Next track');
    nextBtn.addEventListener('click', function () {
      userStopped = false;
      nextTrack();
      if (ready && player) { try { player.playVideo(); } catch (e) {} }
      soundUp();
    });
    bar.appendChild(nextBtn);

    volBtn = document.createElement('button');
    volBtn.type = 'button';
    volBtn.className = 'sdm-btn sdm-vol-btn';
    volBtn.setAttribute('aria-label', 'Mute or unmute');
    volBtn.addEventListener('click', function () {
      if (!ready || !player) return;
      if (soundOn) {
        try { player.mute(); } catch (e) { return; }
        soundOn = false;
      } else {
        if (volume === 0) setVolume(80, true);
        soundUp();
      }
      syncVolIcon();
    });
    bar.appendChild(volBtn);

    volSlider = document.createElement('input');
    volSlider.type = 'range';
    volSlider.className = 'sdm-vol-slider';
    volSlider.min = '0';
    volSlider.max = '100';
    volSlider.step = '1';
    volSlider.value = String(volume);
    volSlider.setAttribute('aria-label', 'Volume');
    volSlider.addEventListener('input', function () { setVolume(Number(volSlider.value), true); });
    bar.appendChild(volSlider);

    vizBtn = document.createElement('button');
    vizBtn.type = 'button';
    vizBtn.className = 'sdm-btn sdm-viz-btn';
    vizBtn.innerHTML = vizSVG();
    vizBtn.setAttribute('aria-label', 'Show the visual');
    vizBtn.addEventListener('click', function () { if (vizOpen) closeViz(); else openViz(); });
    bar.appendChild(vizBtn);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sdm-btn sdm-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close the mini player');
    closeBtn.addEventListener('click', dismiss);
    bar.appendChild(closeBtn);

    var holder = document.createElement('div');
    holder.className = 'sdm-frame';
    var mount = document.createElement('div');
    mount.id = mountId;
    holder.appendChild(mount);
    bar.appendChild(holder);

    root.appendChild(bar);
    showTrack();
    syncPlayBtn();
    syncVolIcon();
  }

  /* ---------------- the panda ---------------- */
  function buildPanda() {
    pandaWrap = document.createElement('div');
    pandaWrap.className = 'sdm-panda-wrap';

    bubble = document.createElement('div');
    bubble.className = 'sdm-bubble';
    bubble.style.display = 'none';
    var ask = document.createElement('span');
    ask.textContent = 'want the music to come back??';
    var no = document.createElement('button');
    no.type = 'button';
    no.className = 'sdm-no';
    no.textContent = 'no';
    no.setAttribute('aria-label', 'No, keep the music off');
    no.addEventListener('click', function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      pandaSad();
    });
    bubble.appendChild(ask);
    bubble.appendChild(no);
    bubble.addEventListener('click', function () { restore(); });
    pandaWrap.appendChild(bubble);

    var panda = document.createElement('button');
    panda.type = 'button';
    panda.className = 'sdm-panda' + (RM ? '' : ' sdm-bob');
    panda.setAttribute('aria-label', 'The music is off. Ask the panda to bring it back.');
    pandaFace = document.createElement('span');
    pandaFace.innerHTML = pandaSVG('sad');
    panda.appendChild(pandaFace);
    panda.addEventListener('click', function () {
      if (state === 'panda-sad') pandaAsk();
      else if (state === 'panda-ask') restore();
    });
    pandaWrap.appendChild(panda);

    root.appendChild(pandaWrap);
  }
  function pandaSad() {
    state = 'panda-sad';
    if (pandaFace) pandaFace.innerHTML = pandaSVG('sad');
    if (bubble) bubble.style.display = 'none';
  }
  function pandaAsk() {
    state = 'panda-ask';
    if (pandaFace) pandaFace.innerHTML = pandaSVG('smile');
    if (bubble) bubble.style.display = 'block';
  }
  document.addEventListener('pointerdown', function (e) {
    if (state !== 'panda-ask') return;
    if (pandaWrap && e && e.target && pandaWrap.contains(e.target)) return;
    pandaSad();
  });

  /* ---------------- transitions ---------------- */
  function dismiss() {
    if (player) {
      try { player.stopVideo(); } catch (e) {}
      try { player.destroy(); } catch (e) {}
    }
    player = null; ready = false; playerRequested = false;
    playing = false; soundOn = false; userStopped = false; wantSound = false;
    if (bar) { bar.remove(); bar = null; }
    volBtn = null; volSlider = null; vizBtn = null;
    vizOpen = false; stopViz();
    if (vizPanel) { vizPanel.remove(); vizPanel = null; vizCanvas = null; vizCtx = null; vizCap = null; }
    storeSet('off');
    stateClear();
    if (!pandaWrap) buildPanda();
    pandaSad();
  }
  function restore() {
    storeSet(null);
    if (pandaWrap) { pandaWrap.remove(); pandaWrap = null; bubble = null; pandaFace = null; }
    state = 'bar';
    soundOn = false; userStopped = false; playing = false;
    wantSound = true; /* a click asked for the music — sound is allowed */
    pendingPos = 0; pendingPaused = false;
    current = deal(current);
    queueOrder = freshQueue(current);
    buildBar();
    if (window.YT && window.YT.Player) apiReady();
    /* if the API is still loading, its ready callback builds the
       player and wantSound is honored there */
  }

  window.addEventListener('pagehide', function () { stateSave(); });
  window.addEventListener('beforeunload', function () { stateSave(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stateSave(); });
  if (typeof setInterval === 'function') {
    setInterval(function () { if (playing) stateSave(); }, 5000);
  }

  /* keep clear of fullscreen surfaces (in-page game players) */
  document.addEventListener('fullscreenchange', function () {
    root.style.display = document.fullscreenElement ? 'none' : '';
  });

  /* ---------------- go ---------------- */
  if (storeGet() === 'off') {
    buildPanda();
    pandaSad();
  } else {
    var savedState = stateLoad();
    var restored = false;
    if (savedState) {
      var rIdx = -1;
      for (var i2 = 0; i2 < TRACKS.length; i2++) {
        if (TRACKS[i2].videoId === savedState.videoId) { rIdx = i2; break; }
      }
      if (rIdx >= 0) {
        current = rIdx;
        restored = true;
        pendingPos = Number(savedState.pos) || 0;
        pendingPaused = !!savedState.paused;
        if (Array.isArray(savedState.queue) && savedState.queue.length === TRACKS.length) {
          var qo = [], valid = true;
          for (var q2 = 0; q2 < savedState.queue.length; q2++) {
            var found = -1;
            for (var j2 = 0; j2 < TRACKS.length; j2++) {
              if (TRACKS[j2].videoId === savedState.queue[q2]) { found = j2; break; }
            }
            if (found < 0 || qo.indexOf(found) >= 0) { valid = false; break; }
            qo.push(found);
          }
          if (valid) queueOrder = qo;
        }
        if (!queueOrder) queueOrder = freshQueue(current);
      }
    }
    if (!restored) {
      current = deal(-1);
      queueOrder = freshQueue(current);
    }
    buildBar();
  }

  if (window.YT && window.YT.Player) {
    apiReady();
  } else {
    var prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prevReady === 'function') prevReady();
      apiReady();
    };
    var tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    var first = document.getElementsByTagName('script')[0];
    if (first && first.parentNode) first.parentNode.insertBefore(tag, first);
    else if (document.head) document.head.appendChild(tag);
  }
})();
