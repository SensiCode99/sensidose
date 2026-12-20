/* =====================================================================
   SENSIDOSE — WORDMARK EGG
   =====================================================================
   An undocumented interaction, deliberately absent from every page
   copy and this file's own comments beyond this note: the SensiDose
   wordmark is a drum pad. A click on it plays one deep 808-style
   bass hit — a sine voice pitched down from 150 Hz to the sub
   range, generated locally with WebAudio, no audio file — and a
   soft wave rolls out across the page from the click point.
   Repeatable: every click is another hit.

   House rules it keeps:
   - It never touches window.__sensidoseAudioOwner and never
     pauses, mutes or otherwise disturbs a playing track. The hit
     is a UI instrument sound on its own short-lived graph.
   - The AudioContext is created lazily inside the click handler,
     so the gesture itself satisfies autoplay policies.
   - The ripple element carries no text and no hint.
   ===================================================================== */
(function () {
  'use strict';
  var hits = 0, actx = null, styleDone = false;

  function ensureStyle() {
    if (styleDone) return;
    styleDone = true;
    try {
      var st = document.createElement('style');
      st.textContent = '@keyframes sdEggRipple{from{transform:translate(-50%,-50%) scale(.08);opacity:.55}to{transform:translate(-50%,-50%) scale(1);opacity:0}}'
        + '.sd-egg-ripple{position:fixed;z-index:9999;pointer-events:none;border-radius:50%;'
        + 'background:radial-gradient(circle, rgba(126,226,168,.35) 0%, rgba(124,92,255,.18) 45%, rgba(124,92,255,0) 70%);'
        + 'animation:sdEggRipple .9s ease-out forwards;}';
      (document.head || document.body).appendChild(st);
    } catch (e) {}
  }
  function ripple(x, y) {
    ensureStyle();
    try {
      var d = document.createElement('div');
      d.className = 'sd-egg-ripple';
      var size = Math.max(window.innerWidth || 800, window.innerHeight || 600) * 1.6;
      d.style.width = size + 'px';
      d.style.height = size + 'px';
      d.style.left = x + 'px';
      d.style.top = y + 'px';
      document.body.appendChild(d);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 950);
    } catch (e) {}
  }
  function hit(x, y) {
    hits++;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!actx) actx = new AC();
        if (actx.state === 'suspended' && actx.resume) actx.resume();
        var t0 = actx.currentTime;
        var osc = actx.createOscillator(), gain = actx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, t0);
        osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.32);
        gain.gain.setValueAtTime(0.85, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.6);
      }
    } catch (e) {}
    ripple(typeof x === 'number' ? x : (window.innerWidth || 800) / 2,
           typeof y === 'number' ? y : (window.innerHeight || 600) / 2);
  }
  function arm(el) {
    if (!el || el.__eggArmed) return;
    el.__eggArmed = true;
    el.addEventListener('click', function (ev) {
      hit(ev && typeof ev.clientX === 'number' ? ev.clientX : undefined,
          ev && typeof ev.clientY === 'number' ? ev.clientY : undefined);
    });
  }
  function scan() {
    var hs = document.querySelectorAll ? document.querySelectorAll('h1') : [];
    for (var i = 0; i < hs.length; i++) {
      if (((hs[i].textContent || '').trim().toUpperCase()) === 'SENSIDOSE') arm(hs[i]);
    }
  }

  if (typeof window !== 'undefined') {
    window.__wordmarkEgg = { hits: function () { return hits; }, hit: hit, scan: scan };
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading' && document.addEventListener) {
      document.addEventListener('DOMContentLoaded', scan);
    } else scan();
  }
})();
