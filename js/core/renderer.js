/* renderer.js — paints one video frame: background space, beat-synced obstacles,
 * the placeholder dancer avatar, and the HUD overlay. Attaches DM.Renderer. */
(function (root) {
  const DM = root.DM || (root.DM = {});
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = t => t * t * (3 - 2 * t);

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.template = DM.Templates.list[0];
      this.obstacles = [];
      this.analysis = null;
      this.settings = { title: 'DANCE MODE', leadTime: 1.8, watermark: true, duration: 0, bpm: 0 };
    }
    setTemplate(t) { this.template = t; }
    setObstacles(arr) { this.obstacles = arr || []; }
    setAnalysis(a) { this.analysis = a; }
    setSettings(s) { Object.assign(this.settings, s); }

    _pulse(t) {
      if (!this.analysis || !this.analysis.beats.length) return 0;
      let best = 0;
      const b = this.analysis.beats;
      // coarse search
      let lo = 0, hi = b.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (b[m].time < t) lo = m + 1; else hi = m; }
      for (let i = Math.max(0, lo - 2); i <= Math.min(b.length - 1, lo + 2); i++) {
        const d = Math.abs(t - b[i].time);
        const p = Math.exp(-d / 0.10) * (b[i].strength || 1);
        if (p > best) best = p;
      }
      return clamp(best, 0, 1);
    }

    _nearestObstacle(t) {
      let best = null, bestD = 1e9;
      for (const o of this.obstacles) {
        const d = Math.abs(t - o.time);
        if (d < bestD && d < 0.4) { bestD = d; best = o; }
      }
      return best;
    }

    render(songTime, animTime) {
      const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height;
      const pal = this.template.pal;
      const pulse = this._pulse(songTime);
      ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, w, h);
      this.template.bg(ctx, songTime, animTime, w, h, pulse, pal);

      const cx = w / 2, cy = h * 0.62, R = Math.min(w, h) * 0.16;

      // stage floor glow + hit ring
      ctx.save();
      let fg = ctx.createRadialGradient(cx, cy + R * 0.6, 0, cx, cy + R * 0.6, R * 2.2);
      fg.addColorStop(0, DM.Templates.hexA(pal.accent, 0.35 + pulse * 0.25));
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.ellipse(cx, cy + R * 0.7, R * 2.2, R * 0.9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = DM.Templates.hexA(pal.accent, 0.7); ctx.lineWidth = 3; ctx.shadowColor = pal.accent; ctx.shadowBlur = 12 + pulse * 20;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // obstacles
      const lead = this.settings.leadTime;
      for (const o of this.obstacles) {
        const spawnT = o.time - lead;
        if (songTime < spawnT || songTime > o.time + 0.3) continue;
        let p, alpha;
        if (songTime <= o.time) { p = (songTime - spawnT) / lead; alpha = 1; }
        else { p = 1; alpha = clamp(1 - (songTime - o.time) / 0.3, 0, 1); }
        const e = smooth(clamp(p, 0, 1));
        let x, y, col;
        if (o.type === 'SPIN') {
          const ang = -Math.PI / 2 + (1 - e) * Math.PI * 2 * 1.25;
          const rad = lerp(Math.hypot(w, h) * 0.45, R, e);
          x = cx + Math.cos(ang) * rad; y = cy + Math.sin(ang) * rad;
          col = pal.accent;
        } else {
          let sx, sy;
          switch (o.type) {
            case 'LEFT': sx = -R * 1.6; sy = cy; break;
            case 'RIGHT': sx = w + R * 1.6; sy = cy; break;
            case 'UP': sx = cx; sy = h + R * 1.6; break;
            case 'DOWN': sx = cx; sy = -R * 1.6; break;
            default: sx = cx; sy = -R * 1.6; break; // BOTH from top-center
          }
          x = lerp(sx, cx, e); y = lerp(sy, cy, e);
          col = o.type === 'BOTH' ? pal.accent2 : pal.accent;
        }
        const r = R * o.size * (0.55 + 0.45 * Math.min(p, 1));
        DM.Renderer.drawObstacle(ctx, x, y, r, o.type, col, alpha, pal);
        // hit burst
        const hd = Math.abs(songTime - o.time);
        if (hd < 0.13) {
          ctx.save(); ctx.globalAlpha = (1 - hd / 0.13) * 0.8; ctx.strokeStyle = pal.accent2; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(cx, cy, R * (1 + (0.13 - hd) * 4), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        }
      }

      // avatar
      const near = this._nearestObstacle(songTime);
      let pose = 'idle', spin = 0;
      if (near) { pose = near.type; if (near.type === 'SPIN') spin = animTime * 6; }
      DM.Renderer.drawAvatar(ctx, cx, cy, R, pose, pulse, pal, spin);

      // HUD
      this._hud(ctx, w, h, songTime, pal, pulse);

      // vignette + beat flash
      let vg = ctx.createRadialGradient(cx, h / 2, Math.min(w, h) * 0.3, cx, h / 2, Math.max(w, h) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
      if (pulse > 0.6) { ctx.fillStyle = `rgba(255,255,255,${(pulse - 0.6) * 0.12})`; ctx.fillRect(0, 0, w, h); }
    }

    _hud(ctx, w, h, t, pal, pulse) {
      ctx.save();
      ctx.textBaseline = 'top';
      // title
      ctx.font = `700 ${Math.round(h * 0.075)}px "Segoe UI", system-ui, sans-serif`;
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 12;
      ctx.fillStyle = pal.text;
      ctx.fillText(this.settings.title || 'DANCE MODE', w * 0.05, h * 0.06);
      // watermark
      if (this.settings.watermark) {
        ctx.font = `800 ${Math.round(h * 0.032)}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = DM.Templates.hexA(pal.accent, 0.9);
        ctx.textAlign = 'right'; ctx.fillText('DANCE MODE', w * 0.95, h * 0.06); ctx.textAlign = 'left';
      }
      // time + bpm
      const dur = this.settings.duration || 1;
      const mm = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
      ctx.font = `600 ${Math.round(h * 0.03)}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = DM.Templates.hexA(pal.text, 0.85);
      ctx.textAlign = 'left'; ctx.fillText(`${mm(t)} / ${mm(dur)}`, w * 0.05, h * 0.9);
      ctx.textAlign = 'right'; ctx.fillText(`${this.settings.bpm || 0} BPM`, w * 0.95, h * 0.9); ctx.textAlign = 'left';
      // progress bar
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(w * 0.05, h * 0.95, w * 0.9, 5);
      ctx.fillStyle = pal.accent; ctx.shadowColor = pal.accent; ctx.shadowBlur = 10;
      ctx.fillRect(w * 0.05, h * 0.95, w * 0.9 * clamp(t / dur, 0, 1), 5);
      ctx.restore();
    }

    static drawObstacle(ctx, x, y, r, type, color, alpha, pal) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = color; ctx.shadowBlur = 16;
      ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = r * 0.18; ctx.lineJoin = 'round';
      const tri = (ax, ay, bx, by, cx2, cy2) => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy2); ctx.closePath(); ctx.fill(); };
      switch (type) {
        case 'LEFT': tri(x - r, y, x + r * 0.7, y - r * 0.8, x + r * 0.7, y + r * 0.8); break;
        case 'RIGHT': tri(x + r, y, x - r * 0.7, y - r * 0.8, x - r * 0.7, y + r * 0.8); break;
        case 'UP': tri(x, y - r, x - r * 0.8, y + r * 0.7, x + r * 0.8, y + r * 0.7); break;
        case 'DOWN': tri(x, y + r, x - r * 0.8, y - r * 0.7, x + r * 0.8, y - r * 0.7); break;
        case 'BOTH': {
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
            const rad = i % 2 ? r * 0.42 : r;
            const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad;
            i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
          }
          ctx.closePath(); ctx.fill(); break;
        }
        case 'SPIN': {
          ctx.lineWidth = r * 0.22; ctx.beginPath(); ctx.arc(x, y, r * 0.75, 0.2, Math.PI * 1.7); ctx.stroke();
          const ea = Math.PI * 1.7, ex = x + Math.cos(ea) * r * 0.75, ey = y + Math.sin(ea) * r * 0.75;
          const tx = ex + Math.cos(ea - 0.5) * r * 0.4, ty = ey + Math.sin(ea - 0.5) * r * 0.4;
          ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tx, ty); ctx.lineTo(ex + Math.cos(ea + 0.5) * r * 0.4, ey + Math.sin(ea + 0.5) * r * 0.4); ctx.closePath(); ctx.fill();
          break;
        }
      }
      ctx.restore();
    }

    static drawAvatar(ctx, cx, cy, base, pose, pulse, pal, spin) {
      const u = base * 0.32;
      ctx.save();
      ctx.translate(cx, cy);
      let bounce = pulse * base * 0.12;
      let lean = 0, jy = 0, crouch = 0;
      if (pose === 'LEFT') lean = -u * 0.6;
      if (pose === 'RIGHT') lean = u * 0.6;
      if (pose === 'UP') jy = -base * 0.35;
      if (pose === 'DOWN') crouch = base * 0.22;
      if (pose === 'SPIN') ctx.rotate(spin || 0);
      ctx.translate(lean, bounce + jy + crouch);

      ctx.strokeStyle = pal.accent; ctx.fillStyle = pal.accent;
      ctx.lineWidth = u * 0.22; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = pal.accent; ctx.shadowBlur = 10 + pulse * 18;

      const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1 * u, y1 * u); ctx.lineTo(x2 * u, y2 * u); ctx.stroke(); };
      const hand = (lx, ly, rx, ry) => {
        if (pose === 'BOTH') { line(0, -1.3, 0, -2.6); line(0, -1.3, 0, -2.6); }
        else { line(-0.0, -1.3, lx, ly); line(0, -1.3, rx, ry); }
      };
      // torso
      line(0, -1.5, 0, 0.2);
      // arms by pose
      switch (pose) {
        case 'LEFT': hand(-1.4, -1.9, 0.9, -0.6); break;
        case 'RIGHT': hand(-0.9, -0.6, 1.4, -1.9); break;
        case 'UP': hand(-0.6, -2.5, 0.6, -2.5); break;
        case 'DOWN': hand(-0.7, -0.1, 0.7, -0.1); break;
        case 'BOTH': hand(0, -2.6, 0, -2.6); break;
        case 'SPIN': hand(-1.5, -1.3, 1.5, -1.3); break;
        default: hand(-0.9, -0.9, 0.9, -0.9);
      }
      // legs by pose
      if (pose === 'UP') { line(-0.2, 0.2, -0.25, 1.3); line(0.2, 0.2, 0.25, 1.3); }
      else if (pose === 'DOWN') { line(-0.5, 0.2, -0.75, 0.9); line(-0.75, 0.9, -0.7, 1.4); line(0.5, 0.2, 0.75, 0.9); line(0.75, 0.9, 0.7, 1.4); }
      else { line(-0.4, 0.2, -0.5, 1.6); line(0.4, 0.2, 0.5, 1.6); }
      // head
      ctx.beginPath(); ctx.arc(0, -2.0 * u, u * 0.55, 0, Math.PI * 2); ctx.stroke();
      // core
      ctx.beginPath(); ctx.arc(0, -0.6 * u, u * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  DM.Renderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
