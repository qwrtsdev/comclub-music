import type { QueueItem } from '../../../server/types';

export const thumbUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
export const titleOf = (item: QueueItem) => item.title || `วิดีโอ YouTube ${item.videoId}`;

/** A random id per browser, so per-guest limits work without accounts. */
export function clientId(): string {
  let id = localStorage.getItem('ypq_client');
  if (!id) {
    id = crypto.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}${Date.now()}`;
    localStorage.setItem('ypq_client', id);
  }
  return id;
}

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/** "https://abcd-efgh.trycloudflare.com/" -> "abcd-e…flare.com": keeps both ends, which is where links differ. */
export function middleTruncate(text: string, max = 32) {
  if (text.length <= max) return text;
  const keep = max - 1;
  const head = Math.ceil(keep / 2);
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`;
}

/** Hyphenation needs the right language: Thai text never hyphenates, English titles may. */
export const langOf = (text: string) => (/[฀-๿]/.test(text) ? 'th' : 'en');
