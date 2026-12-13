(function (global) {
  "use strict";

  const WIDTH = 1280;
  const HEIGHT = 720;

  class BeatRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.particles = [];
      this.popups = [];
      this.afterimages = [];
      this.shakeTime = 0;
      this.shakeIntensity = 0;
      this.beatFlash = 0;

      // Pre-generate city skyline silhouettes
      this.farBuildings = this._genBuildings(26, 90, 230, 65, 110);
      this.nearBuildings = this._genBuildings(20, 70, 175, 80, 130);
    }

    _genBuildings(count, minH, maxH, minW, maxW) {
      const list = [];
      let x = 0;
      for (let i = 0; i < count; i++) {
        const w = minW + ((i * 37) % (maxW - minW));
        const h = minH + ((i * 73) % (maxH - minH));
        list.push({ x, w, h, seed: i });
        x += w + 12;
      }
      const totalWidth = x;
      return { list, totalWidth };
    }

    resetEffects() {
      this.particles = [];
      this.popups = [];
      this.afterimages = [];
      this.shakeTime = 0;
      this.shakeIntensity = 0;
      this.beatFlash = 0;
    }

    triggerBeatFlash() {
      this.beatFlash = 1.0;
    }

    triggerShake(intensity = 10, duration = 0.25) {
      this.shakeIntensity = intensity;
      this.shakeTime = duration;
    }

    spawnParticles(x, y, color, count = 16, speed = 260) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = speed * (0.45 + Math.random() * 0.75);
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 40,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          size: 3 + Math.random() * 4,
          color,
        });
      }
    }

    addPopup(x, y, text, color = "#00f5ff") {
      this.popups.push({
        x,
        y,
        text,
        color,
        life: 0.85,
        maxLife: 0.85,
      });
    }

    addAfterimage(player) {
      this.afterimages.push({
        x: player.x,
        y: player.y,
        sliding: player.sliding,
        onGround: player.onGround,
        life: 0.18,
        maxLife: 0.18,
      });
    }

    updateEffects(dt) {
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.beatFlash > 0) this.beatFlash = Math.max(0, this.beatFlash - dt * 3.8);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 420 * dt;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.y -= 52 * dt;
        pop.life -= dt;
        if (pop.life <= 0) this.popups.splice(i, 1);
      }

      for (let i = this.afterimages.length - 1; i >= 0; i--) {
        this.afterimages[i].life -= dt;
        if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
      }
    }

    render(state) {
      const ctx = this.ctx;
      const { level, songTime, beatState, player, obstacles, isBossPhase, activeHint } = state;
      const palette = level.palette;
      const groundY = BeatLevels.GROUND_Y;
      const hitX = BeatLevels.HIT_X;

      ctx.save();

      // Screen shake
      if (this.shakeTime > 0) {
        const mag = this.shakeIntensity * (this.shakeTime / 0.25);
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // 1. Sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
      skyGrad.addColorStop(0, palette.skyTop);
      skyGrad.addColorStop(1, palette.skyBottom);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // 2. Beat-pulsing cyber sun
      const beatFrac = beatState.beat - Math.floor(beatState.beat);
      const pulse = Math.pow(1 - beatFrac, 2);
      this._drawCyberSun(ctx, palette, pulse, isBossPhase);

      // 3. Parallax skyline + equalizer glow
      this._drawSkyline(ctx, this.farBuildings, beatState.dist * 0.14, groundY, "rgba(12, 16, 44, 0.72)", palette.accent, 0.22, pulse);
      this._drawSkyline(ctx, this.nearBuildings, beatState.dist * 0.34, groundY, "rgba(16, 22, 56, 0.9)", palette.secondary, 0.38, pulse);

      // 4. Perspective Neon Floor Grid
      this._drawFloorGrid(ctx, groundY, beatState.dist, palette, pulse);

      // 5. Beat Timing Indicator Track & Ring at Player Hit Zone
      this._drawBeatIndicator(ctx, hitX, groundY, beatFrac, pulse, palette, level, songTime, obstacles, beatState.dist);

      // 6. Finish Line Portal
      const finishDist = level.timeline.distAtBeat(level.timeline.totalBeats);
      const finishX = hitX + (finishDist - beatState.dist);
      if (finishX > -120 && finishX < WIDTH + 120) {
        this._drawFinishGate(ctx, finishX, groundY, songTime, palette);
      }

      // 7. Boss Overlord in Level 4 Climax
      if (level.id === 4 && beatState.beat >= 96) {
        const entry = Math.min(1, (beatState.beat - 96) / 6);
        this._drawBoss(ctx, entry, songTime, pulse, palette);
      }

      // 8. Obstacles & Moving Platforms
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const rect = BeatLevels.computeObstacleRect(obs, songTime, beatState.dist);
        if (rect.x + rect.w < -120 || rect.x > WIDTH + 160) continue;
        this._drawObstacle(ctx, obs, rect, songTime, pulse, palette, level.id);
      }

      // 9. Afterimages & Runner Character
      for (let i = 0; i < this.afterimages.length; i++) {
        const img = this.afterimages[i];
        ctx.save();
        ctx.globalAlpha = (img.life / img.maxLife) * 0.28;
        this._drawRunner(ctx, img.x, img.y, img.sliding, img.onGround, songTime, palette.accent, true);
        ctx.restore();
      }

      const blinkSkip = player.invulnTimer > 0 && Math.floor(songTime * 18) % 2 === 0;
      if (!blinkSkip) {
        this._drawRunner(ctx, player.x, player.y, player.sliding, player.onGround, songTime, palette.accent, false, player.invulnTimer > 0);
      }

      // 10. Particles & Floating Popups
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (let i = 0; i < this.popups.length; i++) {
        const pop = this.popups[i];
        ctx.save();
        ctx.globalAlpha = Math.min(1, pop.life / pop.maxLife);
        ctx.font = "900 20px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = pop.color;
        ctx.shadowColor = pop.color;
        ctx.shadowBlur = 12;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      // 11. On-screen tutorial or tempo alert banner
      if (activeHint) {
        this._drawHintBanner(ctx, activeHint, palette, pulse);
      }

      ctx.restore();
    }

    _drawCyberSun(ctx, palette, pulse, isBoss) {
      const cx = WIDTH * 0.68;
      const cy = 225;
      const radius = 108 + pulse * 10;

      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, radius * 1.45);
      grad.addColorStop(0, isBoss ? "#ffd447" : palette.secondary);
      grad.addColorStop(0.55, isBoss ? "rgba(255, 59, 92, 0.55)" : "rgba(255, 46, 151, 0.35)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Striped synthwave sun disc
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();
      const discGrad = ctx.createLinearGradient(cx, cy - radius, cx, cy + radius);
      discGrad.addColorStop(0, isBoss ? "#ffd447" : palette.accent);
      discGrad.addColorStop(1, isBoss ? "#ff2e63" : "#ff2e97");
      ctx.fillStyle = discGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // Horizontal scanline slices
      ctx.fillStyle = palette.skyBottom;
      for (let y = cy + 8; y < cy + radius; y += 16) {
        const stripeH = 3 + ((y - cy) / radius) * 6;
        ctx.fillRect(cx - radius, y, radius * 2, stripeH);
      }
      ctx.restore();
    }

    _drawSkyline(ctx, data, scroll, groundY, fill, glowColor, alpha, pulse) {
      const offset = scroll % data.totalWidth;
      ctx.save();
      for (let pass = 0; pass < 2; pass++) {
        const baseX = pass * data.totalWidth - offset;
        for (let i = 0; i < data.list.length; i++) {
          const b = data.list[i];
          const bx = baseX + b.x;
          if (bx + b.w < -20 || bx > WIDTH + 20) continue;
          const eqBoost = (b.seed % 3 === 0 ? pulse * 14 : 0);
          const bh = b.h + eqBoost;
          const by = groundY - bh;

          ctx.fillStyle = fill;
          ctx.fillRect(bx, by, b.w, bh);

          // Neon roof trim
          ctx.fillStyle = glowColor;
          ctx.globalAlpha = alpha + pulse * 0.22;
          ctx.fillRect(bx, by, b.w, 3);

          // Equalizer window bars
          ctx.globalAlpha = alpha * 0.8;
          for (let wy = by + 14; wy < groundY - 14; wy += 18) {
            for (let wx = bx + 10; wx < bx + b.w - 14; wx += 18) {
              if ((wx + wy + b.seed) % 5 !== 0) {
                ctx.fillRect(wx, wy, 7, 8);
              }
            }
          }
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }

    _drawFloorGrid(ctx, groundY, dist, palette, pulse) {
      ctx.save();
      // Ground fill
      const fg = ctx.createLinearGradient(0, groundY, 0, HEIGHT);
      fg.addColorStop(0, "#101436");
      fg.addColorStop(1, "#050610");
      ctx.fillStyle = fg;
      ctx.fillRect(0, groundY, WIDTH, HEIGHT - groundY);

      // Perspective horizontal lines
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1.5;
      for (let i = 1; i <= 6; i++) {
        const y = groundY + Math.pow(i / 6, 1.55) * (HEIGHT - groundY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WIDTH, y);
        ctx.stroke();
      }

      // Scrolling vertical grid lines
      const spacing = 72;
      const shift = dist % spacing;
      for (let x = -shift; x < WIDTH + spacing; x += spacing) {
        const dx = (x - WIDTH * 0.5) * 1.45;
        ctx.beginPath();
        ctx.moveTo(x, groundY);
        ctx.lineTo(WIDTH * 0.5 + dx, HEIGHT);
        ctx.stroke();
      }

      // Glowing neon horizon track line
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3 + pulse * 1.5;
      ctx.shadowColor = palette.accent;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(WIDTH, groundY);
      ctx.stroke();
      ctx.restore();
    }

    _drawBeatIndicator(ctx, hitX, groundY, beatFrac, pulse, palette, level, songTime, obstacles, dist) {
      ctx.save();

      // Subtle vertical hit beam behind runner
      const beamGrad = ctx.createLinearGradient(hitX, 150, hitX, groundY);
      beamGrad.addColorStop(0, "rgba(0,0,0,0)");
      beamGrad.addColorStop(1, "rgba(0, 245, 255, " + (0.14 + pulse * 0.16) + ")");
      ctx.fillStyle = beamGrad;
      ctx.fillRect(hitX - 24, 150, 48, groundY - 150);

      // Beat target ring at runner feet / ground lane
      const laneY = groundY + 46;
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, laneY);
      ctx.lineTo(WIDTH, laneY);
      ctx.stroke();

      // Converging ring on the beat
      const ringR = 16 + (1 - beatFrac) * 20;
      ctx.strokeStyle = pulse > 0.55 ? "#ffd447" : palette.accent;
      ctx.lineWidth = 3;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(hitX, laneY, 17, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(hitX, laneY, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 0.85;
      ctx.font = "800 10px 'Segoe UI', sans-serif";
      ctx.fillStyle = pulse > 0.55 ? "#ffd447" : palette.accent;
      ctx.textAlign = "center";
      ctx.fillText("BEAT", hitX, laneY + 34);

      // Approaching beat ticks along the lower beat rail
      ctx.globalAlpha = 0.9;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        if (obs.type === "platform") continue;
        const ox = hitX + (obs.targetDist - dist);
        if (ox < hitX - 40 || ox > WIDTH + 30) continue;
        const isHigh = obs.type === "high" || obs.type === "moving_high" || obs.type === "boss_high";
        const markerColor = isHigh ? "#ff2e97" : "#00f5ff";
        ctx.fillStyle = markerColor;
        ctx.shadowColor = markerColor;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(ox, laneY, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawFinishGate(ctx, x, groundY, songTime, palette) {
      ctx.save();
      ctx.strokeStyle = "#32ff9a";
      ctx.fillStyle = "rgba(50, 255, 154, 0.14)";
      ctx.shadowColor = "#32ff9a";
      ctx.shadowBlur = 22;
      ctx.lineWidth = 4;

      const gateH = 220;
      ctx.fillRect(x - 16, groundY - gateH, 32, gateH);
      ctx.strokeRect(x - 16, groundY - gateH, 32, gateH);

      ctx.font = "900 18px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#32ff9a";
      ctx.textAlign = "center";
      ctx.fillText("FINISH", x, groundY - gateH - 14);
      ctx.restore();
    }

    _drawBoss(ctx, entry, songTime, pulse, palette) {
      const bx = WIDTH + 120 - entry * 270;
      const by = 270 + Math.sin(songTime * 2.5) * 26;
      ctx.save();
      ctx.translate(bx, by);

      // Outer rotating neon rings
      ctx.strokeStyle = "#ff3b5c";
      ctx.shadowColor = "#ff3b5c";
      ctx.shadowBlur = 22;
      ctx.lineWidth = 3;
      ctx.save();
      ctx.rotate(songTime * 1.8);
      ctx.strokeRect(-58, -58, 116, 116);
      ctx.restore();

      ctx.save();
      ctx.rotate(-songTime * 1.4);
      ctx.strokeStyle = "#ffd447";
      ctx.strokeRect(-44, -44, 88, 88);
      ctx.restore();

      // Core body
      ctx.fillStyle = "#1d0718";
      ctx.beginPath();
      ctx.arc(0, 0, 38 + pulse * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffd447";
      ctx.stroke();

      // Glowing cyber eye
      ctx.fillStyle = "#ff3b5c";
      ctx.beginPath();
      ctx.arc(-8, 0, 14 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = "800 13px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ffd447";
      ctx.textAlign = "center";
      ctx.fillText("BEAT OVERLORD", 0, -74);
      ctx.restore();
    }

    _drawObstacle(ctx, obs, rect, songTime, pulse, palette, levelId) {
      const { x, y, w, h } = rect;
      ctx.save();

      if (obs.type === "platform") {
        // Hover platform
        ctx.fillStyle = "rgba(0, 245, 255, 0.22)";
        ctx.strokeStyle = "#00f5ff";
        ctx.shadowColor = "#00f5ff";
        ctx.shadowBlur = 16;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 8);
        ctx.fill();
        ctx.stroke();

        // Thruster glows
        ctx.fillStyle = "#ffd447";
        ctx.fillRect(x + 18, y + h, 26, 4 + pulse * 3);
        ctx.fillRect(x + w - 44, y + h, 26, 4 + pulse * 3);
        ctx.restore();
        return;
      }

      const isHigh = obs.type === "high" || obs.type === "moving_high" || obs.type === "boss_high";
      const isMoving = obs.type === "moving_low" || obs.type === "moving_high" || obs.type === "moving_surge";
      const isBossShot = obs.type === "boss_low" || obs.type === "boss_high";

      const color = isBossShot
        ? (isHigh ? "#ffd447" : "#ff3b5c")
        : isMoving
        ? "#b84dff"
        : isHigh
        ? "#ff2e97"
        : "#00f5ff";

      ctx.shadowColor = color;
      ctx.shadowBlur = 16 + pulse * 6;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;

      if (isBossShot) {
        // Blazing energy wave
        ctx.fillStyle = isHigh ? "rgba(255, 212, 71, 0.28)" : "rgba(255, 59, 92, 0.28)";
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 10);
        ctx.fill();
        ctx.stroke();

        // Inner core line
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + 6, y + h * 0.45, w - 12, 5);
      } else if (isHigh) {
        // Overhead plasma gate with clear slide gap underneath
        ctx.fillStyle = "rgba(255, 46, 151, 0.24)";
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 8);
        ctx.fill();
        ctx.stroke();

        // Support tether to sky
        ctx.strokeStyle = "rgba(255, 46, 151, 0.45)";
        ctx.beginPath();
        ctx.moveTo(x + w / 2, 0);
        ctx.lineTo(x + w / 2, y);
        ctx.stroke();

        // Downward chevron icon
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 13px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▼ SLIDE", x + w / 2, y + h - 12);
      } else {
        // Low laser spike / cyber pylon
        ctx.fillStyle = isMoving ? "rgba(184, 77, 255, 0.28)" : "rgba(0, 245, 255, 0.24)";
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Label in training or subtle cue
        if (levelId === 1 || isMoving) {
          ctx.fillStyle = "#ffffff";
          ctx.font = "900 12px 'Segoe UI', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("▲", x + w / 2, y - 8);
        }
      }

      ctx.restore();
    }

    _drawRunner(ctx, x, y, sliding, onGround, songTime, accent, isGhost, invuln) {
      ctx.save();
      const baseColor = invuln ? "#ff6b8b" : "#00f5ff";
      const suitColor = isGhost ? accent : "#101a3c";

      if (sliding) {
        // Sliding hitbox: width 62, height 40, anchored at (x - 31, y - 40)
        ctx.translate(x, y);
        ctx.shadowColor = "#ff2e97";
        ctx.shadowBlur = isGhost ? 4 : 16;

        // Torso reclined
        ctx.fillStyle = suitColor;
        ctx.strokeStyle = "#ff2e97";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-28, -32, 54, 24, 10);
        ctx.fill();
        ctx.stroke();

        // Helmet & Visor
        ctx.beginPath();
        ctx.arc(-18, -28, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#00f5ff";
        ctx.fillRect(-14, -31, 10, 5);

        // Extended slide leg
        ctx.strokeStyle = "#00f5ff";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(14, -14);
        ctx.lineTo(32, -8);
        ctx.stroke();
      } else {
        // Standing / Jumping runner anchored at bottom-center (x, y)
        const stride = onGround ? Math.sin(songTime * 16) : 0.65;
        const bob = onGround ? Math.abs(Math.cos(songTime * 16)) * 4 : 0;

        ctx.translate(x, y - bob);
        ctx.shadowColor = baseColor;
        ctx.shadowBlur = isGhost ? 4 : 16;

        // Back leg
        ctx.strokeStyle = "#ff2e97";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-4, -36);
        ctx.lineTo(-4 - stride * 15, -18);
        ctx.lineTo(-8 - stride * 18, -3);
        ctx.stroke();

        // Front leg
        ctx.strokeStyle = baseColor;
        ctx.beginPath();
        ctx.moveTo(4, -36);
        ctx.lineTo(4 + stride * 15, -18);
        ctx.lineTo(6 + stride * 18, -3);
        ctx.stroke();

        // Flowing neon scarf
        if (!isGhost) {
          ctx.strokeStyle = "#ff2e97";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(-6, -64);
          ctx.quadraticCurveTo(-24, -68 + Math.sin(songTime * 18) * 6, -38, -56 + Math.cos(songTime * 14) * 5);
          ctx.stroke();
        }

        // Torso
        ctx.fillStyle = suitColor;
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-13, -66, 26, 34, 8);
        ctx.fill();
        ctx.stroke();

        // Head & glowing visor
        ctx.beginPath();
        ctx.arc(2, -77, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ffd447";
        ctx.fillRect(3, -81, 11, 5);

        // Pumping arm
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(2, -58);
        ctx.lineTo(14 - stride * 10, -44);
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawHintBanner(ctx, text, palette, pulse) {
      ctx.save();
      ctx.font = "800 17px 'Segoe UI', sans-serif";
      const metrics = ctx.measureText(text);
      const boxW = Math.min(WIDTH - 80, metrics.width + 52);
      const boxX = (WIDTH - boxW) / 2;
      const boxY = 76;

      ctx.fillStyle = "rgba(8, 12, 32, 0.84)";
      ctx.strokeStyle = palette.accent;
      ctx.shadowColor = palette.accent;
      ctx.shadowBlur = 14 + pulse * 6;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, 40, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, WIDTH / 2, boxY + 20);
      ctx.restore();
    }
  }

  global.BeatRenderer = BeatRenderer;
})(window);
