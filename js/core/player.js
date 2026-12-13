/* player.js — Web Audio playback + a song clock the renderer reads from.
 * Also exposes an audio MediaStream for the exporter. Attaches DM.Player. */
(function (root) {
  const DM = root.DM || (root.DM = {});

  class Player {
    constructor() {
      this.ctx = null; this.buffer = null; this.source = null;
      this.gain = null; this.audioDest = null;
      this.playing = false;
      this._startCtxTime = 0; this._startOffset = 0; this._pauseOffset = 0;
      this.duration = 0; this.onEnded = null;
    }
    _ensure() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.gain = this.ctx.createGain(); this.gain.gain.value = 1;
      this.audioDest = this.ctx.createMediaStreamDestination();
      this.gain.connect(this.ctx.destination);
      this.gain.connect(this.audioDest);
    }
    async load(arrayBuffer) {
      this._ensure();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      const buf = await this.ctx.decodeAudioData(arrayBuffer.slice(0));
      this.buffer = buf; this.duration = buf.duration;
      this._pauseOffset = 0; this.playing = false;
      return buf;
    }
    get currentTime() {
      return this.playing ? (this.ctx.currentTime - this._startCtxTime + this._startOffset) : this._pauseOffset;
    }
    play(offset) {
      this._ensure();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      offset = (offset == null) ? this._pauseOffset : offset;
      offset = Math.max(0, Math.min(offset, this.duration - 0.02));
      this._stopSource();
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffer;
      const self = this;
      src.onended = () => {
        if (self.source === src && self.playing) {
          self.playing = false; self._pauseOffset = self.duration;
          if (self.onEnded) self.onEnded();
        }
      };
      src.connect(this.gain);
      src.start(0, offset);
      this.source = src;
      this._startCtxTime = this.ctx.currentTime;
      this._startOffset = offset;
      this.playing = true;
    }
    pause() {
      if (!this.playing) return;
      this._pauseOffset = this.currentTime;
      this._stopSource();
      this.playing = false;
    }
    seek(t) {
      t = Math.max(0, Math.min(t, this.duration));
      if (this.playing) this.play(t);
      else this._pauseOffset = t;
    }
    stop() { this._stopSource(); this.playing = false; this._pauseOffset = 0; }
    _stopSource() {
      if (this.source) {
        try { this.source.onended = null; this.source.stop(); } catch (e) {}
        try { this.source.disconnect(); } catch (e) {}
        this.source = null;
      }
    }
  }

  DM.Player = Player;
})(typeof window !== 'undefined' ? window : globalThis);
