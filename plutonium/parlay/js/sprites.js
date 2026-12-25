const OUTLINE = "#2a1810";

export const COWBOY_PALETTE = {
  K: OUTLINE,
  H: "#c9842a",
  D: "#8a4e16",
  S: "#f0c7a0",
  E: "#2a1810",
  R: "#c23b22",
  V: "#3d6b8a",
  B: "#5c3317",
  G: "#ffd94a",
  W: "#fff4d6",
  N: "#1f6b3a",
};

export const COWBOY_ROWS = [
  "......KKKK......",
  ".....KHHHHK.....",
  "....KHHHHHHK....",
  "...KHHHHHHHHK...",
  "..KKHHHHHHHHKK..",
  ".KHHHHHHHHHHHHK.",
  "KKKKKKKKKKKKKKKK",
  "....KSSSSSSK....",
  "...KSEKSSKESK...",
  "...KSSSSSSSSK...",
  "....KSSSSSSK....",
  "...KRRRRRRRRK...",
  "..KRRKRRRRKRRK..",
  "..KVVVVVVVVVVK..",
  ".KSVVVGVVGVVVSK.",
  ".KSVVVVVVVVVVSK.",
  "..KVVVVVVVVVVK..",
  "...KBBK..KBBK...",
  "...KBBK..KBBK...",
  "...KKKK..KKKK...",
];

export const COIN_PALETTE = {
  K: OUTLINE,
  G: "#ffd94a",
  Y: "#ffe9a0",
  D: "#c49212",
};

export const COIN_ROWS = [
  "..KKKK..",
  ".KGYYGK.",
  "KGYGGYGK",
  "KGGDDGGK",
  "KGYGGYGK",
  ".KGYYGK.",
  "..KKKK..",
];

function rect(x, y, w, h, fill) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
}

export function spriteSvg(rows, palette, scale = 4) {
  const width = rows[0].length * scale;
  const height = rows.length * scale;
  let cells = "";
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < rows[r].length; c += 1) {
      const fill = palette[rows[r][c]];
      if (!fill) continue;
      cells += rect(c * scale, r * scale, scale, scale, fill);
    }
  }
  return `<svg class="pixel-sprite" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
}

export function cowboySvg(scale = 5) {
  return spriteSvg(COWBOY_ROWS, COWBOY_PALETTE, scale);
}

export function coinSvg(scale = 3) {
  return spriteSvg(COIN_ROWS, COIN_PALETTE, scale);
}

export function drawPixelSprite(ctx, rows, palette, ox, oy, scale = 4) {
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < rows[r].length; c += 1) {
      const fill = palette[rows[r][c]];
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(Math.round(ox + c * scale), Math.round(oy + r * scale), scale, scale);
    }
  }
}

export function logoSvg() {
  return `<svg class="brand-mark" viewBox="0 0 16 16" width="28" height="28" shape-rendering="crispEdges" aria-hidden="true">
    <rect width="16" height="16" fill="#2a1810"/>
    <rect x="2" y="3" width="12" height="3" fill="#c9842a"/>
    <rect x="4" y="2" width="8" height="2" fill="#e0a04a"/>
    <rect x="5" y="6" width="6" height="5" fill="#f0c7a0"/>
    <rect x="6" y="7" width="1" height="1" fill="#2a1810"/>
    <rect x="9" y="7" width="1" height="1" fill="#2a1810"/>
    <rect x="4" y="11" width="8" height="3" fill="#3d6b8a"/>
    <rect x="7" y="12" width="2" height="1" fill="#ffd94a"/>
  </svg>`;
}
