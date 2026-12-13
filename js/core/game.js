/* game.js — Dance Mode Studio controller.
 * Built on sowmathi761/beat-runner (see README/NOTICE): the neon rhythm-runner
 * engine (renderer + levels + audio) is reused, but the level is generated from
 * YOUR uploaded + analyzed song, the "spaces" are the selectable palettes, and we
 * add auto-play + WebM export. */
(function (global) {
  "use strict";

  const STORAGE_KEY = "dance_mode_studio_v1";
  const STATES = { SETUP: "SETUP", PLAYING: "PLAYING", PAUSED: "PAUSED", COMPLETE: "COMPLETE", GAMEOVER: "GAMEOVER", VICTORY: "VICTORY" };
  const JUMP_VEL = -840, GRAVITY = 2850, FAST_DROP_VEL = 980, SLIDE_DURATION = 0.58;
  const PLAYER_X = 200, HIT_X = 330, GROUND_Y = 560; // mirror BeatLevels constants

  // The "spaces" — selectable neon palettes (beat-runner level palettes + new ones)
  const SPACES = [
    { name: "Neon Grid", palette: { skyTop: "#070b24", skyBottom: "#141f4d", accent: "#00f5ff", secondary: "#32ff9a", grid: "rgba(0,245,255,0.22)" } },
    { name: "Violet Drive", palette: { skyTop: "#0d0826", skyBottom: "#2a1259", accent: "#b84dff", secondary: "#00f5ff", grid: "rgba(184,77,255,0.24)" } },
    { name: "Hot Pink Rush", palette: { skyTop: "#1a0621", skyBottom: "#420d3b", accent: "#ff2e97", secondary: "#ffd447", grid: "rgba(255,46,151,0.25)" } },
    { name: "Crimson Boss", palette: { skyTop: "#1f0411", skyBottom: "#4a0a1e", accent: "#ff3b5c", secondary: "#ffd447", grid: "rgba(255,59,92,0.28)" } },
    { name: "Forest Quest", palette: { skyTop: "#04150f", skyBottom: "#0c3b2e", accent: "#34d399", secondary: "#a3e635", grid: "rgba(52,211,153,0.24)" } },
    { name: "Star Space", palette: { skyTop: "#03040f", skyBottom: "#0a1030", accent: "#a78bfa", secondary: "#38bdf8", grid: "rgba(167,139,250,0.24)" } },
    { name: "Retro Arcade", palette: { skyTop: "#05010f", skyBottom: "#1a0533", accent: "#f472b6", secondary: "#22d3ee", grid: "rgba(244,114,182,0.24)" } },
  ];

  class DanceModeGame {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.renderer = new BeatRenderer(this.canvas);
      this.audio = new BeatAudioEngine();
      this.state = STATES.SETUP;

      this.analysis = null;
      this.level = null;
      this.currentSpaceIdx = 0;
      this.songTime = 0;
      this.score = 0; this.combo = 0; this.maxCombo = 0; this.perfectCount = 0;
      this.hp = 3; this.maxHp = 3;
      this.lastBeatInt = -1; this.transitionTimer = 0; this.menuBgTime = 0;
      this.autoPlay = false; this.invincible = false; this.exporting = false;
      this._songEnded = false;
      this.settings = { bpm: 120, offset: 0, density: 1, speed: 480, seed: 7 };

      this.keys = { down: false };
      this.jumpBufferTimer = 0; this.slideBufferTimer = 0; this.slideHoldTouch = false;
      this.player = { x: PLAYER_X, y: GROUND_Y, vy: 0, onGround: true, sliding: false, slideTimer: 0, invulnTimer: 0, afterimageTimer: 0 };

      this._cacheDom();
      this._bindEvents();
      this._renderSpaceCards();
      this._renderPreview();
      this._setState(STATES.SETUP);

      this.lastFrameTime = performance.now();
      requestAnimationFrame((ts) => this._loop(ts));
      // Load a bundled demo track so the game is ready to try without an upload.
      this.loadDemoTrack();
    }

    _cacheDom() {
      const $ = id => document.getElementById(id);
      this.dom = {
        hud: $("hud"), hudLevel: $("hud-level"), hudScore: $("hud-score"),
        hudTargetWrap: $("hud-target-wrap"), hudTarget: $("hud-target"), hudCombo: $("hud-combo"),
        hudTime: $("hud-time"), hudProgressFill: $("hud-progress-fill"),
        hudBeatPill: $("hud-beat-pill"), hudBpm: $("hud-bpm"),
        hudHealthFill: $("hud-health-fill"), hudHealthText: $("hud-health-text"),
        beatHudIndicator: $("beat-hud-indicator"), beatTimingLabel: $("beat-timing-label"),
        transitionBanner: $("transition-banner"), transitionSubtitle: $("transition-subtitle"), transitionTitle: $("transition-title"),
        mobileControls: $("mobile-controls"),
        screens: {
          [STATES.SETUP]: $("screen-setup"),
          [STATES.PAUSED]: $("screen-pause"),
          [STATES.COMPLETE]: $("screen-complete"),
          [STATES.GAMEOVER]: $("screen-gameover"),
          [STATES.VICTORY]: $("screen-victory"),
        },
        spaceGrid: $("spaceGrid"),
        pauseLevelName: $("pause-level-name"),
        completeTitle: $("complete-title"), completeDesc: $("complete-desc"),
        completeScore: $("complete-score"), completeCombo: $("complete-combo"),
        completePerfects: $("complete-perfects"), completeRank: $("complete-rank"),
        gameoverReason: $("gameover-reason"), gameoverScore: $("gameover-score"),
        gameoverProgress: $("gameover-progress"), gameoverCombo: $("gameover-combo"), gameoverPerfects: $("gameover-perfects"),
        victoryScore: $("victory-score"), victoryTotal: $("victory-total"), victoryCombo: $("victory-combo"), victoryPerfects: $("victory-perfects"),
        btnMute: $("btn-mute"), btnMenuMute: $("btn-menu-mute"),
        btnTouchJump: $("btn-touch-jump"), btnTouchSlide: $("btn-touch-slide"),
      };
    }

    _bindEvents() {
      const $ = id => document.getElementById(id);
      $("songFile").addEventListener("change", e => { if (e.target.files[0]) this.handleFile(e.target.files[0]); });
      $("btn-demo").addEventListener("click", () => this.loadDemoTrack());
      const dz = $("dropZone");
      ["dragover", "dragenter"].forEach(ev => dz && dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add("drag"); }));
      ["dragleave", "drop"].forEach(ev => dz && dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove("drag"); }));
      dz && dz.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) this.handleFile(f); });

      $("bpmValue").addEventListener("input", e => { this.settings.bpm = parseFloat(e.target.value) || this.analysis?.bpm || 120; });
      $("offsetSlider").addEventListener("input", e => { this.settings.offset = parseFloat(e.target.value); $("offsetVal").textContent = this.settings.offset.toFixed(2) + "s"; });
      $("densitySelect").addEventListener("change", e => { this.settings.density = parseInt(e.target.value, 10); });
      $("autoToggle").addEventListener("change", e => { this.autoPlay = e.target.checked; });
      $("btn-start").addEventListener("click", async () => {
        const startButton = $("btn-start");
        startButton.disabled = true;
        try {
          this.audio.ensureContext();
          if (!this.analysis) {
            this.startWhenReady = true;
            $("analyzeStatus").textContent = "Preparing demo track… starting as soon as it is ready.";
            await this.loadDemoTrack();
            if (!this.analysis) this.startWhenReady = false;
            return;
          }
          this.startRun();
        } catch (err) {
          this.startWhenReady = false;
          console.error("Could not start run:", err);
          $("analyzeStatus").textContent = "Could not start the game: " + (err.message || err);
        } finally {
          startButton.disabled = false;
        }
      });
      $("btn-export").addEventListener("click", () => this.exportVideo());

      const handleMute = () => { this.audio.ensureContext(); this.audio.toggleMute(); this._syncMute(); };
      this.dom.btnMute && this.dom.btnMute.addEventListener("click", handleMute);
      this.dom.btnMenuMute && this.dom.btnMenuMute.addEventListener("click", handleMute);

      $("btn-pause").addEventListener("click", () => this.togglePause());
      $("btn-restart").addEventListener("click", () => this.startRun());
      $("btn-resume").addEventListener("click", () => this.togglePause());
      $("btn-pause-restart").addEventListener("click", () => this.startRun());
      $("btn-pause-menu").addEventListener("click", () => this._setState(STATES.SETUP));
      $("btn-retry").addEventListener("click", () => this.startRun());
      $("btn-gameover-menu").addEventListener("click", () => this._setState(STATES.SETUP));
      $("btn-complete-replay").addEventListener("click", () => this.startRun());
      $("btn-complete-levels") && $("btn-complete-levels").addEventListener("click", () => this._setState(STATES.SETUP));
      $("btn-victory-replay").addEventListener("click", () => this.startRun());
      $("btn-victory-menu").addEventListener("click", () => this._setState(STATES.SETUP));

      window.addEventListener("keydown", e => {
        if (["Space", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
        this.audio.ensureContext();
        if (e.code === "Escape") { if (this.state === STATES.PLAYING || this.state === STATES.PAUSED) this.togglePause(); return; }
        if (e.code === "KeyR" && !e.repeat && [STATES.PLAYING, STATES.PAUSED, STATES.GAMEOVER, STATES.COMPLETE].includes(this.state)) { this.startRun(); return; }
        if (this.state !== STATES.PLAYING) return;
        if ((e.code === "Space" || e.code === "ArrowUp") && !e.repeat) this.triggerJump();
        else if (e.code === "ArrowDown") { this.keys.down = true; if (!e.repeat) this.triggerSlide(); }
      });
      window.addEventListener("keyup", e => { if (e.code === "ArrowDown") this.keys.down = false; });

      const bindTouch = (btn, press, release) => {
        if (!btn) return;
        btn.addEventListener("pointerdown", e => { e.preventDefault(); this.audio.ensureContext(); btn.classList.add("pressed"); press(); });
        const rel = () => { btn.classList.remove("pressed"); release && release(); };
        btn.addEventListener("pointerup", rel); btn.addEventListener("pointercancel", rel); btn.addEventListener("pointerleave", rel);
      };
      bindTouch(this.dom.btnTouchJump, () => { if (this.state === STATES.PLAYING) this.triggerJump(); });
      bindTouch(this.dom.btnTouchSlide, () => { this.slideHoldTouch = true; if (this.state === STATES.PLAYING) this.triggerSlide(); }, () => { this.slideHoldTouch = false; });
    }

    async loadDemoTrack() {
      if (this.analysis) return;
      if (this.demoPromise) return this.demoPromise;
      const status = document.getElementById("analyzeStatus");
      const button = document.getElementById("btn-demo");
      this.demoPromise = (async () => {
        if (button) button.disabled = true;
        if (status) status.textContent = "Loading built-in demo track…";
        try {
          const response = await fetch("assets/demo-track.wav");
          if (!response.ok) throw new Error(`Demo audio unavailable (${response.status})`);
          const audioFile = new File([await response.arrayBuffer()], "Neon Demo Track.wav", { type: "audio/wav" });
          await this.handleFile(audioFile);
        } catch (err) {
          console.error("Demo track load failed:", err);
          if (status) status.textContent = "Demo track could not load. Upload an audio file to play. " + (err.message || err);
        } finally {
          if (button) button.disabled = false;
          this.demoPromise = null;
        }
      })();
      return this.demoPromise;
    }

    async handleFile(file) {
      const $ = id => document.getElementById(id);
      $("fileName").textContent = file.name;
      $("analyzeBar").classList.remove("hidden");
      $("analyzeFill").style.width = "0%";
      $("analyzeStatus").textContent = "Decoding & analyzing…";
      try {
        const arr = await file.arrayBuffer();
        this.audio.ensureContext();
        const audioBuf = await this.audio.ctx.decodeAudioData(arr.slice(0));
        this.analysis = await DM.Analyzer.analyze(audioBuf, p => { $("analyzeFill").style.width = (p * 100).toFixed(0) + "%"; });
        await this.audio.loadSong(arr);
        this.settings.bpm = this.analysis.bpm;
        $("bpmValue").value = this.analysis.bpm.toFixed(1);
        $("analyzeStatus").textContent = `Detected ${this.analysis.bpm} BPM · ${this.analysis.beats.length} beats`;
        $("btn-start").disabled = false; $("btn-export").disabled = false;
        this._renderPreview();
        if (this.startWhenReady) { this.startWhenReady = false; this.startRun(); }
      } catch (err) {
        console.error("Audio load/analyze failed:", err);
        $("analyzeStatus").textContent = "Could not read audio: " + (err.message || err);
      } finally {
        $("analyzeBar").classList.add("hidden");
      }
    }

    _renderSpaceCards() {
      const grid = this.dom.spaceGrid;
      grid.innerHTML = "";
      SPACES.forEach((sp, idx) => {
        const card = document.createElement("div");
        card.className = "space-card" + (idx === this.currentSpaceIdx ? " active" : "");
        card.style.borderColor = sp.palette.accent;
        card.innerHTML = `<span class="space-dot" style="background:${sp.palette.accent};box-shadow:0 0 12px ${sp.palette.accent}"></span>${sp.name}`;
        card.addEventListener("click", () => {
          this.currentSpaceIdx = idx;
          document.querySelectorAll(".space-card").forEach(c => c.classList.remove("active"));
          card.classList.add("active");
          this._renderPreview();
        });
        grid.appendChild(card);
      });
    }

    _previewLevel() {
      const sp = SPACES[this.currentSpaceIdx];
      const timeline = BeatLevels.buildTimeline([{ startBeat: 0, bpm: 120, speed: this.settings.speed }], 240);
      return { id: 1, name: sp.name, palette: sp.palette, maxHp: 3, timeline, obstacles: [], tutorials: [] };
    }
    _renderPreview() {
      if (this.state !== STATES.SETUP) return;
      this._preview = this._previewLevel();
    }

    _buildLevel() {
      const a = this.analysis, sp = SPACES[this.currentSpaceIdx];
      const bpm = this.settings.bpm || a.bpm;
      const secPerBeat = 60 / bpm, offset = this.settings.offset, density = this.settings.density;
      const chart = [];
      let k = 0;
      for (let i = 0; i < a.beats.length; i++) {
        const b = a.beats[i];
        if (i < 4) continue;
        if (i % density !== 0) continue;
        const t = b.time + offset;
        if (t < 0) continue;
        let type;
        if (k % 12 === 6) type = "platform";
        else if (k % 8 === 3) type = "moving_" + (k % 2 ? "high" : "low");
        else type = (k % 2 === 0) ? "low" : "high";
        chart.push({ beat: t / secPerBeat, type });
        k++;
      }
      const totalBeats = Math.max(8, Math.ceil(this.audio.duration / secPerBeat));
      const timeline = BeatLevels.buildTimeline([{ startBeat: 0, bpm, speed: this.settings.speed }], totalBeats);
      const obstacles = BeatLevels.createObstacles(chart, timeline);
      return {
        id: 1, name: sp.name, palette: sp.palette,
        maxHp: this.invincible ? 999 : 3, strictTimer: true, targetScore: 0,
        perfectWindow: 0.13, goodWindow: 0.22,
        timeline, obstacles, tutorials: [],
      };
    }

    startRun() {
      if (!this.analysis) return;
      this.level = this._buildLevel();
      this.songTime = 0; this.score = 0; this.combo = 0; this.maxCombo = 0; this.perfectCount = 0;
      this.hp = this.level.maxHp; this.maxHp = this.level.maxHp;
      this.lastBeatInt = -1; this._songEnded = false; this.jumpBufferTimer = 0; this.slideBufferTimer = 0;
      this.keys.down = false; this.slideHoldTouch = false;
      this.player = { x: PLAYER_X, y: GROUND_Y, vy: 0, onGround: true, sliding: false, slideTimer: 0, invulnTimer: 0, afterimageTimer: 0 };
      this.audio.useSong = true; this.audio.resetPattern(); this.renderer.resetEffects();
      this.audio.onEnded = () => { this._songEnded = true; };
      this.dom.transitionSubtitle.textContent = `${SPACES[this.currentSpaceIdx].name} · ${this.settings.bpm.toFixed(0)} BPM`;
      this.dom.transitionTitle.textContent = "GET READY";
      this.dom.transitionBanner.classList.remove("hidden");
      this.transitionTimer = 1.0;
      this.dom.hudLevel.textContent = `1 · ${this.level.name.toUpperCase()}`;
      this.dom.pauseLevelName.textContent = `Space: ${this.level.name}`;
      // The target-score HUD was removed from the setup markup; keep this optional
      // so starting a run does not throw when that legacy element is absent.
      if (this.dom.hudTargetWrap) this.dom.hudTargetWrap.classList.add("hidden");
      this._setState(STATES.PLAYING);
      this.audio.play(0);
    }

    _setState(next) {
      this.state = next;
      Object.entries(this.dom.screens).forEach(([key, el]) => { if (el) el.classList.toggle("hidden", key !== next); });
      const inRun = next === STATES.PLAYING || next === STATES.PAUSED;
      this.dom.hud.classList.toggle("hidden", !inRun);
      this.dom.mobileControls.classList.toggle("hidden", !inRun);
      this.dom.beatHudIndicator.classList.toggle("hidden", next !== STATES.PLAYING);
    }

    togglePause() {
      if (this.state === STATES.PLAYING) { this.audio.pause(); this._setState(STATES.PAUSED); }
      else if (this.state === STATES.PAUSED) { this.audio.play(); this._setState(STATES.PLAYING); }
    }

    triggerJump() { this.jumpBufferTimer = 0.13; this._tryConsumeJump(); }
    triggerSlide() {
      this.slideBufferTimer = 0.13;
      if (!this.player.onGround && this.player.vy < FAST_DROP_VEL) this.player.vy = FAST_DROP_VEL;
      this._tryConsumeSlide();
    }
    _tryConsumeJump() {
      if (this.jumpBufferTimer <= 0 || !this.player.onGround) return;
      this.jumpBufferTimer = 0; this.player.sliding = false; this.player.slideTimer = 0;
      this.player.onGround = false; this.player.vy = JUMP_VEL;
      this.audio.playJump(); this.renderer.spawnParticles(this.player.x, this.player.y, "#00f5ff", 10, 180);
      this._judge("jump");
    }
    _tryConsumeSlide() {
      if (this.slideBufferTimer <= 0 || !this.player.onGround) return;
      this.slideBufferTimer = 0;
      if (!this.player.sliding) { this.audio.playSlide(); this._judge("slide"); }
      this.player.sliding = true; this.player.slideTimer = SLIDE_DURATION;
    }
    _judge(action) {
      let best = null, bestD = Infinity;
      for (const obs of this.level.obstacles) {
        if (obs.judged || obs.hit) continue;
        const isJump = ["low", "moving_low", "moving_surge", "platform"].includes(obs.type);
        const isSlide = ["high", "moving_high"].includes(obs.type);
        if ((action === "jump" && !isJump) || (action === "slide" && !isSlide)) continue;
        const d = Math.abs(obs.targetTime - this.songTime);
        if (d <= this.level.goodWindow && d < bestD) { bestD = d; best = obs; }
      }
      if (!best) return;
      best.judged = true;
      if (bestD <= this.level.perfectWindow) { best.perfectTiming = true; this.dom.beatTimingLabel.textContent = "PERFECT!"; this.dom.beatTimingLabel.style.color = "#ffd447"; }
      else { best.perfectTiming = false; this.dom.beatTimingLabel.textContent = "GOOD"; this.dom.beatTimingLabel.style.color = "#00f5ff"; }
    }
    _awardClear(obs) {
      if (obs.cleared || obs.hit) return;
      obs.cleared = true; let pts = 10; this.combo += 1; this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (obs.perfectTiming) { pts += 20; this.perfectCount += 1; this.audio.playPerfect(); this.renderer.spawnParticles(this.player.x, this.player.y - 46, "#ffd447", 20, 300); this.renderer.addPopup(this.player.x + 20, this.player.y - 98, `PERFECT! +${pts}`, "#ffd447"); }
      else this.renderer.addPopup(this.player.x + 15, this.player.y - 88, `+${pts}`, "#00f5ff");
      this.score += pts;
    }

    _loop(now) {
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      if (this.state === STATES.PLAYING) this._updatePlaying(dt);
      else { this.menuBgTime += dt; this.renderer.updateEffects(dt); this._renderIdle(); }
      requestAnimationFrame(ts => this._loop(ts));
    }
    _renderIdle() {
      const lvl = this._preview || this._previewLevel();
      const beatState = lvl.timeline.getStateAtTime(this.menuBgTime);
      this.renderer.render({ level: lvl, songTime: this.menuBgTime, beatState, player: { x: PLAYER_X, y: GROUND_Y, sliding: false, onGround: true, invulnTimer: 0 }, obstacles: [], isBossPhase: false, activeHint: null });
    }

    _updatePlaying(dt) {
      if (this.transitionTimer > 0) { this.transitionTimer -= dt; if (this.transitionTimer <= 0) this.dom.transitionBanner.classList.add("hidden"); }
      this.songTime = this.audio.currentTime;
      const beatState = this.level.timeline.getStateAtTime(this.songTime);
      this.audio.updateMusic(beatState.beat, 1, false);
      const beatInt = Math.floor(beatState.beat);
      if (beatInt > this.lastBeatInt) { this.lastBeatInt = beatInt; this.renderer.triggerBeatFlash(); this.dom.hudBeatPill.classList.add("pulse"); this.dom.beatHudIndicator.classList.add("on-beat"); setTimeout(() => { this.dom.hudBeatPill.classList.remove("pulse"); this.dom.beatHudIndicator.classList.remove("on-beat"); }, 110); }

      // Auto-play: clear obstacles with perfect timing, hands-free.
      if (this.autoPlay) {
        for (const obs of this.level.obstacles) {
          if (obs._auto || obs.hit || obs.cleared) continue;
          const rect = BeatLevels.computeObstacleRect(obs, this.songTime, beatState.dist);
          if (rect.centerX <= PLAYER_X + 4) {
            obs._auto = true;
            if (["low", "moving_low", "moving_surge", "platform"].includes(obs.type)) this.triggerJump();
            else this.triggerSlide();
          }
        }
      }

      if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;
      if (this.slideBufferTimer > 0) this.slideBufferTimer -= dt;
      if (this.player.invulnTimer > 0) this.player.invulnTimer -= dt;

      const prevY = this.player.y;
      if (!this.player.onGround) { this.player.vy += GRAVITY * dt; this.player.y += this.player.vy * dt; }
      let landed = false, groundLevel = GROUND_Y;
      const pL = this.player.x - 16, pR = this.player.x + 16;
      for (const obs of this.level.obstacles) {
        if (obs.type !== "platform") continue;
        const r = BeatLevels.computeObstacleRect(obs, this.songTime, beatState.dist);
        if (pR > r.x + 4 && pL < r.x + r.w - 4 && this.player.vy >= 0 && prevY <= r.y + 14 && this.player.y >= r.y) {
          this.player.y = r.y; this.player.vy = 0; this.player.onGround = true; landed = true;
          if (!obs.cleared) this._awardClear(obs);
          break;
        }
      }
      if (!landed) { if (this.player.y >= groundLevel) { this.player.y = groundLevel; this.player.vy = 0; this.player.onGround = true; } else this.player.onGround = false; }
      this._tryConsumeJump(); this._tryConsumeSlide();

      if (this.player.sliding) {
        if (!this.keys.down && !this.slideHoldTouch) this.player.slideTimer -= dt; else this.player.slideTimer = Math.max(this.player.slideTimer, 0.14);
        if (Math.random() < 0.45) this.renderer.spawnParticles(this.player.x - 16, this.player.y - 2, "#ff2e97", 1, 120);
        if (this.player.slideTimer <= 0 || !this.player.onGround) this.player.sliding = false;
      }
      this.player.afterimageTimer -= dt;
      if ((!this.player.onGround || this.player.sliding) && this.player.afterimageTimer <= 0) { this.renderer.addAfterimage(this.player); this.player.afterimageTimer = 0.045; }

      const pBox = this.player.sliding ? { x: this.player.x - 26, y: this.player.y - 36, w: 52, h: 36 } : { x: this.player.x - 18, y: this.player.y - 80, w: 36, h: 80 };
      for (const obs of this.level.obstacles) {
        if (obs.type === "platform") continue;
        const r = BeatLevels.computeObstacleRect(obs, this.songTime, beatState.dist);
        const oBox = { x: r.x + 4, y: r.y + 4, w: Math.max(8, r.w - 8), h: Math.max(8, r.h - 8) };
        if (!obs.hit && this._aabb(pBox, oBox)) {
          obs.hit = true; obs.cleared = true;
          if (this.player.invulnTimer <= 0 && !this.invincible) this._onPlayerHit();
        } else if (!obs.cleared && !obs.hit && r.x + r.w < this.player.x - 24) this._awardClear(obs);
      }

      const activeHint = this._getActiveHint(beatState.beat);
      this.renderer.updateEffects(dt);
      this.renderer.render({ level: this.level, songTime: this.songTime, beatState, player: this.player, obstacles: this.level.obstacles, isBossPhase: false, activeHint });
      this._updateHud(beatState);

      if (beatState.beat >= this.level.timeline.totalBeats || this._songEnded) this._handleLevelFinish();
    }

    _getActiveHint(beat) {
      for (const obs of this.level.obstacles) { if (obs.hint && beat >= obs.beat - 5.5 && beat <= obs.beat + 0.8) return obs.hint; }
      return null;
    }
    _aabb(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
    _onPlayerHit() {
      this.hp = Math.max(0, this.hp - 1); this.combo = 0; this.player.invulnTimer = 1.05;
      this.dom.beatTimingLabel.textContent = "MISS!"; this.dom.beatTimingLabel.style.color = "#ff3b5c";
      this.audio.playHit(); this.renderer.triggerShake(14, 0.28); this.renderer.spawnParticles(this.player.x, this.player.y - 36, "#ff3b5c", 22, 320);
      this.renderer.addPopup(this.player.x, this.player.y - 96, "HIT! -1 SHIELD", "#ff3b5c");
      if (this.hp <= 0) this._triggerGameOver("Your shield was depleted.");
    }
    _updateHud(beatState) {
      this.dom.hudScore.textContent = this.score;
      this.dom.hudCombo.textContent = "x" + this.combo;
      this.dom.hudBpm.textContent = `${beatState.bpm.toFixed(0)} BPM`;
      const prog = Math.min(1, Math.max(0, beatState.beat / this.level.timeline.totalBeats));
      this.dom.hudProgressFill.style.width = (prog * 100).toFixed(1) + "%";
      const rem = Math.max(0, this.level.timeline.totalDuration - this.songTime);
      const m = Math.floor(rem / 60), s = Math.floor(rem % 60);
      this.dom.hudTime.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      const hpPct = (this.hp / this.maxHp) * 100;
      this.dom.hudHealthFill.style.width = hpPct + "%";
      this.dom.hudHealthText.textContent = `${this.hp}/${this.maxHp}`;
    }
    _handleLevelFinish() {
      if (this.invincible) { this.audio.playVictory(); this._showComplete(); return; }
      const prevBest = Number(localStorage.getItem(STORAGE_KEY + "_best") || 0);
      if (this.score > prevBest) localStorage.setItem(STORAGE_KEY + "_best", this.score);
      this.audio.playVictory();
      this._showComplete();
    }
    _showComplete() {
      const total = this.level.obstacles.filter(o => o.type !== "platform").length;
      const ratio = total > 0 ? this.perfectCount / total : 0;
      const rank = ratio >= 0.65 ? "S" : ratio >= 0.4 ? "A" : ratio >= 0.2 ? "B" : "C";
      if (this.dom.completeTitle) { this.dom.completeTitle.textContent = "RUN COMPLETE!"; this.dom.completeDesc.textContent = `${SPACES[this.currentSpaceIdx].name} · ${this.perfectCount} perfects`; this.dom.completeScore.textContent = this.score; this.dom.completeCombo.textContent = "x" + this.maxCombo; this.dom.completePerfects.textContent = this.perfectCount; this.dom.completeRank.textContent = rank; }
      this._setState(STATES.COMPLETE);
    }
    _triggerGameOver(reason) {
      this.audio.playGameOver();
      const beatState = this.level.timeline.getStateAtTime(this.songTime);
      const pct = Math.min(100, Math.round((beatState.beat / this.level.timeline.totalBeats) * 100));
      if (this.dom.gameoverReason) { this.dom.gameoverReason.textContent = reason; this.dom.gameoverScore.textContent = this.score; this.dom.gameoverProgress.textContent = pct + "%"; this.dom.gameoverCombo.textContent = "x" + this.maxCombo; this.dom.gameoverPerfects.textContent = this.perfectCount; }
      this._setState(STATES.GAMEOVER);
    }
    _syncMute() {
      const m = this.audio.muted;
      if (this.dom.btnMute) this.dom.btnMute.textContent = m ? "🔇" : "🔊";
      if (this.dom.btnMenuMute) this.dom.btnMenuMute.textContent = m ? "🔊 SOUND: OFF" : "🔊 SOUND: ON";
    }

    async exportVideo() {
      if (!this.analysis || this.exporting) return;
      const $ = id => document.getElementById(id);
      this.exporting = true; this.autoPlay = true; this.invincible = true;
      $("exportBar").classList.remove("hidden"); $("exportFill").style.width = "0%";
      $("exportStatus").textContent = "Recording gameplay + your song (real-time)…";
      $("downloadLink").classList.add("hidden");
      const wasState = this.state;
      this.startRun();
      try {
        const exporter = new DM.Exporter(this.audio, this.canvas);
        const blob = await exporter.export({
          fps: 60,
          onProgress: p => { $("exportFill").style.width = (p * 100).toFixed(0) + "%"; $("exportStatus").textContent = "Recording… " + (p * 100).toFixed(0) + "%"; },
        });
        if (this._lastUrl) URL.revokeObjectURL(this._lastUrl);
        this._lastUrl = URL.createObjectURL(blob);
        const a = $("downloadLink");
        a.href = this._lastUrl;
        const safe = (SPACES[this.currentSpaceIdx].name || "dance-mode").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
        a.download = safe + ".webm";
        a.classList.remove("hidden");
        $("exportStatus").textContent = `Done! ${(blob.size / 1048576).toFixed(1)} MB · click Download`;
      } catch (e) {
        $("exportStatus").textContent = "Export failed: " + (e.message || e);
      } finally {
        this.exporting = false; this.autoPlay = false; this.invincible = false;
        this.audio.stop(); this._setState(STATES.SETUP); this._renderPreview();
      }
    }
  }

  window.addEventListener("DOMContentLoaded", () => { global.danceModeGame = new DanceModeGame(); });
})(window);
