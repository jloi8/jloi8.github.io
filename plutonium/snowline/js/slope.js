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
  px(ctx, x - s, y + 8 * s, 8 * s, Math.max(1, s), time.snowShade);
  px(ctx, x + 2 * s, y, 3 * s, s, "#fff8e7");
  px(ctx, x + s, y + s, 5 * s, 2 * s, time.pine);
  px(ctx, x + 2 * s, y + s, 2 * s, s, "#fff8e7");
  px(ctx, x + s, y + s, s, 2 * s, time.pineDark);
  px(ctx, x, y + 3 * s, 7 * s, 2 * s, time.pine);
  px(ctx, x + s, y + 3 * s, 2 * s, s, "#fff8e7");
  px(ctx, x, y + 3 * s, s, 2 * s, time.pineDark);
  px(ctx, x + s, y + 5 * s, 5 * s, 2 * s, time.pine);
  px(ctx, x + 3 * s, y + 7 * s, s, 2 * s, "#8a5a32");
}

function drawLodge(ctx, x, y, scale) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y + 5 * s, 12 * s, 7 * s, "#c4784a");
  px(ctx, x - s, y + 2 * s, 14 * s, 4 * s, "#ff6b9d");
  px(ctx, x + s, y + 2 * s, 12 * s, s, "#fff8e7");
  px(ctx, x + 5 * s, y + 8 * s, 2 * s, 4 * s, "#ffd94a");
  px(ctx, x + 2 * s, y + 7 * s, 2 * s, 2 * s, "#5ce1e6");
  px(ctx, x + 8 * s, y + 7 * s, 2 * s, 2 * s, "#5ce1e6");
}

function drawLift(ctx, x, y, scale, sway) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y, s, 12 * s, "#7c83fd");
  px(ctx, x - 6 * s, y + 2 * s, 14 * s, s, "#7c83fd");
  px(ctx, x - 3 * s + sway, y + 3 * s, 3 * s, 3 * s, "#ff6b9d");
  px(ctx, x + 3 * s - sway, y + 4 * s, 3 * s, 3 * s, "#5ce1e6");
}

function drawFlag(ctx, x, y, scale, wave, lit = true) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y, s, 11 * s, "#0e0929");
  const flap = wave ? s : 0;
  px(ctx, x + s, y, 6 * s + flap, 2 * s, lit ? "#ff6b9d" : "#8aa0b8");
  px(ctx, x + s, y + 2 * s, 5 * s + flap, 2 * s, lit ? "#ffd94a" : "#6d87a3");
  px(ctx, x + s, y + 4 * s, 4 * s, s, "#fff8e7");
}

function drawRock(ctx, x, y, scale, time) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y + s, 5 * s, 3 * s, "#8aa0b8");
  px(ctx, x + s, y + s, 3 * s, s, "#6d7f90");
  px(ctx, x + s, y, 3 * s, 2 * s, "#fff8e7");
}

function drawDrift(ctx, x, y, scale, time) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y + s, 8 * s, 2 * s, time.snowShade);
  px(ctx, x + s, y, 6 * s, 2 * s, "#fff8e7");
}

function drawMogul(ctx, x, y, scale, time) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y + s, 6 * s, 2 * s, time.snowShade);
  px(ctx, x + s, y, 4 * s, 2 * s, "#fff8e7");
}

function skierFrame(pose, lean, wobbleT) {
  if (pose === "wobble") return wobbleT % 2 < 1 ? SKIER_BACK_WOBBLE_ROWS : SKIER_BACK_WOBBLE2_ROWS;
  if (pose === "tuck" && Math.abs(lean) < 0.22) return SKIER_BACK_TUCK_ROWS;
  if (lean < -0.22) return SKIER_BACK_LEFT_ROWS;
  if (lean > 0.22) return SKIER_BACK_RIGHT_ROWS;
  if (pose === "plant") return SKIER_BACK_PLANT_ROWS;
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
    for (let i = 0; i < 4; i += 1) {
      const cx = ((hash2(state.world.seed, 80 + i) * 160 + cloudShift + i * 42) % 190) - 16;
      const cy = 18 + i * 9;
      px(ctx, cx + 2, cy, 14, 4, time.cloud);
      px(ctx, cx + 5, cy - 2, 9, 3, time.cloud);
      px(ctx, cx, cy + 1, 4, 3, time.cloud);
      px(ctx, cx + 14, cy + 1, 4, 3, time.cloud);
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

  function trailBend(z, dist) {
    const curve = state.world.curve || { amp: 20, freq: 2.2, phase: 0, hook: 0 };
    const along = dist * 0.014 + z * curve.freq * Math.PI + curve.phase;
    const wave = Math.sin(along) + Math.sin(along * 2 + curve.phase) * 0.22 * curve.hook;
    return wave * curve.amp * (0.22 + z * 0.95);
  }

  function trailCenter(z, dist, terrain) {
    const follow = trailBend(z, dist);
    const cam = trailBend(0.9, dist) * 0.7;
    const carve = state.lean * z * 5;
    return SLOPE_W / 2 + follow - cam + carve + sway() * 0.4;
  }

  function trailHeading(z, dist) {
    const here = trailBend(z, dist);
    const ahead = trailBend(Math.max(0.02, z - 0.16), dist);
    return clamp((ahead - here) / 12, -1.25, 1.25);
  }

  function trailHalf(z, terrain) {
    const persp = z * z;
    return (7 + persp * 62) * (terrain.width || 1);
  }

  function paintSlope(ctx, time, dist, terrain) {
    for (let y = HORIZON; y < SLOPE_H; y += 1) {
      const z = (y - HORIZON) / (SLOPE_H - HORIZON);
      const persp = z * z;
      const world = dist * (0.28 + persp * 2.6);
      const half = trailHalf(z, terrain);
      const cx = trailCenter(z, dist, terrain);
      px(ctx, 0, y, SLOPE_W, 1, time.snow);
      const left = cx - half;
      const width = half * 2;
      const edge = Math.max(2, Math.round(half * 0.18));
      px(ctx, left - 1, y, width + 2, 1, time.snowShade);
      px(ctx, left, y, width, 1, "#fff6e4");
      px(ctx, left + edge, y, Math.max(1, width - edge * 2), 1, "#fff8e7");
    }

    px(ctx, 0, HORIZON - 2, SLOPE_W, 7, time.haze);

    const forest = Math.round(16 * (terrain.pines || 1));
    for (let i = 0; i < forest; i += 1) {
      const z = 0.02 + (i / forest) * 0.2;
      const x = 4 + ((i * 17 + state.world.seed) % 148);
      const cx = trailCenter(z, dist, terrain);
      if (Math.abs(x - cx) < trailHalf(z, terrain) + 4) continue;
      drawPine(ctx, x, HORIZON - 2 + z * 18, 1, time);
    }

    const layers = [
      { count: Math.round(10 * terrain.pines), speed: 0.012, z0: 0.08, span: 0.42, scale: 0.8 },
      { count: Math.round(12 * terrain.pines), speed: 0.018, z0: 0.28, span: 0.5, scale: 1.5 },
      { count: Math.round(8 * terrain.pines), speed: 0.024, z0: 0.55, span: 0.42, scale: 2.4 },
    ];
    layers.forEach((layer, layerIndex) => {
      for (let i = 0; i < layer.count; i += 1) {
        const side = i % 2 ? 1 : -1;
        const lane = hash2(state.world.seed, 40 + layerIndex * 20 + i);
        const z = layer.z0 + (((i + 0.35) / layer.count + dist * layer.speed) % 1) * layer.span;
        const y = HORIZON + 6 + z * z * 126;
        const scale = layer.scale * (0.55 + z);
        const half = trailHalf(z, terrain);
        const x = trailCenter(z, dist, terrain) + side * (half + 8 + (i % 3) * 7 + z * 8) - 3 * scale;
        drawPine(ctx, x, y - 8 * scale, scale, time);
        if (lane > 0.62 && z < 0.7) {
          const scatter = trailCenter(z, dist, terrain) + side * (half + 22 + lane * 14);
          drawPine(ctx, scatter, y - 5 * scale, Math.max(1, scale * 0.65), time);
        }
      }
    });

    for (let i = 0; i < 7; i += 1) {
      const z = (hash2(state.world.seed, 70 + i) + dist * 0.015) % 1;
      const y = HORIZON + 10 + z * z * 118;
      const side = i % 2 ? 1 : -1;
      const x = trailCenter(z, dist, terrain) + side * (trailHalf(z, terrain) + 4);
      drawDrift(ctx, x - 4, y, 0.7 + z, time);
      if (i % 2 === 0) drawMogul(ctx, x + side * 8, y + 3, 0.6 + z, time);
    }

    if (terrain.rocks) {
      for (let i = 0; i < 6; i += 1) {
        const z = (hash2(state.world.seed, 30 + i) + dist * 0.016) % 1;
        const y = HORIZON + 8 + z * z * 120;
        const side = i % 2 ? 1 : -1;
        drawRock(ctx, trailCenter(z, dist, terrain) + side * (trailHalf(z, terrain) + 10), y, 0.7 + z * 1.6, time);
      }
    }

    const featureZ = (dist * 0.01) % 1;
    const lodgeX = trailCenter(0.28, dist, terrain) - trailHalf(0.28, terrain) - 22;
    const liftX = trailCenter(0.22, dist, terrain) + trailHalf(0.22, terrain) + 8;
    if (terrain.lodge || terrain.id === "bowl" || terrain.id === "ridge") {
      drawLodge(ctx, lodgeX, HORIZON + 24 + featureZ * 16, 1.1 + featureZ * 0.4);
    }
    if (terrain.lift || terrain.id === "pines") {
      drawLift(ctx, liftX, HORIZON + 8, 1.1, Math.round(Math.sin(dist * 0.05) * 2));
    }

    if (terrain.posts) {
      for (let i = 0; i < 4; i += 1) {
        const z = (0.18 + i * 0.2 + (dist * 0.01) % 0.2) % 1;
        const y = HORIZON + 8 + z * z * 110;
        const half = trailHalf(z, terrain);
        const cx = trailCenter(z, dist, terrain);
        drawFlag(ctx, cx - half - 2, y - 8, Math.max(1, z * 1.4), Math.floor(dist / 6) % 2 === 0, true);
        drawFlag(ctx, cx + half, y - 8, Math.max(1, z * 1.4), Math.floor(dist / 6) % 2 === 1, true);
      }
    }

    CHECKPOINTS.forEach((mark) => {
      if (mark.score === 0) return;
      const ahead = mark.score - state.elevation;
      if (ahead < -16 || ahead > 150) return;
      const z = clamp(1 - ahead / 150, 0.1, 1);
      const y = HORIZON + 6 + z * z * 78;
      const x = trailCenter(z, dist, terrain) + trailHalf(z, terrain) * 0.35;
      const whip = state.flagWhip > 0 && Math.abs(ahead) < 18;
      drawFlag(ctx, x, y, 1 + z * 1.6, whip || Math.floor(dist / 5) % 2 === 0, mark.score <= state.elevation + 8);
    });

    if (!state.reduced) {
      for (let i = 0; i < 12; i += 1) {
        if ((Math.floor(dist / 4) + i) % 3) continue;
        const x = hash2(state.world.seed, 200 + i) * SLOPE_W;
        const y = HORIZON + 16 + hash2(state.world.seed, 230 + i) * 150;
        px(ctx, x, y, 1, 1, i % 2 ? "#fff8e7" : "#5ce1e6");
      }
    }
  }

  function paintFlecks(ctx) {
    state.flecks.forEach((f) => px(ctx, f.x, f.y, f.s, 1, "#f7fcff"));
    state.spray.forEach((p) => px(ctx, p.x, p.y, p.s, p.s, p.s > 1 ? "#ffffff" : "#d7f3ff"));
  }

  function spawnSpray(count, dir) {
    if (state.reduced) return;
    const cx = trailCenter(0.72, state.distance, state.world.terrain);
    for (let i = 0; i < count; i += 1) {
      state.spray.push({
        x: cx + state.skierX + dir * (5 + i),
        y: 188 + (i % 3),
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
    const cx = trailCenter(0.72, state.distance, state.world.terrain);
    const x = Math.round(cx - 9 * scale + state.skierX);
    const y = Math.round(152 + state.wobble);
    const shade = state.world.time.snowShade;
    px(ctx, x + 8, y + 40, 20, 3, shade);
    px(ctx, x + 12, y + 39, 12, 5, shade);
    rows.forEach((line, row) => {
      for (let col = 0; col < line.length; col += 1) {
        const color = SKIER_PALETTE[line[col]];
        if (!color) continue;
        px(ctx, x + col * scale, y + row * scale, scale, scale, color);
      }
    });
    if (state.mode === "carve" && Math.abs(state.lean) > 0.35 && !state.reduced) {
      const outside = state.lean > 0 ? -1 : 1;
      const tailX = cx + state.skierX + outside * 10;
      for (let i = 0; i < 7; i += 1) {
        px(ctx, tailX + outside * i * 2, y + 36 - (i % 3), 2, 2, i % 2 ? "#ffffff" : "#d7f3ff");
      }
    }
  }

  function mapPoint(score) {
    const t = clamp(score / 500, 0, 1);
    const curve = state.world.curve || { amp: 20, freq: 2.2, phase: 0, hook: 0 };
    const along = t * curve.freq * Math.PI + curve.phase;
    const wave = Math.sin(along) + Math.sin(along * 2 + curve.phase) * 0.22 * curve.hook;
    const x = 80 + wave * (18 + curve.amp * 0.55);
    const y = 42 + t * 172;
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

    for (let i = 0; i < 16; i += 1) {
      const t = i / 15;
      const p = mapPoint(t * 500);
      const side = i % 2 ? 1 : -1;
      drawPine(ctx, p.x + side * 16 - 3, p.y - 8, 1, time);
    }

    ctx.strokeStyle = "#ff6b9d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let score = 0; score <= 500; score += 8) {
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
      const heading = trailHeading(0.7, state.distance);
      state.lean = clamp(heading * 0.35 + (state.reduced ? carve * 0.45 : carve * 1.05), -1.3, 1.3);
      state.skierX = (state.reduced ? 2 : 5) * carve;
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
      if (anim.kind === "carve" && Math.abs(state.lean) > 0.35 && !state.reduced) {
        spawnSpray(12, state.lean > 0 ? -1 : 1);
      }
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
        state.lean = trailHeading(0.7, state.distance);
        state.skierX = 0;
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
