/* ui.js — controller that wires file loading, analysis, templates, the preview
 * loop, the timeline editor and WebM export. Attaches DM.UI. */
(function (root) {
  const DM = root.DM || (root.DM = {});

  const $ = id => document.getElementById(id);
  const fmt = s => { s = Math.max(0, s | 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  const state = {
    rawBuffer: null,
    duration: 0,
    analysis: { bpm: 120, beats: [], duration: 0 }, // master, editable
    settings: {
      density: 1, offset: 0, leadTime: 1.8, seed: 12345,
      enabledTypes: Object.fromEntries(DM.Obstacles.TYPES.map(t => [t, true])),
      title: 'DANCE MODE', watermark: true, enabledBeats: null,
    },
    obstacles: [],
    seeking: false, exporting: false,
  };

  let canvas, renderer, player, exporter;

  function setStatus(text, kind) {
    const el = $('statusPill');
    el.textContent = text;
    el.className = 'pill ' + (kind || 'idle');
  }

  /* ---------- analysis pipeline ---------- */
  function effectiveBeats() {
    return state.analysis.beats.map(b => ({ time: b.time + state.settings.offset, strength: b.strength }));
  }

  function recompute() {
    const eff = effectiveBeats();
    renderer.setAnalysis({ beats: eff, duration: state.duration, bpm: state.analysis.bpm });
    state.obstacles = DM.Obstacles.generate({ beats: eff, duration: state.duration, bpm: state.analysis.bpm }, state.settings);
    renderer.setObstacles(state.obstacles);
    renderer.setSettings({
      title: state.settings.title, leadTime: state.settings.leadTime,
      watermark: state.settings.watermark, duration: state.duration, bpm: state.analysis.bpm,
    });
    $('beatsCount').textContent = eff.length;
    buildTimeline(eff);
  }

  async function runAnalysis() {
    setStatus('Analyzing…', 'busy');
    $('analyzeBar').classList.remove('hidden');
    $('analyzeStatus').textContent = 'Detecting tempo & beats…';
    const res = await DM.Analyzer.analyze(player.buffer, p => {
      $('analyzeFill').style.width = (p * 100).toFixed(0) + '%';
    });
    state.analysis = {
      bpm: res.bpm,
      beats: res.beats.map(b => ({ time: b.time, strength: b.strength })),
      duration: res.duration,
    };
    state.settings.offset = 0;
    state.settings.enabledBeats = null;
    $('bpmValue').value = res.bpm;
    $('offsetSlider').value = 0; $('offsetVal').textContent = '0.00s';
    $('durationVal').textContent = fmt(state.duration);
    $('analyzeStatus').textContent = `Detected ${res.bpm} BPM · ${res.beats.length} beats`;
    recompute();
    enableTransport(true);
    $('stageEmpty').classList.add('hidden');
    $('analyzeBar').classList.add('hidden');
    setStatus('Ready', 'ok');
  }

  function enableTransport(on) {
    $('playBtn').disabled = !on;
    $('exportBtn').disabled = !on;
    $('seek').disabled = !on;
  }

  /* ---------- timeline editor ---------- */
  function buildTimeline(eff) {
    const tl = $('timeline');
    tl.innerHTML = '';
    const dur = state.duration || 1;
    const en = state.settings.enabledBeats;
    eff.forEach((b, i) => {
      const tick = document.createElement('div');
      tick.className = 'tick' + (b.strength > 0.6 ? ' strong' : '') + (en && !en.has(i) ? ' off' : '');
      tick.style.left = (b.time / dur * 100) + '%';
      tl.appendChild(tick);
    });
  }

  function toggleBeatAt(clientX) {
    const tl = $('timeline');
    const rect = tl.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const tClicked = frac * state.duration;
    const eff = effectiveBeats();
    let nearest = -1, nd = 1e9;
    eff.forEach((b, i) => { const d = Math.abs(b.time - tClicked); if (d < nd) { nd = d; nearest = i; } });
    const thr = Math.min(0.3, state.duration * 0.012);
    if (nearest >= 0 && nd < thr) {
      // toggle enabled state
      const en = state.settings.enabledBeats || new Set(eff.map((_, i) => i));
      if (en.has(nearest)) en.delete(nearest); else en.add(nearest);
      state.settings.enabledBeats = en;
    } else {
      // add a new beat (master, removing offset)
      const masterTime = tClicked - state.settings.offset;
      state.analysis.beats.push({ time: masterTime, strength: 0.5 });
      state.analysis.beats.sort((a, b) => a.time - b.time);
      state.settings.enabledBeats = null;
    }
    recompute();
  }

  /* ---------- templates ---------- */
  function buildTemplateCards() {
    const grid = $('templateGrid');
    grid.innerHTML = '';
    DM.Templates.list.forEach((tpl, idx) => {
      const card = document.createElement('div');
      card.className = 'tmpl' + (idx === 0 ? ' active' : '');
      card.dataset.id = tpl.id;
      const c = document.createElement('canvas'); c.width = 200; c.height = 125;
      const cx = c.getContext('2d');
      tpl.bg(cx, 0, 1.6, c.width, c.height, 0.35, tpl.pal);
      card.appendChild(c);
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = tpl.name;
      card.appendChild(nm);
      card.addEventListener('click', () => {
        renderer.setTemplate(tpl);
        document.querySelectorAll('.tmpl').forEach(e => e.classList.remove('active'));
        card.classList.add('active');
      });
      grid.appendChild(card);
    });
  }

  /* ---------- type chips ---------- */
  function buildTypeChips() {
    const wrap = $('typeList');
    wrap.innerHTML = '';
    DM.Obstacles.TYPES.forEach(type => {
      const meta = DM.Obstacles.TYPE_META[type];
      const chip = document.createElement('label');
      chip.className = 'type-chip';
      chip.innerHTML = `<span class="ico">${meta.icon}</span><span>${meta.label}</span>`;
      chip.addEventListener('click', () => {
        const on = !state.settings.enabledTypes[type];
        state.settings.enabledTypes[type] = on;
        chip.classList.toggle('off', !on);
        recompute();
      });
      wrap.appendChild(chip);
    });
  }

  /* ---------- export ---------- */
  let lastUrl = null;
  async function doExport() {
    if (!player.buffer || state.exporting) return;
    state.exporting = true;
    enableTransport(false);
    $('exportBar').classList.remove('hidden');
    $('exportFill').style.width = '0%';
    $('exportStatus').textContent = 'Recording video + audio (real-time)…';
    $('downloadLink').classList.add('hidden');
    try {
      const blob = await exporter.export({
        fps: 60,
        onProgress: p => {
          $('exportFill').style.width = (p * 100).toFixed(0) + '%';
          $('exportStatus').textContent = 'Recording… ' + (p * 100).toFixed(0) + '%';
        },
      });
      if (lastUrl) URL.revokeObjectURL(lastUrl);
      lastUrl = URL.createObjectURL(blob);
      const a = $('downloadLink');
      a.href = lastUrl;
      const safe = (state.settings.title || 'dance-mode').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      a.download = safe + '.webm';
      a.classList.remove('hidden');
      $('exportStatus').textContent = `Done! ${(blob.size / 1048576).toFixed(1)} MB · click Download`;
    } catch (e) {
      $('exportStatus').textContent = 'Export failed: ' + (e.message || e);
    } finally {
      state.exporting = false;
      enableTransport(true);
    }
  }

  /* ---------- main loop ---------- */
  function loop() {
    const at = performance.now() / 1000;
    const t = player.buffer ? player.currentTime : 0;
    renderer.render(t, at);
    if (player.buffer) {
      $('timeLabel').textContent = fmt(t) + ' / ' + fmt(state.duration);
      if (!state.seeking) $('seek').value = state.duration ? (t / state.duration * 1000) : 0;
    }
    requestAnimationFrame(loop);
  }

  /* ---------- init ---------- */
  function init() {
    canvas = $('stage');
    renderer = new DM.Renderer(canvas);
    renderer.setTemplate(DM.Templates.list[0]);
    player = new DM.Player();
    exporter = new DM.Exporter(player, canvas);
    player.onEnded = () => { $('playBtn').textContent = '▶'; };

    buildTemplateCards();
    buildTypeChips();

    // file input
    const fileInput = $('songFile');
    fileInput.addEventListener('change', e => {
      if (e.target.files[0]) handleFile(e.target.files[0]);
    });
    const dz = $('dropZone');
    ['dragover', 'dragenter'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
    dz.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });

    async function handleFile(file) {
      $('fileName').textContent = file.name;
      setStatus('Loading…', 'busy');
      const buf = await file.arrayBuffer();
      await player.load(buf);
      state.duration = player.duration;
      await runAnalysis();
    }

    // analysis controls
    $('bpmValue').addEventListener('input', e => {
      const nb = parseFloat(e.target.value); if (!isFinite(nb) || nb <= 0) return;
      const old = state.analysis.bpm;
      const anchor = state.analysis.beats.length ? state.analysis.beats[0].time : 0;
      const ratio = (60 / nb) / (60 / old);
      state.analysis.beats = state.analysis.beats.map(b => ({ time: anchor + (b.time - anchor) * ratio, strength: b.strength }));
      state.analysis.bpm = nb;
      state.settings.enabledBeats = null;
      recompute();
    });
    $('offsetSlider').addEventListener('input', e => {
      state.settings.offset = parseFloat(e.target.value);
      $('offsetVal').textContent = state.settings.offset.toFixed(2) + 's';
      recompute();
    });
    $('reanalyzeBtn').addEventListener('click', async () => {
      if (!player.buffer) return;
      await runAnalysis();
    });
    $('densitySelect').addEventListener('change', e => { state.settings.density = parseInt(e.target.value, 10); recompute(); });
    $('leadSlider').addEventListener('input', e => {
      state.settings.leadTime = parseFloat(e.target.value);
      $('leadVal').textContent = state.settings.leadTime.toFixed(1) + 's';
      renderer.setSettings({ leadTime: state.settings.leadTime });
    });
    $('seedInput').addEventListener('input', e => { state.settings.seed = parseInt(e.target.value, 10) || 0; recompute(); });
    $('rerollBtn').addEventListener('click', () => {
      state.settings.seed = Math.floor(Math.random() * 1e6);
      $('seedInput').value = state.settings.seed;
      recompute();
    });

    // style
    $('titleInput').addEventListener('input', e => { state.settings.title = e.target.value; renderer.setSettings({ title: e.target.value }); });
    $('watermarkToggle').addEventListener('change', e => { state.settings.watermark = e.target.checked; renderer.setSettings({ watermark: e.target.checked }); });

    // transport
    $('playBtn').addEventListener('click', () => {
      if (!player.buffer) return;
      if (player.playing) { player.pause(); $('playBtn').textContent = '▶'; }
      else { player.play(); $('playBtn').textContent = '❚❚'; }
    });
    const seek = $('seek');
    seek.addEventListener('input', () => { state.seeking = true; const t = (seek.value / 1000) * state.duration; $('timeLabel').textContent = fmt(t) + ' / ' + fmt(state.duration); });
    seek.addEventListener('change', () => { player.seek((seek.value / 1000) * state.duration); state.seeking = false; });

    // timeline
    $('timeline').addEventListener('click', e => toggleBeatAt(e.clientX));
    $('tlAll').addEventListener('click', () => { state.settings.enabledBeats = null; recompute(); });
    $('tlNone').addEventListener('click', () => { state.settings.enabledBeats = new Set(); recompute(); });

    // export
    $('exportBtn').addEventListener('click', doExport);

    // keyboard
    window.addEventListener('keydown', e => {
      if (e.code === 'Space' && player.buffer && e.target.tagName !== 'INPUT') {
        e.preventDefault(); $('playBtn').click();
      }
    });

    requestAnimationFrame(loop);
    setStatus('Ready', 'idle');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  DM.UI = { state };
})(typeof window !== 'undefined' ? window : globalThis);
