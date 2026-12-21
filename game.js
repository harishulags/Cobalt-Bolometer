// Cobalt Bolometer — Core 2D HTML5 Canvas Arcade-Puzzle Engine
// Single-screen deep-crust cobalt mine lighting, ray-swept thermal flux,
// exact-match move refunds, moving magnetic ore tremors, sprite collisions,
// keyboard + mouse controls, and instant zero-latency restart.

(function () {
  const WORLD = window.COBALT_WORLD;
  const LEVELS = window.COBALT_LEVELS;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // Offscreen canvases for cached rock backdrop and dynamic darkness lighting mask
  const backdropCanvas = document.createElement("canvas");
  backdropCanvas.width = WORLD.width;
  backdropCanvas.height = WORLD.height;
  const backdropCtx = backdropCanvas.getContext("2d");

  const lightCanvas = document.createElement("canvas");
  lightCanvas.width = WORLD.width;
  lightCanvas.height = WORLD.height;
  const lightCtx = lightCanvas.getContext("2d");

  // DOM overlays & controls
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayEnd = document.getElementById("overlayEnd");
  const endEyebrow = document.getElementById("endEyebrow");
  const endTitle = document.getElementById("endTitle");
  const endSummary = document.getElementById("endSummary");
  const statMoves = document.getElementById("statMoves");
  const statMatches = document.getElementById("statMatches");
  const statAccuracy = document.getElementById("statAccuracy");
  const statScore = document.getElementById("statScore");
  const btnEndPrimary = document.getElementById("btnEndPrimary");
  const btnEndRetry = document.getElementById("btnEndRetry");
  const btnEndMenu = document.getElementById("btnEndMenu");
  const btnStartL1 = document.getElementById("btnStartL1");
  const btnStartL2 = document.getElementById("btnStartL2");
  const btnRestart = document.getElementById("btnRestart");
  const btnMute = document.getElementById("btnMute");
  const iconAudioOn = document.getElementById("iconAudioOn");
  const iconAudioOff = document.getElementById("iconAudioOff");

  const audio = new window.CobaltAudio();

  // Math & Geometry helpers
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

  function closestPointOnSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return { x: x1, y: y1, t: 0, d: Math.hypot(px - x1, py - y1) };
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    return { x: cx, y: cy, t, d: Math.hypot(px - cx, py - cy) };
  }

  function rayRectIntersect(ox, oy, dx, dy, rect) {
    let tmin = -Infinity;
    let tmax = Infinity;

    if (Math.abs(dx) > 1e-8) {
      const tx1 = (rect.x - ox) / dx;
      const tx2 = (rect.x + rect.w - ox) / dx;
      tmin = Math.max(tmin, Math.min(tx1, tx2));
      tmax = Math.min(tmax, Math.max(tx1, tx2));
    } else if (ox < rect.x || ox > rect.x + rect.w) {
      return null;
    }

    if (Math.abs(dy) > 1e-8) {
      const ty1 = (rect.y - oy) / dy;
      const ty2 = (rect.y + rect.h - oy) / dy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
    } else if (oy < rect.y || oy > rect.y + rect.h) {
      return null;
    }

    if (tmax >= Math.max(0, tmin) && tmin >= 0) {
      return tmin;
    }
    return null;
  }

  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    const t1 = (-b - s) * 0.5;
    if (t1 >= 0) return t1;
    const t2 = (-b + s) * 0.5;
    if (t2 >= 0) return t2;
    return null;
  }

  function circleRectOverlap(cx, cy, r, rect) {
    const nearX = clamp(cx, rect.x, rect.x + rect.w);
    const nearY = clamp(cy, rect.y, rect.y + rect.h);
    const dx = cx - nearX;
    const dy = cy - nearY;
    return dx * dx + dy * dy <= r * r;
  }

  // Deterministic PRNG for procedural rock/crystal scenery
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Render deep-crust cobalt mine backdrop onto cached offscreen canvas
  function buildBackdrop(levelId) {
    const rng = mulberry32(levelId === 1 ? 7013 : 9049);
    const g = backdropCtx;
    const W = WORLD.width;
    const H = WORLD.height;
    const ch = WORLD.chamber;

    g.clearRect(0, 0, W, H);

    // Outer rocky frame
    const bgGrad = g.createRadialGradient(W * 0.5, H * 0.44, 60, W * 0.5, H * 0.5, 760);
    if (levelId === 1) {
      bgGrad.addColorStop(0, "#102340");
      bgGrad.addColorStop(0.55, "#091529");
      bgGrad.addColorStop(1, "#040812");
    } else {
      bgGrad.addColorStop(0, "#181d3d");
      bgGrad.addColorStop(0.55, "#0b1126");
      bgGrad.addColorStop(1, "#040610");
    }
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, W, H);

    // Subtle deep-crust rock strata layers inside chamber
    g.save();
    g.beginPath();
    g.rect(ch.left, ch.top, ch.right - ch.left, ch.bottom - ch.top);
    g.clip();

    for (let i = 0; i < 16; i++) {
      const yBase = ch.top + i * 38 + (rng() - 0.5) * 14;
      g.beginPath();
      g.moveTo(ch.left - 10, yBase);
      for (let x = ch.left; x <= ch.right + 40; x += 64) {
        const yOff = Math.sin(x * 0.008 + i * 0.9) * 14 + (rng() - 0.5) * 12;
        g.lineTo(x, yBase + yOff);
      }
      g.lineTo(ch.right + 10, ch.bottom + 10);
      g.lineTo(ch.left - 10, ch.bottom + 10);
      g.closePath();
      const shade = 10 + Math.floor(rng() * 10);
      g.fillStyle =
        levelId === 1
          ? `rgba(${shade}, ${shade + 14}, ${shade + 32}, 0.24)`
          : `rgba(${shade + 8}, ${shade + 10}, ${shade + 28}, 0.26)`;
      g.fill();
      g.strokeStyle =
        levelId === 1 ? "rgba(62, 145, 225, 0.06)" : "rgba(150, 92, 210, 0.06)";
      g.lineWidth = 1;
      g.stroke();
    }

    // Fine survey grid etched faintly into dark basalt wall
    g.strokeStyle = "rgba(73, 198, 255, 0.045)";
    g.lineWidth = 1;
    for (let x = ch.left + 64; x < ch.right; x += 64) {
      g.beginPath();
      g.moveTo(x, ch.top);
      g.lineTo(x, ch.bottom);
      g.stroke();
    }
    for (let y = ch.top + 64; y < ch.bottom; y += 64) {
      g.beginPath();
      g.moveTo(ch.left, y);
      g.lineTo(ch.right, y);
      g.stroke();
    }

    // Cobalt ore crystal veins scattered around chamber edges
    for (let i = 0; i < 36; i++) {
      const side = rng();
      let cx = ch.left + rng() * (ch.right - ch.left);
      let cy = ch.top + rng() * (ch.bottom - ch.top);
      if (side < 0.35) cx = ch.left + 12 + rng() * 110;
      else if (side < 0.7) cx = ch.right - 12 - rng() * 110;
      else cy = ch.top + 10 + rng() * 90;

      const count = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < count; k++) {
        const ang = (rng() - 0.5) * Math.PI * 1.4;
        const len = 10 + rng() * 20;
        const wid = 3 + rng() * 5;
        g.save();
        g.translate(cx + (rng() - 0.5) * 14, cy + (rng() - 0.5) * 14);
        g.rotate(ang);
        g.beginPath();
        g.moveTo(0, -wid);
        g.lineTo(len, 0);
        g.lineTo(0, wid);
        g.lineTo(-len * 0.32, 0);
        g.closePath();
        const isHot = levelId === 2 && rng() < 0.28;
        g.fillStyle = isHot
          ? "rgba(210, 68, 128, 0.24)"
          : `rgba(54, 158, 255, ${0.14 + rng() * 0.16})`;
        g.fill();
        g.strokeStyle = isHot
          ? "rgba(255, 118, 175, 0.35)"
          : "rgba(130, 220, 255, 0.3)";
        g.lineWidth = 0.9;
        g.stroke();
        g.restore();
      }
    }

    // Subtle cavern steel support ribs
    g.fillStyle = "rgba(14, 24, 42, 0.55)";
    for (const rx of [ch.left + 14, ch.right - 30]) {
      g.fillRect(rx, ch.top, 16, ch.bottom - ch.top);
      g.strokeStyle = "rgba(73, 198, 255, 0.14)";
      g.strokeRect(rx + 0.5, ch.top + 0.5, 15, ch.bottom - ch.top - 1);
    }

    // Chamber floor bedrock lip beneath gantry rail
    const floorGrad = g.createLinearGradient(0, WORLD.rail.y - 6, 0, ch.bottom + 8);
    floorGrad.addColorStop(0, "rgba(16, 30, 52, 0.92)");
    floorGrad.addColorStop(1, "rgba(5, 10, 20, 0.98)");
    g.fillStyle = floorGrad;
    g.fillRect(ch.left, WORLD.rail.y - 6, ch.right - ch.left, ch.bottom - WORLD.rail.y + 14);

    // Subtle horizontal industrial seam ticks along floor
    for (let x = ch.left + 20; x < ch.right - 20; x += 28) {
      g.fillStyle = x % 56 === 0 ? "rgba(73, 198, 255, 0.16)" : "rgba(255, 190, 74, 0.08)";
      g.fillRect(x, WORLD.rail.y + 18, 14, 3);
    }

    g.restore();

    // Riveted chamber steel bulkhead border
    g.strokeStyle = levelId === 1 ? "rgba(73, 198, 255, 0.32)" : "rgba(154, 128, 255, 0.36)";
    g.lineWidth = 2.5;
    g.strokeRect(ch.left, ch.top, ch.right - ch.left, ch.bottom - ch.top);

    // Subtle outer rock vignette
    const vig = g.createLinearGradient(0, 0, 0, ch.top);
    vig.addColorStop(0, "#030712");
    vig.addColorStop(1, "rgba(6, 14, 28, 0.96)");
    g.fillStyle = vig;
    g.fillRect(0, 0, W, ch.top - 1);
    g.fillStyle = "rgba(4, 9, 18, 0.96)";
    g.fillRect(0, ch.bottom + 1, W, H - ch.bottom);
    g.fillRect(0, 0, ch.left - 1, H);
    g.fillRect(ch.right + 1, 0, W - ch.right, H);

    // Top bulkhead trim line
    g.strokeStyle = "rgba(73, 198, 255, 0.45)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(ch.left, ch.top);
    g.lineTo(ch.right, ch.top);
    g.stroke();
  }

  // Primary game state object
  const state = {
    mode: "title", // "title" | "playing" | "level_win" | "campaign_win" | "lose"
    levelIndex: 0,
    level: LEVELS[0],
    time: 0,
    levelTime: 0,
    hitstop: 0,
    shake: 0,
    flashAlpha: 0,
    flashColor: "#49c6ff",
    moves: 5,
    maxMoves: 5,
    movePulse: 0, // >0 cyan/amber refund flash, <0 red spend/hit flash
    score: 0,
    totalCampaignScore: 0,
    totalShots: 0,
    exactMatches: 0,
    combo: 0,
    tremorHits: 0,
    banner: { text: "", sub: "", color: "#49c6ff", timer: 0, maxTimer: 1.6 },
    winDelay: 0,

    // Entities cloned per level
    bolometers: [],
    heatSources: [],
    pillars: [],
    tremors: [],
    pulses: [],
    particles: [],
    floatingTexts: [],
    surveyLines: [],
    dust: [],

    // Player Radiant Sensor Rig
    rig: {
      x: WORLD.rail.minX + 505,
      y: WORLD.rail.emitterY,
      vx: 0,
      aimAngle: -Math.PI / 2,
      recoil: 0,
      invuln: 0,
      useMouse: false,
      mouseX: 640,
      mouseY: 260,
      lastBeam: null
    },

    // Live input state
    keys: Object.create(null)
  };

  function seedDust() {
    state.dust = [];
    for (let i = 0; i < 42; i++) {
      state.dust.push({
        x: WORLD.chamber.left + Math.random() * (WORLD.chamber.right - WORLD.chamber.left),
        y: WORLD.chamber.top + Math.random() * (WORLD.chamber.bottom - WORLD.chamber.top),
        vx: (Math.random() - 0.5) * 14,
        vy: -5 - Math.random() * 14,
        r: 1 + Math.random() * 1.9,
        alpha: 0.16 + Math.random() * 0.32,
        warm: Math.random() < 0.25
      });
    }
  }

  function showBanner(text, sub, color, duration = 1.65) {
    state.banner.text = text;
    state.banner.sub = sub || "";
    state.banner.color = color || "#49c6ff";
    state.banner.timer = duration;
    state.banner.maxTimer = duration;
  }

  function addFloatingText(x, y, text, color, scale = 1) {
    state.floatingTexts.push({
      x,
      y,
      vy: -52,
      text,
      color,
      scale,
      life: 1.3,
      maxLife: 1.3
    });
  }

  function spawnParticles(x, y, color, count = 16, speed = 180, life = 0.65, size = 3.2) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        size: size * (0.55 + Math.random() * 0.8),
        life: life * (0.65 + Math.random() * 0.65),
        maxLife: life,
        drag: 0.94
      });
    }
  }

  function loadLevel(index, keepCampaignScore = false) {
    const levelIdx = clamp(index, 0, LEVELS.length - 1);
    const tpl = LEVELS[levelIdx];
    state.levelIndex = levelIdx;
    state.level = tpl;
    state.levelTime = 0;
    state.hitstop = 0;
    state.shake = 0;
    state.flashAlpha = 0;
    state.winDelay = 0;

    state.moves = tpl.moveBudget;
    state.maxMoves = tpl.moveBudget;
    state.movePulse = 0;
    if (!keepCampaignScore) {
      state.totalCampaignScore = 0;
    }
    state.score = 0;
    state.totalShots = 0;
    state.exactMatches = 0;
    state.combo = 0;
    state.tremorHits = 0;

    state.bolometers = tpl.bolometers.map((b) => ({
      ...b,
      matchedCount: 0,
      flux: 0,
      targetFlux: 0,
      lockedPreview: false,
      flash: 0,
      needle: 0,
      shake: 0
    }));

    state.heatSources = tpl.heatSources.map((h) => ({
      ...h,
      mapped: false,
      revealTimer: 0,
      grazeGlow: 0,
      pulsePhase: Math.random() * Math.PI * 2
    }));

    state.pillars = tpl.pillars.map((p) => ({ ...p }));

    state.tremors = tpl.tremors.map((t) => ({
      ...t,
      x: t.x1 || t.cx || 640,
      y: t.y1 || t.cy || 360,
      tPhase: t.phase || 0,
      stagger: 0,
      warning: 0,
      dipActive: false,
      rot: Math.random() * Math.PI * 2
    }));

    state.pulses = [];
    state.particles = [];
    state.floatingTexts = [];
    state.surveyLines = [];
    seedDust();

    state.rig.x = tpl.rigStartX;
    state.rig.y = WORLD.rail.emitterY;
    state.rig.vx = 0;
    state.rig.aimAngle = -Math.PI / 2;
    state.rig.recoil = 0;
    state.rig.invuln = 0;
    state.rig.lastBeam = null;

    buildBackdrop(tpl.id);
    showBanner(
      `LEVEL ${tpl.id}: ${tpl.name.toUpperCase()}`,
      tpl.subtitle,
      tpl.id === 1 ? "#49c6ff" : "#ff6b98",
      2.2
    );
  }

  function startGame(levelIdx, keepCampaign = false) {
    audio.unlock();
    loadLevel(levelIdx, keepCampaign);
    state.mode = "playing";
    overlayTitle.classList.add("hidden");
    overlayEnd.classList.add("hidden");
  }

  function openTitle() {
    state.mode = "title";
    loadLevel(0, false);
    overlayTitle.classList.remove("hidden");
    overlayEnd.classList.add("hidden");
    audio.updateFlux(0, false, false);
  }

  function openEndOverlay(kind) {
    audio.updateFlux(0, false, false);
    overlayEnd.classList.remove("hidden");

    const accuracy =
      state.totalShots > 0 ? Math.round((state.exactMatches / state.totalShots) * 100) : 0;

    statMoves.textContent = `${state.moves}/${state.maxMoves}`;
    statMatches.textContent = `${state.exactMatches}/${state.heatSources.length}`;
    statAccuracy.textContent = `${accuracy}%`;
    statScore.textContent =
      kind === "campaign_win"
        ? String(state.totalCampaignScore)
        : String(state.score);

    endEyebrow.className = "eyebrow";
    endTitle.className = "end-title";

    if (kind === "level_win") {
      endEyebrow.classList.add("win");
      endTitle.classList.add("win");
      endEyebrow.textContent = "SECTOR 07-A CALIBRATED";
      endTitle.textContent = "LEVEL 1 COMPLETE";
      endSummary.textContent =
        "Both cobalt-alloy bolometer nodes are locked and all hidden heat vents are mapped. Prepare for active magnetic ore tremors in Level 2.";
      btnEndPrimary.textContent = "LAUNCH LEVEL 2";
      btnEndPrimary.classList.remove("hidden");
      btnEndPrimary.onclick = () => startGame(1, true);
    } else if (kind === "campaign_win") {
      endEyebrow.classList.add("win");
      endTitle.classList.add("win");
      endEyebrow.textContent = "DEEP-CRUST SURVEY COMPLETE";
      endTitle.textContent = "ALL CHAMBERS MAPPED";
      endSummary.textContent = `Outstanding precision through magnetic fault tremors. Total campaign score: ${state.totalCampaignScore} pts with ${state.moves} moves remaining.`;
      btnEndPrimary.textContent = "PLAY AGAIN";
      btnEndPrimary.classList.remove("hidden");
      btnEndPrimary.onclick = () => startGame(0, false);
    } else {
      endEyebrow.classList.add("lose");
      endTitle.classList.add("lose");
      endEyebrow.textContent = "MOVE BUDGET DEPLETED";
      endTitle.textContent = "SURVEY FAILED";
      const mapped = state.heatSources.filter((h) => h.mapped).length;
      endSummary.textContent = `Mapped ${mapped}/${state.heatSources.length} hidden heat sources before exhausting your move budget. Remember: exact matches refund +1 move.`;
      btnEndPrimary.textContent = "RETRY LEVEL";
      btnEndPrimary.classList.remove("hidden");
      btnEndPrimary.onclick = () => startGame(state.levelIndex, state.levelIndex === 1 && state.totalCampaignScore > 0);
    }

    btnEndRetry.onclick = () => startGame(state.levelIndex, false);
    btnEndMenu.onclick = openTitle;
  }

  // Compute current position of moving magnetic ore tremors (Level 2)
  function updateTremors(dt) {
    for (const tr of state.tremors) {
      if (tr.stagger > 0) {
        tr.stagger = Math.max(0, tr.stagger - dt);
      }
      tr.rot += dt * (tr.kind === "pendulum" ? -2.2 : 1.8);
      const speedMult = tr.stagger > 0 ? 0.25 : 1;
      tr.tPhase += dt * tr.speed * speedMult;

      if (tr.kind === "shear") {
        const u = 0.5 + 0.5 * Math.sin(tr.tPhase * Math.PI * 0.72);
        tr.x = lerp(tr.x1, tr.x2, u);
        tr.y = tr.y1 + Math.sin(tr.tPhase * 2.4) * 14;
        tr.dipActive = false;
        tr.warning = 0;
      } else if (tr.kind === "pendulum") {
        tr.x = tr.cx + Math.cos(tr.tPhase * 1.15) * tr.rx;
        tr.y = tr.cy + Math.sin(tr.tPhase * 2.3) * tr.ry;
        tr.dipActive = false;
        tr.warning = 0;
      } else if (tr.kind === "sweeper") {
        // Horizontal glide with periodic telegraphed floor dip right toward gantry rail
        const cycle = (state.levelTime + (tr.phase || 0) * 1.5) % tr.dipPeriod;
        const warnStart = tr.dipPeriod - 2.35;
        const dipStart = tr.dipPeriod - 1.25;
        const dipEnd = tr.dipPeriod - 0.35;

        if (cycle < warnStart) {
          const u = 0.5 + 0.5 * Math.sin(tr.tPhase * 0.95);
          tr.x = lerp(tr.x1, tr.x2, u);
          tr.y = tr.y1 + Math.sin(state.levelTime * 3.1) * 10;
          tr.warning = 0;
          tr.dipActive = false;
        } else if (cycle < dipStart) {
          // Hold position and flash floor warning shaft
          tr.warning = (cycle - warnStart) / (dipStart - warnStart);
          tr.y = tr.y1 + Math.sin(state.levelTime * 28) * 3;
          tr.dipActive = false;
        } else if (cycle < dipEnd) {
          // Fast plunge down to rail height, then retract
          const p = (cycle - dipStart) / (dipEnd - dipStart);
          const dive = Math.sin(p * Math.PI);
          tr.y = lerp(tr.y1, tr.dipY, dive);
          tr.warning = 1;
          tr.dipActive = true;
        } else {
          const p = (cycle - dipEnd) / (tr.dipPeriod - dipEnd);
          tr.y = lerp(tr.y1 + 8, tr.y1, p);
          tr.warning = 0;
          tr.dipActive = false;
        }
      }
    }
  }

  // Compute live pilot ray beam & bolometer flux readings
  function computePilotBeam() {
    const ox = state.rig.x;
    const oy = state.rig.y;
    const dx = Math.cos(state.rig.aimAngle);
    const dy = Math.sin(state.rig.aimAngle);
    const ch = WORLD.chamber;

    // Limit to chamber wall
    let bestT = 1600;
    let hitType = "wall";
    let hitEntity = null;

    if (dx < -1e-6) bestT = Math.min(bestT, (ch.left - ox) / dx);
    if (dx > 1e-6) bestT = Math.min(bestT, (ch.right - ox) / dx);
    if (dy < -1e-6) bestT = Math.min(bestT, (ch.top - oy) / dy);
    if (dy > 1e-6) bestT = Math.min(bestT, (ch.bottom - oy) / dy);

    // Check basalt pillars
    for (const p of state.pillars) {
      const t = rayRectIntersect(ox, oy, dx, dy, p);
      if (t !== null && t < bestT) {
        bestT = t;
        hitType = "pillar";
        hitEntity = p;
      }
    }

    // Check magnetic ore tremors (pilot beam visibly disrupted!)
    for (const tr of state.tremors) {
      const t = rayCircleIntersect(ox, oy, dx, dy, tr.x, tr.y, tr.r + 3);
      if (t !== null && t < bestT) {
        bestT = t;
        hitType = "tremor";
        hitEntity = tr;
      }
    }

    // Check bolometer nodes
    for (const b of state.bolometers) {
      const t = rayCircleIntersect(ox, oy, dx, dy, b.x, b.y, b.r + 4);
      if (t !== null && t < bestT) {
        bestT = t;
        hitType = "bolometer";
        hitEntity = b;
      }
    }

    const ex = ox + dx * bestT;
    const ey = oy + dy * bestT;

    // Compute live thermal flux from unmapped heat sources along the beam segment
    let maxFlux = 0;
    let lockedCore = null;
    for (const h of state.heatSources) {
      if (h.mapped) continue;
      const cp = closestPointOnSegment(h.x, h.y, ox, oy, ex, ey);
      const coreTol = h.r + 6;
      let f = 0;
      if (cp.d <= coreTol && cp.t > 0.04) {
        f = 1.0 - (cp.d / coreTol) * 0.06;
        lockedCore = h;
      } else if (cp.d <= h.haloR && cp.t > 0.04) {
        const u = 1 - (cp.d - coreTol) / (h.haloR - coreTol);
        f = 0.14 + u * u * 0.72;
      }
      h.grazeGlow = lerp(h.grazeGlow, f, 0.22);
      if (f > maxFlux) maxFlux = f;
    }

    // Update each bolometer node's live gauge reading
    for (const b of state.bolometers) {
      if (hitType === "bolometer" && hitEntity === b) {
        b.targetFlux = Math.max(0.08, maxFlux);
        b.lockedPreview = lockedCore !== null;
      } else {
        b.targetFlux = 0;
        b.lockedPreview = false;
      }
      b.flux = lerp(b.flux, b.targetFlux, 0.24);
      b.needle = lerp(b.needle, b.flux, 0.18);
    }

    const lockedMatch = hitType === "bolometer" && lockedCore !== null;
    audio.updateFlux(
      hitType === "bolometer" ? maxFlux : maxFlux * 0.45,
      lockedMatch,
      state.mode === "playing"
    );

    return {
      ox,
      oy,
      ex,
      ey,
      dx,
      dy,
      len: bestT,
      hitType,
      hitEntity,
      maxFlux,
      lockedCore,
      lockedMatch
    };
  }

  function firePulse() {
    if (state.mode !== "playing") return;
    if (state.pulses.length > 0) return; // Keep one active pulse at a time for crisp readability
    if (state.moves <= 0) return;

    audio.unlock();
    audio.playFire();

    // Deduct 1 move immediately; refunded ONLY on exact match!
    state.moves = Math.max(0, state.moves - 1);
    state.movePulse = -1.0;
    state.totalShots += 1;
    state.rig.recoil = 1.0;

    const speed = 940;
    const dx = Math.cos(state.rig.aimAngle);
    const dy = Math.sin(state.rig.aimAngle);
    const startX = state.rig.x + dx * 28;
    const startY = state.rig.y + dy * 28;

    state.pulses.push({
      x: startX,
      y: startY,
      prevX: startX,
      prevY: startY,
      originX: state.rig.x,
      originY: state.rig.y,
      dx,
      dy,
      speed,
      r: 7,
      trail: [{ x: startX, y: startY }],
      hitCores: [],
      grazedSources: [],
      age: 0
    });

    spawnParticles(startX, startY, "#6ad7ff", 10, 140, 0.35, 2.5);
  }

  function checkLevelCompletion() {
    if (state.mode !== "playing") return;
    const allMapped = state.heatSources.every((h) => h.mapped);
    const allNodes = state.bolometers.every((b) => b.matchedCount >= 1);
    if (allMapped && allNodes) {
      state.winDelay = 1.05;
      state.score += state.moves * 200;
      state.totalCampaignScore += state.score;
      audio.playWin();
      state.flashAlpha = 0.42;
      state.flashColor = "#ffca61";
      showBanner(
        state.levelIndex === 0 ? "SECTOR 07-A CALIBRATED!" : "ALL CHAMBERS MAPPED!",
        `+${state.moves * 200} Move Reserve Bonus`,
        "#ffca61",
        1.8
      );
      for (const b of state.bolometers) {
        spawnParticles(b.x, b.y, "#ffca61", 22, 220, 0.85, 3.6);
      }
      for (const h of state.heatSources) {
        spawnParticles(h.x, h.y, "#ff9342", 18, 190, 0.85, 3.4);
      }
    }
  }

  function checkLoseCondition() {
    if (state.mode !== "playing") return;
    if (state.winDelay > 0) return;
    if (state.moves <= 0 && state.pulses.length === 0) {
      state.mode = "lose";
      audio.playLose();
      state.flashAlpha = 0.38;
      state.flashColor = "#ff4473";
      openEndOverlay("lose");
    }
  }

  function resolvePulseMiss(pulse, x, y, reason, color) {
    state.combo = 0;
    state.shake = Math.max(state.shake, reason === "TREMOR JAM" ? 11 : 4.5);
    if (reason === "TREMOR JAM") {
      audio.playTremorHit();
      state.hitstop = 0.055;
      spawnParticles(x, y, "#ff4473", 28, 250, 0.72, 3.6);
      addFloatingText(x, y - 16, "TREMOR JAM! -1 MOVE", "#ff668e", 1.05);
    } else if (pulse.grazedSources.length > 0) {
      audio.playGraze();
      for (const hs of pulse.grazedSources) {
        hs.revealTimer = Math.max(hs.revealTimer, 2.25);
        spawnParticles(hs.x, hs.y, "#ffbe4a", 12, 130, 0.55, 2.6);
        addFloatingText(hs.x, hs.y - 24, "THERMAL ECHO", "#ffca61", 0.92);
      }
      if (reason === "BOLOMETER") {
        addFloatingText(x, y + 36, "NEAR MATCH • NO REFUND", "#ffbe4a", 0.95);
      } else {
        addFloatingText(x, y - 14, "AIM INTO A NODE!", "#ffbe4a", 0.95);
      }
    } else {
      audio.playMiss();
      spawnParticles(x, y, color || "#7bb8e8", 12, 140, 0.45, 2.4);
      addFloatingText(
        x,
        y - 12,
        reason === "COLD" ? "COLD • NO REFUND" : reason,
        "#9ec0df",
        0.92
      );
    }
    checkLoseCondition();
  }

  function updatePulses(dt) {
    const ch = WORLD.chamber;
    for (let i = state.pulses.length - 1; i >= 0; i--) {
      const p = state.pulses[i];
      p.age += dt;
      p.prevX = p.x;
      p.prevY = p.y;
      p.x += p.dx * p.speed * dt;
      p.y += p.dy * p.speed * dt;

      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 14) p.trail.shift();

      // Emit crisp cyan trail spark
      if (Math.random() < 0.7) {
        state.particles.push({
          x: p.x + (Math.random() - 0.5) * 4,
          y: p.y + (Math.random() - 0.5) * 4,
          vx: -p.dx * 35 + (Math.random() - 0.5) * 35,
          vy: -p.dy * 35 + (Math.random() - 0.5) * 35,
          color: p.hitCores.length > 0 ? "#ffca61" : "#6fd8ff",
          size: 2.2,
          life: 0.25,
          maxLife: 0.25,
          drag: 0.9
        });
      }

      // Check heat sources swept along (prev -> curr)
      for (const h of state.heatSources) {
        if (h.mapped) continue;
        const cp = closestPointOnSegment(h.x, h.y, p.prevX, p.prevY, p.x, p.y);
        if (cp.d <= h.r + 6) {
          if (!p.hitCores.includes(h)) {
            p.hitCores.push(h);
            spawnParticles(h.x, h.y, "#ffca61", 16, 175, 0.5, 3.0);
          }
        } else if (cp.d <= h.haloR) {
          if (!p.grazedSources.includes(h)) {
            p.grazedSources.push(h);
          }
        }
      }

      // Check magnetic ore tremor collision (Level 2)
      let destroyed = false;
      for (const tr of state.tremors) {
        const cp = closestPointOnSegment(tr.x, tr.y, p.prevX, p.prevY, p.x, p.y);
        if (cp.d <= tr.r + p.r + 2) {
          tr.stagger = 0.45;
          resolvePulseMiss(p, cp.x, cp.y, "TREMOR JAM", "#ff4473");
          state.pulses.splice(i, 1);
          destroyed = true;
          break;
        }
      }
      if (destroyed) continue;

      // Check basalt pillar collision
      for (const pil of state.pillars) {
        if (circleRectOverlap(p.x, p.y, p.r, pil)) {
          resolvePulseMiss(p, p.x, p.y, "BLOCKED", "#77a8d8");
          state.pulses.splice(i, 1);
          destroyed = true;
          break;
        }
      }
      if (destroyed) continue;

      // Check bolometer node collision
      for (const b of state.bolometers) {
        const cp = closestPointOnSegment(b.x, b.y, p.prevX, p.prevY, p.x, p.y);
        if (cp.d <= b.r + p.r + 2) {
          if (p.hitCores.length > 0) {
            // EXACT MATCH — REFUND +1 MOVE!
            const wasUncalibrated = b.matchedCount === 0;
            const mappedCountNow = p.hitCores.length;
            for (const h of p.hitCores) {
              h.mapped = true;
              h.revealTimer = 0;
              state.surveyLines.push({
                x1: h.x,
                y1: h.y,
                x2: b.x,
                y2: b.y,
                ox: p.originX,
                oy: p.originY,
                flash: 1.0
              });
              spawnParticles(h.x, h.y, "#ffae3d", 26, 220, 0.78, 3.6);
              addFloatingText(h.x, h.y - 26, `${h.tempC}°C MAPPED`, "#ffd470", 1.02);
            }

            b.matchedCount += mappedCountNow;
            b.flash = 1.0;
            state.exactMatches += mappedCountNow;
            state.combo += 1;
            state.moves = Math.min(state.maxMoves, state.moves + 1); // Refund exact move spent
            state.movePulse = 1.0;

            const gain = 350 * state.combo + (wasUncalibrated ? 150 : 0) + (mappedCountNow > 1 ? 400 : 0);
            state.score += gain;

            audio.playExactMatch(state.combo);
            state.hitstop = 0.055;
            state.shake = Math.max(state.shake, 6.5);
            state.flashAlpha = 0.22;
            state.flashColor = "#49c6ff";

            spawnParticles(b.x, b.y, "#49c6ff", 28, 250, 0.78, 3.4);
            spawnParticles(b.x, b.y, "#ffca61", 18, 190, 0.68, 3.0);
            addFloatingText(b.x, b.y + 42, "EXACT MATCH! +1 REFUND", "#5fe4ff", 1.12);
            if (state.combo > 1) {
              addFloatingText(b.x, b.y + 62, `COMBO x${state.combo} (+${gain})`, "#ffca61", 0.9);
            }

            checkLevelCompletion();
          } else {
            b.shake = 0.45;
            resolvePulseMiss(p, b.x, b.y, p.grazedSources.length > 0 ? "BOLOMETER" : "COLD", "#5ab8ff");
          }
          state.pulses.splice(i, 1);
          destroyed = true;
          break;
        }
      }
      if (destroyed) continue;

      // Out of chamber bounds
      if (
        p.x < ch.left ||
        p.x > ch.right ||
        p.y < ch.top ||
        p.y > ch.bottom ||
        p.age > 2.2
      ) {
        resolvePulseMiss(p, clamp(p.x, ch.left + 8, ch.right - 8), clamp(p.y, ch.top + 8, ch.bottom - 8), "MISS", "#6da6db");
        state.pulses.splice(i, 1);
      }
    }
  }

  function updatePlayer(dt) {
    const r = state.rig;
    const moveSpeed = 380;
    let dir = 0;
    if (state.keys["ArrowLeft"] || state.keys["KeyA"]) dir -= 1;
    if (state.keys["ArrowRight"] || state.keys["KeyD"]) dir += 1;

    const targetVx = dir * moveSpeed;
    r.vx = lerp(r.vx, targetVx, 1 - Math.exp(-18 * dt));
    r.x = clamp(r.x + r.vx * dt, WORLD.rail.minX, WORLD.rail.maxX);

    // Keyboard aim controls (W/Up rotates right/CW, S/Down rotates left/CCW; Q/E also supported)
    let aimDir = 0;
    if (state.keys["ArrowUp"] || state.keys["KeyW"] || state.keys["KeyE"]) aimDir += 1;
    if (state.keys["ArrowDown"] || state.keys["KeyS"] || state.keys["KeyQ"]) aimDir -= 1;

    if (aimDir !== 0) {
      r.useMouse = false;
      const aimSpeed = state.keys["ShiftLeft"] || state.keys["ShiftRight"] ? 0.55 : 1.48;
      r.aimAngle = clamp(r.aimAngle + aimDir * aimSpeed * dt, -Math.PI + 0.16, -0.16);
    } else if (r.useMouse) {
      const targetAngle = Math.atan2(r.mouseY - r.y, r.mouseX - r.x);
      const clampedTarget = clamp(targetAngle, -Math.PI + 0.16, -0.16);
      r.aimAngle = lerp(r.aimAngle, clampedTarget, 1 - Math.exp(-26 * dt));
    }

    r.recoil = Math.max(0, r.recoil - dt * 5.2);
    r.invuln = Math.max(0, r.invuln - dt);

    // Check sprite collision between moving magnetic ore tremors and player rig hull (Level 2)
    if (state.mode === "playing" && r.invuln <= 0 && state.winDelay <= 0) {
      for (const tr of state.tremors) {
        const d = dist(r.x, r.y + 4, tr.x, tr.y);
        if (d <= tr.r + 24) {
          r.invuln = 1.6;
          tr.stagger = 0.5;
          state.tremorHits += 1;
          state.moves = Math.max(0, state.moves - 1);
          state.movePulse = -1.0;
          state.combo = 0;
          state.hitstop = 0.065;
          state.shake = 12;
          state.flashAlpha = 0.34;
          state.flashColor = "#ff4473";
          audio.playTremorHit();
          spawnParticles(r.x, r.y, "#ff4473", 28, 260, 0.72, 3.6);
          addFloatingText(r.x, r.y - 34, "MAGNETIC SHOCK! -1 MOVE", "#ff6890", 1.08);
          checkLoseCondition();
          break;
        }
      }
    }
  }

  function update(dt) {
    state.time += dt;

    if (state.hitstop > 0) {
      state.hitstop = Math.max(0, state.hitstop - dt);
      return;
    }

    state.shake = Math.max(0, state.shake - dt * 28);
    state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.6);
    state.movePulse *= Math.exp(-5.5 * dt);
    if (Math.abs(state.movePulse) < 0.01) state.movePulse = 0;

    if (state.banner.timer > 0) {
      state.banner.timer = Math.max(0, state.banner.timer - dt);
    }

    // Drifting cobalt dust motes
    const ch = WORLD.chamber;
    for (const m of state.dust) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < ch.top) m.y = ch.bottom - 4;
      if (m.x < ch.left) m.x = ch.right - 4;
      if (m.x > ch.right) m.x = ch.left + 4;
    }

    // Animate particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(pt.drag, dt * 60);
      pt.vy *= Math.pow(pt.drag, dt * 60);
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    // Animate floating texts
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.vy *= 0.94;
      ft.life -= dt;
      if (ft.life <= 0) state.floatingTexts.splice(i, 1);
    }

    // Decay node & heat source timers
    for (const b of state.bolometers) {
      b.flash = Math.max(0, b.flash - dt * 2.2);
      b.shake = Math.max(0, b.shake - dt * 2.5);
    }
    for (const h of state.heatSources) {
      h.pulsePhase += dt * 3.1;
      if (h.revealTimer > 0) h.revealTimer = Math.max(0, h.revealTimer - dt);
    }
    for (const sl of state.surveyLines) {
      sl.flash = Math.max(0, sl.flash - dt * 1.4);
    }

    if (state.mode === "title") {
      // Gentle living mine animation behind title overlay
      state.rig.x = 640 + Math.sin(state.time * 0.45) * 190;
      state.rig.aimAngle = -Math.PI / 2 + Math.sin(state.time * 0.85) * 0.52;
      state.rig.lastBeam = computePilotBeam();
      return;
    }

    if (state.mode === "playing") {
      state.levelTime += dt;
      if (state.winDelay > 0) {
        state.winDelay -= dt;
        state.rig.lastBeam = computePilotBeam();
        if (state.winDelay <= 0) {
          if (state.levelIndex === 0) {
            state.mode = "level_win";
            openEndOverlay("level_win");
          } else {
            state.mode = "campaign_win";
            openEndOverlay("campaign_win");
          }
        }
        return;
      }

      updateTremors(dt);
      updatePlayer(dt);
      state.rig.lastBeam = computePilotBeam();
      updatePulses(dt);
    }
  }

  // ===== RENDERING HELPERS =====

  function drawPillars() {
    for (const p of state.pillars) {
      ctx.save();
      // Drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(p.x + 6, p.y + 8, p.w, p.h);

      // Chamfered basalt column
      const c = 10;
      ctx.beginPath();
      ctx.moveTo(p.x + c, p.y);
      ctx.lineTo(p.x + p.w - c, p.y);
      ctx.lineTo(p.x + p.w, p.y + c);
      ctx.lineTo(p.x + p.w, p.y + p.h - c);
      ctx.lineTo(p.x + p.w - c, p.y + p.h);
      ctx.lineTo(p.x + c, p.y + p.h);
      ctx.lineTo(p.x, p.y + p.h - c);
      ctx.lineTo(p.x, p.y + c);
      ctx.closePath();

      const grad = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h);
      grad.addColorStop(0, "#1d2c47");
      grad.addColorStop(0.5, "#111a2d");
      grad.addColorStop(1, "#0a1120");
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = "rgba(96, 178, 240, 0.34)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner cobalt mineral bevel lines
      ctx.strokeStyle = "rgba(73, 198, 255, 0.14)";
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x + 8, p.y + 8, p.w - 16, p.h - 16);

      // Subtle diagonal cobalt vein
      ctx.beginPath();
      ctx.moveTo(p.x + p.w * 0.2, p.y + p.h * 0.18);
      ctx.lineTo(p.x + p.w * 0.56, p.y + p.h * 0.48);
      ctx.lineTo(p.x + p.w * 0.36, p.y + p.h * 0.8);
      ctx.strokeStyle = "rgba(64, 172, 255, 0.28)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawTremorTracks() {
    for (const tr of state.tremors) {
      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255, 68, 115, 0.24)";

      if (tr.kind === "shear") {
        ctx.beginPath();
        ctx.moveTo(tr.x1, tr.y1);
        ctx.lineTo(tr.x2, tr.y2);
        ctx.stroke();
      } else if (tr.kind === "pendulum") {
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.05; a += 0.12) {
          const px = tr.cx + Math.cos(a) * tr.rx;
          const py = tr.cy + Math.sin(a * 2) * tr.ry;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      } else if (tr.kind === "sweeper") {
        ctx.beginPath();
        ctx.moveTo(tr.x1, tr.y1);
        ctx.lineTo(tr.x2, tr.y2);
        ctx.stroke();

        // Vertical plunge warning shaft before/during floor strike!
        if (tr.warning > 0.02) {
          ctx.setLineDash([6, 5]);
          const alpha = tr.dipActive ? 0.58 : 0.18 + tr.warning * 0.34;
          const grad = ctx.createLinearGradient(tr.x, tr.y1, tr.x, WORLD.rail.y + 12);
          grad.addColorStop(0, `rgba(255, 68, 115, ${alpha})`);
          grad.addColorStop(1, `rgba(255, 68, 115, ${alpha * 0.35})`);
          ctx.fillStyle = grad;
          ctx.fillRect(tr.x - tr.r - 4, tr.y1, (tr.r + 4) * 2, WORLD.rail.y + 12 - tr.y1);

          ctx.strokeStyle = `rgba(255, 110, 148, ${alpha + 0.25})`;
          ctx.strokeRect(tr.x - tr.r - 4, tr.y1, (tr.r + 4) * 2, WORLD.rail.y + 12 - tr.y1);

          // Floor danger Chevron
          ctx.setLineDash([]);
          ctx.fillStyle = `rgba(255, 68, 115, ${0.45 + Math.sin(state.time * 24) * 0.35})`;
          ctx.font = "700 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.fillText("SURGE!", tr.x, WORLD.rail.y + 30);
        }
      }
      ctx.restore();
    }
  }

  function drawTremors() {
    for (const tr of state.tremors) {
      ctx.save();
      ctx.translate(tr.x, tr.y);

      // Pulsing magnetic shock ring
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 6.2 + tr.phase);
      ctx.beginPath();
      ctx.arc(0, 0, tr.r + 7 + pulse * 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 68, 115, ${0.28 + pulse * 0.28})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Rotating dashed containment hazard ring
      ctx.save();
      ctx.rotate(tr.rot);
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, tr.r + 3, 0, Math.PI * 2);
      ctx.strokeStyle = tr.stagger > 0 ? "#ffd4e0" : "#ff4d7d";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Jagged lodestone ore core
      ctx.rotate(-tr.rot * 0.65);
      ctx.beginPath();
      const spikes = 7;
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i * Math.PI) / spikes;
        const rad = i % 2 === 0 ? tr.r * 0.92 : tr.r * 0.58;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, tr.r);
      coreGrad.addColorStop(0, "#ffe4ee");
      coreGrad.addColorStop(0.42, "#ff3b77");
      coreGrad.addColorStop(1, "#4c0f38");
      ctx.fillStyle = coreGrad;
      ctx.fill();
      ctx.strokeStyle = "#ff9aba";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.restore();

      // Micro badge
      ctx.save();
      ctx.font = "700 9px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255, 165, 190, 0.85)";
      ctx.fillText(tr.label, tr.x, tr.y - tr.r - 12);
      ctx.restore();
    }
  }

  function drawHeatSources() {
    for (const h of state.heatSources) {
      const pulse = 0.5 + 0.5 * Math.sin(h.pulsePhase);

      if (h.mapped) {
        // Permanently mapped geothermal pocket!
        ctx.save();
        ctx.translate(h.x, h.y);

        // Outer cobalt surveyor ring
        ctx.beginPath();
        ctx.arc(0, 0, h.r + 12 + pulse * 4, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 190, 74, 0.42)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Molten amber core
        const g = ctx.createRadialGradient(0, 0, 3, 0, 0, h.r + 4);
        g.addColorStop(0, "#fff5cc");
        g.addColorStop(0.42, "#ffbe4a");
        g.addColorStop(0.82, "#e8641e");
        g.addColorStop(1, "rgba(232, 100, 30, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, h.r + 4, 0, Math.PI * 2);
        ctx.fill();

        // Crisp survey crosshair reticle
        ctx.strokeStyle = "#ffe5a3";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, h.r - 2, 0, Math.PI * 2);
        ctx.stroke();
        for (const [ax, ay] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ]) {
          ctx.beginPath();
          ctx.moveTo(ax * (h.r - 7), ay * (h.r - 7));
          ctx.lineTo(ax * (h.r + 8), ay * (h.r + 8));
          ctx.stroke();
        }

        // Temperature readout label
        ctx.font = "700 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#ffe296";
        ctx.fillText(`${h.code} • ${h.tempC}°C`, 0, h.r + 22);
        ctx.restore();
      } else if (h.revealTimer > 0) {
        // Temporary thermal echo revealed by a near-miss graze!
        const a = clamp(h.revealTimer / 2.25, 0, 1);
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, h.r + 4 + (1 - a) * 14, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 190, 74, ${a * 0.85})`;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(0, 0, h.r * 0.65, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 152, 56, ${a * 0.38})`;
        ctx.fill();

        ctx.font = "700 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = `rgba(255, 214, 130, ${a})`;
        ctx.fillText("ECHO", 0, 4);
        ctx.restore();
      } else if (h.grazeGlow > 0.16) {
        // Subtle live thermal mirage ripple when beam sweeps close!
        const a = (h.grazeGlow - 0.16) * 0.55;
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.beginPath();
        ctx.arc(0, 0, h.r + pulse * 10, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 180, 70, ${a})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawBolometers() {
    for (const b of state.bolometers) {
      const calibrated = b.matchedCount >= 1;
      const sx = b.shake > 0 ? Math.sin(state.time * 55) * 4 * b.shake : 0;
      const sy = b.shake > 0 ? Math.cos(state.time * 48) * 3 * b.shake : 0;

      ctx.save();
      ctx.translate(b.x + sx, b.y + sy);

      // Pulsing resonance ring if live beam is locked with a hidden heat source!
      if (b.lockedPreview) {
        const rp = 0.5 + 0.5 * Math.sin(state.time * 12);
        ctx.beginPath();
        ctx.arc(0, 0, b.r + 12 + rp * 7, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 206, 84, ${0.62 + rp * 0.3})`;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      } else if (!calibrated) {
        // Gentle guiding ring reminding player this node still needs calibration
        const gp = 0.5 + 0.5 * Math.sin(state.time * 3.2);
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, b.r + 9 + gp * 3, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(73, 198, 255, ${0.26 + gp * 0.2})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      // Mount bracket up toward chamber ceiling
      ctx.fillStyle = "#16243d";
      ctx.fillRect(-10, -b.r - 18, 20, 20);
      ctx.strokeStyle = "rgba(96, 178, 240, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-10, -b.r - 18, 20, 20);

      // Octagonal cobalt-alloy housing
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(a) * b.r;
        const py = Math.sin(a) * b.r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      const grad = ctx.createRadialGradient(0, -4, 4, 0, 0, b.r);
      if (b.lockedPreview || b.flash > 0.2) {
        grad.addColorStop(0, "#fff4c2");
        grad.addColorStop(0.55, "#ffb63b");
        grad.addColorStop(1, "#453017");
      } else if (calibrated) {
        grad.addColorStop(0, "#9be8ff");
        grad.addColorStop(0.52, "#1f78c4");
        grad.addColorStop(1, "#0d2038");
      } else {
        grad.addColorStop(0, "#356191");
        grad.addColorStop(0.65, "#152b4a");
        grad.addColorStop(1, "#0b1629");
      }
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = b.lockedPreview
        ? "#ffdf78"
        : calibrated
          ? "#6fd8ff"
          : "rgba(115, 194, 250, 0.55)";
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Inner bolometer thermal flux arc gauge
      const startA = Math.PI * 0.78;
      const endA = Math.PI * 2.22;
      ctx.beginPath();
      ctx.arc(0, 0, b.r - 8, startA, endA);
      ctx.strokeStyle = "rgba(12, 26, 48, 0.85)";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.stroke();

      const fillEnd = startA + (endA - startA) * clamp(b.needle, 0, 1);
      if (b.needle > 0.03) {
        ctx.beginPath();
        ctx.arc(0, 0, b.r - 8, startA, fillEnd);
        ctx.strokeStyle =
          b.needle > 0.88 ? "#ffda66" : b.needle > 0.4 ? "#ff9d3b" : "#49c6ff";
        ctx.lineWidth = 4.5;
        ctx.stroke();
      }

      // Analog needle
      const nAng = startA + (endA - startA) * clamp(b.needle, 0, 1);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(nAng) * (b.r - 11), Math.sin(nAng) * (b.r - 11));
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Center rivet
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "#e6f5ff";
      ctx.fill();

      // Node label & flux % readout
      ctx.font = "800 10px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = b.lockedPreview ? "#ffe078" : calibrated ? "#82e1ff" : "#b8d6f2";
      ctx.fillText(b.label, 0, -b.r - 22);

      const fluxPct = Math.round(b.flux * 100);
      ctx.font = "700 10px ui-monospace, monospace";
      if (b.lockedPreview) {
        ctx.fillStyle = "#ffe078";
        ctx.fillText(`LOCK ${fluxPct}%`, 0, b.r + 16);
      } else if (fluxPct >= 8) {
        ctx.fillStyle = fluxPct >= 42 ? "#ffbe4a" : "#7fd3ff";
        ctx.fillText(`FLUX ${fluxPct}%`, 0, b.r + 16);
      } else {
        ctx.fillStyle = calibrated ? "#6fd8ff" : "rgba(155, 190, 224, 0.72)";
        ctx.fillText(calibrated ? `OK (${b.matchedCount})` : "WAIT", 0, b.r + 16);
      }

      ctx.restore();
    }
  }

  function drawSurveyLines() {
    for (const sl of state.surveyLines) {
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2 + sl.flash * 2.5;
      ctx.strokeStyle = `rgba(255, 198, 88, ${0.38 + sl.flash * 0.55})`;
      ctx.beginPath();
      ctx.moveTo(sl.x1, sl.y1);
      ctx.lineTo(sl.x2, sl.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPilotBeam(beam) {
    if (!beam) return;
    ctx.save();
    const isLocked = beam.lockedMatch;
    const isWarm = beam.maxFlux > 0.25 && beam.hitType === "bolometer";

    // Soft outer glow beam
    ctx.beginPath();
    ctx.moveTo(beam.ox, beam.oy);
    ctx.lineTo(beam.ex, beam.ey);
    ctx.lineWidth = isLocked ? 9 : isWarm ? 6 : 4;
    ctx.strokeStyle = isLocked
      ? "rgba(255, 206, 84, 0.28)"
      : isWarm
        ? "rgba(255, 160, 62, 0.22)"
        : "rgba(73, 198, 255, 0.14)";
    ctx.stroke();

    // Crisp dashed sightline core
    ctx.setLineDash(isLocked ? [] : [9, 7]);
    ctx.lineDashOffset = -state.time * 42;
    ctx.beginPath();
    ctx.moveTo(beam.ox, beam.oy);
    ctx.lineTo(beam.ex, beam.ey);
    ctx.lineWidth = isLocked ? 2.6 : 1.7;
    ctx.strokeStyle =
      beam.hitType === "tremor"
        ? "rgba(255, 84, 132, 0.85)"
        : isLocked
          ? "rgba(255, 224, 118, 0.96)"
          : isWarm
            ? "rgba(255, 186, 86, 0.78)"
            : "rgba(105, 212, 255, 0.62)";
    ctx.stroke();
    ctx.setLineDash([]);

    // Endpoint contact dot
    ctx.beginPath();
    ctx.arc(beam.ex, beam.ey, isLocked ? 6 : 3.8, 0, Math.PI * 2);
    ctx.fillStyle =
      beam.hitType === "tremor"
        ? "#ff4473"
        : isLocked
          ? "#ffdf78"
          : "#78d9ff";
    ctx.fill();

    // Extra spark if tremor blocks the sightline
    if (beam.hitType === "tremor") {
      ctx.font = "800 10px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ff82a4";
      ctx.fillText("JAMMED", beam.ex, beam.ey + 18);
    }
    ctx.restore();
  }

  function drawPulses() {
    for (const p of state.pulses) {
      ctx.save();
      // Glowing trail
      if (p.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let i = 1; i < p.trail.length; i++) {
          ctx.lineTo(p.trail[i].x, p.trail[i].y);
        }
        ctx.strokeStyle = p.hitCores.length > 0 ? "rgba(255, 206, 84, 0.78)" : "rgba(95, 214, 255, 0.72)";
        ctx.lineWidth = 6.5;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      // Pulse bolt halo & core
      const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 20);
      if (p.hitCores.length > 0) {
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.35, "#ffdf73");
        g.addColorStop(1, "rgba(255, 160, 40, 0)");
      } else {
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.35, "#5ce0ff");
        g.addColorStop(1, "rgba(45, 155, 255, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawGantryAndRig() {
    const ch = WORLD.chamber;
    const ry = WORLD.rail.y;

    // Gantry rail beam
    ctx.save();
    ctx.fillStyle = "#182b48";
    ctx.fillRect(ch.left + 12, ry - 4, ch.right - ch.left - 24, 10);
    ctx.fillStyle = "rgba(95, 205, 255, 0.38)";
    ctx.fillRect(ch.left + 12, ry - 3, ch.right - ch.left - 24, 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(ch.left + 12, ry + 5, ch.right - ch.left - 24, 3);

    // Rail end stops
    for (const sx of [WORLD.rail.minX - 28, WORLD.rail.maxX + 16]) {
      ctx.fillStyle = "#263c5e";
      ctx.fillRect(sx, ry - 12, 12, 24);
      ctx.strokeStyle = "#5cbfff";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sx, ry - 12, 12, 24);
    }

    // Player Radiant Sensor Rig
    const r = state.rig;
    const blinkSkip = r.invuln > 0 && Math.floor(state.time * 16) % 2 === 0;
    if (!blinkSkip) {
      ctx.save();
      ctx.translate(r.x, ry);

      // Carriage base chassis
      ctx.fillStyle = "#1e365c";
      ctx.strokeStyle = r.invuln > 0 ? "#ff668e" : "#69cfff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-28, -14, 56, 22, 5);
      ctx.fill();
      ctx.stroke();

      // Wheels
      for (const wx of [-18, 18]) {
        ctx.beginPath();
        ctx.arc(wx, 9, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#0e1b30";
        ctx.fill();
        ctx.strokeStyle = "#62b5f0";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Copper-amber power coil lights
      ctx.fillStyle = state.pulses.length > 0 ? "#ffbe4a" : "#49c6ff";
      ctx.fillRect(-10, -7, 20, 5);

      ctx.restore();

      // Rotating emitter dish turret at (r.x, r.y)
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.aimAngle);
      const kick = -r.recoil * 7;

      // Barrel / sensor emitter array
      ctx.fillStyle = "#294d7e";
      ctx.strokeStyle = "#8ce0ff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(kick - 8, -9, 32, 18, 4);
      ctx.fill();
      ctx.stroke();

      // Emitter parabolic lens tip
      ctx.fillStyle = state.rig.lastBeam?.lockedMatch ? "#ffdf78" : "#6ee2ff";
      ctx.beginPath();
      ctx.arc(kick + 24, 0, 6.2, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();

      // Core pivot ring
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fillStyle = "#162945";
      ctx.fill();
      ctx.strokeStyle = "#76d7ff";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = state.rig.lastBeam?.lockedMatch ? "#ffdf78" : "#49c6ff";
      ctx.fill();
      ctx.restore();
    }

    // Compact angle telemetry next to rig
    const deg = Math.round(-r.aimAngle * (180 / Math.PI));
    ctx.font = "700 10px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(150, 212, 255, 0.78)";
    ctx.fillText(`${deg}°`, r.x, ry + 34);

    ctx.restore();
  }

  // Dynamic darkness layer carved with destination-out lighting cones & halos
  function renderDarkness(beam) {
    const W = WORLD.width;
    const H = WORLD.height;
    const ch = WORLD.chamber;
    const lg = lightCtx;

    lg.clearRect(0, 0, W, H);
    lg.save();
    lg.beginPath();
    lg.rect(ch.left, ch.top, ch.right - ch.left, ch.bottom - ch.top);
    lg.clip();

    // Dark chamber fog (brightens slightly on victory!)
    const darkness = state.winDelay > 0
      ? lerp(state.level.ambientDarkness, 0.16, 1 - state.winDelay / 1.05)
      : state.level.ambientDarkness;
    lg.fillStyle = `rgba(3, 6, 14, ${darkness})`;
    lg.fillRect(ch.left, ch.top, ch.right - ch.left, ch.bottom - ch.top);

    lg.globalCompositeOperation = "destination-out";

    // Cut light cone sweeping from Radiant Sensor Rig
    const rigG = lg.createRadialGradient(state.rig.x, state.rig.y, 12, state.rig.x, state.rig.y, 165);
    rigG.addColorStop(0, "rgba(0,0,0,1)");
    rigG.addColorStop(1, "rgba(0,0,0,0)");
    lg.fillStyle = rigG;
    lg.beginPath();
    lg.arc(state.rig.x, state.rig.y, 165, 0, Math.PI * 2);
    lg.fill();

    if (beam) {
      const coneSpread = 0.24;
      const len = Math.min(beam.len + 70, 680);
      lg.save();
      lg.translate(beam.ox, beam.oy);
      lg.rotate(state.rig.aimAngle);
      const cg = lg.createLinearGradient(0, 0, len, 0);
      cg.addColorStop(0, "rgba(0,0,0,0.92)");
      cg.addColorStop(0.65, "rgba(0,0,0,0.52)");
      cg.addColorStop(1, "rgba(0,0,0,0)");
      lg.fillStyle = cg;
      lg.beginPath();
      lg.moveTo(0, -14);
      lg.lineTo(len, -Math.tan(coneSpread) * len);
      lg.lineTo(len, Math.tan(coneSpread) * len);
      lg.lineTo(0, 14);
      lg.closePath();
      lg.fill();
      lg.restore();
    }

    // Lantern glow around bolometer array nodes
    for (const b of state.bolometers) {
      const rad = b.matchedCount >= 1 || b.lockedPreview ? 155 : 112;
      const bg = lg.createRadialGradient(b.x, b.y, 10, b.x, b.y, rad);
      bg.addColorStop(0, "rgba(0,0,0,0.96)");
      bg.addColorStop(1, "rgba(0,0,0,0)");
      lg.fillStyle = bg;
      lg.beginPath();
      lg.arc(b.x, b.y, rad, 0, Math.PI * 2);
      lg.fill();
    }

    // Warm illumination around mapped or echoed heat sources
    for (const h of state.heatSources) {
      if (h.mapped || h.revealTimer > 0) {
        const rad = h.mapped ? 148 : 88;
        const alpha = h.mapped ? 0.96 : clamp(h.revealTimer / 1.5, 0, 0.72);
        const hg = lg.createRadialGradient(h.x, h.y, 8, h.x, h.y, rad);
        hg.addColorStop(0, `rgba(0,0,0,${alpha})`);
        hg.addColorStop(1, "rgba(0,0,0,0)");
        lg.fillStyle = hg;
        lg.beginPath();
        lg.arc(h.x, h.y, rad, 0, Math.PI * 2);
        lg.fill();
      }
    }

    // Magnetic tremor faint crimson glow hole so hazards are always 100% readable
    for (const tr of state.tremors) {
      const tg = lg.createRadialGradient(tr.x, tr.y, 6, tr.x, tr.y, 98);
      tg.addColorStop(0, "rgba(0,0,0,0.88)");
      tg.addColorStop(1, "rgba(0,0,0,0)");
      lg.fillStyle = tg;
      lg.beginPath();
      lg.arc(tr.x, tr.y, 98, 0, Math.PI * 2);
      lg.fill();
    }

    // Live pulse bolt light
    for (const p of state.pulses) {
      const pg = lg.createRadialGradient(p.x, p.y, 4, p.x, p.y, 118);
      pg.addColorStop(0, "rgba(0,0,0,1)");
      pg.addColorStop(1, "rgba(0,0,0,0)");
      lg.fillStyle = pg;
      lg.beginPath();
      lg.arc(p.x, p.y, 118, 0, Math.PI * 2);
      lg.fill();
    }

    lg.restore();
    ctx.drawImage(lightCanvas, 0, 0);
  }

  function drawParticlesAndText() {
    // Dust motes
    for (const m of state.dust) {
      ctx.fillStyle = m.warm
        ? `rgba(255, 198, 108, ${m.alpha})`
        : `rgba(110, 206, 255, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sparks
    for (const pt of state.particles) {
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.45 + 0.55 * a), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating combat / refund texts
    for (const ft of state.floatingTexts) {
      const a = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `900 ${Math.round(14 * ft.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(3, 8, 18, 0.85)";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function drawHUD() {
    const W = WORLD.width;
    const mapped = state.heatSources.filter((h) => h.mapped).length;
    const totalSources = state.heatSources.length;
    const calNodes = state.bolometers.filter((b) => b.matchedCount >= 1).length;
    const totalNodes = state.bolometers.length;

    // Left HUD cluster: Level badge
    ctx.save();
    ctx.fillStyle = "rgba(10, 22, 42, 0.84)";
    ctx.strokeStyle = "rgba(73, 198, 255, 0.35)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(72, 18, 210, 48, 7);
    ctx.fill();
    ctx.stroke();

    ctx.font = "800 10px ui-monospace, monospace";
    ctx.fillStyle = state.level.id === 1 ? "#5ecbff" : "#ff6b98";
    ctx.textAlign = "left";
    ctx.fillText(`LEVEL ${state.level.id} // ${state.level.code}`, 86, 36);

    ctx.font = "800 15px \"Segoe UI\", system-ui, sans-serif";
    ctx.fillStyle = "#eef6ff";
    ctx.fillText(state.level.name, 86, 55);

    // Center-left: MOVE BUDGET with pips & live refund pulse
    const moveBoxX = 296;
    const pulseTint =
      state.movePulse > 0
        ? `rgba(73, 198, 255, ${0.4 + state.movePulse * 0.5})`
        : state.movePulse < 0
          ? `rgba(255, 68, 115, ${0.4 + Math.abs(state.movePulse) * 0.5})`
          : "rgba(73, 198, 255, 0.32)";

    ctx.fillStyle = "rgba(10, 22, 42, 0.84)";
    ctx.strokeStyle = pulseTint;
    ctx.lineWidth = state.movePulse !== 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(moveBoxX, 18, 224, 48, 7);
    ctx.fill();
    ctx.stroke();

    ctx.font = "800 10px ui-monospace, monospace";
    ctx.fillStyle = "#98b8d8";
    ctx.fillText("MOVE BUDGET (EXACT = +1)", moveBoxX + 14, 35);

    const pipW = 20;
    const pipGap = 6;
    for (let i = 0; i < state.maxMoves; i++) {
      const px = moveBoxX + 14 + i * (pipW + pipGap);
      const py = 43;
      const active = i < state.moves;
      ctx.fillStyle = active
        ? state.moves <= 1
          ? "#ff4c7a"
          : state.movePulse > 0.1
            ? "#ffda66"
            : "#49c6ff"
        : "rgba(35, 58, 92, 0.55)";
      ctx.beginPath();
      ctx.roundRect(px, py, pipW, 13, 3);
      ctx.fill();
    }
    ctx.font = "900 18px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = state.moves <= 1 ? "#ff6890" : "#ffffff";
    ctx.fillText(`${state.moves}/${state.maxMoves}`, moveBoxX + 210, 56);

    // Center-right: Heat Sources & Bolometer Nodes counters
    const objX = 534;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(10, 22, 42, 0.84)";
    ctx.strokeStyle = "rgba(255, 190, 74, 0.34)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(objX, 18, 240, 48, 7);
    ctx.fill();
    ctx.stroke();

    ctx.font = "800 10px ui-monospace, monospace";
    ctx.fillStyle = "#c9b388";
    ctx.fillText("HEAT SOURCES", objX + 14, 35);
    ctx.font = "900 18px ui-monospace, monospace";
    ctx.fillStyle = mapped === totalSources ? "#70f2b5" : "#ffca61";
    ctx.fillText(`${mapped}/${totalSources}`, objX + 14, 56);

    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(objX + 122, 26);
    ctx.lineTo(objX + 122, 58);
    ctx.stroke();

    ctx.font = "800 10px ui-monospace, monospace";
    ctx.fillStyle = "#98b8d8";
    ctx.fillText("BOLOMETERS", objX + 136, 35);
    ctx.font = "900 18px ui-monospace, monospace";
    ctx.fillStyle = calNodes === totalNodes ? "#70f2b5" : "#5ed2ff";
    ctx.fillText(`${calNodes}/${totalNodes}`, objX + 136, 56);

    // Right status box: Score & Hazard indicator
    const scX = 788;
    ctx.fillStyle = "rgba(10, 22, 42, 0.84)";
    ctx.strokeStyle =
      state.tremors.length > 0 ? "rgba(255, 68, 115, 0.42)" : "rgba(73, 198, 255, 0.32)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(scX, 18, 286, 48, 7);
    ctx.fill();
    ctx.stroke();

    ctx.font = "800 10px ui-monospace, monospace";
    ctx.fillStyle = "#98b8d8";
    ctx.fillText("SCORE", scX + 14, 35);
    ctx.font = "900 18px ui-monospace, monospace";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(String(state.score).padStart(5, "0"), scX + 14, 56);

    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(scX + 114, 26);
    ctx.lineTo(scX + 114, 58);
    ctx.stroke();

    ctx.font = "800 10px ui-monospace, monospace";
    ctx.fillStyle = state.tremors.length > 0 ? "#ff7fa2" : "#78d9ff";
    ctx.fillText("TREMOR STATUS", scX + 128, 35);
    ctx.font = "800 13px \"Segoe UI\", system-ui, sans-serif";
    ctx.fillStyle = state.tremors.length > 0 ? "#ff4e7d" : "#6ce4b2";
    ctx.fillText(
      state.tremors.length > 0 ? "ACTIVE — EVADE!" : "CALM CHAMBER",
      scX + 128,
      54
    );

    // Bottom concise diegetic control bar + live lock prompt
    ctx.font = "700 11.5px ui-monospace, monospace";
    ctx.textAlign = "center";
    const lockActive = state.rig.lastBeam?.lockedMatch;
    if (lockActive && state.mode === "playing") {
      ctx.fillStyle = "#ffdf78";
      ctx.fillText(
        "● THERMAL RESONANCE LOCKED — CLICK OR PRESS [SPACE] FOR EXACT MATCH (+1 REFUND)",
        W * 0.5,
        668
      );
    } else {
      ctx.fillStyle = "rgba(155, 192, 224, 0.85)";
      ctx.fillText(
        "A/D or ←/→ SLIDE RIG   •   MOUSE or W/S/↑/↓ AIM   •   CLICK / SPACE FIRE PULSE   •   R RESTART",
        W * 0.5,
        668
      );
    }

    // Subtle tip strip below controls
    ctx.font = "600 11px \"Segoe UI\", system-ui, sans-serif";
    ctx.fillStyle = "rgba(116, 152, 188, 0.72)";
    const tipIndex = Math.floor(state.time / 5.5) % state.level.tips.length;
    ctx.fillText(state.level.tips[tipIndex], W * 0.5, 694);

    // Transient center announcement banner (level start / win pulse)
    if (state.banner.timer > 0 && state.mode === "playing") {
      const progress = 1 - state.banner.timer / state.banner.maxTimer;
      const alpha = progress < 0.14 ? progress / 0.14 : state.banner.timer < 0.45 ? state.banner.timer / 0.45 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = "rgba(6, 14, 28, 0.82)";
      ctx.strokeStyle = state.banner.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(W * 0.5 - 240, 96, 480, 56, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.font = "900 18px \"Segoe UI\", system-ui, sans-serif";
      ctx.fillStyle = state.banner.color;
      ctx.fillText(state.banner.text, W * 0.5, 121);
      ctx.font = "600 11.5px ui-monospace, monospace";
      ctx.fillStyle = "#cfe3f8";
      ctx.fillText(state.banner.sub, W * 0.5, 140);
      ctx.restore();
    }

    ctx.restore();
  }

  function render() {
    ctx.save();
    if (state.shake > 0.2) {
      const sx = (Math.random() - 0.5) * state.shake * 1.4;
      const sy = (Math.random() - 0.5) * state.shake * 1.4;
      ctx.translate(sx, sy);
    }

    // 1. Cached deep-crust cobalt cavern backdrop
    ctx.drawImage(backdropCanvas, 0, 0);

    // 2. Tremor telegraph tracks & survey lines
    drawTremorTracks();
    drawSurveyLines();

    // 3. Static basalt pillars & live heat sources (hidden pockets draw only echoes/ripples)
    drawPillars();
    drawHeatSources();

    // 4. Pilot sightline beam
    drawPilotBeam(state.rig.lastBeam);

    // 5. Dynamic darkness lighting mask
    renderDarkness(state.rig.lastBeam);

    // 6. Emissive foreground sprites drawn crisp above darkness
    drawHeatSources();
    drawBolometers();
    drawTremors();
    drawPulses();
    drawGantryAndRig();
    drawParticlesAndText();

    // 7. Screen flash feedback
    if (state.flashAlpha > 0.01) {
      ctx.fillStyle = state.flashColor;
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);
      ctx.globalAlpha = 1;
    }

    // 8. Crisp diegetic HUD
    drawHUD();

    ctx.restore();
  }

  // ===== INPUT BINDINGS =====

  function toWorldCoords(evt) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) / rect.width) * WORLD.width,
      y: ((evt.clientY - rect.top) / rect.height) * WORLD.height
    };
  }

  canvas.addEventListener("pointermove", (evt) => {
    const pt = toWorldCoords(evt);
    state.rig.mouseX = pt.x;
    state.rig.mouseY = pt.y;
    state.rig.useMouse = true;
  });

  canvas.addEventListener("pointerdown", (evt) => {
    if (evt.button !== 0) return;
    audio.unlock();
    const pt = toWorldCoords(evt);
    state.rig.mouseX = pt.x;
    state.rig.mouseY = pt.y;
    state.rig.useMouse = true;
    state.rig.aimAngle = clamp(
      Math.atan2(pt.y - state.rig.y, pt.x - state.rig.x),
      -Math.PI + 0.16,
      -0.16
    );
    if (state.mode === "playing") {
      firePulse();
    }
  });

  window.addEventListener("keydown", (evt) => {
    const code = evt.code;
    if (
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(code)
    ) {
      evt.preventDefault();
    }
    state.keys[code] = true;

    if (code === "KeyM") {
      audio.unlock();
      const muted = audio.toggleMute();
      iconAudioOn.classList.toggle("hidden", muted);
      iconAudioOff.classList.toggle("hidden", !muted);
      return;
    }

    if (code === "KeyR" && state.mode !== "title") {
      startGame(state.levelIndex, false);
      return;
    }

    if (code === "Digit1") {
      startGame(0, false);
      return;
    }
    if (code === "Digit2") {
      startGame(1, false);
      return;
    }

    if (code === "Space" || code === "Enter") {
      audio.unlock();
      if (state.mode === "title") {
        startGame(0, false);
      } else if (state.mode === "playing" && !evt.repeat) {
        firePulse();
      } else if (state.mode === "level_win") {
        startGame(1, true);
      } else if (state.mode === "campaign_win") {
        startGame(0, false);
      } else if (state.mode === "lose") {
        startGame(state.levelIndex, false);
      }
    }
  });

  window.addEventListener("keyup", (evt) => {
    state.keys[evt.code] = false;
  });

  window.addEventListener("blur", () => {
    state.keys = Object.create(null);
  });

  // UI Buttons
  btnStartL1.addEventListener("click", () => startGame(0, false));
  btnStartL2.addEventListener("click", () => startGame(1, false));
  btnRestart.addEventListener("click", () => {
    audio.unlock();
    if (state.mode === "title") startGame(0, false);
    else startGame(state.levelIndex, false);
  });
  btnMute.addEventListener("click", () => {
    audio.unlock();
    const muted = audio.toggleMute();
    iconAudioOn.classList.toggle("hidden", muted);
    iconAudioOff.classList.toggle("hidden", !muted);
  });

  // Fixed-safe RAF loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Expose tiny read-only hook for automated geometry inspection if needed
  window.__COBALT_STATE__ = state;

  loadLevel(0, false);
  requestAnimationFrame(loop);
})();
