# Dance Mode Studio — Neon Rhythm Runner

A browser app for making **interactive dance/rhythm-runner videos** in the style of
[@DanceChallengeMode](https://www.youtube.com/@DanceChallengeMode). Drop in any song,
and the app detects its beats, then runs a neon rhythm course synced to the music —
jump the spikes, slide the gates — which you can play yourself or auto-run and
export as a video.

This is a **beat-runner–style game built on
[beat-runner](https://github.com/sowmathi761/beat-runner)** (ported engine, attributed
in `NOTICE`), extended so the level is generated from **your own analyzed song**,
the "spaces" are selectable neon palettes, and gameplay can be **auto-played and
captured to WebM**.

## What it does

1. **Try the built-in demo track** (it loads automatically), or upload a song (mp3 / wav / m4a…). The app decodes it in-browser and runs
   FFT + spectral-flux onset detection + autocorrelation tempo estimation to find the
   BPM and every beat.
2. **Generates a beat-synced course** — obstacles approach the hit zone exactly on
   each detected beat (jump = low spikes, slide = overhead gates, plus moving and
   platform variants), with a configurable density and a beat-offset fine-tune.
3. **Pick a space** — 7 neon palettes (Neon Grid, Violet Drive, Hot Pink Rush,
   Crimson Boss, Forest Quest, Star Space, Retro Arcade), each an animated synthwave
   backdrop with parallax skyline, perspective floor grid, a converging beat ring,
   particle bursts, afterimage trails, and screen shake.
4. **Play it** with `SPACE`/`↑` (jump) and `↓` (slide), or flip on **Auto-play** for
   a perfect, hands-free run.
5. **Export WebM** — records the canvas + your song (no external dependencies) so you
   can upload the run to YouTube.

Everything runs client-side; no audio leaves your browser.

## Run it

```bash
python3 server.py 8080
# open http://localhost:8080
```

Any static server works. The app is also deployable to **GitHub Pages** (see
`.github/workflows/pages.yml`) — push to `main`, enable Pages with the
"GitHub Actions" source, and it publishes automatically.

## How to use

1. Upload a song → wait for the detected BPM.
2. Tune **Beat offset** if obstacles feel early/late, and pick **Obstacle density**.
3. Choose a **space**.
4. `▶ START RUN` to play, or tick **Auto-play** first and press **Export Video**.

## Project layout

```
index.html              UI shell (HUD, setup, overlays)
css/style.css           styling
js/core/fft.js          FFT
js/audio/analyzer.js    beat / tempo detection
js/core/levels.js       timeline + obstacle math (from beat-runner)
js/core/renderer.js     frame painter: skyline, floor, ring, obstacles, runner (from beat-runner)
js/core/audio.js        Web Audio: song playback + synth SFX (from beat-runner, extended)
js/core/exporter.js     WebM capture (canvas + audio)
js/core/game.js         controller: analysis -> level -> play/auto -> export
test_engine.js          Node sanity test for analysis + renderer
```

## Notes

- WebM export records in real time (a 3-minute song takes ~3 minutes to capture).
- Beat detection is strongest on music with a clear kick; use the offset/BPM/density
  controls to tidy the result.

Attribution for the ported engine is in `NOTICE`.
