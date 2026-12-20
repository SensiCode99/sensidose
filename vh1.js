/* =====================================================================
   SENSIDOSE — VideoDose (videos only)
   =====================================================================
   The shared logic for the videos-only surfaces: the "Videos only"
   filter on the room track lists and the VideoDose channel page, which
   plays the flagged videos back to back like a music-video channel.

   A track joins the channel when the library carries `video: true`
   for it. That flag is machine-emitted by the catalog generator's
   first pass — a track is flagged only when it has a verified
   YouTube ID AND its stored title unambiguously says the upload is
   a watchable video:

     - "Official Video" / "Official Music Video" / "Music Video"
     - "Official Visualiser" / "Official Visualizer"
     - "Live" in performance position: at the start of the title or
       right after an opening bracket or dash ("Song (Live at …)"),
       "Live at/from/on …", or "Live Session"
     - or the ID is on the generator's known video-forward list
       (the lobby opener "In Motion"; the drift room's track).

   The pass is deliberately conservative: an unmarked upload stays
   unflagged until a later pass reviews it, so the channel starts
   small and honest rather than padded with guesses. Blocked tracks
   (the library BLOCKLIST) never join, and the queue dedupes by
   YouTube ID — a song filed in three rooms plays once.
   ===================================================================== */
(function () {
  function isVideoTrack(t) {
    return !!(t && t.video === true && t.youtubeId);
  }
  /* the room pages' blocklist rule, mirrored: a blocklist entry
     matches a track's YouTube ID or its exact title, case-folded */
  function isBlocked(t, blocklist) {
    var bl = Array.isArray(blocklist) ? blocklist : [];
    return bl.some(function (b) {
      var x = String(b).trim().toLowerCase();
      return !!x && (x === String(t.youtubeId || '').toLowerCase()
        || x === String(t.title || '').toLowerCase());
    });
  }
  function buildQueue(library, blocklist) {
    var seen = new Set();
    var out = [];
    (Array.isArray(library) ? library : []).forEach(function (t) {
      if (!isVideoTrack(t) || isBlocked(t, blocklist)) return;
      if (seen.has(t.youtubeId)) return;
      seen.add(t.youtubeId);
      out.push(t);
    });
    return out;
  }
  /* the channel's play order for one visit: the verified queue,
     shuffled fresh, opening on a different video than the previous
     visit (the shared random-entry helper remembers the last
     opener). Falls back to a local shuffle when the helper has not
     loaded. */
  function buildShuffledQueue(library, blocklist, key) {
    var q = buildQueue(library, blocklist);
    var R = (typeof window !== 'undefined') ? window.SENSIDOSE_RANDOM : null;
    if (R && typeof R.shuffledQueue === 'function') {
      return R.shuffledQueue(q, key || 'videodose', function (t) { return t.youtubeId; });
    }
    var a = q.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /* the channel never stops: the track after the last one is the
     first one again */
  function nextIndex(i, n) { return n > 0 ? (i + 1) % n : -1; }
  function prevIndex(i, n) { return n > 0 ? (i - 1 + n) % n : -1; }

  var api = {
    isVideoTrack: isVideoTrack,
    isBlocked: isBlocked,
    buildQueue: buildQueue,
    buildShuffledQueue: buildShuffledQueue,
    nextIndex: nextIndex,
    prevIndex: prevIndex
  };
  if (typeof window !== 'undefined') window.SENSIDOSE_VH1 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
