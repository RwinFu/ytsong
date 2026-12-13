/* obstacles.js — turn analyzed beats into a list of synced "مانع" (obstacles/cues).
 * Pure logic. Attaches DM.Obstacles. */
(function (root) {
  const DM = root.DM || (root.DM = {});

  // All supported cue types (mirrors the channel's steps / jumps / dodges / claps).
  const TYPES = ['LEFT', 'RIGHT', 'UP', 'DOWN', 'BOTH', 'SPIN'];
  const TYPE_META = {
    LEFT:  { label: 'Step Left',  icon: '◀', dir: 'L' },
    RIGHT: { label: 'Step Right', icon: '▶', dir: 'R' },
    UP:    { label: 'Jump',       icon: '▲', dir: 'U' },
    DOWN:  { label: 'Dodge',      icon: '▼', dir: 'D' },
    BOTH:  { label: 'Clap',       icon: '✶', dir: 'C' },
    SPIN:  { label: 'Spin',       icon: '↻', dir: 'S' },
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* settings:
   *  density: 1 = every beat, 2 = every 2nd, ...
   *  offset:  seconds added to all beat times (fine-tune)
   *  leadTime: seconds an obstacle travels before the hit
   *  seed:    RNG seed for type assignment
   *  enabledTypes: { LEFT:true, ... }
   *  enabledBeats: optional Set/array of beat indices to keep (null = all)
   */
  function generate(analysis, settings) {
    const s = Object.assign({
      density: 1, offset: 0, leadTime: 1.8, seed: 12345,
      enabledTypes: Object.fromEntries(TYPES.map(t => [t, true])),
      enabledBeats: null,
    }, settings || {});

    const enabled = TYPES.filter(t => s.enabledTypes[t]);
    if (enabled.length === 0) enabled.push('BOTH');

    const rnd = mulberry32(s.seed >>> 0);
    const out = [];
    let last = null, repeat = 0;

    analysis.beats.forEach((b, i) => {
      if (s.enabledBeats && !s.enabledBeats.has(i)) return;
      if (i % s.density !== 0) return;
      const time = b.time;
      if (time < 0) return;

      // Pick a type, avoid running the same one 3x in a row.
      let type = enabled[Math.floor(rnd() * enabled.length)];
      if (type === last && repeat >= 2) {
        let alt = type;
        let guard = 0;
        while (alt === last && guard++ < 8) alt = enabled[Math.floor(rnd() * enabled.length)];
        type = alt;
      }
      if (type === last) repeat++; else { last = type; repeat = 1; }

      out.push({
        time,
        type,
        strength: b.strength,
        size: 0.7 + b.strength * 0.6,
        hit: false,
      });
    });
    return out;
  }

  DM.Obstacles = { generate, TYPES, TYPE_META, mulberry32 };
})(typeof window !== 'undefined' ? window : globalThis);
