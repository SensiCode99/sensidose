/* SensiDose mini player — rotation seed.
   Twenty tracks drawn from the collection's strongest signals: the
   two signature anthems, every track carrying a hand-verified Pulse
   beat map, and the two Social Network score pieces. Every ID is a
   verified YouTube ID from the master catalog (the score pieces ride
   in on their verified IDs ahead of their catalog filing). This seed
   converges on the canonical Heavy Rotation data file — when that
   lands, it can drive the bar directly through the module's
   SENSIDOSE_HEAVY_ROTATION fallback.

   Tempo fields ride along for the visual panel: bpm + beatOffset
   (seconds to the first downbeat) are copied from the catalog's
   hand-verified Pulse beat maps; the three unmapped tracks carry a
   bpmEstimate instead, and the panel labels them as estimates. */
window.SENSIDOSE_MINI_ROTATION = [
  { videoId: "Tx9zMFodNtA", title: "Innerbloom", artist: "RÜFÜS DU SOL", bpmEstimate: 122 },
  { videoId: "Kpm1l0HfkV0", title: "Resynthesis", artist: "Max Cooper", bpm: 120, beatOffset: 0 },
  { videoId: "tKi9Z-f6qX4", title: "Strobe", artist: "deadmau5", bpm: 128, beatOffset: 0 },
  { videoId: "FQlAEiCb8m0", title: "Music Sounds Better With You", artist: "Stardust", bpm: 124, beatOffset: 0 },
  { videoId: "BS46C2z5lVE", title: "My Love (ft. Jess Glynne)", artist: "Route 94", bpm: 120, beatOffset: 0 },
  { videoId: "WF34N4gJAKE", title: "Cirrus", artist: "Bonobo", bpm: 119, beatOffset: 0 },
  { videoId: "PHxA_J3GmAw", title: "La La La (ft. Sam Smith)", artist: "Naughty Boy", bpm: 125, beatOffset: 0 },
  { videoId: "vA0945kl-58", title: "Love Me Again", artist: "John Newman", bpm: 126, beatOffset: 0 },
  { videoId: "s3O8-vodvKI", title: "Because You Move Me", artist: "Tinlicker & Helsloot", bpm: 123, beatOffset: 0 },
  { videoId: "lqX8qRahbmM", title: "Consciousness (Eric Prydz Remix)", artist: "Anyma & Chris Avantgarde", bpm: 126, beatOffset: 0 },
  { videoId: "4DPCHufDWJQ", title: "Inner Light", artist: "Elderbrook, Bob Moses", bpm: 121, beatOffset: 0 },
  { videoId: "ItFcvavfPZU", title: "925", artist: "Sammy Virji & Chris Lake ft. RoRo", bpm: 132, beatOffset: 0 },
  { videoId: "nO9aot9RgQc", title: "Repetition", artist: "Max Cooper", bpm: 121, beatOffset: 0 },
  { videoId: "l1A-YOT6VmU", title: "Molten Landscapes", artist: "Max Cooper", bpm: 121, beatOffset: 0 },
  { videoId: "Kbx6RBlZlIs", title: "Resynthesis 3D (Binaural Version)", artist: "Max Cooper", bpm: 120, beatOffset: 0 },
  { videoId: "nHAtfUVqQ5g", title: "Verbosa", artist: "Overmono", bpm: 138, beatOffset: 0 },
  { videoId: "oDJB3H_EAOU", title: "The Memoirs of Gregory Otterman", artist: "Culprate", bpm: 120, beatOffset: 0 },
  { videoId: "G69MZQwYTm8", title: "Stillness of Dawn (Original Mix)", artist: "E-Mantra", bpm: 100, beatOffset: 0 },
  { videoId: "2vvs4__2XRI", title: "Intriguing Possibilities", artist: "Trent Reznor & Atticus Ross", bpmEstimate: 133 },
  { videoId: "x5faT66jmG4", title: "In Motion", artist: "Trent Reznor & Atticus Ross", bpmEstimate: 124 }
];
