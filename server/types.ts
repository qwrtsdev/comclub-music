// Shared between the server and the web app (type-only imports on the web side).
export type { FindResult, FoundVideo } from './youtube.js';

export interface QueueItem {
  id: string;
  videoId: string;
  title: string | null;
  addedBy: string;
  addedAt: number;
}

export interface PlayedItem extends QueueItem {
  playedAt: number;
  /** finished = played to the end; skipped = admin skipped/removed it while playing; failed = YouTube couldn't play it */
  result: 'finished' | 'skipped' | 'failed';
}

export interface QueueState {
  /** Goes up by one on every change. */
  version: number;
  paused: boolean;
  /** false = admin closed song requests */
  accepting: boolean;
  /** Player volume 0-100 */
  volume: number;
  /** Songs longer than this are skipped automatically. 0 = no limit. */
  maxDurationSec: number;
  /** Link guests should open (public tunnel / PUBLIC_URL). null = use the page's own address. */
  joinUrl: string | null;
  /** The song playing now (the first item of the queue). */
  nowPlaying: QueueItem | null;
  /** Everything after it, in order. */
  upNext: QueueItem[];
}

/** Where the playing song is, sent by the player screen every few seconds. */
export interface Progress {
  id: string;
  position: number; // seconds
  duration: number; // seconds
  playing: boolean;
  at: number; // server time (ms) when received
}

/** Admin-only live numbers. */
export interface Stats {
  guests: number; // open guest pages
  admins: number; // open admin pages
  players: number; // open player screens (should be exactly 1)
}

export type AckResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; message: string };
export type Ack<T = undefined> = (result: AckResult<T>) => void;

export interface ServerToClientEvents {
  state: (state: QueueState) => void;
  progress: (progress: Progress | null) => void;
  /** admin namespace only */
  stats: (stats: Stats) => void;
  /** admin namespace only: most recent first */
  history: (items: PlayedItem[]) => void;
}

/** Events anyone can send (namespace "/"). */
export interface GuestToServerEvents {
  'queue:add': (
    payload: { url: string; name?: string; clientId?: string },
    ack: Ack<{ id: string; position: number }>,
  ) => void;
  /** A guest takes back their own song (only while it's still waiting). */
  'queue:withdraw': (payload: { id: string; clientId: string }, ack: Ack) => void;
}

/** Events only a logged-in admin (or the player screen) can send (namespace "/admin"). */
export interface AdminToServerEvents {
  'admin:move': (payload: { id: string; beforeId: string | null }, ack: Ack) => void;
  'admin:playNext': (payload: { id: string }, ack: Ack) => void;
  'admin:remove': (payload: { id: string }, ack: Ack) => void;
  'admin:skip': (payload: { id?: string }, ack: Ack) => void;
  'admin:clear': (payload: Record<string, never>, ack: Ack) => void;
  'admin:pause': (payload: { paused: boolean }, ack: Ack) => void;
  'admin:accepting': (payload: { accepting: boolean }, ack: Ack) => void;
  'admin:volume': (payload: { volume: number }, ack: Ack) => void;
  'admin:maxDuration': (payload: { minutes: number }, ack: Ack) => void;
  'admin:joinUrl': (payload: { url: string | null }, ack: Ack) => void;
  /** Put a played song back in the queue (end, or next when `next` is true). */
  'admin:requeue': (payload: { videoId: string; title?: string | null; addedBy?: string; next?: boolean }, ack: Ack) => void;
  /** Add a whole playlist (or many search results) at the end of the queue. */
  'admin:addMany': (payload: { items: { videoId: string; title?: string | null }[] }, ack: Ack<{ added: number }>) => void;
  'player:ended': (payload: { id: string }, ack: Ack) => void;
  'player:error': (payload: { id: string; code?: number | string; videoId?: string }, ack: Ack) => void;
  'player:title': (payload: { id: string; title: string }, ack: Ack) => void;
  'player:progress': (payload: { id: string; position: number; duration: number; playing: boolean }) => void;
}
