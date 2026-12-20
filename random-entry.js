/* =====================================================================
   SENSIDOSE — RANDOM ENTRY
   =====================================================================
   The shared shuffle for every section's front door. A visit should
   never open on the same track as the visit before it, and a list
   that plays through should arrive in a fresh order each time,
   with no repeats until the pool is exhausted.

   shuffledQueue(list, key, idOf) returns a shuffled copy of the
   list. When a key is given, the first entry's id is remembered in
   localStorage under that key, and on the next call the remembered
   opener is swapped out of the front slot whenever the pool holds
   an alternative — so two consecutive visits to a section open on
   different tracks. pick() is the one-from-the-pool form, for
   single-track slots like the lobby opener.

   Storage is best-effort: a browser that refuses localStorage
   simply gets a plain shuffle. No dependencies; the module loads
   in the browser as window.SENSIDOSE_RANDOM and under Node for the
   headless checks.
   ===================================================================== */
(function () {
  function shuffle(list, rng) {
    var a = Array.isArray(list) ? list.slice() : [];
    var r = typeof rng === 'function' ? rng : Math.random;
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function defaultId(t) {
    return t ? (t.youtubeId || t.videoId || t.id || t.title || null) : null;
  }
  function lastGet(key) {
    try { return window.localStorage.getItem('sensidose.last.' + key); } catch (e) { return null; }
  }
  function lastSet(key, id) {
    try { if (id !== null && id !== undefined) window.localStorage.setItem('sensidose.last.' + key, String(id)); } catch (e) {}
  }
  function shuffledQueue(list, key, idOf) {
    var out = shuffle(list);
    if (!key || out.length < 2) return out;
    var id = typeof idOf === 'function' ? idOf : defaultId;
    var last = lastGet(key);
    if (last !== null && String(id(out[0])) === String(last)) {
      for (var i = 1; i < out.length; i++) {
        if (String(id(out[i])) !== String(last)) {
          var t = out[0]; out[0] = out[i]; out[i] = t;
          break;
        }
      }
    }
    lastSet(key, id(out[0]));
    return out;
  }
  function pick(list, key, idOf) {
    var q = shuffledQueue(list, key, idOf);
    return q.length ? q[0] : null;
  }

  var api = {
    shuffle: shuffle,
    shuffledQueue: shuffledQueue,
    pick: pick,
    lastGet: lastGet,
    lastSet: lastSet
  };
  if (typeof window !== 'undefined') window.SENSIDOSE_RANDOM = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
