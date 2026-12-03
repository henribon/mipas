import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type Req, type Res } from './fakes/supabase';
import { config } from '@/theme';
import * as data from '@/data';

const SUPA = config.supabaseUrl;
const signedUrl = (path: string) => `${SUPA}/storage/v1/object/sign/place-photos/${path}?token=t`;
const boom = { message: 'boom', code: 'XX000' };

// Answers the table queries in the order they are made.
function sequence(...results: Res[]) {
  let i = 0;
  db.respond = () => results[i++] ?? { data: [], error: null };
}

const owner = () => { db.auth.session = { user: { id: 'u1' } }; };
const opsOf = (req: Req) => req.ops.map(o => o.name);
const lastReq = () => db.requests[db.requests.length - 1];

const placeRow = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: 'Bar do Zé',
  address: 'Rua Silva, 24',
  latitude: -23.5,
  longitude: -46.6,
  created_at: '2026-01-01T00:00:00Z',
  place_lists: [{ list_id: 'l1' }],
  place_photos: [],
  ...over,
});

beforeEach(() => {
  data.clearPhotoUrlCache();
});

describe('client configuration', () => {
  it('pins the auth storage key to the project reference', () => {
    expect(data.AUTH_STORAGE_KEY).toBe('sb-jutrmafktwlabkyjlfmi-auth-token');
    expect(data.supabase).toBeDefined();
  });
});

describe('lists', () => {
  it('a visitor reads only the public list columns', async () => {
    await data.fetchLists();
    expect(lastReq().table).toBe('lists');
    expect(lastReq().ops[0].args[0]).toContain('is_public');
    expect(lastReq().ops[0].args[0]).not.toContain('*');
  });

  it('the owner reads every list column', async () => {
    owner();
    await data.fetchLists();
    expect(lastReq().ops[0].args[0]).toBe('*');
  });

  it('fetchLists throws what the server answered', async () => {
    sequence({ data: null, error: boom });
    await expect(data.fetchLists()).rejects.toEqual(boom);
  });

  it('fetchListById looks up one list, or nothing', async () => {
    sequence({ data: { id: 'l1' }, error: null });
    expect(await data.fetchListById('l1')).toEqual({ id: 'l1' });
    expect(opsOf(lastReq())).toContain('maybeSingle');
    sequence({ data: null, error: boom });
    await expect(data.fetchListById('l1')).rejects.toEqual(boom);
  });

  it('createList sends only the given fields, folder included when set', async () => {
    sequence({ data: { id: 'new' }, error: null });
    expect(await data.createList({ name: 'Bares', icon: 'beer', color: '#000' })).toEqual({ id: 'new' });
    expect(lastReq().ops[0].args[0]).toEqual({ name: 'Bares', icon: 'beer', color: '#000' });

    sequence({ data: { id: 'new2' }, error: null });
    await data.createList({ name: 'Bares', icon: 'beer', color: '#000', folder_id: 'f1' });
    expect(lastReq().ops[0].args[0]).toEqual({ name: 'Bares', icon: 'beer', color: '#000', folder_id: 'f1' });
  });

  it('createList surfaces a failed insert', async () => {
    sequence({ data: null, error: boom });
    await expect(data.createList({ name: 'x', icon: null, color: null })).rejects.toEqual(boom);
  });

  it('updateList patches the list and returns the new row', async () => {
    sequence({ data: { id: 'l1', color: '#fff' }, error: null });
    expect(await data.updateList('l1', { color: '#fff' })).toEqual({ id: 'l1', color: '#fff' });
    expect(lastReq().ops[0]).toEqual({ name: 'update', args: [{ color: '#fff' }] });
    sequence({ data: null, error: boom });
    await expect(data.updateList('l1', {})).rejects.toEqual(boom);
  });

  it('moveListsToFolder moves many lists at once and reports failure', async () => {
    sequence({ error: null });
    await data.moveListsToFolder(['a', 'b'], 'f1');
    expect(opsOf(lastReq())).toEqual(['update', 'in']);
    sequence({ error: boom });
    await expect(data.moveListsToFolder(['a'], null)).rejects.toEqual(boom);
  });
});

describe('deleteList', () => {
  it('throws when the places of the list cannot be read', async () => {
    sequence({ data: null, error: boom });
    await expect(data.deleteList('l1')).rejects.toEqual(boom);
  });

  it('deletes a list without places and orphans nothing', async () => {
    sequence({ data: [], error: null }, { error: null });
    expect(await data.deleteList('l1')).toEqual([]);
    expect(db.requests).toHaveLength(2);
  });

  it('throws when the list itself cannot be deleted', async () => {
    sequence({ data: [{ place_id: 'p1' }], error: null }, { error: boom });
    await expect(data.deleteList('l1')).rejects.toEqual(boom);
  });

  it('throws when the remaining links cannot be read', async () => {
    sequence({ data: [{ place_id: 'p1' }], error: null }, { error: null }, { data: null, error: boom });
    await expect(data.deleteList('l1')).rejects.toEqual(boom);
  });

  it('deletes only the places that were left with no list, and returns their ids', async () => {
    sequence(
      { data: [{ place_id: 'p1' }, { place_id: 'p2' }], error: null },
      { error: null },
      { data: [{ place_id: 'p2' }], error: null },
      { error: null },
    );
    expect(await data.deleteList('l1')).toEqual(['p1']);
    const del = db.requests[3];
    expect(del.table).toBe('places');
    expect(del.ops[1]).toEqual({ name: 'in', args: ['id', ['p1']] });
  });

  it('throws when the orphaned places cannot be deleted', async () => {
    sequence(
      { data: [{ place_id: 'p1' }], error: null },
      { error: null },
      { data: [], error: null },
      { error: boom },
    );
    await expect(data.deleteList('l1')).rejects.toEqual(boom);
  });

  it('does not touch places when none of them became orphans', async () => {
    sequence(
      { data: [{ place_id: 'p1' }], error: null },
      { error: null },
      { data: [{ place_id: 'p1' }], error: null },
    );
    expect(await data.deleteList('l1')).toEqual([]);
    expect(db.requests).toHaveLength(3);
  });

  it('treats a missing answer for the remaining links as none left', async () => {
    sequence(
      { data: [{ place_id: 'p1' }], error: null },
      { error: null },
      { data: null, error: null },
      { error: null },
    );
    expect(await data.deleteList('l1')).toEqual(['p1']);
  });

  it('treats a list with no place links as having no places to check', async () => {
    sequence({ data: null, error: null }, { error: null });
    expect(await data.deleteList('l1')).toEqual([]);
  });
});

describe('places', () => {
  it('a visitor reads places through the public lists only', async () => {
    await data.fetchPlaces();
    expect(lastReq().ops[0].args[0]).toContain('place_lists!inner(list_id)');
  });

  it('the owner reads every place column', async () => {
    owner();
    await data.fetchPlaces();
    expect(lastReq().ops[0].args[0].startsWith('*, place_lists(list_id)')).toBe(true);
  });

  it('fetchPlaces shapes each row and sorts the photos', async () => {
    owner();
    sequence({
      data: [placeRow({
        place_photos: [
          { id: 'f2', storage_path: 'b', position: 2, created_at: 'b' },
          { id: 'f1', storage_path: 'a', position: 1, created_at: 'a' },
        ],
      })],
      error: null,
    });
    const [place] = await data.fetchPlaces();
    expect(place.list_ids).toEqual(['l1']);
    expect(place.place_photos).toBeUndefined();
    expect(place.photos.map((p: any) => p.id)).toEqual(['f1', 'f2']);
  });

  it('fetchPlaces breaks ties between photos at the same position by upload time', async () => {
    owner();
    sequence({
      data: [placeRow({
        place_photos: [
          { id: 'late', storage_path: 'x', position: 1, created_at: '2024-02-01' },
          { id: 'early', storage_path: 'y', position: 1, created_at: '2024-01-01' },
          { id: 'unplaced', storage_path: 'z', position: null, created_at: '2023-01-01' },
          { id: 'unplaced-late', storage_path: 'w', position: undefined, created_at: '2025-01-01' },
        ],
      })],
      error: null,
    });
    const [place] = await data.fetchPlaces();
    expect(place.photos.map((p: any) => p.id)).toEqual(['early', 'late', 'unplaced', 'unplaced-late']);
  });

  it('fetchPlaces throws the server error', async () => {
    sequence({ data: null, error: boom });
    await expect(data.fetchPlaces()).rejects.toEqual(boom);
  });

  it('fetchPlacesByListId filters by list, owner or visitor', async () => {
    sequence({ data: [placeRow()], error: null });
    const [visitor] = await data.fetchPlacesByListId('L');
    expect(lastReq().ops[0].args[0]).toContain('place_lists!inner(list_id)');
    expect(lastReq().ops[1]).toEqual({ name: 'eq', args: ['place_lists.list_id', 'L'] });
    expect(visitor.id).toBe('p1');

    owner();
    sequence({ data: [], error: null });
    await data.fetchPlacesByListId('L');
    expect(lastReq().ops[0].args[0]).toContain('place_lists!inner(list_id)');
  });

  it('fetchPlacesByListId throws the server error', async () => {
    sequence({ data: null, error: boom });
    await expect(data.fetchPlacesByListId('L')).rejects.toEqual(boom);
  });

  it('createPlace stores the place, links its lists and returns it', async () => {
    sequence(
      { data: { id: 'p9', name: 'Novo', latitude: 1, longitude: 2, place_photos: [] }, error: null },
      { error: null },
    );
    const created = await data.createPlace({
      name: 'Novo', address: 'Rua', latitude: 1, longitude: 2, category: null, rating: null,
      description: null, avg_price: null, instagram: null, list_ids: ['l1', '', 'l2'],
    });
    expect(created.id).toBe('p9');
    expect(created.list_ids).toEqual(['l1', 'l2']);
    expect(created.url).toBeUndefined();
    const link = db.requests[1];
    expect(link.table).toBe('place_lists');
    expect(link.ops[0].args[0]).toEqual([{ place_id: 'p9', list_id: 'l1' }, { place_id: 'p9', list_id: 'l2' }]);
  });

  it('createPlace without lists skips the link step', async () => {
    sequence({ data: { id: 'p9', place_photos: [] }, error: null });
    const created = await data.createPlace({
      name: 'Solto', address: 'Rua', latitude: 1, longitude: 2, category: 'Bar', rating: 8,
      description: 'x', avg_price: 10, instagram: 'a', list_ids: undefined,
    });
    expect(created.list_ids).toEqual([]);
    expect(db.requests).toHaveLength(1);
  });

  it('createPlace removes the half-made place when its link fails', async () => {
    sequence(
      { data: { id: 'p9', place_photos: [] }, error: null },
      { error: boom },
      { error: null },
    );
    await expect(data.createPlace({
      name: 'x', address: 'y', latitude: 1, longitude: 2, category: null, rating: null,
      description: null, avg_price: null, instagram: null, list_ids: ['l1'],
    })).rejects.toEqual(boom);
    expect(db.requests[2].table).toBe('places');
    expect(db.requests[2].ops[0].name).toBe('delete');
  });

  it('createPlace throws when the place itself is refused', async () => {
    sequence({ data: null, error: boom });
    await expect(data.createPlace({
      name: 'x', address: 'y', latitude: 1, longitude: 2, category: null, rating: null,
      description: null, avg_price: null, instagram: null, list_ids: [],
    })).rejects.toEqual(boom);
  });

  it('createPlace signs the photos that already exist on the new place', async () => {
    sequence({
      data: { id: 'p9', place_photos: [{ id: 'f1', storage_path: 'o/p9/1.jpg', position: 0 }] },
      error: null,
    });
    db.storage.respond = (_b, _m, args) => ({
      data: args[0].map((p: string) => ({ path: p, signedUrl: signedUrl(p) })),
      error: null,
    });
    const created = await data.createPlace({
      name: 'x', address: 'y', latitude: 1, longitude: 2, category: null, rating: null,
      description: null, avg_price: null, instagram: null, list_ids: [],
    });
    expect(created.photos[0].url).toBe(signedUrl('o/p9/1.jpg'));
  });

  it('a place whose photo list comes back null has no photos', async () => {
    owner();
    sequence({ data: [placeRow({ place_photos: null })], error: null });
    const [place] = await data.fetchPlaces();
    expect(place.photos).toEqual([]);
  });

  it('updatePhoto leaves the url empty when storage gives none back', async () => {
    sequence({ data: { id: 'f1', storage_path: 'o/p9/1.jpg' }, error: null });
    db.storage.respond = () => ({ data: [], error: null });
    const photo = await data.updatePhoto('f1', { title: 't' });
    expect(photo.url).toBeNull();
  });

  it('applyPhotoUrls fills only the photos that are still missing a url', () => {
    const places = [{
      id: 'p1',
      photos: [{ storage_path: 'a', url: 'A-ja-tem' }, { storage_path: 'b' }],
    }];
    const out = data.applyPhotoUrls(places, { a: 'A-novo', b: 'B' });
    expect(out[0].photos[0].url).toBe('A-ja-tem');
    expect(out[0].photos[1].url).toBe('B');
  });

  it('applyPhotoUrls hands back the same places when nothing was missing', () => {
    const places = [{ id: 'p1', photos: [{ storage_path: 'a', url: 'A' }] }];
    expect(data.applyPhotoUrls(places, { a: 'other' })).toBe(places);
  });

  it('setPlaceLists swaps the links that changed and ignores blanks', async () => {
    sequence(
      { data: [{ list_id: 'a' }, { list_id: 'b' }], error: null },
      { error: null },
      { error: null },
    );
    const ids = await data.setPlaceLists('p1', ['b', 'c', null as unknown as string]);
    expect(ids).toEqual(['b', 'c']);
    expect(db.requests[1].ops[2]).toEqual({ name: 'in', args: ['list_id', ['a']] });
    expect(db.requests[2].ops[0].args[0]).toEqual([{ place_id: 'p1', list_id: 'c' }]);
  });

  it('setPlaceLists makes no writes when nothing changed', async () => {
    sequence({ data: [{ list_id: 'a' }], error: null });
    expect(await data.setPlaceLists('p1', ['a'])).toEqual(['a']);
    expect(db.requests).toHaveLength(1);
  });

  it('setPlaceLists handles a missing list argument', async () => {
    sequence({ data: null, error: null });
    expect(await data.setPlaceLists('p1', undefined)).toEqual([]);
  });

  it('setPlaceLists reports a failed read, delete or insert', async () => {
    sequence({ data: null, error: boom });
    await expect(data.setPlaceLists('p1', ['a'])).rejects.toEqual(boom);

    sequence({ data: [{ list_id: 'a' }], error: null }, { error: boom });
    await expect(data.setPlaceLists('p1', [])).rejects.toEqual(boom);

    sequence({ data: [], error: null }, { error: boom });
    await expect(data.setPlaceLists('p1', ['a'])).rejects.toEqual(boom);
  });

  it('updatePlace patches the place and returns it with photo urls', async () => {
    sequence({ data: placeRow({ name: 'Novo' }), error: null });
    const updated = await data.updatePlace('p1', { name: 'Novo' });
    expect(updated.name).toBe('Novo');
    expect(lastReq().ops[0]).toEqual({ name: 'update', args: [{ name: 'Novo' }] });
    sequence({ data: null, error: boom });
    await expect(data.updatePlace('p1', {})).rejects.toEqual(boom);
  });

  it('deletePlace and setPlaceShared write one row and report failures', async () => {
    sequence({ error: null });
    await data.deletePlace('p1');
    expect(lastReq().ops[0].name).toBe('delete');
    sequence({ error: boom });
    await expect(data.deletePlace('p1')).rejects.toEqual(boom);

    sequence({ error: null });
    await data.setPlaceShared('p1', true);
    expect(lastReq().ops[0]).toEqual({ name: 'update', args: [{ is_shared: true }] });
    sequence({ error: boom });
    await expect(data.setPlaceShared('p1', false)).rejects.toEqual(boom);
  });
});

describe('fetchSharedPlace', () => {
  it('is null when the place is not shared', async () => {
    sequence({ data: null, error: null });
    expect(await data.fetchSharedPlace('p1')).toBeNull();
  });

  it('returns the place with the lists it is in, skipping missing ones', async () => {
    sequence({
      data: placeRow({
        place_lists: [{ lists: { id: 'l1', name: 'Bares', is_public: true } }, { lists: null }],
      }),
      error: null,
    });
    const place = await data.fetchSharedPlace('p1');
    expect(place.lists).toEqual([{ id: 'l1', name: 'Bares', is_public: true }]);
    expect(place.name).toBe('Bar do Zé');
  });

  it('handles a shared place with no list links at all', async () => {
    sequence({ data: placeRow({ place_lists: undefined }), error: null });
    expect((await data.fetchSharedPlace('p1')).lists).toEqual([]);
  });

  it('throws the server error', async () => {
    sequence({ data: null, error: boom });
    await expect(data.fetchSharedPlace('p1')).rejects.toEqual(boom);
  });
});

describe('folders', () => {
  it('a visitor gets no folders and makes no request', async () => {
    expect(await data.fetchFolders()).toEqual([]);
    expect(db.requests).toHaveLength(0);
  });

  it('the owner reads the folders', async () => {
    owner();
    sequence({ data: [{ id: 'f1' }], error: null });
    expect(await data.fetchFolders()).toEqual([{ id: 'f1' }]);
    expect(lastReq().table).toBe('list_folders');
    sequence({ data: null, error: boom });
    await expect(data.fetchFolders()).rejects.toEqual(boom);
  });

  it('createFolder, updateFolder report the new row or the failure', async () => {
    sequence({ data: { id: 'f1', name: 'Viagens' }, error: null });
    expect(await data.createFolder({ name: 'Viagens' })).toEqual({ id: 'f1', name: 'Viagens' });
    expect(lastReq().ops[0].args[0]).toEqual({ name: 'Viagens', parent_id: null });
    sequence({ data: null, error: boom });
    await expect(data.createFolder({ name: 'x', parent_id: 'p' })).rejects.toEqual(boom);

    sequence({ data: { id: 'f1', name: 'Novo' }, error: null });
    expect(await data.updateFolder('f1', { name: 'Novo' })).toEqual({ id: 'f1', name: 'Novo' });
    sequence({ data: null, error: boom });
    await expect(data.updateFolder('f1', {})).rejects.toEqual(boom);
  });

  it('deleteFolder moves the contents up one level before deleting the folder', async () => {
    sequence({ error: null }, { error: null }, { error: null });
    await data.deleteFolder({ id: 'f1', name: 'x', parent_id: 'up' });
    expect(db.requests[0].ops[0].args[0]).toEqual({ folder_id: 'up' });
    expect(db.requests[1].ops[0].args[0]).toEqual({ parent_id: 'up' });
    expect(db.requests[2].ops[0].name).toBe('delete');
  });

  it('deleteFolder moves to the top level when the folder had no parent', async () => {
    sequence({ error: null }, { error: null }, { error: null });
    await data.deleteFolder({ id: 'f1', name: 'x', parent_id: null });
    expect(db.requests[0].ops[0].args[0]).toEqual({ folder_id: null });
  });

  it('deleteFolder stops at the first step that fails', async () => {
    sequence({ error: boom });
    await expect(data.deleteFolder({ id: 'f1', parent_id: null })).rejects.toEqual(boom);
    expect(db.requests).toHaveLength(1);

    db.requests = [];
    sequence({ error: null }, { error: boom });
    await expect(data.deleteFolder({ id: 'f1', parent_id: null })).rejects.toEqual(boom);
    expect(db.requests).toHaveLength(2);

    db.requests = [];
    sequence({ error: null }, { error: null }, { error: boom });
    await expect(data.deleteFolder({ id: 'f1', parent_id: null })).rejects.toEqual(boom);
  });
});

describe('photo urls', () => {
  beforeEach(() => {
    data.clearPhotoUrlCache();
  });

  it('signs missing photos with a day of validity and reuses them afterwards', async () => {
    db.storage.respond = (_b, _m, args) => ({
      data: args[0].map((p: string) => ({ path: p, signedUrl: signedUrl(p) })),
      error: null,
    });
    const place = { photos: [{ id: 'f1', storage_path: 'x/1.jpg' }] };
    const out = await data.signMissingPhotoUrls([place]);
    expect(out).toEqual({ 'x/1.jpg': signedUrl('x/1.jpg') });
    expect(db.storage.calls[0].args[1]).toBe(60 * 60 * 24);
    expect(JSON.parse(localStorage.getItem('mipas-photo-urls')!)['x/1.jpg'].url).toBe(signedUrl('x/1.jpg'));

    const again = await data.signMissingPhotoUrls([place]);
    expect(again).toEqual({ 'x/1.jpg': signedUrl('x/1.jpg') });
    expect(db.storage.calls).toHaveLength(1);
  });

  it('returns null when every photo already has its url', async () => {
    expect(await data.signMissingPhotoUrls([{ photos: [{ url: 'x', storage_path: 'a' }] }])).toBeNull();
    expect(await data.signMissingPhotoUrls([{}])).toBeNull();
  });

  it('keeps the photos it could sign when Storage fails', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.storage.respond = () => ({ data: null, error: boom });
    const out = await data.signMissingPhotoUrls([{ photos: [{ id: 'f', storage_path: 'a.jpg' }] }]);
    expect(out).toEqual({});
    expect(errSpy).toHaveBeenCalled();
  });

  it('accepts the older signedURL key and skips entries without an url', async () => {
    db.storage.respond = () => ({
      data: [{ path: 'old-a.jpg', signedURL: signedUrl('old-a.jpg') }, { path: 'old-b.jpg', signedUrl: '' }],
      error: null,
    });
    const out = await data.signMissingPhotoUrls([{ photos: [{ storage_path: 'old-a.jpg' }, { storage_path: 'old-b.jpg' }] }]);
    expect(out).toEqual({ 'old-a.jpg': signedUrl('old-a.jpg') });
  });

  it('reads the saved urls, ignoring a broken or foreign-shaped cache', async () => {
    localStorage.setItem('mipas-photo-urls', '{bad');
    vi.resetModules();
    let fresh = await import('@/data');
    expect(fresh.withCachedPhotoUrls([{ photos: [{ storage_path: 'a' }] }])[0].photos[0].url).toBeNull();

    localStorage.setItem('mipas-photo-urls', 'null');
    vi.resetModules();
    fresh = await import('@/data');
    expect(fresh.withCachedPhotoUrls([{ photos: [{ storage_path: 'a' }] }])[0].photos[0].url).toBeNull();
  });

  it('only reuses saved urls that point at this project and last at least 8 hours', async () => {
    const now = Date.now();
    localStorage.setItem('mipas-photo-urls', JSON.stringify({
      good: { url: `${SUPA}/x`, exp: now + 20 * 60 * 60 * 1000 },
      soon: { url: `${SUPA}/y`, exp: now + 60 * 1000 },
      foreign: { url: 'https://other.example/z', exp: now + 20 * 60 * 60 * 1000 },
    }));
    vi.resetModules();
    const fresh = await import('@/data');
    const out = fresh.withCachedPhotoUrls([{ photos: [{ storage_path: 'good' }, { storage_path: 'soon' }, { storage_path: 'foreign' }] }]);
    expect(out[0].photos.map((p: any) => p.url)).toEqual([`${SUPA}/x`, null, null]);
  });

  it('drops expired entries from the saved cache on the next save', async () => {
    db.storage.respond = (_b, _m, args) => ({
      data: args[0].map((p: string) => ({ path: p, signedUrl: `${SUPA}/new/${p}` })),
      error: null,
    });
    localStorage.setItem('mipas-photo-urls', JSON.stringify({ stale: { url: `${SUPA}/s`, exp: 0 } }));
    vi.resetModules();
    const fresh = await import('@/data');
    await fresh.signMissingPhotoUrls([{ photos: [{ storage_path: 'n' }] }]);
    const saved = JSON.parse(localStorage.getItem('mipas-photo-urls')!);
    expect(Object.keys(saved)).toEqual(['n']);
  });

  it('tolerates storage that refuses the saved cache', async () => {
    db.storage.respond = (_b, _m, args) => ({
      data: args[0].map((p: string) => ({ path: p, signedUrl: `${SUPA}/q/${p}` })),
      error: null,
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await expect(data.signMissingPhotoUrls([{ photos: [{ storage_path: 'k' }] }])).resolves.toEqual({ k: `${SUPA}/q/k` });
  });

  it('applyPhotoUrls fills only the photos still missing an url', () => {
    const places = [{ id: 'p', photos: [{ id: 'f', storage_path: 'a', url: null }] }];
    const changed = data.applyPhotoUrls(places, { a: 'https://u/a' });
    expect(changed[0].photos[0].url).toBe('https://u/a');
    expect(changed).not.toBe(places);
    const same = data.applyPhotoUrls(changed, { a: 'https://other' });
    expect(same).toBe(changed);
    const untouched = data.applyPhotoUrls([{ photos: [{ storage_path: 'z', url: null }] }], {});
    expect(untouched[0].photos[0].url).toBeNull();
    expect(data.applyPhotoUrls([{}], {})).toEqual([{}]);
  });

  it('clearPhotoUrlCache forgets the urls and their saved copy', async () => {
    db.storage.respond = (_b, _m, args) => ({
      data: args[0].map((p: string) => ({ path: p, signedUrl: `${SUPA}/c/${p}` })),
      error: null,
    });
    await data.signMissingPhotoUrls([{ photos: [{ storage_path: 'c1' }] }]);
    data.clearPhotoUrlCache();
    expect(localStorage.getItem('mipas-photo-urls')).toBeNull();
    expect(data.withCachedPhotoUrls([{ photos: [{ storage_path: 'c1' }] }])[0].photos[0].url).toBeNull();
  });

  it('clearPhotoUrlCache tolerates storage that refuses removal', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => data.clearPhotoUrlCache()).not.toThrow();
  });

  it('withCachedPhotoUrls leaves a photo that has no url', () => {
    const out = data.withCachedPhotoUrls([{ id: 'x' }]);
    expect(out).toEqual([{ id: 'x', photos: [] }]);
  });

  it('withCachedPhotoUrls keeps a photo list that is already empty', () => {
    expect(data.withCachedPhotoUrls([{ photos: [] }])).toEqual([{ photos: [] }]);
  });
});

describe('photo upload, edit and delete', () => {
  let canvasFor: ((w: number, h: number) => any) | null;
  let bitmapOf: (file: File, opts?: unknown) => Promise<any>;
  const realContext = HTMLCanvasElement.prototype.getContext;
  const realToBlob = HTMLCanvasElement.prototype.toBlob;

  beforeEach(() => {
    canvasFor = null;
    bitmapOf = async (_file, _opts) => ({ width: 800, height: 600, close: vi.fn() });
    vi.stubGlobal('createImageBitmap', (file: File, opts?: unknown) => bitmapOf(file, opts));
    HTMLCanvasElement.prototype.getContext = (() => ({
      fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn(),
    })) as any;
    HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, cb: BlobCallback) {
      const blob = canvasFor ? canvasFor(this.width, this.height) : new Blob(['x'.repeat(10)], { type: 'image/jpeg' });
      cb(blob);
    };
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = realContext;
    HTMLCanvasElement.prototype.toBlob = realToBlob;
  });

  function photoFile(name: string, type: string, size = 5000) {
    return new File(['x'.repeat(size)], name, { type });
  }

  function storageAnswers(url = signedUrl('x.jpg')) {
    db.storage.respond = (_b, method, args) => {
      if (method === 'upload') return { error: null };
      if (method === 'remove') return { error: null };
      return { data: args[0].map((p: string) => ({ path: p, signedUrl: url })), error: null };
    };
  }

  it('uploads a photo under the owner and place, then links the row', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', place_id: 'p1', storage_path: 'u1/p1/x.jpg', title: 'Fachada' }, error: null });
    const file = photoFile('foto.png', 'image/png', 50000);
    const photo = await data.uploadPhoto('u1', 'p1', file, 'Fachada');
    expect(photo.url).toBe(signedUrl('x.jpg'));
    const upload = db.storage.calls.find(c => c.method === 'upload')!;
    expect(upload.bucket).toBe('place-photos');
    expect(upload.args[0]).toMatch(/^u1\/p1\/\d+-[a-z0-9]+\.(png|jpg)$/);
    expect(upload.args[2].cacheControl).toBe(String(60 * 60 * 24 * 365));
    expect(lastReq().ops[0].args[0]).toMatchObject({ place_id: 'p1', title: 'Fachada' });
  });

  it('stores a compressed photo as jpeg, and keeps a file that did not shrink', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    canvasFor = () => new Blob(['x'.repeat(2000)], { type: 'image/jpeg' });
    const big = photoFile('foto.heic', 'image/heic', 1000);
    await data.uploadPhoto('u1', 'p1', big, null);
    const up = db.storage.calls.find(c => c.method === 'upload')!;
    expect(up.args[0].endsWith('.jpg')).toBe(false);
    expect(up.args[2].contentType).toBe('image/heic');
    expect(lastReq().ops[0].args[0].title).toBeNull();
  });

  it('shrinks a large photo to a jpeg blob, scaled to 1600px', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    bitmapOf = async () => ({ width: 4000, height: 2000, close: vi.fn() });
    const sizes: number[][] = [];
    canvasFor = (w, h) => { sizes.push([w, h]); return new Blob(['tiny'], { type: 'image/jpeg' }); };
    await data.uploadPhoto('u1', 'p1', photoFile('a.png', 'image/png', 900000), 'T');
    expect(sizes[0]).toEqual([1600, 800]);
    const up = db.storage.calls.find(c => c.method === 'upload')!;
    expect(up.args[0].endsWith('.jpg')).toBe(true);
    expect(up.args[2].contentType).toBe('image/jpeg');
  });

  it('uses the jpeg extension when the picked file has no name', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    canvasFor = () => new Blob(['x'.repeat(2000000)], { type: 'image/jpeg' });
    const file = new File(['x'.repeat(900000)], '', { type: 'image/png' });
    await data.uploadPhoto('u1', 'p1', file, null);
    expect(db.storage.calls.find(c => c.method === 'upload')!.args[0].endsWith('.jpg')).toBe(true);
  });

  it('retries the decode without the orientation option when that fails', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    const calls: unknown[] = [];
    bitmapOf = async (_f, opts) => {
      calls.push(opts);
      if (opts) throw new Error('orientation unsupported');
      return { width: 100, height: 100 };
    };
    canvasFor = () => new Blob(['t'], { type: 'image/jpeg' });
    await data.uploadPhoto('u1', 'p1', photoFile('a.jpg', 'image/jpeg', 800), null);
    expect(calls).toHaveLength(2);
  });

  it('keeps the original file when no bitmap can be made at all', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    bitmapOf = async () => { throw new Error('nope'); };
    const file = photoFile('a.jpg', 'image/jpeg', 800);
    await data.uploadPhoto('u1', 'p1', file, null);
    const up = db.storage.calls.find(c => c.method === 'upload')!;
    expect(up.args[1]).toBe(file);
  });

  it('keeps the original when the canvas gives no blob', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    canvasFor = () => null;
    const file = photoFile('a.jpg', 'image/jpeg', 800);
    await data.uploadPhoto('u1', 'p1', file, null);
    expect(db.storage.calls.find(c => c.method === 'upload')!.args[1]).toBe(file);
  });

  it('skips the bitmap for svg, gif and non-image files', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    const spy = vi.fn();
    bitmapOf = async (f, o) => { spy(f, o); return { width: 1, height: 1 }; };
    const svg = photoFile('a.svg', 'image/svg+xml', 100);
    await data.uploadPhoto('u1', 'p1', svg, null);
    const gif = photoFile('a.gif', 'image/gif', 100);
    await data.uploadPhoto('u1', 'p1', gif, null);
    const txt = photoFile('a.txt', '', 100);
    await data.uploadPhoto('u1', 'p1', txt, null);
    expect(spy).not.toHaveBeenCalled();
  });

  it('a bitmap without a close method is fine', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a' }, error: null });
    bitmapOf = async () => ({ width: 2000, height: 2000 });
    canvasFor = () => new Blob(['t'], { type: 'image/jpeg' });
    await expect(data.uploadPhoto('u1', 'p1', photoFile('a.jpg', 'image/jpeg', 900000), null)).resolves.toBeDefined();
  });

  it('reports a failed upload to Storage and a failed link to the table', async () => {
    db.storage.respond = (_b, method) => (method === 'upload' ? { error: boom } : { data: [], error: null });
    await expect(data.uploadPhoto('u1', 'p1', photoFile('a.jpg', 'image/jpeg', 800), null)).rejects.toEqual(boom);

    storageAnswers();
    sequence({ data: null, error: boom });
    await expect(data.uploadPhoto('u1', 'p1', photoFile('a.jpg', 'image/jpeg', 800), null)).rejects.toEqual(boom);
  });

  it('reorderPhotos writes each position and returns the rows', async () => {
    sequence({ data: { id: 'a' }, error: null }, { data: { id: 'b' }, error: null });
    expect(await data.reorderPhotos(['a', 'b'])).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(db.requests[0].ops[0]).toEqual({ name: 'update', args: [{ position: 0 }] });
    expect(db.requests[1].ops[0]).toEqual({ name: 'update', args: [{ position: 1 }] });
  });

  it('reorderPhotos reports the first failed write', async () => {
    sequence({ data: { id: 'a' }, error: null }, { data: null, error: boom });
    await expect(data.reorderPhotos(['a', 'b'])).rejects.toEqual(boom);
  });

  it('updatePhoto returns the row with its url, or the failure', async () => {
    storageAnswers();
    sequence({ data: { id: 'f1', storage_path: 'a.jpg', title: 'Novo' }, error: null });
    const out = await data.updatePhoto('f1', { title: 'Novo' });
    expect(out).toEqual({ id: 'f1', storage_path: 'a.jpg', title: 'Novo', url: signedUrl('x.jpg') });
    sequence({ data: null, error: boom });
    await expect(data.updatePhoto('f1', {})).rejects.toEqual(boom);
  });

  it('deletePhoto removes the file and the row, even if the file was already gone', async () => {
    db.storage.respond = () => ({ error: boom });
    sequence({ error: null });
    await data.deletePhoto({ id: 'f1', storage_path: 'a.jpg' });
    expect(db.storage.calls[0].method).toBe('remove');
    expect(db.requests[0].ops[0].name).toBe('delete');
    sequence({ error: boom });
    await expect(data.deletePhoto({ id: 'f1', storage_path: 'a.jpg' })).rejects.toEqual(boom);
  });
});

describe('wishes and home', () => {
  it('lists, creates, updates and deletes wishes', async () => {
    sequence({ data: [{ id: 'w1' }], error: null });
    expect(await data.fetchWishes()).toEqual([{ id: 'w1' }]);
    sequence({ data: null, error: boom });
    await expect(data.fetchWishes()).rejects.toEqual(boom);

    sequence({ data: { id: 'w2' }, error: null });
    expect(await data.createWish({ name: 'x', address: 'y', latitude: 1, longitude: 2, instagram: null, note: null }))
      .toEqual({ id: 'w2' });
    sequence({ data: null, error: boom });
    await expect(data.createWish({ name: 'x', address: 'y', latitude: 1, longitude: 2, instagram: null, note: null }))
      .rejects.toEqual(boom);

    sequence({ data: { id: 'w2', note: 'n' }, error: null });
    expect(await data.updateWish('w2', { note: 'n' })).toEqual({ id: 'w2', note: 'n' });
    sequence({ data: null, error: boom });
    await expect(data.updateWish('w2', {})).rejects.toEqual(boom);

    sequence({ error: null });
    await data.deleteWish('w2');
    sequence({ error: boom });
    await expect(data.deleteWish('w2')).rejects.toEqual(boom);
  });

  it('reads, saves and clears the home point', async () => {
    sequence({ data: { latitude: 1, longitude: 2 }, error: null });
    expect(await data.fetchHome()).toEqual({ latitude: 1, longitude: 2 });
    sequence({ data: null, error: boom });
    await expect(data.fetchHome()).rejects.toEqual(boom);

    sequence({ data: { latitude: 3, longitude: 4 }, error: null });
    expect(await data.saveHome('u1', { latitude: 3, longitude: 4 })).toEqual({ latitude: 3, longitude: 4 });
    expect(lastReq().ops[0]).toEqual({
      name: 'upsert',
      args: [{ owner_id: 'u1', latitude: 3, longitude: 4 }, { onConflict: 'owner_id' }],
    });
    sequence({ data: null, error: boom });
    await expect(data.saveHome('u1', { latitude: 3, longitude: 4 })).rejects.toEqual(boom);

    sequence({ error: null });
    await data.clearHome('u1');
    sequence({ error: boom });
    await expect(data.clearHome('u1')).rejects.toEqual(boom);
  });
});

