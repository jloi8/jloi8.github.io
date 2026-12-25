const cache = new Map();
const inflight = new Map();

export function itunesSearchUrl(term) {
  return `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5`;
}

function jsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = `snowlineItunes_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement("script");
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("itunes-timeout"));
    }, 7000);
    function cleanup() {
      clearTimeout(timer);
      delete window[cb];
      script.remove();
    }
    window[cb] = (data) => {
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error("itunes-jsonp"));
    };
    script.src = `${url}${url.includes("?") ? "&" : "?"}callback=${cb}`;
    document.head.appendChild(script);
  });
}

export async function searchItunes(term, fetchImpl = globalThis.fetch) {
  const url = itunesSearchUrl(term);
  try {
    if (typeof fetchImpl === "function") {
      const res = await fetchImpl(url);
      if (res?.ok) return await res.json();
    }
  } catch {
    // CORS or network blocks fall through to JSONP in the browser.
  }
  if (typeof document !== "undefined") return jsonp(url);
  throw new Error("itunes-unavailable");
}

export function pickPreview(payload, song) {
  const results = Array.isArray(payload?.results) ? payload.results : [];
  const title = String(song.title || "").toLowerCase();
  const artist = String(song.artist || "")
    .toLowerCase()
    .replace(/\s+(ft\.?|feat\.?|featuring).+$/i, "");
  const ranked = results
    .filter((row) => row.previewUrl)
    .map((row) => {
      const track = String(row.trackName || "").toLowerCase();
      const who = String(row.artistName || "").toLowerCase();
      let score = 0;
      if (track.includes(title) || title.includes(track)) score += 3;
      if (who.includes(artist) || artist.includes(who)) score += 2;
      return { row, score };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.row || results.find((row) => row.previewUrl) || null;
}

function prepareAudio(previewUrl, AudioCtor) {
  if (!previewUrl || typeof AudioCtor !== "function") return null;
  const audio = new AudioCtor(previewUrl);
  audio.preload = "auto";
  if (typeof audio.setAttribute === "function") audio.setAttribute("playsinline", "true");
  audio.playsInline = true;
  try {
    audio.load?.();
  } catch {
    // Some engines ignore programmatic load.
  }
  return audio;
}

export function getCachedPreview(songId) {
  return cache.get(songId) || null;
}

export async function prefetchPreview(song, deps = {}) {
  if (!song) return null;
  if (cache.has(song.id)) return cache.get(song.id);
  if (inflight.has(song.id)) return inflight.get(song.id);

  const task = (async () => {
    try {
      const payload = await searchItunes(song.search || `${song.title} ${song.artist}`, deps.fetch);
      const hit = pickPreview(payload, song);
      const AudioCtor = deps.Audio || globalThis.Audio;
      const preview = hit
        ? {
            previewUrl: hit.previewUrl,
            artwork: String(hit.artworkUrl100 || "").replace("100x100bb", "200x200bb"),
            trackName: hit.trackName,
            artistName: hit.artistName,
            audio: prepareAudio(hit.previewUrl, AudioCtor),
          }
        : null;
      cache.set(song.id, preview);
      return preview;
    } catch {
      cache.set(song.id, null);
      return null;
    } finally {
      inflight.delete(song.id);
    }
  })();

  inflight.set(song.id, task);
  return task;
}

export function playPreparedPreview(prepared, { muted = false } = {}) {
  if (muted) return { played: false, reason: "muted", promise: Promise.resolve(false) };
  const audio = prepared?.audio;
  if (!audio || typeof audio.play !== "function") {
    return { played: false, reason: "missing", promise: Promise.resolve(false) };
  }
  try {
    audio.currentTime = 0;
  } catch {
    // Ignore seek failures before metadata.
  }
  // iOS Safari only allows playback when play() is invoked synchronously
  // inside the originating tap/click handler.
  const promise = Promise.resolve(audio.play()).then(
    () => true,
    () => false,
  );
  return { played: true, reason: "started", promise };
}

export function pausePreparedPreview(prepared) {
  try {
    prepared?.audio?.pause?.();
  } catch {
    // Ignore.
  }
}

export function resetPreviewCache() {
  cache.clear();
  inflight.clear();
}

export async function fetchPreview(song, deps = {}) {
  return prefetchPreview(song, deps);
}
