import { hashString } from "./rng.js";

export const TIMES_OF_DAY = [
  {
    id: "dawn",
    name: "Dawn",
    skyTop: "#3a2a62",
    skyMid: "#e28aa8",
    skyBot: "#f7c7a8",
    sun: "#ffe0b0",
    sunY: 0.28,
    moon: false,
    stars: false,
    aurora: false,
    far: "#8aa0c4",
    mid: "#c9b4c8",
    snow: "#f4e8ef",
    snowShade: "#d7c4d4",
    pine: "#3d8f68",
    pineDark: "#246348",
    haze: "#e7b7c4",
    cloud: "#f7d7c8",
    uiSky: "linear-gradient(180deg, #3a2a62 0%, #c46a8a 42%, #f0b090 100%)",
    theme: "#3a2a62",
  },
  {
    id: "midday",
    name: "Midday",
    skyTop: "#4aa0e0",
    skyMid: "#7ec4f0",
    skyBot: "#d7eefc",
    sun: "#fff4b0",
    sunY: 0.12,
    moon: false,
    stars: false,
    aurora: false,
    far: "#8fb4cc",
    mid: "#c5dcea",
    snow: "#f7fcff",
    snowShade: "#d5e8f4",
    pine: "#3aa36a",
    pineDark: "#21724a",
    haze: "#d7eefc",
    cloud: "#f7fcff",
    uiSky: "linear-gradient(180deg, #4aa0e0 0%, #7ec4f0 46%, #d7eefc 100%)",
    theme: "#1d4f78",
  },
  {
    id: "golden",
    name: "Golden hour",
    skyTop: "#3a4a88",
    skyMid: "#f0a15a",
    skyBot: "#ffd27a",
    sun: "#ffe08a",
    sunY: 0.34,
    moon: false,
    stars: false,
    aurora: false,
    far: "#c48a62",
    mid: "#e0b080",
    snow: "#fff4e0",
    snowShade: "#f0d2a8",
    pine: "#3d8a52",
    pineDark: "#246038",
    haze: "#f0c090",
    cloud: "#ffe0b0",
    uiSky: "linear-gradient(180deg, #3a4a88 0%, #f0a15a 48%, #ffd27a 100%)",
    theme: "#3a2a18",
  },
  {
    id: "dusk",
    name: "Blue hour",
    skyTop: "#0e1a3a",
    skyMid: "#2a4a78",
    skyBot: "#6a8ab0",
    sun: "#f0c878",
    sunY: 0.4,
    moon: false,
    stars: true,
    aurora: false,
    far: "#4a6288",
    mid: "#7a94b4",
    snow: "#e4eef8",
    snowShade: "#b8cce0",
    pine: "#2a6a62",
    pineDark: "#184840",
    haze: "#6a8ab0",
    cloud: "#8aa0b8",
    uiSky: "linear-gradient(180deg, #0e1a3a 0%, #2a4a78 50%, #6a8ab0 100%)",
    theme: "#0e1a3a",
  },
  {
    id: "night",
    name: "Aurora night",
    skyTop: "#070d1c",
    skyMid: "#12243f",
    skyBot: "#1d3d66",
    sun: "#e8f0ff",
    sunY: 0.16,
    moon: true,
    stars: true,
    aurora: true,
    far: "#2a4060",
    mid: "#3d5a78",
    snow: "#d7e8f4",
    snowShade: "#9bb8cc",
    pine: "#1e4a48",
    pineDark: "#123230",
    haze: "#1d3d66",
    cloud: "#2a4060",
    uiSky: "linear-gradient(180deg, #070d1c 0%, #12243f 42%, #1d3d66 100%)",
    theme: "#070d1c",
  },
];

export const TERRAIN_KINDS = [
  { id: "glacier", name: "Glacier bowl", pines: 0.72, lodge: false, lift: true, ice: true, rocks: true, width: 1.15, posts: true },
  { id: "pines", name: "Pine valley", pines: 1.35, lodge: true, lift: false, ice: false, rocks: false, width: 0.82, posts: true },
  { id: "ridge", name: "Windy ridge", pines: 0.62, lodge: false, lift: false, ice: false, rocks: true, width: 0.7, posts: true },
  { id: "village", name: "Lodge run", pines: 1.05, lodge: true, lift: true, ice: false, rocks: false, width: 0.95, posts: true },
  { id: "bowl", name: "Wide bowl", pines: 0.88, lodge: false, lift: true, ice: false, rocks: false, width: 1.25, posts: false },
];

export function curveForSeed(seed) {
  return {
    amp: 16 + (seed % 9),
    freq: 1.7 + ((seed >>> 4) % 6) * 0.32,
    phase: ((seed >>> 9) % 1000) / 140,
    hook: ((seed >>> 13) % 3) - 1,
  };
}

export function worldSeed(isoDate) {
  return hashString(`snowline-world:${isoDate}`);
}

export function worldForDate(isoDate) {
  const seed = worldSeed(isoDate);
  const time = TIMES_OF_DAY[seed % TIMES_OF_DAY.length];
  const terrain = TERRAIN_KINDS[(seed >>> 7) % TERRAIN_KINDS.length];
  return { seed, date: isoDate, time, terrain, curve: curveForSeed(seed) };
}

export function applyWorldPalette(world, root = globalThis.document?.documentElement) {
  if (!root || !world?.time) return world;
  const time = world.time;
  root.style.setProperty("--sky", time.uiSky);
  root.style.setProperty("--bg0", time.skyTop);
  root.style.setProperty("--bg1", time.skyMid);
  root.style.setProperty("--bg2", time.skyBot);
  const meta = globalThis.document?.querySelector?.('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", time.theme);
  if (globalThis.document?.body) {
    globalThis.document.body.dataset.tod = time.id;
    globalThis.document.body.dataset.terrain = world.terrain.id;
  }
  return world;
}
