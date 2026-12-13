/* Engine smoke test: analyzer + BeatLevels + BeatRenderer (fake 2D context). */
const fs = require('fs');
global.window = global; // the ported IIFEs attach to `window`
function load(p){ eval(fs.readFileSync(p,'utf8')); }
load('./js/core/fft.js');
load('./js/audio/analyzer.js');
load('./js/core/levels.js');
load('./js/core/renderer.js');
const DM = globalThis.DM;
const BL = globalThis.BeatLevels;
const BR = globalThis.BeatRenderer;

// ---- fake 2D context ----
const grad = { addColorStop(){} };
const ctx = new Proxy({}, {
  get(t,k){ if(k==='createLinearGradient'||k==='createRadialGradient') return ()=>grad;
    if(k==='measureText') return ()=>({width:10}); if(typeof t[k]==='function') return t[k];
    if(k in t) return t[k]; return ()=>{}; },
  set(t,k,v){ t[k]=v; return true; },
});
const canvas = { width:1280, height:720, getContext:()=>ctx };

let err=0;
// ---- analyzer ----
function click(bpm){ const sr=44100,n=sr*8,mono=new Float32Array(n); let r=12345; const rd=()=>{r=(r*1664525+1013904223)>>>0;return r/4294967296;};
  const beat=60/bpm; let pos=0; for(let tb=0;tb<8;tb+=beat){ const s=Math.floor(tb*sr); for(let i=0;i<sr*0.14&&s+i<n;i++) mono[s+i]+=Math.exp(-i/(0.006*sr))*Math.sin(2*Math.PI*55*i/sr)*0.9; }
  for(let i=0;i<n;i++) mono[i]+=(rd()*2-1)*0.01; return {sampleRate:sr,numberOfChannels:1,length:n,getChannelData:()=>mono}; }
const a = DM.Analyzer.analyzeMono(click(128).getChannelData(), 44100);
console.log(`analyzer: ${a.bpm} BPM (expect ~128), ${a.beats.length} beats`);
if (Math.abs(a.bpm-128)>4){ err++; console.log('  BPM off'); }

// ---- levels + obstacles ----
const timeline = BL.buildTimeline([{startBeat:0,bpm:128,speed:480}], 40);
const chart = [
  {beat:8,type:'low'},{beat:12,type:'high'},{beat:16,type:'platform',width:210,yOffset:-90},
  {beat:20,type:'moving_low',amp:30},{beat:24,type:'boss_high'},{beat:28,type:'moving_surge'},
];
const obstacles = BL.createObstacles(chart, timeline);
console.log(`levels: ${obstacles.length} obstacles, totalDuration=${timeline.totalDuration.toFixed(2)}s`);
const rect = BL.computeObstacleRect(obstacles[0], timeline.beatToTime(8), timeline.distAtBeat(8));
console.log('obstacle rect:', JSON.stringify(rect));

// ---- renderer (the exact beat-runner painter) ----
const renderer = new BR(canvas);
const level = { id:1, name:'Test', palette:{skyTop:'#070b24',skyBottom:'#141f4d',accent:'#00f5ff',secondary:'#32ff9a',grid:'rgba(0,245,255,0.22)'}, timeline, obstacles, tutorials:[] };
const player = { x:200, y:560, vy:0, onGround:true, sliding:false, invulnTimer:0 };
try {
  for (const t of [0, 0.5, 1.5, 3.0, 6.0]) {
    renderer.render({ level, songTime:t, beatState: timeline.getStateAtTime(t), player, obstacles, isBossPhase:false, activeHint:'JUMP!' });
  }
  // also boss-phase + sliding + jumping renders
  renderer.render({ level:{...level,id:4}, songTime:6, beatState:timeline.getStateAtTime(6), player:{...player,sliding:true}, obstacles, isBossPhase:true, activeHint:null });
  console.log('renderer: OK (all frames painted)');
} catch(e){ err++; console.log('renderer ERROR -> '+e.message); }

console.log(err? `\nFAILED (${err})`:'\nALL ENGINE PATHS OK'); process.exit(err?1:0);
