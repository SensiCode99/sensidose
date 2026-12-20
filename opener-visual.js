/* =====================================================================
   SENSIDOSE — OPENER VISUAL
   =====================================================================
   The lobby opening tile's living picture. The opener's upload is
   not always a moving video — one earlier opener was a static
   cover image — so the tile never shows the upload's still frame
   as if it were a video. The embed plays offscreen for sound; the
   tile itself is this canvas, drawn in the house visual language
   (the mini-player panel's waves, line fields and particles, opened
   up to fill the frame).

   The motion is driven by the playing track, never by a wall
   clock: the lobby publishes window.__openerState — the player,
   a playing flag and the track's tempo (a verified beat map when
   the track carries one, an estimated tempo otherwise, captioned
   as such on the tile). Beat phase is a pure function of the song
   position, so pausing freezes the picture exactly where the
   music stopped.

   Three modes cycle on the beat: waves (flowing line fields),
   bars (a row of sound bars breathing with the pulse) and dots
   (a dot-matrix field whose points of light form shapes — circle,
   diamond, heart, star, spiral — that morph into each other on
   the beat, the way a drone show redraws the sky). Now and then a
   brief playful event crosses the frame: a small firework burst.
   Reduced-motion visitors get a single still frame.
   ===================================================================== */
(function () {
  'use strict';

  var MODES = ['waves', 'bars', 'dots'];
  var SHAPE_NAMES = ['circle', 'diamond', 'heart', 'star', 'spiral'];

  function shapePoint(name, t, cx, cy, r) {
    var a = t * Math.PI * 2;
    if (name === 'circle') return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    if (name === 'diamond') {
      var seg = (t * 4) % 1, side = Math.floor(t * 4) % 4;
      var pts = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      var p0 = pts[side], p1 = pts[(side + 1) % 4];
      return [cx + (p0[0] + (p1[0] - p0[0]) * seg) * r, cy + (p0[1] + (p1[1] - p0[1]) * seg) * r];
    }
    if (name === 'heart') {
      var x = 16 * Math.pow(Math.sin(a), 3);
      var y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      return [cx + x * r / 17, cy - y * r / 17];
    }
    if (name === 'star') {
      var seg2 = (t * 10) % 1, side2 = Math.floor(t * 10) % 10;
      var ang = -Math.PI / 2 + side2 * Math.PI / 5, ang2 = -Math.PI / 2 + (side2 + 1) * Math.PI / 5;
      var rad = side2 % 2 === 0 ? r : r * 0.45, rad2 = (side2 + 1) % 2 === 0 ? r : r * 0.45;
      return [cx + (Math.cos(ang) * rad + (Math.cos(ang2) * rad2 - Math.cos(ang) * rad) * seg2),
              cy + (Math.sin(ang) * rad + (Math.sin(ang2) * rad2 - Math.sin(ang) * rad) * seg2)];
    }
    /* spiral */
    var rr = r * t;
    return [cx + Math.cos(a * 3) * rr, cy + Math.sin(a * 3) * rr];
  }

  /* one frame. beat is the (fractional) beat count; mode one of
     MODES; event is 0..1 progress of a firework burst, or -1. */
  function frame(ctx, W, H, beat, mode, event) {
    var frac = beat - Math.floor(beat);
    var pulse = (1 - frac) * (1 - frac);
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1526'); g.addColorStop(1, '#070b16');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(W / 2, H / 2, 8, W / 2, H / 2, W * (0.42 + 0.10 * pulse));
    rg.addColorStop(0, 'rgba(126,226,168,' + (0.10 + 0.13 * pulse).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(126,226,168,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

    var colors = ['#7ee2a8', '#7cc4ff', '#ffb3c2', '#ffd94d', '#9fb0c7'];
    if (mode === 'bars') {
      var n = 24, bw = W / n;
      for (var i = 0; i < n; i++) {
        var h = H * (0.18 + 0.55 * Math.abs(Math.sin(beat * 0.9 + i * 1.37)) * (0.55 + 0.45 * pulse));
        ctx.fillStyle = colors[i % colors.length];
        ctx.globalAlpha = 0.35 + 0.4 * pulse;
        ctx.fillRect(i * bw + bw * 0.22, H - h, bw * 0.56, h);
      }
      ctx.globalAlpha = 1;
    } else if (mode === 'dots') {
      var cycle = Math.floor(beat / 8);
      var morph = Math.min(1, Math.max(0, (beat % 8) / 2));
      morph = morph * morph * (3 - 2 * morph);
      var from = SHAPE_NAMES[cycle % SHAPE_NAMES.length];
      var to = SHAPE_NAMES[(cycle + 1) % SHAPE_NAMES.length];
      var cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.32 * (1 + 0.04 * pulse);
      /* the field: a soft grid of dim points behind the shape */
      ctx.fillStyle = '#7cc4ff';
      for (var gy = 0; gy < 9; gy++) for (var gx = 0; gx < 16; gx++) {
        ctx.globalAlpha = 0.05 + 0.04 * pulse;
        ctx.beginPath(); ctx.arc((gx + 0.5) * W / 16, (gy + 0.5) * H / 9, 1.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#e9eefb';
      var N = 110;
      for (var p = 0; p < N; p++) {
        var t = p / N;
        var A = shapePoint(from, t, cx, cy, r), B = shapePoint(to, t, cx, cy, r);
        var x = A[0] + (B[0] - A[0]) * morph, y = A[1] + (B[1] - A[1]) * morph;
        ctx.globalAlpha = 0.35 + 0.55 * pulse;
        ctx.beginPath(); ctx.arc(x, y, 2.1 + 1.3 * pulse, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      /* waves — the house line fields */
      ctx.lineWidth = 2;
      for (var w = 0; w < 5; w++) {
        var midY = H * (0.22 + 0.14 * w);
        var amp = (6 + 2 * w) * (0.65 + 0.55 * pulse) * (H / 280);
        var speed = 0.9 + 0.22 * w;
        ctx.beginPath();
        for (var x2 = 0; x2 <= W; x2 += 7) {
          var ph = (x2 / W) * Math.PI * (2.2 + 0.3 * w) + beat * speed + w * 1.7;
          var y2 = midY + Math.sin(ph) * amp + Math.sin(ph * 0.37 + beat * 0.5) * amp * 0.35;
          if (x2 === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
        }
        ctx.strokeStyle = colors[w % colors.length];
        ctx.globalAlpha = 0.28 + 0.10 * w + 0.25 * pulse * (w === 1 ? 1 : 0.3);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    if (event >= 0 && event <= 1) {
      /* a brief playful event: a small firework burst */
      var ex = W * 0.72, ey = H * 0.30, er = event * Math.min(W, H) * 0.28;
      ctx.strokeStyle = '#ffd94d';
      for (var s = 0; s < 12; s++) {
        var sa = s * Math.PI / 6;
        ctx.globalAlpha = 0.75 * (1 - event);
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(sa) * er * 0.55, ey + Math.sin(sa) * er * 0.55);
        ctx.lineTo(ex + Math.cos(sa) * er, ey + Math.sin(sa) * er);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  var api = { MODES: MODES, SHAPE_NAMES: SHAPE_NAMES, frame: frame };
  if (typeof window !== 'undefined') window.__openerVisual = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ---------------- DOM boot (browser only) ---------------- */
  if (typeof document === 'undefined' || !document.getElementById) return;
  var canvas = document.getElementById('opCanvas');
  if (!canvas) return;
  var ctx = null;
  try { ctx = canvas.getContext('2d'); } catch (e) {}
  if (!ctx) return;
  var RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function size() {
    var w = canvas.clientWidth || 640, h = canvas.clientHeight || 360;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
  }
  if (window.addEventListener) window.addEventListener('resize', size);
  size();

  var frozenBeat = 2.5;
  function currentBeat() {
    var st = window.__openerState;
    if (!st || !st.tempo) return frozenBeat;
    var pos = 0;
    try { pos = st.getPos ? st.getPos() : 0; } catch (e) {}
    var beats = (pos - (st.tempo.beatOffset || 0)) * st.tempo.bpm / 60;
    return beats > 0 ? beats : 0;
  }
  function draw() {
    var st = window.__openerState;
    var beat = currentBeat();
    if (st && st.playing) frozenBeat = beat; else beat = frozenBeat;
    var mode = MODES[Math.floor(beat / 16) % MODES.length];
    /* a firework roughly every twenty seconds of play */
    var cyclePos = beat % 120;
    var event = (cyclePos > 108 && cyclePos < 114) ? (cyclePos - 108) / 6 : -1;
    frame(ctx, canvas.width, canvas.height, beat, mode, event);
  }
  if (RM) { draw(); return; }
  (function loop() {
    if (!document.hidden) draw();
    window.requestAnimationFrame(loop);
  })();
})();
