/* templates.js — the different "spaces" (background environments) for the video.
 * Each template owns a palette and an animated background painter.
 * Particle layouts are stored in normalized [0,1] coords so they scale to any size.
 * Attaches DM.Templates. */
(function (root) {
  const DM = root.DM || (root.DM = {});

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------- NEON GRID (synthwave) ---------------- */
  function neonGrid(ctx, st, at, w, h, pulse, pal) {
    const horizon = h * 0.56, cx = w / 2;
    let g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, pal.sky0); g.addColorStop(1, pal.sky1);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // sun
    ctx.save();
    const sunR = Math.min(w, h) * 0.17;
    ctx.beginPath(); ctx.arc(cx, horizon - sunR * 0.35, sunR, Math.PI, 0); ctx.closePath();
    ctx.clip();
    let sg = ctx.createLinearGradient(0, horizon - sunR * 1.4, 0, horizon);
    sg.addColorStop(0, pal.accent); sg.addColorStop(1, pal.accent2);
    ctx.fillStyle = sg; ctx.fillRect(cx - sunR, horizon - sunR * 1.5, sunR * 2, sunR * 1.6);
    ctx.fillStyle = pal.sky1;
    for (let i = 1; i <= 7; i++) { const y = horizon - (i / 8) * sunR * 1.5; ctx.fillRect(cx - sunR, y, sunR * 2, Math.max(1, sunR * 0.05 * i)); }
    ctx.restore();
    // floor
    ctx.fillStyle = pal.bg; ctx.fillRect(0, horizon, w, h - horizon);
    ctx.strokeStyle = pal.grid; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.5 + pulse * 0.4;
    for (let i = -14; i <= 14; i++) {
      const x = cx + (i / 14) * w * 0.9;
      ctx.beginPath(); ctx.moveTo(cx, horizon); ctx.lineTo(x, h); ctx.stroke();
    }
    const lines = 16;
    for (let k = 0; k < lines; k++) {
      let t = ((at * 0.35 + k / lines) % 1); t = t * t;
      const y = horizon + (h - horizon) * t;
      ctx.globalAlpha = (0.15 + pulse * 0.3) * (1 - t);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- CYBER TUNNEL ---------------- */
  function cyberTunnel(ctx, st, at, w, h, pulse, pal) {
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, maxR = Math.hypot(w, h) * 0.62;
    ctx.lineWidth = 2 + pulse * 3;
    const rings = 14;
    for (let i = 0; i < rings; i++) {
      let t = (at * 0.22 + i / rings) % 1;
      const r = t * maxR;
      ctx.globalAlpha = (1 - t) * (0.6 + pulse * 0.4);
      ctx.strokeStyle = i % 2 ? pal.accent : pal.accent2;
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += Math.PI / 24) {
        const rr = r * (1 + 0.06 * Math.sin(a * 6 + at * 2));
        const x = cx + Math.cos(a + at * 0.3) * rr, y = cy + Math.sin(a + at * 0.3) * rr;
        a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    let cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.5);
    cg.addColorStop(0, pal.accent); cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.25 + pulse * 0.35; ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(cx, cy, maxR * 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  /* ---------------- STAR SPACE ---------------- */
  function starSpace(ctx, st, at, w, h, pulse, pal) {
    let g = ctx.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.45, Math.hypot(w, h) * 0.7);
    g.addColorStop(0, '#0a1030'); g.addColorStop(1, pal.bg);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // nebula
    const neb = [[0.25, 0.3, pal.accent], [0.75, 0.6, pal.accent2], [0.6, 0.2, pal.accent]];
    neb.forEach((n, i) => {
      const x = n[0] * w + Math.sin(at * 0.1 + i) * 30, y = n[1] * h;
      let ng = ctx.createRadialGradient(x, y, 0, x, y, Math.min(w, h) * 0.4);
      ng.addColorStop(0, hexA(n[2], 0.18 + pulse * 0.06)); ng.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ng; ctx.fillRect(0, 0, w, h);
    });
    // stars
    starSpace._s = starSpace._s || buildStars();
    starSpace._s.forEach(s => {
      const a = 0.4 + 0.6 * Math.abs(Math.sin(at * s.tw + s.ph));
      ctx.globalAlpha = a; ctx.fillStyle = '#ffffff';
      ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
    });
    ctx.globalAlpha = 1;
    // planet
    const px = w * 0.74, py = h * 0.28, pr = Math.min(w, h) * 0.13;
    let pg = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.3, pr * 0.1, px, py, pr);
    pg.addColorStop(0, pal.accent2); pg.addColorStop(1, '#1b1140');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = hexA(pal.accent, 0.5); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(px, py, pr * 1.5, pr * 0.4, -0.4, 0, Math.PI * 2); ctx.stroke();
  }
  function buildStars() {
    const r = rng(99), a = [];
    for (let i = 0; i < 150; i++) a.push({ x: r(), y: r(), r: r() < 0.85 ? 1 : 2, tw: 1 + r() * 3, ph: r() * 6 });
    return a;
  }

  /* ---------------- FOREST QUEST ---------------- */
  function forestQuest(ctx, st, at, w, h, pulse, pal) {
    let g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0c3b2e'); g.addColorStop(0.5, '#06251c'); g.addColorStop(1, pal.bg);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // sun glow
    let sg = ctx.createRadialGradient(w * 0.5, h * 0.18, 0, w * 0.5, h * 0.18, Math.min(w, h) * 0.5);
    sg.addColorStop(0, hexA(pal.accent2, 0.35 + pulse * 0.15)); sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    // trees (two parallax layers)
    forestQuest._t = forestQuest._t || buildTrees();
    const drawTree = (layer, speed, yBase, scale, color) => {
      forestQuest._t[layer].forEach(t => {
        const x = ((t.x + at * speed) % 1.2 - 0.1) * w;
        const th = h * 0.32 * scale * (0.7 + t.s);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, yBase); ctx.lineTo(x - th * 0.32, yBase); ctx.lineTo(x, yBase - th); ctx.lineTo(x + th * 0.32, yBase); ctx.closePath(); ctx.fill();
        ctx.fillRect(x - th * 0.04, yBase, th * 0.08, th * 0.25);
      });
    };
    drawTree(0, 0.01, h * 0.92, 1.2, '#04241a');
    drawTree(1, 0.025, h * 0.98, 0.8, '#073a2b');
    // floating leaves
    forestQuest._l = forestQuest._l || buildLeaves();
    forestQuest._l.forEach(l => {
      const x = (l.x + Math.sin(at * l.sw + l.ph) * 0.03) * w;
      const y = ((1 - ((at * l.sp + l.y) % 1)) * (h * 1.1)) - h * 0.05;
      ctx.globalAlpha = 0.7; ctx.fillStyle = hexA(pal.accent, 0.8);
      ctx.save(); ctx.translate(x, y); ctx.rotate(at * l.sw + l.ph);
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 2.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });
    ctx.globalAlpha = 1;
  }
  function buildTrees() {
    const r = rng(7);
    const mk = () => Array.from({ length: 22 }, () => ({ x: r(), s: r() }));
    return [mk(), mk()];
  }
  function buildLeaves() {
    const r = rng(21);
    return Array.from({ length: 40 }, () => ({ x: r(), y: r(), sp: 0.02 + r() * 0.05, sw: 0.3 + r() * 0.8, ph: r() * 6 }));
  }

  /* ---------------- RETRO ARCADE ---------------- */
  function retroArcade(ctx, st, at, w, h, pulse, pal) {
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, w, h);
    const cell = w / 22;
    ctx.globalAlpha = 0.12;
    for (let x = 0; x < w; x += cell) for (let y = 0; y < h; y += cell) {
      if (((x / cell + y / cell) | 0) % 2 === 0) { ctx.fillStyle = pal.accent; ctx.fillRect(x, y, cell, cell); }
    }
    ctx.globalAlpha = 1;
    // equalizer bars reacting to pulse
    const bars = 28, bw = w / bars;
    for (let i = 0; i < bars; i++) {
      const base = 0.2 + 0.8 * Math.abs(Math.sin(at * 3 + i * 0.6));
      const bh = (h * 0.12) * base * (0.5 + pulse);
      ctx.fillStyle = i % 2 ? pal.accent : pal.accent2;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(i * bw + bw * 0.15, h - bh, bw * 0.7, bh);
    }
    ctx.globalAlpha = 1;
    // neon frame
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 4; ctx.shadowColor = pal.accent; ctx.shadowBlur = 12 + pulse * 16;
    ctx.strokeRect(10, 10, w - 20, h - 20); ctx.shadowBlur = 0;
    // scanlines
    ctx.globalAlpha = 0.06; ctx.fillStyle = '#000';
    for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
    ctx.globalAlpha = 1;
  }

  function hexA(hex, a) {
    const m = hex.replace('#', '');
    const n = parseInt(m.length === 3 ? m.split('').map(c => c + c).join('') : m, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  const list = [
    { id: 'neonGrid', name: 'Neon Grid', bg: neonGrid, pal: { sky0: '#1a0b2e', sky1: '#ff2e88', accent: '#00f6ff', accent2: '#ff2e88', grid: '#ff2e88', text: '#ffffff', bg: '#0a0414' } },
    { id: 'cyberTunnel', name: 'Cyber Tunnel', bg: cyberTunnel, pal: { sky0: '#02030a', sky1: '#1a0b2e', accent: '#7c3aed', accent2: '#22d3ee', grid: '#7c3aed', text: '#e5e7ff', bg: '#02030a' } },
    { id: 'starSpace', name: 'Star Space', bg: starSpace, pal: { sky0: '#03040f', sky1: '#0a1030', accent: '#a78bfa', accent2: '#38bdf8', grid: '#a78bfa', text: '#ffffff', bg: '#03040f' } },
    { id: 'forestQuest', name: 'Forest Quest', bg: forestQuest, pal: { sky0: '#0c3b2e', sky1: '#06251c', accent: '#34d399', accent2: '#a3e635', grid: '#34d399', text: '#eafff5', bg: '#04150f' } },
    { id: 'retroArcade', name: 'Retro Arcade', bg: retroArcade, pal: { sky0: '#05010f', sky1: '#1a0533', accent: '#f472b6', accent2: '#22d3ee', grid: '#f472b6', text: '#fde68a', bg: '#05010f' } },
  ];

  function byId(id) { return list.find(t => t.id === id) || list[0]; }

  DM.Templates = { list, byId, hexA };
})(typeof window !== 'undefined' ? window : globalThis);
