/* Node sanity test for the FFT + beat analyzer using a synthetic click track. */
const fs = require('fs');
function load(p){ eval(fs.readFileSync(p,'utf8')); }
load('./js/core/fft.js');
load('./js/audio/analyzer.js');
load('./js/core/obstacles.js');
const DM = globalThis.DM;

function makeClickTrack(sr, dur, bpm, seed){
  const N = Math.floor(sr*dur);
  const mono = new Float32Array(N);
  let s = seed>>>0; const rnd=()=>{s=(s*1664525+1013904223)>>>0; return s/4294967296;};
  const beat = 60/bpm;
  for(let tb=0; tb<dur; tb+=beat){
    const start = Math.floor(tb*sr);
    const klen = Math.floor(0.14*sr);
    for(let n=0;n<klen && start+n<N;n++){
      const env = Math.exp(-n/(0.006*sr));
      mono[start+n] += env*Math.sin(2*Math.PI*55*n/sr)*0.9; // kick
    }
    // offbeat hat
    const hb = tb+beat/2; const hs=Math.floor(hb*sr); const hlen=Math.floor(0.04*sr);
    for(let n=0;n<hlen && hs+n<N;n++){ mono[hs+n]+= (rnd()*2-1)*Math.exp(-n/(0.004*sr))*0.25; }
  }
  // background noise
  for(let i=0;i<N;i++) mono[i]+= (rnd()*2-1)*0.01;
  return { sampleRate: sr, numberOfChannels:1, length:N, getChannelData:()=>mono };
}

function test(bpm){
  const sr=44100; const audio=makeClickTrack(sr,40,bpm,42);
  const t0=Date.now();
  const res = DM.Analyzer.analyzeMono(audio.getChannelData(), sr);
  const ms=Date.now()-t0;
  let err=0, cnt=0; const beat=60/bpm;
  for(let k=0;k<res.beats.length;k++){
    const exp=k*beat; const d=Math.abs(res.beats[k].time-exp);
    if(d<0.2){err+=d;cnt++;}
  }
  console.log(`BPM=${bpm} -> detected ${res.bpm}, beats=${res.beats.length}, avgErr=${(err/Math.max(1,cnt)).toFixed(3)}s, analyze ${ms}ms`);
}

[90,110,125,140,160].forEach(test);

// obstacle generation smoke test
const fake = { bpm:125, beats:Array.from({length:32},(_,i)=>({time:i*0.48,strength:Math.random()})) };
const obs = DM.Obstacles.generate(fake,{density:1,seed:7});
console.log('obstacles:', obs.length, 'first:', obs[0].type, obs[1].type, obs[2].type);
