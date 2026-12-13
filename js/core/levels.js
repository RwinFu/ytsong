(function (global) {
  "use strict";

  const PLAYER_X = 200;
  const HIT_X = 330;
  const GROUND_Y = 560;

  /**
   * Builds helper conversion tables for piecewise-constant BPM/speed segments
   * so obstacles always land at HIT_X on the exact beat even across tempo shifts.
   */
  function buildTimeline(segments, totalBeats) {
    const compiled = [];
    let cumTime = 0;
    let cumDist = 0;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const nextStart = i + 1 < segments.length ? segments[i + 1].startBeat : totalBeats + 16;
      const beatSpan = Math.max(0, nextStart - seg.startBeat);
      const secPerBeat = 60 / seg.bpm;
      const dur = beatSpan * secPerBeat;

      compiled.push({
        startBeat: seg.startBeat,
        endBeat: nextStart,
        bpm: seg.bpm,
        speed: seg.speed,
        label: seg.label || null,
        isBoss: Boolean(seg.isBoss),
        startTime: cumTime,
        endTime: cumTime + dur,
        startDist: cumDist,
        endDist: cumDist + dur * seg.speed,
        secPerBeat,
      });

      cumTime += dur;
      cumDist += dur * seg.speed;
    }

    function beatToTime(beat) {
      for (let i = 0; i < compiled.length; i++) {
        const s = compiled[i];
        if (beat <= s.endBeat || i === compiled.length - 1) {
          return s.startTime + (beat - s.startBeat) * s.secPerBeat;
        }
      }
      return 0;
    }

    function getStateAtTime(t) {
      for (let i = 0; i < compiled.length; i++) {
        const s = compiled[i];
        if (t <= s.endTime || i === compiled.length - 1) {
          const dt = Math.max(0, t - s.startTime);
          return {
            beat: s.startBeat + dt / s.secPerBeat,
            dist: s.startDist + dt * s.speed,
            bpm: s.bpm,
            speed: s.speed,
            label: s.label,
            isBoss: s.isBoss,
            segmentIndex: i,
          };
        }
      }
      return { beat: 0, dist: 0, bpm: 120, speed: 450, label: null, isBoss: false, segmentIndex: 0 };
    }

    function distAtBeat(beat) {
      const t = beatToTime(beat);
      return getStateAtTime(t).dist;
    }

    const totalDuration = beatToTime(totalBeats);
    return {
      segments: compiled,
      totalBeats,
      totalDuration,
      beatToTime,
      getStateAtTime,
      distAtBeat,
    };
  }

  function createObstacles(rawList, timeline) {
    return rawList.map((item, idx) => {
      const targetTime = timeline.beatToTime(item.beat);
      const targetDist = timeline.distAtBeat(item.beat);
      return {
        id: idx,
        beat: item.beat,
        targetTime,
        targetDist,
        type: item.type, // 'low' | 'high' | 'moving_low' | 'moving_high' | 'moving_surge' | 'platform' | 'boss_low' | 'boss_high'
        width: item.width || (item.type === "platform" ? 210 : item.type === "high" || item.type === "moving_high" || item.type === "boss_high" ? 64 : 42),
        height: item.height || (item.type === "platform" ? 18 : item.type === "low" || item.type === "moving_low" || item.type === "boss_low" ? 54 : 96),
        yOffset: item.yOffset || 0,
        amp: item.amp || 0,
        freq: item.freq || 2,
        hint: item.hint || null,
        cleared: false,
        hit: false,
        judged: false,
      };
    });
  }

  // ================= LEVEL 1: RHYTHM TRAINING =================
  function buildLevel1() {
    const totalBeats = 76;
    const timeline = buildTimeline(
      [{ startBeat: 0, bpm: 100, speed: 380 }],
      totalBeats
    );

    const chart = [
      // Gentle intro with clear visual instructions
      { beat: 8, type: "low", hint: "PRESS SPACE / ↑ ON THE BEAT TO JUMP" },
      { beat: 14, type: "low", hint: "WATCH THE BEAT RING AT YOUR RUNNER!" },
      { beat: 20, type: "high", hint: "PRESS ↓ ON THE BEAT TO SLIDE UNDER" },
      { beat: 26, type: "high", hint: "SLIDE LOW UNDER PLASMA GATES" },
      { beat: 32, type: "low", hint: "NICE! NOW ALTERNATE JUMP & SLIDE" },
      { beat: 37, type: "high" },
      { beat: 42, type: "low" },
      { beat: 47, type: "high" },
      { beat: 52, type: "low", hint: "PERFECT TIMING = +20 BONUS POINTS!" },
      { beat: 56, type: "low" },
      { beat: 60, type: "high" },
      { beat: 64, type: "low" },
      { beat: 68, type: "high" },
      { beat: 72, type: "low", hint: "FINISH LINE AHEAD!" },
    ];

    const tutorials = [
      { startBeat: 0.5, endBeat: 6.5, text: "WELCOME TO TRAINING! LISTEN TO THE 100 BPM PULSE." },
    ];

    return {
      id: 1,
      name: "Rhythm Training",
      subtitle: "Learn Beat Timing, Jumps & Slides",
      difficulty: "EASY",
      description: "Slow-moving neon obstacles with on-screen timing prompts and forgiving health. Master the beat ring!",
      maxHp: 4,
      strictTimer: false,
      targetScore: 0,
      perfectWindow: 0.145,
      goodWindow: 0.24,
      palette: {
        skyTop: "#070b24",
        skyBottom: "#141f4d",
        accent: "#00f5ff",
        secondary: "#32ff9a",
        grid: "rgba(0, 245, 255, 0.22)",
      },
      timeline,
      tutorials,
      obstacles: createObstacles(chart, timeline),
    };
  }

  // ================= LEVEL 2: BEAT CHALLENGE =================
  function buildLevel2() {
    const totalBeats = 108;
    const timeline = buildTimeline(
      [{ startBeat: 0, bpm: 120, speed: 475 }],
      totalBeats
    );

    const chart = [
      { beat: 6, type: "low", hint: "SPEED UP! 120 BPM SECTOR" },
      { beat: 10, type: "high" },
      { beat: 14, type: "low" },
      { beat: 18, type: "high" },
      // Introduce moving blockers
      { beat: 23, type: "moving_low", amp: 34, hint: "WATCH OUT: MOVING BLOCKER DRONES!" },
      { beat: 27, type: "high" },
      { beat: 31, type: "moving_high", amp: 30 },
      { beat: 35, type: "low" },
      // Alternating rapid jump/slide patterns
      { beat: 40, type: "low" },
      { beat: 42.5, type: "high" },
      { beat: 45, type: "low" },
      { beat: 47.5, type: "high" },
      // Moving surge blocker
      { beat: 53, type: "moving_surge", hint: "SURGE BLOCKER! TIME THE BEAT!" },
      { beat: 57, type: "high" },
      { beat: 61, type: "moving_low", amp: 38 },
      { beat: 64, type: "high" },
      { beat: 68, type: "low" },
      { beat: 71, type: "moving_high", amp: 34 },
      { beat: 75, type: "low" },
      { beat: 77.5, type: "high" },
      { beat: 80, type: "moving_low", amp: 40 },
      { beat: 83, type: "high" },
      { beat: 86, type: "low" },
      { beat: 89, type: "moving_surge" },
      { beat: 93, type: "high" },
      { beat: 96, type: "low" },
      { beat: 99, type: "high" },
      { beat: 102, type: "low" },
    ];

    return {
      id: 2,
      name: "Beat Challenge",
      subtitle: "Faster Tempo & Moving Blockers",
      difficulty: "MEDIUM",
      description: "Increased speed at 120 BPM with oscillating drone blockers and alternating jump-slide sequences.",
      maxHp: 3,
      strictTimer: true,
      targetScore: 0,
      perfectWindow: 0.125,
      goodWindow: 0.21,
      palette: {
        skyTop: "#0d0826",
        skyBottom: "#2a1259",
        accent: "#b84dff",
        secondary: "#00f5ff",
        grid: "rgba(184, 77, 255, 0.24)",
      },
      timeline,
      tutorials: [],
      obstacles: createObstacles(chart, timeline),
    };
  }

  // ================= LEVEL 3: RHYTHM RUSH =================
  function buildLevel3() {
    const totalBeats = 140;
    const timeline = buildTimeline(
      [{ startBeat: 0, bpm: 136, speed: 550 }],
      totalBeats
    );

    const chart = [
      { beat: 6, type: "low", hint: "RHYTHM RUSH! HIT 450+ PTS TO CLEAR!" },
      { beat: 8.5, type: "low" }, // consecutive jumps
      { beat: 11, type: "high" },
      { beat: 13.5, type: "high" }, // consecutive slides

      // Moving platform sequence 1
      { beat: 18, type: "platform", width: 220, yOffset: -90, amp: 14, hint: "HOVER PLATFORM: RIDE & JUMP!" },
      { beat: 23, type: "high" },
      { beat: 26, type: "low" },
      { beat: 28.5, type: "high" },
      { beat: 31, type: "low" },

      // Unpredictable combo bursts
      { beat: 35, type: "moving_low", amp: 42 },
      { beat: 37.5, type: "high" },
      { beat: 40, type: "moving_surge" },
      { beat: 43, type: "low" },
      { beat: 45.5, type: "low" },
      { beat: 48, type: "high" },

      // Moving platform + aerial hazard
      { beat: 53, type: "platform", width: 230, yOffset: -96, amp: 18 },
      { beat: 59, type: "moving_high", amp: 34 },
      { beat: 62, type: "low" },
      { beat: 64.5, type: "high" },
      { beat: 67, type: "low" },
      { beat: 69.5, type: "high" },
      { beat: 72, type: "moving_low", amp: 42 },

      // Rapid combo rush
      { beat: 77, type: "low" },
      { beat: 79.5, type: "low" },
      { beat: 82, type: "high" },
      { beat: 84.5, type: "low" },
      { beat: 87, type: "moving_surge" },
      { beat: 91, type: "platform", width: 220, yOffset: -90, amp: 16 },
      { beat: 97, type: "high" },
      { beat: 99.5, type: "high" },
      { beat: 102, type: "low" },
      { beat: 105, type: "moving_high", amp: 36 },
      { beat: 108, type: "low" },
      { beat: 110.5, type: "high" },
      { beat: 113, type: "low" },
      { beat: 115.5, type: "low" },
      { beat: 118.5, type: "moving_surge" },
      { beat: 122, type: "high" },
      { beat: 125, type: "low" },
      { beat: 128, type: "high" },
      { beat: 131, type: "low" },
      { beat: 134, type: "high" },
    ];

    return {
      id: 3,
      name: "Rhythm Rush",
      subtitle: "Combos, Consecutive Hazards & Platforms",
      difficulty: "HARD",
      description: "High-speed 136 BPM track with moving hover-platforms, consecutive jumps/slides, and a 450-point target score.",
      maxHp: 3,
      strictTimer: true,
      targetScore: 450,
      perfectWindow: 0.115,
      goodWindow: 0.195,
      palette: {
        skyTop: "#1a0621",
        skyBottom: "#420d3b",
        accent: "#ff2e97",
        secondary: "#ffd447",
        grid: "rgba(255, 46, 151, 0.25)",
      },
      timeline,
      tutorials: [],
      obstacles: createObstacles(chart, timeline),
    };
  }

  // ================= LEVEL 4: ULTIMATE BEAT MASTER =================
  function buildLevel4() {
    const totalBeats = 178;
    const timeline = buildTimeline(
      [
        { startBeat: 0, bpm: 144, speed: 580, label: "PHASE 1 · 144 BPM OVERDRIVE", isBoss: false },
        { startBeat: 36, bpm: 162, speed: 650, label: "TEMPO SHIFT! 162 BPM HYPER", isBoss: false },
        { startBeat: 72, bpm: 128, speed: 520, label: "TEMPO DROP! 128 BPM SYNCOPATION", isBoss: false },
        { startBeat: 102, bpm: 172, speed: 690, label: "FINAL BOSS: BEAT OVERLORD · 172 BPM", isBoss: true },
      ],
      totalBeats
    );

    const chart = [
      // Phase 1: 144 BPM Overdrive
      { beat: 6, type: "low", hint: "ULTIMATE CHALLENGE: STAY ON THE BEAT!" },
      { beat: 8.5, type: "high" },
      { beat: 11, type: "low" },
      { beat: 13.5, type: "low" },
      { beat: 16, type: "moving_high", amp: 36 },
      { beat: 19, type: "platform", width: 210, yOffset: -92, amp: 16 },
      { beat: 25, type: "moving_surge" },
      { beat: 28, type: "high" },
      { beat: 30.5, type: "low" },
      { beat: 33, type: "high" },

      // Phase 2: 162 BPM Hyper Shift
      { beat: 39, type: "low", hint: "TEMPO ACCELERATED!" },
      { beat: 41.5, type: "high" },
      { beat: 44, type: "low" },
      { beat: 46.5, type: "high" },
      { beat: 49, type: "moving_low", amp: 44 },
      { beat: 52, type: "low" },
      { beat: 54.5, type: "low" },
      { beat: 57, type: "high" },
      { beat: 60, type: "platform", width: 220, yOffset: -94, amp: 20 },
      { beat: 66, type: "moving_surge" },
      { beat: 69, type: "high" },

      // Phase 3: 128 BPM Half-Time Syncopation (tricky timing!)
      { beat: 75, type: "moving_low", amp: 40, hint: "TEMPO DROP! RE-CALIBRATE RHYTHM!" },
      { beat: 78, type: "high" },
      { beat: 80, type: "low" },
      { beat: 82.5, type: "high" },
      { beat: 85, type: "moving_surge" },
      { beat: 88, type: "low" },
      { beat: 90.5, type: "low" },
      { beat: 93, type: "moving_high", amp: 35 },
      { beat: 96, type: "high" },
      { beat: 99, type: "low" },

      // Phase 4: FINAL BOSS — BEAT OVERLORD (172 BPM)
      { beat: 106, type: "boss_low", hint: "BOSS: BEAT OVERLORD ENGAGED!" },
      { beat: 108.5, type: "boss_high" },
      { beat: 111, type: "boss_low" },
      { beat: 113.5, type: "boss_high" },
      { beat: 116, type: "boss_low" },
      { beat: 118.5, type: "boss_low" },
      { beat: 121.5, type: "boss_high" },
      { beat: 124, type: "boss_high" },
      { beat: 127, type: "moving_surge" },
      { beat: 130, type: "boss_low" },
      { beat: 132.5, type: "boss_high" },
      { beat: 135, type: "boss_low" },
      { beat: 137.5, type: "boss_high" },
      { beat: 140, type: "platform", width: 210, yOffset: -92, amp: 18 },
      { beat: 146, type: "boss_high" },
      { beat: 149, type: "boss_low" },
      { beat: 151.5, type: "boss_high" },
      { beat: 154, type: "boss_low" },
      { beat: 156.5, type: "boss_low" },
      { beat: 159.5, type: "boss_high" },
      { beat: 162, type: "boss_low" },
      { beat: 164.5, type: "boss_high" },
      { beat: 167, type: "boss_low" },
      { beat: 169.5, type: "boss_high" },
      { beat: 172, type: "boss_low", hint: "FINAL BEAT BARRAGE — SURVIVE!" },
    ];

    return {
      id: 4,
      name: "Ultimate Beat Master",
      subtitle: "Dynamic Tempo Shifts & Boss Challenge",
      difficulty: "MASTER",
      description: "Combines all hazard types, shifting BPMs (144→162→128→172), and the final Beat Overlord boss barrage.",
      maxHp: 3,
      strictTimer: true,
      targetScore: 0,
      perfectWindow: 0.11,
      goodWindow: 0.185,
      palette: {
        skyTop: "#1f0411",
        skyBottom: "#4a0a1e",
        accent: "#ff3b5c",
        secondary: "#ffd447",
        grid: "rgba(255, 59, 92, 0.28)",
      },
      timeline,
      tutorials: [],
      obstacles: createObstacles(chart, timeline),
    };
  }

  /**
   * Computes exact world-space rectangle and visual properties for an obstacle
   * at the given songTime and cumulative scroll distance.
   * Shared by both renderer and physics/collision for 100% accuracy.
   */
  function computeObstacleRect(obs, songTime, currentDist) {
    let baseX = HIT_X + (obs.targetDist - currentDist);
    const distFromPlayer = baseX - PLAYER_X;

    // Horizontal surge motion for moving_surge blockers: oscillates ahead/behind but settles at HIT_X
    if (obs.type === "moving_surge") {
      const distFromHit = baseX - HIT_X;
      const surge = Math.sin(distFromHit / 95) * Math.min(46, Math.abs(distFromHit) * 0.22);
      baseX += surge;
    }

    const x = baseX - obs.width / 2;
    let y;

    if (obs.type === "low" || obs.type === "boss_low" || obs.type === "moving_surge") {
      y = GROUND_Y - obs.height;
    } else if (obs.type === "high" || obs.type === "boss_high") {
      // Bottom sits 48px above ground: standing player (80px) hits it, sliding player (36px) clears it
      y = GROUND_Y - 48 - obs.height;
    } else if (obs.type === "moving_low") {
      // Bobs vertically; settles cleanly on the ground as it passes PLAYER_X
      const bob = Math.abs(Math.sin(distFromPlayer / 145)) * (obs.amp || 36);
      y = GROUND_Y - obs.height - bob;
    } else if (obs.type === "moving_high") {
      // Hover drone sweeping down to slide-clearance height as it passes PLAYER_X
      const bob = Math.abs(Math.sin(distFromPlayer / 145)) * (obs.amp || 32);
      y = GROUND_Y - 48 - obs.height - bob;
    } else if (obs.type === "platform") {
      const hover = Math.sin(songTime * 3.2 + obs.beat) * (obs.amp || 14);
      y = GROUND_Y + (obs.yOffset || -90) + hover;
    } else {
      y = GROUND_Y - obs.height;
    }

    return {
      x,
      y,
      w: obs.width,
      h: obs.height,
      centerX: baseX,
    };
  }

  function getLevels() {
    return [buildLevel1(), buildLevel2(), buildLevel3(), buildLevel4()];
  }

  global.BeatLevels = {
    PLAYER_X,
    HIT_X,
    GROUND_Y,
    getLevels,
    buildTimeline,
    createObstacles,
    computeObstacleRect,
  };
})(window);
