import { CHECKPOINTS } from "./game.js";
import { worldForDate } from "./terrain.js";
import {
  SKIER_BACK_LEFT_ROWS,
  SKIER_BACK_PLANT_ROWS,
  SKIER_BACK_RIGHT_ROWS,
  SKIER_BACK_ROWS,
  SKIER_BACK_TUCK_ROWS,
  SKIER_BACK_WOBBLE2_ROWS,
  SKIER_BACK_WOBBLE_ROWS,
  SKIER_PALETTE,
  drawPixelSprite,
} from "./sprites.js";

export const SLOPE_W = 160;
export const SLOPE_H = 240;
const HORIZON = 98;

function px(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoother(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function hash2(seed, n) {
  let h = (seed ^ Math.imul(n + 1, 374761393)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawPine(ctx, x, y, scale, time) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x + 2 * s, y, 2 * s, s, time.snow);
  px(ctx, x + s, y + s, 4 * s, 2 * s, time.pine);
  px(ctx, x + s, y + s, s, 2 * s, time.pineDark);
  px(ctx, x, y + 3 * s, 6 * s, 2 * s, time.pine);
  px(ctx, x, y + 3 * s, s, 2 * s, time.pineDark);
  px(ctx, x + s, y + 5 * s, 4 * s, 2 * s, time.pine);
  px(ctx, x + 2 * s, y + 7 * s, 2 * s, 2 * s, "#6b3f24");
}

function drawLodge(ctx, x, y, scale) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y + 5 * s, 12 * s, 7 * s, "#6b3f24");
  px(ctx, x - s, y + 2 * s, 14 * s, 4 * s, "#8a3a32");
  px(ctx, x + 2 * s, y + 3 * s, 8 * s, s, "#f7fcff");
  px(ctx, x + 5 * s, y + 8 * s, 2 * s, 4 * s, "#ffd27a");
  px(ctx, x + 2 * s, y + 7 * s, 2 * s, 2 * s, "#7ee7f2");
  px(ctx, x + 8 * s, y + 7 * s, 2 * s, 2 * s, "#7ee7f2");
}

function drawLift(ctx, x, y, scale, sway) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y, s, 12 * s, "#8aa0b8");
  px(ctx, x - 6 * s, y + 2 * s, 14 * s, s, "#8aa0b8");
  px(ctx, x - 3 * s + sway, y + 3 * s, 3 * s, 3 * s, "#e85d4c");
  px(ctx, x + 3 * s - sway, y + 4 * s, 3 * s, 3 * s, "#2f6fbf");
}

function drawFlag(ctx, x, y, scale, wave, lit = true) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y, s, 11 * s, "#102033");
  const flap = wave ? s : 0;
  px(ctx, x + s, y, 6 * s + flap, 2 * s, lit ? "#e85d4c" : "#8aa0b8");
  px(ctx, x + s, y + 2 * s, 5 * s + flap, 2 * s, lit ? "#ffb347" : "#6d87a3");
  px(ctx, x + s, y + 4 * s, 4 * s, s, "#f7fcff");
}

function drawRock(ctx, x, y, scale, time) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y + s, 5 * s, 3 * s, "#6d7f90");
  px(ctx, x + s, y, 3 * s, 2 * s, time.snow);
}

function skierFrame(pose, lean, wobbleT) {
  if (pose === "wobble") return wobbleT % 2 < 1 ? SKIER_BACK_WOBBLE_ROWS : SKIER_BACK_WOBBLE2_ROWS;
  if (pose === "tuck") return SKIER_BACK_TUCK_ROWS;
  if (pose === "plant") return SKIER_BACK_PLANT_ROWS;
  if (lean < -0.22) return SKIER_BACK_LEFT_ROWS;
  if (lean > 0.22) return SKIER_BACK_RIGHT_ROWS;
  return SKIER_BACK_ROWS;
}

export function createSlopeScene() {
  const state = {
    canvas: null,
    ctx: null,
    world: worldForDate("2026-12-25"),
    mode: "idle",
    elevation: 0,
    t: 0,
    distance: 0,
    lean: 0,
    skierX: 0,
    wobble: 0,
    spray: [],
    flecks: [],
    reduced: false,
    frozen: false,
    raf: 0,
    running: false,
    last: 0,
    anim: null,
    flagWhip: 0,
  };

  function resizeCanvas(canvas) {
    const dpr = Math.max(1, Math.round(globalThis.devicePixelRatio || 1));
    const cssW = Math.max(1, canvas.clientWidth || SLOPE_W);
    const cssH = Math.max(1, canvas.clientHeight || SLOPE_H);
    const scale = Math.max(1, Math.floor(Math.min(cssW / SLOPE_W, cssH / SLOPE_H) * dpr) || 1);
    canvas.width = SLOPE_W * scale;
    canvas.height = SLOPE_H * scale;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    state.ctx = ctx;
    canvas.style.imageRendering = "pixelated";
  }

  function attach(canvas) {
    state.canvas = canvas;
    if (canvas) resizeCanvas(canvas);
  }

  function setWorld(date) {
    state.world = worldForDate(date);
    return state.world;
  }

  function sway() {
    return state.reduced ? 0 : Math.round(state.lean * 3);
  }

  function paintSky(ctx, time, dist) {
    const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 8);
    g.addColorStop(0, time.skyTop);
    g.addColorStop(0.55, time.skyMid);
    g.addColorStop(1, time.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SLOPE_W, HORIZON + 10);

    if (time.stars) {
      for (let i = 0; i < 36; i += 1) {
        const tw = Math.floor(dist / 8 + i) % 5 === 0;
        px(ctx, hash2(state.world.seed, i) * SLOPE_W, hash2(state.world.seed, i + 40) * 62, 1, 1, tw ? "#ffd27a" : "#f7fcff");
      }
    }
    if (time.aurora && !state.reduced) {
      for (let i = 0; i < 20; i += 1) {
        const x = 4 + i * 8;
        const y = 14 + Math.round(Math.sin(i * 0.55 + dist * 0.04) * 5);
        px(ctx, x, y, 7, 3, i % 2 ? "#3dd6c6" : "#7ee7f2");
        px(ctx, x + 2, y + 3, 5, 2, i % 3 ? "#9b7bff" : "#7ee7f2");
      }
    } else if (time.aurora) {
      for (let i = 0; i < 16; i += 1) px(ctx, 8 + i * 9, 18, 6, 2, "#3dd6c6");
    }

    const sunX = time.moon ? 122 : 26;
    const sunY = Math.round(16 + time.sunY * 46);
    for (let r = 9; r >= 5; r -= 2) {
      for (let a = 0; a < 12; a += 1) {
        const ang = (a / 12) * Math.PI * 2;
        if ((a + r) % 2) continue;
        px(ctx, sunX + 4 + Math.cos(ang) * r, sunY + 4 + Math.sin(ang) * r, 1, 1, time.sun);
      }
    }
    px(ctx, sunX, sunY, 9, 9, time.sun);
    px(ctx, sunX + 2, sunY - 2, 5, 2, time.sun);
    px(ctx, sunX + 2, sunY + 9, 5, 2, time.sun);
    if (time.moon) px(ctx, sunX + 3, sunY + 2, 4, 4, time.skyTop);

    const cloudShift = state.reduced ? 0 : (dist * 0.08) % 180;
    for (let i = 0; i < 3; i += 1) {
      const cx = ((hash2(state.world.seed, 80 + i) * 160 + cloudShift + i * 50) % 190) - 16;
      const cy = 22 + i * 10;
      px(ctx, cx, cy, 16, 4, time.cloud);
      px(ctx, cx + 4, cy - 2, 10, 3, time.cloud);
    }
  }

  function paintRange(ctx, time, dist, parallax, color, base, amp, snowCap) {
    const shift = dist * parallax;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON + 6);
    for (let x = 0; x <= SLOPE_W; x += 4) {
      const n =
        Math.sin((x + shift) * 0.045) * amp +
        Math.sin((x + shift) * 0.11) * amp * 0.45 +
        Math.sin((x + shift) * 0.23) * amp * 0.18;
      ctx.lineTo(x, base - n);
    }
    ctx.lineTo(SLOPE_W, HORIZON + 6);
    ctx.closePath();
    ctx.fill();
    if (!snowCap) return;
    for (let x = 2; x < SLOPE_W; x += 10) {
      const n = Math.sin((x + shift) * 0.045) * amp + Math.sin((x + shift) * 0.11) * amp * 0.4;
      px(ctx, x, base - n - 1, 5, 2, time.snow);
      px(ctx, x + 4, base - n + 1, 2, 3, time.haze);
    }
  }

  function trailCenter(z, dist, terrain) {
    const curve = Math.sin(dist * 0.03 + z * 2.4) * (4 + z * 16);
    const carve = state.lean * z * 10;
    return SLOPE_W / 2 + curve + carve + sway();
  }

  function paintSlope(ctx, time, dist, terrain) {
    for (let y = HORIZON; y < SLOPE_H; y += 1) {
      const z = (y - HORIZON) / (SLOPE_H - HORIZON);
      const persp = z * z;
      const world = dist * (0.28 + persp * 2.6);
      const half = (8 + persp * 74) * (terrain.width || 1);
      const cx = trailCenter(z, dist, terrain);
      const roller = Math.sin(world * 0.22 + z) * (0.4 + persp);
      px(ctx, 0, y, SLOPE_W, 1, time.snow);
      if (roller > 0.85) {
        px(ctx, 6, y, 10 + persp * 8, 1, time.snowShade);
        px(ctx, SLOPE_W - 18 - persp * 8, y, 10 + persp * 8, 1, time.snowShade);
      }
      const left = cx - half;
      px(ctx, left, y, half * 2, 1, "#ffffff");
      const grooves = 6;
      for (let g = 1; g < grooves; g += 1) {
        const gx = left + (half * 2 * g) / grooves;
        px(ctx, gx, y, 1, 1, time.snowShade);
      }
      if (terrain.ice && Math.floor(world) % 9 === 0) px(ctx, left + 4, y, 3, 1, "#c5e7f4");
      px(ctx, left, y, 1 + persp, 1, time.haze);
      px(ctx, cx + half - 1, y, 1 + persp, 1, time.haze);
      if (terrain.posts && Math.floor(world) % 22 === 0) {
        px(ctx, left - 2, y - 3 * persp, 1, 3 + persp * 3, "#e85d4c");
        px(ctx, cx + half + 1, y - 3 * persp, 1, 3 + persp * 3, "#2f6fbf");
      }
    }

    px(ctx, 0, HORIZON - 2, SLOPE_W, 8, time.haze);

    const pineCount = Math.round(12 * terrain.pines);
    for (let i = 0; i < pineCount; i += 1) {
      const side = i % 2 ? 1 : -1;
      const lane = hash2(state.world.seed, i + 11);
      const z = (lane + dist * 0.018) % 1;
      const y = HORIZON + 4 + z * z * 128;
      const scale = 0.7 + z * 3.4;
      const x = trailCenter(z, dist, terrain) + side * (16 + z * 58) - 3 * scale;
      px(ctx, x - 2, y + 2, 8 * scale, 2 + scale, time.snowShade);
      drawPine(ctx, x, y - 9 * scale, scale, time);
    }

    if (terrain.rocks) {
      for (let i = 0; i < 5; i += 1) {
        const z = (hash2(state.world.seed, 30 + i) + dist * 0.016) % 1;
        const y = HORIZON + 8 + z * z * 120;
        drawRock(ctx, 12 + i * 28, y, 0.8 + z * 2, time);
      }
    }

    const featureZ = (dist * 0.01) % 1;
    if (terrain.lodge) drawLodge(ctx, 10, HORIZON + 28 + featureZ * 20, 1.4 + featureZ);
    if (terrain.lift) drawLift(ctx, 128, HORIZON + 10, 1.2, Math.round(Math.sin(dist * 0.05) * 2));

    CHECKPOINTS.forEach((mark) => {
      if (mark.score === 0) return;
      const ahead = mark.score - state.elevation;
      if (ahead < -16 || ahead > 150) return;
      const z = clamp(1 - ahead / 150, 0.1, 1);
      const y = HORIZON + 6 + z * z * 78;
      const x = trailCenter(z, dist, terrain) + 22 * z;
      const whip = state.flagWhip > 0 && Math.abs(ahead) < 18;
      drawFlag(ctx, x, y, 1 + z * 1.8, whip || Math.floor(dist / 5) % 2 === 0, mark.score <= state.elevation + 8);
    });
  }

  function paintFlecks(ctx) {
    state.flecks.forEach((f) => px(ctx, f.x, f.y, f.s, 1, "#f7fcff"));
    state.spray.forEach((p) => px(ctx, p.x, p.y, p.s, p.s, "#f7fcff"));
  }

  function spawnSpray(count, dir) {
    if (state.reduced) return;
    for (let i = 0; i < count; i += 1) {
      state.spray.push({
        x: SLOPE_W / 2 + state.skierX + dir * (8 + i * 2),
        y: 206 + (i % 3),
        vx: dir * (0.8 + (i % 3) * 0.35),
        vy: -0.5 - (i % 4) * 0.25,
        life: 12 + (i % 6),
        s: i % 2 ? 2 : 1,
      });
    }
    if (state.spray.length > 56) state.spray.splice(0, state.spray.length - 56);
  }

  function spawnFlecks() {
    if (state.reduced || state.mode !== "carve") return;
    state.flecks.push({
      x: 10 + Math.random() * 140,
      y: HORIZON + 10 + Math.random() * 40,
      s: 2 + Math.floor(Math.random() * 4),
      v: 2.4,
    });
    if (state.flecks.length > 18) state.flecks.shift();
  }

  function stepFx() {
    state.spray = state.spray
      .map((p) => ({ ...p, x: p.x + p.vx, y: p.y + p.vy, life: p.life - 1, vy: p.vy + 0.08 }))
      .filter((p) => p.life > 0);
    state.flecks = state.flecks
      .map((f) => ({ ...f, y: f.y + f.v, x: f.x + sway() * 0.2 }))
      .filter((f) => f.y < SLOPE_H);
    if (state.flagWhip > 0) state.flagWhip -= 1;
  }

  function paintSkier(ctx) {
    let pose = "idle";
    if (state.mode === "wobble") pose = "wobble";
    else if (state.mode === "carve" && Math.abs(state.lean) < 0.25 && state.t > 0.2 && state.t < 0.8) pose = "tuck";
    else if (state.mode === "carve" && Math.abs(state.lean) > 0.85) pose = "plant";
    const rows = skierFrame(pose, state.lean, Math.floor(state.t * 12));
    const scale = 2;
    const x = Math.round(SLOPE_W / 2 - 13 * scale + state.skierX + sway());
    const y = Math.round(158 + state.wobble);
    drawPixelSprite(ctx, rows, SKIER_PALETTE, x, y, scale);
  }

  function mapPoint(score) {
    const t = clamp(score / 500, 0, 1);
    const x = 78 + Math.sin(t * Math.PI * 2.2) * 28;
    const y = 46 + t * 168;
    return { x, y, t };
  }

  function paintMap(ctx) {
    const time = state.world.time;
    paintSky(ctx, time, 0);
    paintRange(ctx, time, 0, 0.1, time.far, 62, 16, true);
    paintRange(ctx, time, 0, 0.2, time.mid, 84, 12, true);
    px(ctx, 0, 96, SLOPE_W, 144, time.snowShade);
    ctx.fillStyle = time.snow;
    ctx.beginPath();
    ctx.moveTo(70, 42);
    ctx.lineTo(18, 228);
    ctx.lineTo(148, 228);
    ctx.lineTo(96, 42);
    ctx.closePath();
    ctx.fill();
    px(ctx, 62, 36, 28, 10, time.snow);
    px(ctx, 70, 30, 14, 8, "#ffffff");

    ctx.strokeStyle = time.haze;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let score = 0; score <= 500; score += 10) {
      const p = mapPoint(score);
      if (score === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    CHECKPOINTS.forEach((mark) => {
      const p = mapPoint(mark.score);
      const lit = state.elevation >= mark.score || (mark.score === 0 && state.elevation >= 0);
      drawFlag(ctx, p.x + 6, p.y - 12, 1, false, lit || mark.score === 0);
      px(ctx, p.x - 2, p.y - 2, 4, 4, lit ? "#ffb347" : "#8aa0b8");
    });

    const here = mapPoint(state.elevation);
    px(ctx, here.x - 2, here.y - 6, 4, 3, "#1b3a4a");
    px(ctx, here.x - 3, here.y - 3, 6, 3, "#245ea8");
    px(ctx, here.x - 3, here.y, 6, 1, "#f7fcff");
    px(ctx, here.x + 4, here.y - 8, 1, 6, "#102033");
    px(ctx, here.x + 5, here.y - 8, 3, 2, "#e85d4c");
    drawLodge(ctx, 108, 206, 1.3);
  }

  function draw() {
    const ctx = state.ctx;
    if (!ctx || !state.canvas) return;
    ctx.imageSmoothingEnabled = false;
    if (state.mode === "map") {
      paintMap(ctx);
      return;
    }
    const time = state.world.time;
    const dist = state.distance;
    paintSky(ctx, time, dist);
    paintRange(ctx, time, dist, 0.08, time.far, 58, 18, true);
    paintRange(ctx, time, dist, 0.18, time.mid, 78, 14, true);
    paintRange(ctx, time, dist, 0.32, time.haze, 94, 8, false);
    paintSlope(ctx, time, dist, state.world.terrain);
    paintFlecks(ctx);
    paintSkier(ctx);
  }

  function finishAnim() {
    const anim = state.anim;
    state.anim = null;
    anim?.resolve?.(snapshot());
  }

  function stepAnim(dt) {
    const anim = state.anim;
    if (!anim || state.frozen) return;
    anim.elapsed += dt;
    const raw = anim.duration <= 0 ? 1 : clamp(anim.elapsed / anim.duration, 0, 1);
    const t = anim.freezeAt == null ? raw : anim.freezeAt;
    if (anim.kind === "carve") {
      const eased = smoother(t);
      state.t = t;
      state.distance = anim.base + eased * anim.travel * (state.reduced ? 0.35 : 1);
      const carve = Math.sin(eased * Math.PI * 3.4);
      state.lean = state.reduced ? carve * 0.4 : carve * 1.2;
      state.skierX = (state.reduced ? 7 : 24) * carve;
      state.elevation = anim.from + (anim.to - anim.from) * eased;
      if (!state.reduced && t > 0.08 && t < 0.92) {
        spawnSpray(2, carve >= 0 ? -1 : 1);
        spawnFlecks();
      }
    } else if (anim.kind === "wobble") {
      const damp = 1 - t;
      state.t = t;
      state.skierX = Math.sin(t * Math.PI * 8) * 11 * damp;
      state.wobble = Math.abs(Math.sin(t * Math.PI * 6)) * 4 * damp;
      state.lean = Math.sin(t * Math.PI * 8) * damp;
      if (!state.reduced && t < 0.7) spawnSpray(2, state.lean >= 0 ? 1 : -1);
    }
    if (anim.freezeAt != null) {
      state.frozen = true;
      finishAnim();
      return;
    }
    if (raw >= 1) {
      if (anim.kind === "carve") {
        state.elevation = anim.to;
        state.mode = "idle";
      } else {
        state.mode = "idle";
        state.wobble = 0;
        state.skierX = 0;
      }
      finishAnim();
    }
  }

  function tick(now) {
    state.raf = 0;
    if (!state.running) return;
    if (globalThis.document?.hidden || globalThis.document?.visibilityState === "hidden") {
      state.running = false;
      return;
    }
    const dt = state.last ? Math.min(32, now - state.last) : 16;
    state.last = now;
    if (!state.frozen) {
      if (state.mode === "idle" && !state.reduced) state.distance += dt * 0.014;
      if (state.mode === "idle") {
        state.lean = Math.sin(state.distance * 0.07) * 0.18;
        state.skierX = Math.sin(state.distance * 0.07) * 4;
      }
      stepAnim(dt);
      stepFx();
    }
    draw();
    if (state.running) state.raf = requestAnimationFrame(tick);
  }

  function start() {
    if (state.raf || globalThis.document?.hidden || globalThis.document?.visibilityState === "hidden") return;
    state.running = true;
    state.last = 0;
    state.raf = requestAnimationFrame(tick);
  }

  function stop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  function snapshot() {
    return {
      mode: state.mode,
      lean: state.lean,
      skierX: state.skierX,
      elevation: state.elevation,
      t: state.t,
      pose: state.mode === "wobble" ? "wobble" : state.lean < -0.22 ? "left" : state.lean > 0.22 ? "right" : "idle",
    };
  }

  function playCarve({ from, to, points, reduced = false, duration = 2400, freezeAt = null }) {
    state.reduced = reduced;
    state.mode = "carve";
    state.elevation = from;
    state.spray = [];
    state.flecks = [];
    state.frozen = false;
    state.flagWhip = 0;
    const travel = 90 + (Math.max(0, points) / 100) * 170;
    start();
    return new Promise((resolve) => {
      state.anim = {
        kind: "carve",
        from,
        to,
        base: from * 1.6,
        travel,
        duration: reduced ? 280 : duration,
        elapsed: 0,
        freezeAt,
        resolve,
      };
      if (freezeAt != null) {
        stepAnim(0);
        draw();
      }
    });
  }

  function playWobble({ reduced = false, duration = 1000, freezeAt = null } = {}) {
    state.reduced = reduced;
    state.mode = "wobble";
    state.frozen = false;
    start();
    return new Promise((resolve) => {
      state.anim = {
        kind: "wobble",
        duration: reduced ? 240 : duration,
        elapsed: 0,
        freezeAt,
        resolve,
      };
      if (freezeAt != null) {
        stepAnim(0);
        draw();
      }
    });
  }

  function whipFlag() {
    state.flagWhip = 28;
  }

  return {
    attach,
    setWorld,
    setIdle(elevation) {
      state.mode = "idle";
      state.elevation = elevation;
      state.wobble = 0;
      state.frozen = false;
      draw();
      start();
    },
    setMap(elevation) {
      state.mode = "map";
      state.elevation = elevation;
      state.frozen = true;
      stop();
      draw();
    },
    playCarve,
    playWobble,
    whipFlag,
    start,
    stop,
    pause: stop,
    resume: start,
    draw,
    snapshot,
    resize() {
      if (!state.canvas) return;
      resizeCanvas(state.canvas);
      draw();
    },
    getWorld: () => state.world,
  };
}

export function carveDurationMs(points, reduced = false) {
  if (reduced) return 280;
  const extra = (Math.max(25, points) / 100) * 400;
  return Math.round(2200 + extra);
}
