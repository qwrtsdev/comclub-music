// YouTube video ids are 11 characters of [A-Za-z0-9_-]
export const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const YT_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com']);

/**
 * Pull the video id out of anything a guest might paste:
 *   youtube.com/watch?v=ID, youtu.be/ID, m.youtube.com, music.youtube.com,
 *   /shorts/ID, /embed/ID, /live/ID, or a bare 11-character id.
 * Returns null when it isn't a YouTube video link.
 */
export function parseVideoId(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (!text || text.length > 2000) return null;
  if (VIDEO_ID_RE.test(text)) return text;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let id: string | null | undefined = null;

  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1];
  } else if (YT_HOSTS.has(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else id = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1];
  }
  return id && VIDEO_ID_RE.test(id) ? id : null;
}

/**
 * Look up a video's title with YouTube's public oEmbed endpoint.
 * Never throws: returns null when offline, blocked or private.
 * (The player screen also reports the title once the video plays.)
 */
export async function fetchTitle(videoId: string, timeoutMs = 4000): Promise<string | null> {
  const target = `https://www.youtube.com/watch?v=${videoId}`;
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(target)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: unknown };
    return typeof data.title === 'string' ? data.title.slice(0, 200) : null;
  } catch {
    return null;
  }
}

/** Playlist id from a youtube.com/playlist?list=… (or watch?…&list=…) link, or a bare PL… id. */
export function parsePlaylistId(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (/^(PL|OL|UU|FL)[A-Za-z0-9_-]{10,60}$/.test(text)) return text;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (!YT_HOSTS.has(url.hostname.toLowerCase().replace(/^www\./, ''))) return null;
    const list = url.searchParams.get('list');
    return list && /^[A-Za-z0-9_-]{2,80}$/.test(list) ? list : null;
  } catch {
    return null;
  }
}

export interface FoundVideo {
  videoId: string;
  title: string;
  author: string;
  durationSec: number | null;
}

export interface FindResult {
  /** video = the text was a plain video link; playlist = songs of a playlist; search = search results */
  kind: 'video' | 'playlist' | 'search';
  title?: string;
  items: FoundVideo[];
}

const PLAYLIST_LIMIT = 200;
const CACHE_MS = 10 * 60_000;

// youtubei.js talks to YouTube's own web API: no API key needed.
// ponytail: unofficial API, breaks when YouTube changes it; `npm update youtubei.js` is the fix.
let client: Promise<import('youtubei.js').Innertube> | null = null;
function yt() {
  client ??= import('youtubei.js').then(async ({ Innertube, Log }) => {
    Log.setLevel(Log.Level.NONE);
    return Innertube.create({ retrieve_player: false, lang: 'en' });
  });
  client.catch(() => (client = null)); // retry next time after a network failure
  return client;
}

const cache = new Map<string, { at: number; result: FindResult }>();

/**
 * Turns whatever a guest typed into songs:
 * a video link -> that video, a playlist link -> its songs, anything else -> a YouTube search.
 * Throws an Error with a guest-friendly (Thai) message.
 */
export async function findSongs(query: string): Promise<FindResult> {
  const text = query.trim();
  const videoId = parseVideoId(text);
  if (videoId) return { kind: 'video', items: [{ videoId, title: '', author: '', durationSec: null }] };

  const listId = parsePlaylistId(text);
  if (!listId && /^(https?:\/\/|www\.)|\.[a-z]{2,}\//i.test(text)) throw new Error('ลิงก์นี้ไม่ใช่ลิงก์ YouTube');

  const key = listId ? `list:${listId}` : `q:${text.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result;

  const result = listId ? await playlist(listId) : await search(text);
  if (cache.size > 300) cache.clear();
  cache.set(key, { at: Date.now(), result });
  return result;
}

async function search(text: string): Promise<FindResult> {
  const res = await (await yt()).search(text, { type: 'video' });
  const items: FoundVideo[] = [];
  for (const v of res.results) {
    if (v.type !== 'Video') continue;
    const video = v as any; // youtubei.js node types are a big union
    if (!VIDEO_ID_RE.test(video.video_id ?? '')) continue;
    items.push({
      videoId: video.video_id,
      title: String(video.title ?? '').slice(0, 200),
      author: String(video.author?.name ?? '').slice(0, 100),
      durationSec: Number.isFinite(video.duration?.seconds) && video.duration.seconds > 0 ? video.duration.seconds : null,
    });
  }
  return { kind: 'search', items };
}

async function playlist(listId: string): Promise<FindResult> {
  let page;
  try {
    page = await (await yt()).getPlaylist(listId);
  } catch {
    throw new Error('เปิด playlist นี้ไม่ได้ (อาจเป็นแบบส่วนตัว หรือเป็น Mix ที่ YouTube สร้างให้อัตโนมัติ)');
  }
  const title = String(page.info?.title ?? '').slice(0, 200);
  const items: FoundVideo[] = [];
  const seen = new Set<string>();
  for (;;) {
    for (const v of page.videos as any[]) {
      // new pages use LockupView, older ones PlaylistVideo
      const videoId = v.content_id ?? v.id;
      if (!VIDEO_ID_RE.test(videoId ?? '') || seen.has(videoId) || v.is_playable === false) continue;
      seen.add(videoId);
      const parts = v.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts;
      items.push({
        videoId,
        title: String(v.metadata?.title ?? v.title ?? '').slice(0, 200),
        author: String(parts?.[0]?.text ?? v.author?.name ?? '').slice(0, 100),
        durationSec: Number(v.duration?.seconds) || null,
      });
    }
    if (items.length >= PLAYLIST_LIMIT || !page.has_continuation) break;
    page = await page.getContinuation();
  }
  if (!items.length) throw new Error('playlist นี้ว่าง หรือเปิดดูไม่ได้');
  return { kind: 'playlist', title, items: items.slice(0, PLAYLIST_LIMIT) };
}
