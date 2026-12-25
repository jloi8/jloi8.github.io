const FEAT_RE = /\s*[\(\[]?\s*(feat\.?|ft\.?|featuring)\s+[^)\]]+[\)\]]?/gi;

export function stripFeat(value) {
  return String(value || "").replace(FEAT_RE, " ");
}

export function normalizeText(value) {
  return stripFeat(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a, b) {
  const s = String(a);
  const t = String(b);
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const prev = new Array(t.length + 1);
  const curr = new Array(t.length + 1);
  for (let j = 0; j <= t.length; j += 1) prev[j] = j;
  for (let i = 1; i <= s.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= t.length; j += 1) prev[j] = curr[j];
  }
  return prev[t.length];
}

export function similarity(a, b) {
  const left = normalizeText(a);
  const right = normalizeText(b);
  if (!left && !right) return 1;
  if (!left || !right) return 0;
  const dist = levenshtein(left, right);
  return 1 - dist / Math.max(left.length, right.length);
}

export function songSearchBlob(song) {
  return normalizeText(`${song.title} ${song.artist} ${(song.aliases || []).join(" ")}`);
}

export function titleKeys(song) {
  const keys = [song.title, ...(song.aliases || [])];
  return [...new Set(keys.map(normalizeText).filter(Boolean))];
}

function allowedDistance(key) {
  if (key.length <= 4) return 0;
  if (key.length <= 8) return 1;
  if (key.length <= 16) return 2;
  return 3;
}

export function titlesMatch(guess, song) {
  const g = normalizeText(guess);
  if (!g) return false;
  for (const key of titleKeys(song)) {
    if (g === key) return true;
    const dist = levenshtein(g, key);
    if (dist > 0 && dist <= allowedDistance(key) && similarity(g, key) >= 0.84) return true;
  }
  const artist = normalizeText(song.artist);
  if (artist && (g.endsWith(` ${artist}`) || g.startsWith(`${artist} `))) {
    const titleOnly = g.replace(artist, " ").replace(/\s+/g, " ").trim();
    if (titleOnly && titlesMatch(titleOnly, song)) return true;
  }
  return false;
}

export function findCatalogMatch(guess, catalog) {
  const g = normalizeText(guess);
  if (!g) return null;
  const exact = catalog.find((song) => titleKeys(song).includes(g));
  if (exact) return exact;
  const hits = catalog.filter((song) => titlesMatch(g, song));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    hits.sort((a, b) => similarity(g, b.title) - similarity(g, a.title));
    return hits[0];
  }
  return null;
}

export const AUTOCOMPLETE_MIN_CHARS = 2;

export function autocompleteSongs(query, catalog, limit = 8) {
  const raw = String(query || "").trim();
  if (raw.length < AUTOCOMPLETE_MIN_CHARS) return [];
  const q = normalizeText(query);
  if (!q) return [];
  const scored = [];
  for (const song of catalog) {
    const title = normalizeText(song.title);
    const artist = normalizeText(song.artist);
    const blob = songSearchBlob(song);
    let score = 0;
    if (title === q) score = 100;
    else if (title.startsWith(q)) score = 90;
    else if (title.includes(q)) score = 75;
    else if (artist.startsWith(q)) score = 70;
    else if (artist.includes(q) || blob.includes(q)) score = 60;
    else {
      const fuzzy = Math.max(similarity(q, title), similarity(q, `${title} ${artist}`));
      if (fuzzy >= 0.72) score = Math.round(fuzzy * 55);
    }
    if (score > 0) scored.push({ song, score });
  }
  scored.sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title));
  return scored.slice(0, limit).map((row) => row.song);
}

export function isCorrectGuess(guess, song, catalog) {
  if (!song) return false;
  if (titlesMatch(guess, song)) {
    const hit = findCatalogMatch(guess, catalog || []);
    if (!hit || hit.id === song.id) return true;
    return titleKeys(song).includes(normalizeText(guess));
  }
  const hit = findCatalogMatch(guess, catalog || []);
  return Boolean(hit && hit.id === song.id);
}
