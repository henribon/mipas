import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_STORAGE_KEY } from '@/data';
import * as cache from '@/cache';
import * as data from '@/data';

const DAY = 24 * 60 * 60 * 1000;
const PREFIX = 'mipas-snapshot:';

const snap = (over: Partial<cache.Snapshot> = {}): cache.Snapshot => ({
  lists: [{ id: 'l1', name: 'Bares' }],
  places: [{ id: 'p1', name: 'Bar do Zé', photos: [{ id: 'f1', storage_path: 'a/b.jpg', url: 'https://x/y.jpg' }] }],
  home: null,
  wishes: [],
  folders: [],
  ...over,
});

const storedSession = (userId: string | null) => {
  if (userId === null) localStorage.removeItem(AUTH_STORAGE_KEY);
  else localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user: { id: userId } }));
};

describe('snapshotKey', () => {
  it('keys the own map by user, or anon when signed out', () => {
    expect(cache.snapshotKey(null, 'u1')).toBe(`${PREFIX}map:u1`);
    expect(cache.snapshotKey(null, null)).toBe(`${PREFIX}map:anon`);
  });

  it('keys a shared list separately from the map', () => {
    expect(cache.snapshotKey('L9', null)).toBe(`${PREFIX}list:L9:anon`);
  });
});

describe('readSnapshot', () => {
  it('returns null when nothing is saved', () => {
    expect(cache.readSnapshot('missing')).toBeNull();
  });

  it('returns null for unparseable JSON', () => {
    localStorage.setItem('k', '{not json');
    expect(cache.readSnapshot('k')).toBeNull();
  });

  it('returns null for another version or malformed shapes', () => {
    localStorage.setItem('k', JSON.stringify({ v: 99, lists: [], places: [] }));
    expect(cache.readSnapshot('k')).toBeNull();
    localStorage.setItem('k', JSON.stringify({ v: 1, lists: {}, places: [] }));
    expect(cache.readSnapshot('k')).toBeNull();
    localStorage.setItem('k', JSON.stringify({ v: 1, lists: [], places: 'x' }));
    expect(cache.readSnapshot('k')).toBeNull();
    localStorage.setItem('k', 'null');
    expect(cache.readSnapshot('k')).toBeNull();
  });

  it('fills the optional parts with empty defaults', () => {
    localStorage.setItem('k', JSON.stringify({ v: 1, lists: [{ id: 'l' }], places: [] }));
    expect(cache.readSnapshot('k')).toEqual({ lists: [{ id: 'l' }], places: [], home: null, wishes: [], folders: [] });
  });

  it('keeps the saved optional parts when they have the right shape', () => {
    localStorage.setItem('k', JSON.stringify({
      v: 1, lists: [], places: [], home: { latitude: 1, longitude: 2 }, wishes: [{ id: 'w' }], folders: [{ id: 'f' }],
    }));
    const out = cache.readSnapshot('k');
    expect(out.home).toEqual({ latitude: 1, longitude: 2 });
    expect(out.wishes).toEqual([{ id: 'w' }]);
    expect(out.folders).toEqual([{ id: 'f' }]);
  });

  it('ignores wishes and folders saved in the wrong shape', () => {
    localStorage.setItem('k', JSON.stringify({ v: 1, lists: [], places: [], wishes: 'no', folders: {} }));
    const out = cache.readSnapshot('k');
    expect(out.wishes).toEqual([]);
    expect(out.folders).toEqual([]);
  });

  it('leaves a photo without a cached signed url empty', () => {
    const key = `${PREFIX}map:u1`;
    localStorage.setItem(key, JSON.stringify({
      v: 1,
      lists: [],
      places: [{ id: 'p', photos: [{ id: 'f', storage_path: 'x/y.jpg' }] }],
    }));
    const out = cache.readSnapshot(key);
    expect(out.places[0].photos[0].url).toBeNull();
  });
});

describe('writeSnapshot', () => {
  it('saves the snapshot without the signed photo urls', () => {
    const key = `${PREFIX}map:anon`;
    cache.writeSnapshot(key, null, snap());
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.v).toBe(1);
    expect(typeof saved.savedAt).toBe('number');
    expect(saved.places[0].photos[0].url).toBeUndefined();
    expect(saved.places[0].photos[0].storage_path).toBe('a/b.jpg');
    expect(saved.lists).toEqual([{ id: 'l1', name: 'Bares' }]);
  });

  it('writes places that have no photos array as an empty list', () => {
    const key = `${PREFIX}map:anon`;
    cache.writeSnapshot(key, null, snap({ places: [{ id: 'p2' }] }));
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.places[0].photos).toEqual([]);
  });

  it('drops the snapshot when there is nothing left to show', () => {
    const key = `${PREFIX}map:anon`;
    localStorage.setItem(key, '{"v":1}');
    cache.writeSnapshot(key, null, snap({ lists: [], places: [] }));
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('refuses to write an owner snapshot once the owner has signed out', () => {
    storedSession('someone-else');
    const key = `${PREFIX}map:u1`;
    cache.writeSnapshot(key, 'u1', snap());
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('writes an owner snapshot while the same owner is signed in', () => {
    storedSession('u1');
    const key = `${PREFIX}map:u1`;
    cache.writeSnapshot(key, 'u1', snap());
    expect(localStorage.getItem(key)).not.toBeNull();
  });

  it('ignores a full storage quota without throwing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => cache.writeSnapshot(`${PREFIX}map:anon`, null, snap())).not.toThrow();
  });
});

describe('clearing caches', () => {
  it('clearPrivateCaches removes every owner snapshot but keeps the anon one', () => {
    localStorage.setItem(`${PREFIX}map:u1`, '{}');
    localStorage.setItem(`${PREFIX}list:L:u2`, '{}');
    localStorage.setItem(`${PREFIX}map:anon`, '{}');
    localStorage.setItem('unrelated', 'keep');
    cache.clearPrivateCaches();
    expect(localStorage.getItem(`${PREFIX}map:u1`)).toBeNull();
    expect(localStorage.getItem(`${PREFIX}list:L:u2`)).toBeNull();
    expect(localStorage.getItem(`${PREFIX}map:anon`)).toBe('{}');
    expect(localStorage.getItem('unrelated')).toBe('keep');
  });

  it('clearCachesOfOtherUsers keeps only the signed-in owner snapshot', () => {
    localStorage.setItem(`${PREFIX}map:u1`, '{}');
    localStorage.setItem(`${PREFIX}map:u2`, '{}');
    cache.clearCachesOfOtherUsers('u1');
    expect(localStorage.getItem(`${PREFIX}map:u1`)).toBe('{}');
    expect(localStorage.getItem(`${PREFIX}map:u2`)).toBeNull();
  });

  it('clearCachesOfOtherUsers clears everything private when nobody is signed in', () => {
    localStorage.setItem(`${PREFIX}map:u1`, '{}');
    cache.clearCachesOfOtherUsers(null);
    expect(localStorage.getItem(`${PREFIX}map:u1`)).toBeNull();
  });

  it('clearCachesOfOtherUsers does nothing when there are no stale owner snapshots', () => {
    const spy = vi.spyOn(data, 'clearPhotoUrlCache');
    localStorage.setItem(`${PREFIX}map:u1`, '{}');
    cache.clearCachesOfOtherUsers('u1');
    expect(spy).not.toHaveBeenCalled();
  });

  it('survives storage that refuses to list or remove keys', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    localStorage.setItem(`${PREFIX}map:u1`, '{}');
    expect(() => cache.clearPrivateCaches()).not.toThrow();
  });

  it('survives storage whose keys cannot be listed', () => {
    const real = globalThis.localStorage;
    vi.stubGlobal('localStorage', new Proxy({}, { ownKeys() { throw new Error('no keys'); } }));
    try {
      expect(() => cache.clearPrivateCaches()).not.toThrow();
      expect(() => cache.clearCachesOfOtherUsers('u1')).not.toThrow();
    } finally {
      vi.stubGlobal('localStorage', real);
    }
  });
});

describe('pruning of old snapshots', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function freshCache() {
    return await import('@/cache');
  }

  it('removes snapshots older than 30 days, once per session', async () => {
    vi.useFakeTimers({ now: new Date('2026-06-01T00:00:00Z') });
    const fresh = await freshCache();
    localStorage.setItem(`${PREFIX}map:old`, JSON.stringify({ savedAt: Date.now() - 31 * DAY }));
    localStorage.setItem(`${PREFIX}map:fresh`, JSON.stringify({ savedAt: Date.now() - DAY }));
    localStorage.setItem(`${PREFIX}map:broken`, '{broken');
    localStorage.setItem(`${PREFIX}map:empty`, 'null');
    fresh.writeSnapshot(`${PREFIX}map:anon`, null, snap());
    expect(localStorage.getItem(`${PREFIX}map:old`)).toBeNull();
    expect(localStorage.getItem(`${PREFIX}map:broken`)).toBeNull();
    expect(localStorage.getItem(`${PREFIX}map:fresh`)).not.toBeNull();

    localStorage.setItem(`${PREFIX}map:old2`, JSON.stringify({ savedAt: 0 }));
    fresh.writeSnapshot(`${PREFIX}map:anon`, null, snap());
    expect(localStorage.getItem(`${PREFIX}map:old2`)).not.toBeNull();
  });

  it('treats a key that disappears while pruning as empty', async () => {
    vi.useFakeTimers({ now: new Date('2026-06-01T00:00:00Z') });
    const fresh = await freshCache();
    localStorage.setItem(`${PREFIX}map:gone`, '{}');
    const real = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (key === `${PREFIX}map:gone`) return null;
      return real.call(this, key);
    });
    fresh.writeSnapshot(`${PREFIX}map:anon`, null, snap());
    expect(localStorage.getItem(`${PREFIX}map:gone`)).toBeNull();
  });
});
