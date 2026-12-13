/* audio.js — adapted from sowmathi761/beat-runner (MIT-ish, see README/NOTICE).
 * Adds: playback of the user's uploaded song, an export MediaStream, and a
 * "song mode" flag that mutes the procedural drums so we hear their track.
 * All gameplay SFX (jump/slide/perfect/hit/...) are kept and are captured too. */
(function (global) {
  "use strict";

  class BeatAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.songGain = null;
      this.audioDest = null;
      this.muted = false;
      this.lastStep = -1;
      this.noiseBuffer = null;

      this.buffer = null;
      this.duration = 0;
      this.playing = false;
      this._source = null;
      this._startCtxTime = 0;
      this._startOffset = 0;
      this._pauseOffset = 0;
      this.onEnded = null;
      this.useSong = false; // when true, skip procedural drums

      this.levelThemes = {
        1: { bass: [36, 36, 43, 39, 41, 41, 43, 46], lead: [60, 63, 67, 70, 72, 67, 63, 67], wave: "triangle" },
        2: { bass: [33, 33, 40, 36, 38, 38, 40, 43], lead: [57, 60, 64, 69, 67, 64, 60, 64], wave: "sawtooth" },
        3: { bass: [30, 30, 37, 33, 35, 35, 37, 40], lead: [54, 57, 61, 66, 64, 61, 59, 61], wave: "sawtooth" },
        4: { bass: [38, 38, 39, 45, 38, 44, 43, 41], lead: [62, 63, 66, 69, 70, 69, 66, 63], wave: "square" },
      };
    }

    ensureContext() {
      if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {}); return true; }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.9;
      this.masterGain.connect(this.ctx.destination);
      this.audioDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.audioDest);
      this.songGain = this.ctx.createGain();
      this.songGain.gain.value = 1.0;
      this.songGain.connect(this.masterGain);
      this.noiseBuffer = this._createNoiseBuffer();
      return true;
    }

    _createNoiseBuffer() {
      const length = this.ctx.sampleRate * 0.25;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      return buffer;
    }

    setMuted(muted) {
      this.muted = muted;
      if (this.masterGain && this.ctx) this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }
    toggleMute() { this.setMuted(!this.muted); return this.muted; }

    // ---- Song playback (the user's track) ----
    async loadSong(arrayBuffer) {
      if (!this.ensureContext()) throw new Error("Audio unavailable");
      const buf = await this.ctx.decodeAudioData(arrayBuffer.slice(0));
      this.buffer = buf;
      this.duration = buf.duration;
      return buf;
    }
    play(offset) {
      if (!this.buffer) return;
      this.ensureContext();
      offset = (offset == null) ? this._pauseOffset : Math.max(0, Math.min(offset, this.duration - 0.02));
      this._stopSource();
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffer;
      src.connect(this.songGain);
      const self = this;
      src.onended = () => {
        if (self._source === src && self.playing) {
          self.playing = false; self._pauseOffset = self.duration;
          if (self.onEnded) self.onEnded();
        }
      };
      src.start(0, offset);
      this._source = src;
      this._startCtxTime = this.ctx.currentTime;
      this._startOffset = offset;
      this.playing = true;
    }
    pause() { if (!this.playing) return; this._pauseOffset = this.currentTime; this._stopSource(); this.playing = false; }
    seek(t) { t = Math.max(0, Math.min(t, this.duration)); if (this.playing) this.play(t); else this._pauseOffset = t; }
    stop() { this._stopSource(); this.playing = false; this._pauseOffset = 0; }
    get currentTime() { return this.playing ? (this.ctx.currentTime - this._startCtxTime + this._startOffset) : this._pauseOffset; }
    _stopSource() {
      if (this._source) {
        try { this._source.onended = null; this._source.stop(); } catch (e) {}
        try { this._source.disconnect(); } catch (e) {}
        this._source = null;
      }
    }

    resetPattern() { this.lastStep = -1; }
    midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

    updateMusic(beatFloat, levelId, isBossPhase) {
      if (this.useSong) return; // we're playing the user's track, not the synth
      if (this.muted || !this.ensureContext()) return;
      const step = Math.floor(beatFloat * 4);
      if (step <= this.lastStep) return;
      this.lastStep = step;
      const sub = step % 16;
      const theme = this.levelThemes[levelId] || this.levelThemes[1];
      const now = this.ctx.currentTime;
      if (sub % 4 === 0 || (levelId >= 3 && sub === 14) || (isBossPhase && sub === 6)) this._playKick(now, isBossPhase ? 0.58 : 0.48);
      if (sub === 4 || sub === 12) this._playSnare(now, levelId >= 3 ? 0.24 : 0.18);
      if (levelId === 1) { if (sub % 4 === 2) this._playHat(now, 0.06); }
      else if (levelId === 2) { if (sub % 2 === 0) this._playHat(now, sub % 4 === 2 ? 0.09 : 0.04); }
      else this._playHat(now, sub % 2 === 0 ? 0.08 : 0.04);
      if (sub % 2 === 0) { const bi = Math.floor(sub / 2) % theme.bass.length; const bn = theme.bass[bi] + (isBossPhase && sub >= 8 ? 2 : 0); this._playBass(now, this.midiToFreq(bn), 0.16, levelId >= 3 ? 0.19 : 0.14); }
      if (levelId === 1 ? sub % 4 === 0 : sub % 2 === 0) { const li = (Math.floor(step / 2)) % theme.lead.length; const ln = theme.lead[li] + (isBossPhase ? 12 : 0); this._playLead(now, this.midiToFreq(ln), theme.wave, 0.13, 0.075); }
    }

    _playKick(t, g) {
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(145, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
      gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      o.connect(gn); gn.connect(this.masterGain); o.start(t); o.stop(t + 0.16);
    }
    _playSnare(t, g) {
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1100;
      const gn = this.ctx.createGain(); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      s.connect(f); f.connect(gn); gn.connect(this.masterGain); s.start(t); s.stop(t + 0.13);
    }
    _playHat(t, g) {
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 5500;
      const gn = this.ctx.createGain(); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      s.connect(f); f.connect(gn); gn.connect(this.masterGain); s.start(t); s.stop(t + 0.05);
    }
    _playBass(t, freq, dur, g) {
      const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), gn = this.ctx.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(freq, t);
      f.type = "lowpass"; f.frequency.setValueAtTime(620, t); f.frequency.exponentialRampToValueAtTime(220, t + dur);
      gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(f); f.connect(gn); gn.connect(this.masterGain); o.start(t); o.stop(t + dur + 0.01);
    }
    _playLead(t, freq, wave, dur, g) {
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = wave; o.frequency.setValueAtTime(freq, t);
      gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(gn); gn.connect(this.masterGain); o.start(t); o.stop(t + dur + 0.01);
    }
    playJump() { if (this.muted || !this.ensureContext()) return; const t = this.ctx.currentTime; const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(280, t); o.frequency.exponentialRampToValueAtTime(640, t + 0.11); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o.connect(g); g.connect(this.masterGain); o.start(t); o.stop(t + 0.13); }
    playSlide() { if (this.muted || !this.ensureContext()) return; const t = this.ctx.currentTime; const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.13); g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.connect(g); g.connect(this.masterGain); o.start(t); o.stop(t + 0.15); }
    playPerfect() { if (this.muted || !this.ensureContext()) return; const t = this.ctx.currentTime; [880, 1318.5].forEach((f, i) => { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(f, t + i * 0.045); g.gain.setValueAtTime(0.14, t + i * 0.045); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.16); o.connect(g); g.connect(this.masterGain); o.start(t + i * 0.045); o.stop(t + i * 0.045 + 0.17); }); }
    playHit() { if (this.muted || !this.ensureContext()) return; const t = this.ctx.currentTime; const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.24); g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g); g.connect(this.masterGain); o.start(t); o.stop(t + 0.26); }
    playTempoShift() { if (this.muted || !this.ensureContext()) return; const t = this.ctx.currentTime; [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._playLead(t + i * 0.05, f, "triangle", 0.12, 0.12)); }
    playVictory() { if (this.muted || !this.ensureContext()) return; const t = this.ctx.currentTime; [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this._playLead(t + i * 0.08, f, "triangle", 0.28, 0.15)); }
    playGameOver() { if (this.muted || !this.ensureContext()) return; const t = this.ctx.currentTime; [392, 349.23, 311.13, 261.63].forEach((f, i) => this._playLead(t + i * 0.12, f, "sawtooth", 0.25, 0.12)); }
  }

  global.BeatAudioEngine = BeatAudioEngine;
})(window);
