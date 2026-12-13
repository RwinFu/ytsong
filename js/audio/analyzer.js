/* analyzer.js — song analysis: decode -> onset envelope -> tempo (autocorrelation)
 * -> beat tracking + per-beat strength. Pure logic, no DOM.
 * Attaches DM.Analyzer. */
(function (root) {
  const DM = root.DM || (root.DM = {});
  const fft = DM.FFT ? DM.FFT.fft : (typeof require !== 'undefined' ? require('./core/fft.js') && root.DM.FFT.fft : null);

  const HOP = 512;
  const WIN = 1024;

  function hann(n) {
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    return w;
  }

  function movingAverage(a, radius) {
    const n = a.length;
    const out = new Float32Array(n);
    const win = 2 * radius;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += a[i];
      if (i >= win) sum -= a[i - win];
      out[i] = sum / Math.min(i + 1, win);
    }
    return out;
  }

  // Extract a mono Float32Array + sample rate from an AudioBuffer or a plain object.
  function extractMono(audio) {
    let sampleRate, numCh, length, getCh;
    if (audio.sampleRate !== undefined && audio.getChannelData) {
      sampleRate = audio.sampleRate; numCh = audio.numberOfChannels; length = audio.length;
      getCh = (c) => audio.getChannelData(c);
    } else {
      sampleRate = audio.sampleRate; numCh = audio.numberOfChannels || 1; length = audio.length;
      getCh = audio.getChannelData;
    }
    const mono = new Float32Array(length);
    for (let c = 0; c < numCh; c++) {
      const d = getCh(c);
      for (let i = 0; i < length; i++) mono[i] += d[i];
    }
    if (numCh > 1) for (let i = 0; i < length; i++) mono[i] /= numCh;
    return { mono, sampleRate };
  }

  // Core analysis on a mono signal.
  function analyzeMono(mono, sampleRate, onProgress) {
    const N = mono.length;
    const numFrames = Math.max(1, Math.floor((N - WIN) / HOP) + 1);
    const win = hann(WIN);
    const magPrev = new Float32Array(WIN / 2);
    const flux = new Float32Array(numFrames);
    const energy = new Float32Array(numFrames);
    const re = new Float32Array(WIN), im = new Float32Array(WIN);

    for (let f = 0; f < numFrames; f++) {
      const start = f * HOP;
      for (let i = 0; i < WIN; i++) { re[i] = mono[start + i] * win[i]; im[i] = 0; }
      fft(re, im);
      let e = 0, fl = 0;
      for (let k = 0; k < WIN / 2; k++) {
        const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
        const d = mag - magPrev[k];
        if (d > 0) fl += d;
        magPrev[k] = mag;
        e += mag;
      }
      flux[f] = fl;
      energy[f] = e;
      if (onProgress && (f & 1023) === 0) onProgress(f / numFrames * 0.7);
    }

    // Smooth onset envelope and remove mean (half-wave).
    let sm = movingAverage(flux, 4);
    let mean = 0; for (let i = 0; i < sm.length; i++) mean += sm[i]; mean /= sm.length;
    for (let i = 0; i < sm.length; i++) sm[i] = Math.max(0, sm[i] - mean);

    if (onProgress) onProgress(0.75);

    // Tempo via autocorrelation over BPM [70,185].
    const minBPM = 70, maxBPM = 185;
    const minLag = Math.max(2, Math.floor((60 / maxBPM) * sampleRate / HOP));
    const maxLag = Math.min(numFrames - 1, Math.ceil((60 / minBPM) * sampleRate / HOP));
    let bestLag = minLag, bestCorr = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      for (let i = 0; i + lag < numFrames; i++) corr += sm[i] * sm[i + lag];
      if (corr > bestCorr) { bestCorr = corr; bestLag = lag; }
    }
    let periodSec = bestLag * HOP / sampleRate;
    let bpm = 60 / periodSec;
    // Fold into a friendly dance range.
    while (bpm < 85) bpm *= 2;
    while (bpm > 175) bpm /= 2;
    const periodFrames = Math.max(1, Math.round((60 / bpm) * sampleRate / HOP));

    // Find best phase by summing onset energy across the beat grid.
    let bestPhase = 0, bestSum = -1;
    for (let s = 0; s < periodFrames; s++) {
      let sum = 0;
      for (let k = 0; s + k * periodFrames < numFrames; k++) sum += sm[s + k * periodFrames];
      if (sum > bestSum) { bestSum = sum; bestPhase = s; }
    }

    const sr = sampleRate;
    const duration = N / sr;
    const beatPeriod = 60 / bpm;
    const beats = [];
    for (let t = bestPhase * HOP / sr; t < duration - 0.05; t += beatPeriod) beats.push(t);

    // Refine each beat to nearest local flux maximum within +-70ms.
    for (let i = 0; i < beats.length; i++) {
      const center = Math.round(beats[i] * sr / HOP);
      const winF = Math.round(0.07 * sr / HOP);
      let bestI = center, bestV = -1;
      for (let j = Math.max(0, center - winF); j <= Math.min(numFrames - 1, center + winF); j++) {
        if (sm[j] > bestV) { bestV = sm[j]; bestI = j; }
      }
      beats[i] = bestI * HOP / sr;
    }

    // Per-beat strength (normalized).
    let maxE = 1e-6;
    for (let i = 0; i < beats.length; i++) {
      const center = Math.round(beats[i] * sr / HOP);
      const w = Math.round(0.05 * sr / HOP);
      let s = 0;
      for (let j = Math.max(0, center - w); j <= Math.min(numFrames - 1, center + w); j++) s += sm[j];
      beats[i] = { time: beats[i], strength: s };
      if (s > maxE) maxE = s;
    }
    for (let i = 0; i < beats.length; i++) beats[i].strength /= maxE;

    if (onProgress) onProgress(1);

    return { bpm: Math.round(bpm * 10) / 10, beats, duration, sampleRate, frameRate: sr / HOP, numFrames };
  }

  function analyze(audio, onProgress) {
    const { mono, sampleRate } = extractMono(audio);
    return analyzeMono(mono, sampleRate, onProgress);
  }

  DM.Analyzer = { analyze, analyzeMono, HOP, WIN };
})(typeof window !== 'undefined' ? window : globalThis);
