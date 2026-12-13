/* exporter.js — records the live canvas + audio to a WebM blob (no external deps).
 * Attaches DM.Exporter. */
(function (root) {
  const DM = root.DM || (root.DM = {});

  function pickMime() {
    const cands = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm'];
    for (const c of cands) { try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(c)) return c; } catch (e) {} }
    return 'video/webm';
  }

  class Exporter {
    constructor(player, canvas) { this.player = player; this.canvas = canvas; }
    export({ fps = 60, onProgress } = {}) {
      const player = this.player, canvas = this.canvas;
      if (!canvas.captureStream || !window.MediaRecorder) {
        return Promise.reject(new Error('Recording not supported in this browser.'));
      }
      const cs = canvas.captureStream(fps);
      const audioTracks = player.audioDest ? player.audioDest.stream.getAudioTracks() : [];
      const stream = new MediaStream([...cs.getVideoTracks(), ...audioTracks]);
      const mime = pickMime();
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 });
      const chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };

      return new Promise((resolve, reject) => {
        rec.onstop = () => { resolve(new Blob(chunks, { type: mime })); };
        rec.onerror = e => reject(e);
        const prevEnded = player.onEnded;
        const iv = setInterval(() => {
          if (onProgress && player.duration) onProgress(player.currentTime / player.duration);
        }, 200);
        player.onEnded = () => {
          clearInterval(iv);
          setTimeout(() => { try { rec.stop(); } catch (e) {} }, 400);
          if (prevEnded) prevEnded();
        };
        player.seek(0);
        rec.start(100);
        player.play(0);
      });
    }
  }

  DM.Exporter = Exporter;
})(typeof window !== 'undefined' ? window : globalThis);
