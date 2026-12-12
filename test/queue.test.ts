import { describe, expect, it, vi } from 'vitest';
import { Queue } from '../server/queue';

const ids = (q: Queue) => q.items.map((i) => i.videoId);
const vid = (n: number) => `video${String(n).padStart(6, '0')}`; // 11 chars like a real id

function filled(n: number) {
  const onChange = vi.fn();
  const q = new Queue({}, onChange);
  for (let i = 1; i <= n; i++) q.add({ videoId: vid(i), addedBy: `guest${i}`, clientId: `c${i}` });
  onChange.mockClear();
  return { q, onChange };
}

describe('Queue', () => {
  it('adds songs in order; the first one is now playing', () => {
    const { q } = filled(3);
    const s = q.snapshot();
    expect(s.nowPlaying?.videoId).toBe(vid(1));
    expect(s.upNext.map((i) => i.videoId)).toEqual([vid(2), vid(3)]);
  });

  it('never sends clientId to clients', () => {
    const { q } = filled(2);
    const s = q.snapshot();
    expect(s.nowPlaying).not.toHaveProperty('clientId');
    expect(s.upNext[0]).not.toHaveProperty('clientId');
  });

  it('finish() only advances once for the same song (duplicate "ended" reports)', () => {
    const { q, onChange } = filled(3);
    const first = q.items[0].id;
    expect(q.finish(first)).toBe(true);
    expect(q.finish(first)).toBe(false);
    expect(ids(q)).toEqual([vid(2), vid(3)]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(q.history[0]).toMatchObject({ videoId: vid(1), result: 'finished' });
  });

  it('finish() ignores a song that is not playing', () => {
    const { q } = filled(3);
    expect(q.finish(q.items[2].id)).toBe(false);
    expect(ids(q)).toEqual([vid(1), vid(2), vid(3)]);
  });

  it('move() puts a song before another, or last with null', () => {
    const { q } = filled(5);
    const [, b, c, d, e] = q.items;
    expect(q.move(e.id, b.id)).toBe(true);
    expect(ids(q)).toEqual([vid(1), vid(5), vid(2), vid(3), vid(4)]);
    expect(q.move(e.id, null)).toBe(true);
    expect(ids(q)).toEqual([vid(1), vid(2), vid(3), vid(4), vid(5)]);
    expect(q.move(c.id, d.id)).toBe(true); // already there: no change
    expect(ids(q)).toEqual([vid(1), vid(2), vid(3), vid(4), vid(5)]);
  });

  it('move() cannot touch the playing song or put anything before it', () => {
    const { q } = filled(3);
    const [a, b, c] = q.items;
    expect(q.move(a.id, null)).toBe(false);
    expect(q.move(c.id, a.id)).toBe(false);
    expect(q.move(b.id, 'missing')).toBe(false);
    expect(q.move('missing', null)).toBe(false);
    expect(ids(q)).toEqual([vid(1), vid(2), vid(3)]);
  });

  it('move() with no real change does not broadcast', () => {
    const { q, onChange } = filled(3);
    q.move(q.items[2].id, null);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('playNext() moves a song right after the playing one', () => {
    const { q } = filled(4);
    expect(q.playNext(q.items[3].id)).toBe(true);
    expect(ids(q)).toEqual([vid(1), vid(4), vid(2), vid(3)]);
  });

  it('remove() of the playing song skips it and keeps history', () => {
    const { q } = filled(2);
    expect(q.remove(q.items[0].id)).toBe(true);
    expect(ids(q)).toEqual([vid(2)]);
    expect(q.history[0]).toMatchObject({ videoId: vid(1), result: 'skipped' });
  });

  it('remove() of an up-next song does not touch history', () => {
    const { q } = filled(3);
    expect(q.remove(q.items[1].id)).toBe(true);
    expect(ids(q)).toEqual([vid(1), vid(3)]);
    expect(q.history).toHaveLength(0);
  });

  it('withdraw() only works for the guest who added it and not while it plays', () => {
    const { q } = filled(3);
    expect(q.withdraw(q.items[1].id, 'someone-else')).toBe(false);
    expect(q.withdraw(q.items[0].id, 'c1')).toBe(false);
    expect(q.withdraw(q.items[1].id, 'c2')).toBe(true);
    expect(ids(q)).toEqual([vid(1), vid(3)]);
  });

  it('clearUpcoming() keeps the playing song', () => {
    const { q } = filled(4);
    expect(q.clearUpcoming()).toBe(true);
    expect(ids(q)).toEqual([vid(1)]);
    expect(q.clearUpcoming()).toBe(false);
  });

  it('addNext() puts a song right after the playing one', () => {
    const { q } = filled(3);
    q.addNext({ videoId: 'abcdefghijk' });
    expect(ids(q)).toEqual([vid(1), 'abcdefghijk', vid(2), vid(3)]);
    const empty = new Queue();
    empty.addNext({ videoId: 'abcdefghijk' });
    expect(ids(empty)).toEqual(['abcdefghijk']);
  });

  it('every change bumps the version', () => {
    const { q } = filled(3);
    const v = q.version;
    q.move(q.items[2].id, q.items[1].id);
    q.setPaused(true);
    q.updateSettings({ volume: 50 });
    expect(q.version).toBe(v + 3);
  });

  it('settings: volume clamps, unchanged settings do not broadcast', () => {
    const { q, onChange } = filled(1);
    q.updateSettings({ volume: 80 });
    expect(onChange).not.toHaveBeenCalled();
    const restored = new Queue({ settings: { volume: 500, accepting: false, maxDurationSec: 0, joinUrl: null } });
    expect(restored.settings.volume).toBe(100);
    expect(restored.settings.accepting).toBe(false);
  });

  it('history keeps the newest 50', () => {
    const { q } = filled(60);
    for (let i = 0; i < 60; i++) q.finish(q.items[0].id);
    expect(q.history).toHaveLength(50);
    expect(q.history[0].videoId).toBe(vid(60));
  });

  it('restores from saved data and drops broken items', () => {
    const { q } = filled(2);
    const saved = JSON.parse(JSON.stringify(q.toJSON()));
    saved.items.push({ nonsense: true }, null);
    const back = new Queue(saved);
    expect(ids(back)).toEqual([vid(1), vid(2)]);
  });
});
