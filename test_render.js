/* Node harness: run the renderer + templates against a fake 2D context to catch
 * runtime errors without a browser. */
const fs = require('fs');
function load(p){ eval(fs.readFileSync(p,'utf8')); }
load('./js/core/fft.js');
load('./js/audio/analyzer.js');
load('./js/core/obstacles.js');
load('./js/core/templates.js');
load('./js/core/renderer.js');
const DM = globalThis.DM;

// Fake 2D context: every used method is a no-op; gradients return a stub.
const grad = { addColorStop(){} };
const ctx = new Proxy({}, {
  get(t, k) {
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
    if (k === 'measureText') return () => ({ width: 10 });
    if (typeof t[k] === 'function') return t[k];
    if (k in t) return t[k];
    return () => {}; // any method -> no-op
  },
  set(t, k, v) { t[k] = v; return true; },
});
const canvas = { width: 960, height: 540, getContext: () => ctx };

const renderer = new DM.Renderer(canvas);

// Build a fake analysis with all 6 cue types present.
const beats = [];
for (let i = 0; i < 40; i++) beats.push({ time: i * 0.45, strength: (i % 5 === 0) ? 1 : 0.4 });
const analysis = { bpm: 133, beats, duration: 18, sampleRate: 44100 };
renderer.setAnalysis(analysis);
renderer.setObstacles(DM.Obstacles.generate(analysis, { density: 1, seed: 3 }));
renderer.setSettings({ title: 'DANCE MODE', leadTime: 1.8, watermark: true, duration: 18, bpm: 133 });

let errors = 0;
for (const tpl of DM.Templates.list) {
  renderer.setTemplate(tpl);
  try {
    for (const t of [0, 0.4, 1.0, 1.8, 2.5, 5.0, 9.0]) renderer.render(t, t + 1.3);
    console.log(`template "${tpl.name}": OK`);
  } catch (e) { errors++; console.log(`template "${tpl.name}": ERROR -> ${e.message}`); }
}

// Explicitly exercise every avatar pose + obstacle type.
try {
  const pal = DM.Templates.list[0].pal;
  for (const pose of ['idle','LEFT','RIGHT','UP','DOWN','BOTH','SPIN'])
    DM.Renderer.drawAvatar(ctx, 480, 330, 86, pose, 0.8, pal, 1.2);
  for (const type of DM.Obstacles.TYPES)
    DM.Renderer.drawObstacle(ctx, 480, 330, 60, type, pal.accent, 1, pal);
  console.log('avatar poses + obstacle icons: OK');
} catch (e) { errors++; console.log('avatar/obstacle ERROR -> ' + e.message); }

console.log(errors ? `\nFAILED with ${errors} error(s)` : '\nALL RENDER PATHS OK');
process.exit(errors ? 1 : 0);
