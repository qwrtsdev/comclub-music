import { randomUUID } from 'node:crypto';
import type { PlayedItem, QueueItem, QueueState } from './types.js';
import { VIDEO_ID_RE } from './youtube.js';

/** What the server keeps per song (the guest's browser id never leaves the server). */
export interface StoredItem extends QueueItem {
  clientId: string;
}

export interface Settings {
  accepting: boolean;
  volume: number;
  maxDurationSec: number;
  joinUrl: string | null;
}

export interface SavedQueue {
  items?: StoredItem[];
  paused?: boolean;
  settings?: Partial<Settings>;
  history?: PlayedItem[];
}

const HISTORY_SIZE = 50;

/**
 * The one authoritative queue.
 *
 * items[0] is the song playing now; items[1..] are up next.
 * Every change goes through a method here and runs synchronously on Node's
 * single thread, so two people adding at the same moment can never overwrite
 * each other. Each change bumps `version` and calls onChange().
 *
 * Moves name songs by id, not by screen position, so a move still means the
 * same thing even if someone added a song a split second earlier.
 */
export class Queue {
  items: StoredItem[];
  paused: boolean;
  settings: Settings;
  history: PlayedItem[];
  version = 0;
  private onChange: (state: QueueState) => void;
  /** Called when a song leaves the "now playing" spot. */
  onPlayed: (item: PlayedItem) => void = () => {};

  constructor(
    saved: SavedQueue = {},
    onChange: (state: QueueState) => void = () => {},
    defaults: Partial<Settings> = {},
  ) {
    this.items = Array.isArray(saved.items) ? saved.items.filter(isValidItem<StoredItem>) : [];
    this.paused = Boolean(saved.paused);
    this.history = Array.isArray(saved.history) ? saved.history.filter(isValidItem<PlayedItem>).slice(0, HISTORY_SIZE) : [];
    const s = { ...defaults, ...(saved.settings ?? {}) };
    this.settings = {
      accepting: s.accepting ?? true,
      volume: clamp(s.volume ?? 80, 0, 100),
      maxDurationSec: Math.max(0, s.maxDurationSec ?? 0),
      joinUrl: s.joinUrl ?? null,
    };
    this.onChange = onChange;
  }

  snapshot(): QueueState {
    return {
      version: this.version,
      paused: this.paused,
      ...this.settings,
      nowPlaying: this.items[0] ? publicItem(this.items[0]) : null,
      upNext: this.items.slice(1).map(publicItem),
    };
  }

  toJSON(): SavedQueue {
    return { items: this.items, paused: this.paused, settings: this.settings, history: this.history };
  }

  indexOf(id: string): number {
    return this.items.findIndex((it) => it.id === id);
  }

  /** How many songs this guest has waiting (the one playing now doesn't count). */
  countBy(clientId: string): number {
    return this.items.filter((it, i) => i > 0 && it.clientId === clientId).length;
  }

  hasVideo(videoId: string): boolean {
    return this.items.some((it) => it.videoId === videoId);
  }

  add(
    input: { videoId: string; title?: string | null; addedBy?: string; clientId?: string },
    { silent = false } = {},
  ): StoredItem {
    const item: StoredItem = {
      id: randomUUID(),
      videoId: input.videoId,
      title: input.title ?? null,
      addedBy: String(input.addedBy ?? '').trim().slice(0, 40),
      clientId: String(input.clientId ?? '').slice(0, 64),
      addedAt: Date.now(),
    };
    this.items.push(item);
    if (!silent) this.changed();
    return item;
  }

  setTitle(id: string, title: string): boolean {
    const item = this.items.find((it) => it.id === id);
    const clean = String(title ?? '').trim().slice(0, 200);
    if (!item || !clean || item.title === clean) return false;
    item.title = clean;
    this.changed();
    return true;
  }

  /** Remove any song. Removing the playing one starts the next. */
  remove(id: string): boolean {
    const i = this.indexOf(id);
    if (i === -1) return false;
    const [item] = this.items.splice(i, 1);
    if (i === 0) this.played(item, 'skipped');
    this.changed();
    return true;
  }

  /** A guest takes back their own song, only while it is still waiting. */
  withdraw(id: string, clientId: string): boolean {
    const i = this.indexOf(id);
    if (i < 1 || !clientId || this.items[i].clientId !== clientId) return false;
    this.items.splice(i, 1);
    this.changed();
    return true;
  }

  /**
   * A song finished, failed or was skipped. Only removes it if it is still the
   * one playing, so two screens reporting the same end can't skip two songs.
   */
  finish(id: string, result: PlayedItem['result'] = 'finished'): boolean {
    if (this.items[0]?.id !== id) return false;
    const item = this.items.shift()!;
    this.played(item, result);
    this.changed();
    return true;
  }

  private played(item: StoredItem, result: PlayedItem['result']) {
    const entry: PlayedItem = { ...publicItem(item), playedAt: Date.now(), result };
    this.history = [entry, ...this.history].slice(0, HISTORY_SIZE);
    this.onPlayed(entry);
  }

  /** Add many songs with one broadcast (admin loading a playlist). Skips songs already queued unless allowDuplicates. */
  addMany(inputs: { videoId: string; title?: string | null; addedBy?: string }[], { max = Infinity, allowDuplicates = false } = {}): number {
    let added = 0;
    for (const input of inputs) {
      if (this.items.length >= max) break;
      if (!allowDuplicates && this.hasVideo(input.videoId)) continue;
      this.add(input, { silent: true });
      added += 1;
    }
    if (added) this.changed();
    return added;
  }

  /** Put a song in the queue as the next one to play (right after the current song). */
  addNext(input: { videoId: string; title?: string | null; addedBy?: string }): StoredItem {
    const item = this.add(input, { silent: true });
    if (this.items.length > 2) {
      this.items.pop();
      this.items.splice(1, 0, item);
    }
    this.changed();
    return item;
  }

  /**
   * Put an up-next song right before `beforeId`, or last when beforeId is null.
   * The playing song can't move and nothing can go in front of it.
   */
  move(id: string, beforeId: string | null): boolean {
    const from = this.indexOf(id);
    if (from < 1 || beforeId === id) return false;
    if (beforeId !== null && this.indexOf(beforeId) < 1) return false;

    const [item] = this.items.splice(from, 1);
    if (beforeId === null) this.items.push(item);
    else this.items.splice(this.indexOf(beforeId), 0, item);

    if (this.indexOf(id) !== from) this.changed();
    return true;
  }

  /** Make an up-next song play right after the current one. */
  playNext(id: string): boolean {
    const i = this.indexOf(id);
    if (i < 1) return false;
    if (i === 1) return true;
    return this.move(id, this.items[1].id);
  }

  /** Empty the up-next list (keeps the song playing now). */
  clearUpcoming(): boolean {
    if (this.items.length <= 1) return false;
    this.items = this.items.slice(0, 1);
    this.changed();
    return true;
  }

  setPaused(paused: boolean): boolean {
    if (this.paused === paused) return false;
    this.paused = paused;
    this.changed();
    return true;
  }

  /** Change one or more settings; broadcasts only if something changed. */
  updateSettings(patch: Partial<Settings>): boolean {
    const next: Settings = { ...this.settings, ...patch };
    next.volume = clamp(Math.round(next.volume), 0, 100);
    next.maxDurationSec = Math.max(0, Math.round(next.maxDurationSec));
    const changed = (Object.keys(next) as (keyof Settings)[]).some((k) => next[k] !== this.settings[k]);
    if (!changed) return false;
    this.settings = next;
    this.changed();
    return true;
  }

  private changed() {
    this.version += 1;
    this.onChange(this.snapshot());
  }
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
}

function publicItem({ id, videoId, title, addedBy, addedAt }: StoredItem): QueueItem {
  return { id, videoId, title, addedBy, addedAt };
}

function isValidItem<T extends QueueItem>(it: unknown): it is T {
  const x = it as QueueItem;
  return !!x && typeof x.id === 'string' && typeof x.videoId === 'string' && VIDEO_ID_RE.test(x.videoId);
}
