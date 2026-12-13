# Dance Mode Studio

A browser app for making **interactive dance-challenge videos** in the style of
[@DanceChallengeMode](https://www.youtube.com/@DanceChallengeMode) — a "player"
follows on-screen cues (مانع / obstacles) and reacts (steps, jumps, dodges) in
time with the music.

The app:

1. **Analyzes any song** you upload — detects tempo (BPM) and every beat using an
   in-browser FFT + spectral-flux onset detector + autocorrelation tempo estimate.
2. **Places obstacles on the beats** automatically, with fine controls for density,
   lead time, cue types, and a random seed. You can also click the timeline to add
   or remove individual beats.
3. **Renders in different "spaces"** (templates): Neon Grid, Cyber Tunnel, Star
   Space, Forest Quest, and Retro Arcade — each an animated background with its own
   palette and obstacle styling, plus a placeholder dancer avatar that reacts to the
   cues.
4. **Exports a WebM video** (canvas + audio, no external dependencies) you can
   upload to YouTube.

Everything runs client-side — no uploads leave your browser.

## Run it

```bash
python3 server.py 8080
# then open http://localhost:8080
```

(Any static server works; `server.py` is dependency-free and serves the right MIME
types for the JS modules.)

## How to use

1. Upload a song (mp3 / wav / m4a…).
2. Check the detected BPM and nudge the beat **offset** if the obstacles feel early/late.
3. Choose cue **density**, **lead time**, which **types** to use, and hit 🎲 to re-roll.
4. Pick a **space** and set the **title** overlay.
5. Press ▶ to preview, then **Export WebM**.

## Project layout

```
index.html              UI shell
css/style.css           styling
js/core/fft.js          FFT
js/audio/analyzer.js    beat / tempo detection
js/core/obstacles.js    beat → obstacle mapping
js/core/templates.js    the "spaces" (backgrounds + palettes)
js/core/renderer.js     frame painter (bg, obstacles, avatar, HUD)
js/core/player.js       Web Audio playback + clock
js/core/exporter.js     WebM capture (canvas + audio)
js/ui/ui.js             controller / wiring
test_analyzer.js        Node sanity test for the beat detector
```

## Notes

- WebM export records in real time (a 3-minute song takes ~3 minutes to capture).
- Beat detection works best on music with a clear kick; use the offset / BPM / density
  controls to tidy the result.
