const cache = new Map();

function jsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = `lyricItunes_${Math.random().toString(36).slice(2)}`;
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

async function searchItunes(term) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5`;
  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {
    // CORS or network blocks fall through to JSONP.
  }
  return jsonp(url);
}

function pickPreview(payload, song) {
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

export async function fetchPreview(song) {
  if (!song) return null;
  if (cache.has(song.id)) return cache.get(song.id);
  try {
    const payload = await searchItunes(song.search || `${song.title} ${song.artist}`);
    const hit = pickPreview(payload, song);
    const preview = hit
      ? {
          previewUrl: hit.previewUrl,
          artwork: String(hit.artworkUrl100 || "").replace("100x100bb", "200x200bb"),
          trackName: hit.trackName,
          artistName: hit.artistName,
        }
      : null;
    cache.set(song.id, preview);
    return preview;
  } catch {
    cache.set(song.id, null);
    return null;
  }
}
