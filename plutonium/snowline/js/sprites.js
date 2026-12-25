export const SKIER_PALETTE = {
  ".": null,
  k: "#142033",
  w: "#f7fcff",
  s: "#d5eef8",
  n: "#7ee7f2",
  b: "#2f6fbf",
  r: "#e85d4c",
  y: "#ffb347",
  a: "#ffd27a",
  p: "#f7d7c4",
  o: "#1a2744",
  g: "#3dd6c6",
  d: "#8aa0b8",
  c: "#5ce1e6",
};

export const SKIER_ROWS = [
  "......kkkk......",
  ".....krrrrk.....",
  "....krryyrrk....",
  "....kppppppk....",
  "....kpcyycpk....",
  ".....kppppk.....",
  "....kkbbbbkk....",
  "...kbbwbbwbbk...",
  "..ykbwbbbbwbyk..",
  "...ykbbbbbbky...",
  "....kbbkkbbk....",
  "....kd....dk....",
  "...knn....nnk...",
  "..knnnk..knnnk..",
  ".kwwwwk..kwwwwk.",
  "................",
];

export function drawPixelSprite(ctx, rows, palette, x, y, scale = 4) {
  for (let row = 0; row < rows.length; row += 1) {
    const line = rows[row];
    for (let col = 0; col < line.length; col += 1) {
      const color = palette[line[col]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x + col * scale), Math.round(y + row * scale), scale, scale);
    }
  }
}

export function skierSvg(scale = 4) {
  const w = 16 * scale;
  const h = 16 * scale;
  let rects = "";
  SKIER_ROWS.forEach((line, row) => {
    [...line].forEach((ch, col) => {
      const color = SKIER_PALETTE[ch];
      if (!color) return;
      rects += `<rect x="${col * scale}" y="${row * scale}" width="${scale}" height="${scale}" fill="${color}"/>`;
    });
  });
  return `<svg class="skier-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
