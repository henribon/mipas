import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as data from '@/data';
import { readSnapshot } from '@/cache';
import { shareOrCopy } from '@/share';
import { useMipasData } from '@/hooks/useMipasData';

// The same data and share mocks as hooks-data.test.tsx, for the branches that need a second list or place.
vi.mock('@/data', () => ({
  fetchListById: vi.fn(),
  fetchPlacesByListId: vi.fn(),
  fetchLists: vi.fn(),
  fetchPlaces: vi.fn(),
  fetchFolders: vi.fn(),
  fetchHome: vi.fn(),
  fetchWishes: vi.fn(),
  signMissingPhotoUrls: vi.fn(),
  applyPhotoUrls: vi.fn(),
  updateList: vi.fn(),
  createFolder: vi.fn(),
  updateFolder: vi.fn(),
  moveListsToFolder: vi.fn(),
  deleteFolder: vi.fn(),
  setPlaceLists: vi.fn(),
  setPlaceShared: vi.fn(),
  updatePlace: vi.fn(),
  uploadPhoto: vi.fn(),
  updatePhoto: vi.fn(),
  reorderPhotos: vi.fn(),
  deletePhoto: vi.fn(),
  deleteWish: vi.fn(),
  saveHome: vi.fn(),
  clearHome: vi.fn(),
}));

vi.mock('@/cache', () => ({
  readSnapshot: vi.fn(() => null),
  snapshotKey: vi.fn((listId, userId) => `key:${listId ?? '-'}:${userId ?? '-'}`),
  writeSnapshot: vi.fn(),
}));

vi.mock('@/share', () => ({
  appUrl: vi.fn((path: string) => `https://app.test/${path}`),
  placeShareUrl: vi.fn((id: string) => `https://app.test/?place=${id}`),
  shareOrCopy: vi.fn(),
}));

const lista = (over: Record<string, any> = {}) => ({
  id: 'l1', name: 'Bares', color: '#111111', is_public: false, folder_id: null, ...over,
});
const lugar = (over: Record<string, any> = {}) => ({
  id: 'p1', name: 'Bar do Zé', latitude: -23.5, longitude: -46.6, list_ids: ['l1'],
  photos: [{ id: 'f1', storage_path: 'o/p1/1.jpg', url: 'U1' }], cover_photo_id: 'f1', is_shared: false, ...over,
});
const pasta = (over: Record<string, any> = {}) => ({ id: 'd1', name: 'Viagens', parent_id: null, ...over });

function base(over: Record<string, any> = {}) {
  return {
    sharedMode: false,
    sharedListId: null,
    authReady: true,
    session: { user: { id: 'u1' } },
    canEdit: true,
    fail: vi.fn(),
    ...over,
  };
}

// Loads the owner's data with the given lists and places, and waits until it is on screen.
async function carregado({ listas = [lista()], lugares = [lugar()], pastas = [], ...over }: any = {}) {
  vi.mocked(data.fetchLists).mockResolvedValue(listas as any);
  vi.mocked(data.fetchPlaces).mockResolvedValue(lugares as any);
  vi.mocked(data.fetchFolders).mockResolvedValue(pastas as any);
  const r = renderHook((props: any) => useMipasData(props), { initialProps: base(over) });
  await waitFor(() => expect(r.result.current.loadingData).toBe(false));
  return r;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(data.fetchListById).mockResolvedValue(lista({ is_public: true }) as any);
  vi.mocked(data.fetchPlacesByListId).mockResolvedValue([lugar()] as any);
  vi.mocked(data.fetchHome).mockResolvedValue(null as any);
  vi.mocked(data.fetchWishes).mockResolvedValue([] as any);
  vi.mocked(data.signMissingPhotoUrls).mockResolvedValue(null as any);
  vi.mocked(data.applyPhotoUrls).mockImplementation((cur: any) => cur);
  vi.mocked(readSnapshot).mockReturnValue(null);
});

describe('lists with more than one list on screen', () => {
  it('recolouring one list leaves the others as they are', async () => {
    const { result } = await carregado({ listas: [lista(), lista({ id: 'l2', name: 'Praias', color: '#222222' })] });
    await act(async () => { await result.current.setListColor(result.current.lists[0], '#333333'); });
    expect(result.current.lists.map(l => l.color)).toEqual(['#333333', '#222222']);
  });

  it('a recolour the server refuses is undone for that list only', async () => {
    vi.mocked(data.updateList).mockRejectedValueOnce(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail, listas: [lista(), lista({ id: 'l2', name: 'Praias', color: '#222222' })] });
    await act(async () => { await result.current.setListColor(result.current.lists[0], '#333333'); });
    expect(result.current.lists.map(l => l.color)).toEqual(['#111111', '#222222']);
    expect(fail).toHaveBeenCalledWith('Não deu pra mudar a cor da lista', expect.any(Error));
  });

  it('moving one list into a folder leaves the other lists where they are', async () => {
    const { result } = await carregado({
      listas: [lista(), lista({ id: 'l2', name: 'Praias' })],
      pastas: [pasta()],
    });
    await act(async () => { await result.current.moveListsToFolder(['l1'], 'd1'); });
    expect(result.current.lists.map(l => l.folder_id)).toEqual(['d1', null]);
  });

  it('a move the server refuses puts back only the list that moved', async () => {
    vi.mocked(data.moveListsToFolder).mockRejectedValueOnce(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({
      fail,
      listas: [lista(), lista({ id: 'l2', name: 'Praias' })],
      pastas: [pasta()],
    });
    await act(async () => { await result.current.moveListsToFolder(['l1'], 'd1'); });
    expect(result.current.lists.map(l => l.folder_id)).toEqual([null, null]);
    expect(fail).toHaveBeenCalledWith('Não deu pra mover a lista', expect.any(Error));
  });

  it('deleting a folder moves its lists up and leaves the lists elsewhere alone', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { result } = await carregado({
      listas: [lista({ folder_id: 'd1' }), lista({ id: 'l2', name: 'Praias', folder_id: 'd2' })],
      pastas: [pasta(), pasta({ id: 'd2', name: 'Outra' })],
    });
    await act(async () => { await result.current.deleteFolder(result.current.folders[0], { lists: 1, folders: 0 }); });
    expect(result.current.lists.map(l => l.folder_id)).toEqual([null, 'd2']);
  });
});

describe('places with more than one place on screen', () => {
  it('a place can leave one list and stay in the others, while other places are untouched', async () => {
    const { result } = await carregado({
      lugares: [lugar({ list_ids: ['l1', 'l2'] }), lugar({ id: 'p2', name: 'Outro', list_ids: ['l1', 'l2'] })],
    });
    await act(async () => { await result.current.removePlaceFromList(result.current.places[0], 'l1'); });
    expect(result.current.places.map(p => p.list_ids)).toEqual([['l2'], ['l1', 'l2']]);
  });

  it('a place with no lists recorded is left out of the list it is being taken from', async () => {
    const { result } = await carregado({ lugares: [lugar({ list_ids: undefined })] });
    await act(async () => { await result.current.removePlaceFromList({ id: 'p1' }, 'l1'); });
    expect(data.setPlaceLists).not.toHaveBeenCalled();
  });

  it('sharing a private list makes only that list public', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    vi.mocked(data.updateList).mockResolvedValue(lista({ is_public: true }) as any);
    const { result } = await carregado({ listas: [lista(), lista({ id: 'l2', name: 'Praias' })] });
    await act(async () => { await result.current.shareList(result.current.lists[0]); });
    expect(result.current.lists.map(l => l.is_public)).toEqual([true, false]);
  });

  it('sharing a place makes only that place shared', async () => {
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    vi.mocked(data.setPlaceShared).mockResolvedValue(undefined as any);
    const { result } = await carregado({ lugares: [lugar({ is_shared: false }), lugar({ id: 'p2', name: 'Outro' })] });
    await act(async () => { await result.current.sharePlace(result.current.places[0]); });
    expect(result.current.places.map(p => p.is_shared)).toEqual([true, false]);
  });

  it('stopping a share of a place without lists recorded still works, and others stay shared', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.setPlaceShared).mockResolvedValue(undefined as any);
    const { result } = await carregado({
      lugares: [lugar({ is_shared: true, list_ids: undefined }), lugar({ id: 'p2', name: 'Outro', is_shared: true })],
    });
    await act(async () => { await result.current.unsharePlace(result.current.places[0]); });
    expect(result.current.places.map(p => p.is_shared)).toEqual([false, true]);
  });

  it('a place without list fields is unshared, and the warning follows the public lists it is in', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.setPlaceShared).mockResolvedValue(undefined as any);
    const { result } = await carregado({
      listas: [lista({ is_public: true })],
      lugares: [lugar({ is_shared: true, list_ids: undefined })],
    });
    await act(async () => { await result.current.unsharePlace(result.current.places[0]); });
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Quem tiver o link do card não vai mais conseguir abrir.'));
    expect(result.current.places[0].is_shared).toBe(false);
  });

  it('a photo title saved on a place that comes back without photos keeps the rest of the place', async () => {
    vi.mocked(data.updatePlace).mockResolvedValue({ id: 'p1', name: 'Novo nome' } as any);
    vi.mocked(data.updatePhoto).mockResolvedValue({ id: 'f1', title: 'Fachada' } as any);
    const { result } = await carregado({ lugares: [lugar()] });
    await act(async () => {
      await result.current.savePlaceEdits('p1', { name: 'Novo nome' }, [{ id: 'f1', patch: { title: 'Fachada' } }], null);
    });
    expect(result.current.places[0].name).toBe('Novo nome');
  });

  it('a stop the server refuses is undone for that place only', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.setPlaceShared).mockRejectedValueOnce(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({
      fail,
      lugares: [lugar({ is_shared: true }), lugar({ id: 'p2', name: 'Outro', is_shared: true })],
    });
    await act(async () => { await result.current.unsharePlace(result.current.places[0]); });
    expect(result.current.places.map(p => p.is_shared)).toEqual([true, true]);
    expect(fail).toHaveBeenCalledWith('Não deu pra parar de compartilhar esse lugar', expect.any(Error));
  });

  it('saving a place\'s lists without any other change only moves that place', async () => {
    const { result } = await carregado({ lugares: [lugar(), lugar({ id: 'p2', name: 'Outro' })] });
    await act(async () => { await result.current.savePlaceEdits('p1', null, [], ['l2']); });
    expect(data.setPlaceLists).toHaveBeenCalledWith('p1', ['l2']);
    expect(result.current.places.map(p => p.list_ids)).toEqual([['l2'], ['l1']]);
  });

  it('saving a place\'s fields keeps the photos that were not edited', async () => {
    vi.mocked(data.updatePlace).mockResolvedValue(lugar({ name: 'Novo nome', photos: [{ id: 'f1', url: 'U1' }, { id: 'f2', url: 'U2' }] }) as any);
    vi.mocked(data.updatePhoto).mockResolvedValue({ id: 'f1', title: 'Fachada' } as any);
    const { result } = await carregado({
      lugares: [lugar({ photos: [{ id: 'f1', url: 'U1' }, { id: 'f2', url: 'U2' }] }), lugar({ id: 'p2', name: 'Outro' })],
    });
    await act(async () => {
      await result.current.savePlaceEdits('p1', { name: 'Novo nome' }, [{ id: 'f1', patch: { title: 'Fachada' } }], null);
    });
    const salvo = result.current.places[0];
    expect(salvo.name).toBe('Novo nome');
    expect(salvo.photos.map(ph => ph.id)).toEqual(['f1', 'f2']);
    expect(salvo.photos[0].title).toBe('Fachada');
    expect(result.current.places[1].name).toBe('Outro');
  });

  it('a photo added to a place with no photo list starts that list', async () => {
    vi.mocked(data.uploadPhoto).mockResolvedValue({ id: 'nf', url: 'UN' } as any);
    const { result } = await carregado({ lugares: [lugar({ photos: undefined }), lugar({ id: 'p2', name: 'Outro' })] });
    await act(async () => { await result.current.addPhoto('p1', new File(['x'], 'a.jpg'), 'Fachada'); });
    expect(result.current.places[0].photos).toEqual([{ id: 'nf', url: 'UN' }]);
    expect(result.current.places[1].photos).toEqual([{ id: 'f1', storage_path: 'o/p1/1.jpg', url: 'U1' }]);
  });

  it('a photo order is applied to its own place only', async () => {
    const { result } = await carregado({
      lugares: [lugar({ photos: [{ id: 'f1', url: 'U1' }, { id: 'f2', url: 'U2' }] }), lugar({ id: 'p2', name: 'Outro' })],
    });
    await act(async () => { await result.current.reorderPhotos('p1', ['f2', 'f1']); });
    expect(result.current.places[0].photos.map(ph => ph.id)).toEqual(['f2', 'f1']);
    expect(result.current.places[1].name).toBe('Outro');
  });

  it('a photo order the server refuses is put back on its own place', async () => {
    vi.mocked(data.reorderPhotos).mockRejectedValueOnce(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({
      fail,
      lugares: [lugar({ photos: [{ id: 'f1', url: 'U1' }, { id: 'f2', url: 'U2' }] }), lugar({ id: 'p2', name: 'Outro' })],
    });
    await act(async () => { await result.current.reorderPhotos('p1', ['f2', 'f1']); });
    expect(result.current.places[0].photos.map(ph => ph.id)).toEqual(['f1', 'f2']);
    expect(result.current.places[1].name).toBe('Outro');
    expect(fail).toHaveBeenCalledWith('Não deu pra salvar a ordem das fotos', expect.any(Error));
  });

  it('reordering for a place with no photos, or one not on screen, changes nothing', async () => {
    const { result } = await carregado({ lugares: [lugar({ photos: undefined })] });
    await act(async () => { await result.current.reorderPhotos('p1', []); });
    await act(async () => { await result.current.reorderPhotos('ghost', []); });
    expect(result.current.places[0].photos).toEqual([]);
  });

  it('removing a photo that is not the cover keeps the cover, and removing from a place with no photos is harmless', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deletePhoto).mockResolvedValue(undefined as any);
    const { result } = await carregado({
      lugares: [lugar({ photos: [{ id: 'f1', url: 'U1' }, { id: 'f2', url: 'U2' }], cover_photo_id: 'f1' }), lugar({ id: 'p2', name: 'Outro', photos: undefined })],
    });
    await act(async () => { await result.current.removePhoto('p1', { id: 'f2' }); });
    expect(result.current.places[0].photos.map(ph => ph.id)).toEqual(['f1']);
    expect(result.current.places[0].cover_photo_id).toBe('f1');
    expect(result.current.places[1].name).toBe('Outro');
    await act(async () => { await result.current.removePhoto('p2', { id: 'zz' }); });
    expect(result.current.places[1].photos).toEqual([]);
  });

  it('removing the cover photo leaves the place without a cover', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deletePhoto).mockResolvedValue(undefined as any);
    const { result } = await carregado({ lugares: [lugar({ photos: [{ id: 'f1', url: 'U1' }], cover_photo_id: 'f1' })] });
    await act(async () => { await result.current.removePhoto('p1', { id: 'f1' }); });
    expect(result.current.places[0].cover_photo_id).toBeNull();
  });

  it('choosing the map photo for a place with no cover yet, and for a place not on screen', async () => {
    vi.mocked(data.updatePlace).mockResolvedValue({} as any);
    const { result } = await carregado({ lugares: [lugar({ cover_photo_id: undefined }), lugar({ id: 'p2', name: 'Outro' })] });
    // The second place keeps its own cover (f1) when the first one changes.
    await act(async () => { await result.current.setCoverPhoto('p1', 'f1'); });
    expect(result.current.places[0].cover_photo_id).toBe('f1');
    expect(result.current.places[1].name).toBe('Outro');
    await act(async () => { await result.current.setCoverPhoto('ghost', 'f9'); });
    expect(data.updatePlace).toHaveBeenLastCalledWith('ghost', { cover_photo_id: 'f9' });
  });

  it('a map photo the server refuses goes back to the one before, on that place only', async () => {
    vi.mocked(data.updatePlace).mockRejectedValueOnce(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({
      fail,
      lugares: [lugar({ cover_photo_id: 'f1' }), lugar({ id: 'p2', name: 'Outro' })],
    });
    await act(async () => { await result.current.setCoverPhoto('p1', 'f2'); });
    expect(result.current.places.map(p => p.cover_photo_id)).toEqual(['f1', 'f1']);
    expect(fail).toHaveBeenCalledWith('Não deu pra escolher a foto do mapa', expect.any(Error));
  });
});
