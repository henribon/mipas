import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as data from '@/data';
import { readSnapshot, writeSnapshot } from '@/cache';
import { shareOrCopy } from '@/share';
import { useMipasData } from '@/hooks/useMipasData';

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

const flush = () => act(async () => {});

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

function renderDados(over: Record<string, any> = {}) {
  return renderHook((props: any) => useMipasData(props), { initialProps: base(over) });
}

async function carregado(over: Record<string, any> = {}) {
  const r = renderDados(over);
  await waitFor(() => expect(r.result.current.loadingData).toBe(false));
  return r;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(data.fetchLists).mockResolvedValue([lista()] as any);
  vi.mocked(data.fetchPlaces).mockResolvedValue([lugar()] as any);
  vi.mocked(data.fetchFolders).mockResolvedValue([] as any);
  vi.mocked(data.fetchListById).mockResolvedValue(lista({ is_public: true }) as any);
  vi.mocked(data.fetchPlacesByListId).mockResolvedValue([lugar()] as any);
  vi.mocked(data.fetchHome).mockResolvedValue(null as any);
  vi.mocked(data.fetchWishes).mockResolvedValue([] as any);
  vi.mocked(data.signMissingPhotoUrls).mockResolvedValue(null as any);
  vi.mocked(data.applyPhotoUrls).mockImplementation((cur: any) => cur);
  vi.mocked(readSnapshot).mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  delete (document as any).visibilityState;
});

describe('loading the data', () => {
  it('waits until the user is known before loading anything', () => {
    renderDados({ authReady: false });
    expect(data.fetchLists).not.toHaveBeenCalled();
    expect(data.fetchPlaces).not.toHaveBeenCalled();
  });

  it('loads the owner\'s lists, places and folders', async () => {
    const { result } = await carregado();
    expect(result.current.lists).toEqual([lista()]);
    expect(result.current.places).toEqual([lugar()]);
    expect(result.current.folders).toEqual([]);
    expect(result.current.loadError).toBe('');
  });

  it('a shared link loads just its list and that list\'s places', async () => {
    const { result } = await carregado({ sharedMode: true, sharedListId: 'l9' });
    expect(data.fetchListById).toHaveBeenCalledWith('l9');
    expect(data.fetchPlacesByListId).toHaveBeenCalledWith('l9');
    expect(data.fetchLists).not.toHaveBeenCalled();
    expect(result.current.lists).toEqual([lista({ is_public: true })]);
  });

  it('a shared link that no longer exists says so', async () => {
    vi.mocked(data.fetchListById).mockResolvedValue(null as any);
    const { result } = await carregado({ sharedMode: true, sharedListId: 'gone' });
    expect(result.current.lists).toEqual([]);
    expect(result.current.loadError).toBe('Essa lista não está disponível.');
  });

  it('keeps the lists even when the folders cannot be loaded', async () => {
    vi.mocked(data.fetchFolders).mockRejectedValue(new Error('migração pendente'));
    const { result } = await carregado();
    expect(result.current.lists).toEqual([lista()]);
    expect(result.current.folders).toEqual([]);
    expect(console.error).toHaveBeenCalledWith('[Mipas] não deu pra carregar as pastas:', expect.any(Error));
  });

  it('a failed first load reports why, with nothing to show', async () => {
    vi.mocked(data.fetchLists).mockRejectedValue(new Error('sem rede'));
    const { result } = await carregado();
    expect(result.current.loadError).toBe('Não deu pra carregar os dados: sem rede');
    expect(result.current.lists).toEqual([]);
  });

  it('a failed refresh keeps the saved copy and says so', async () => {
    vi.mocked(readSnapshot).mockReturnValue({ lists: [lista()], places: [lugar()], home: null, wishes: [], folders: [] } as any);
    vi.mocked(data.fetchLists).mockRejectedValue(new Error('caiu'));
    const { result } = await carregado();
    expect(result.current.loadError).toContain('mostrando a última versão salva neste aparelho');
    expect(result.current.lists).toEqual([lista()]);
  });

  it('a failure after a good load does not replace the data with an error', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    const { result } = renderDados();
    await flush();
    expect(result.current.loadingData).toBe(false);
    vi.mocked(data.fetchLists).mockRejectedValue(new Error('caiu'));
    vi.setSystemTime(new Date('2026-01-01T10:31:00Z'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(result.current.loadError).toBe('');
    expect(result.current.lists).toEqual([lista()]);
  });

  it('a cached copy shows at once, before the server answers', async () => {
    vi.mocked(readSnapshot).mockReturnValue({ lists: [lista({ name: 'Do cache' })], places: [], home: null, wishes: [], folders: [] } as any);
    vi.mocked(data.fetchLists).mockReturnValue(new Promise(() => {}) as any);
    const { result } = renderDados();
    expect(result.current.lists).toEqual([lista({ name: 'Do cache' })]);
    expect(result.current.loadId).toBe(1);
  });

  it('a snapshot of the previous user is dropped when the user changes', async () => {
    const { result, rerender } = await carregado();
    expect(result.current.lists).toEqual([lista()]);
    vi.mocked(readSnapshot).mockReturnValue(null);
    vi.mocked(data.fetchLists).mockReturnValue(new Promise(() => {}) as any);
    rerender(base({ session: { user: { id: 'outro' } } }));
    expect(result.current.lists).toEqual([]);
    expect(result.current.places).toEqual([]);
  });

  it('switching to another user\'s cached copy shows it and counts as a new load', async () => {
    const { result, rerender } = await carregado();
    const antes = result.current.loadId;
    vi.mocked(readSnapshot).mockReturnValue({ lists: [lista({ id: 'x', name: 'Outra' })], places: [], home: null, wishes: [], folders: [] } as any);
    rerender(base({ session: { user: { id: 'outro' } } }));
    expect(result.current.lists).toEqual([lista({ id: 'x', name: 'Outra' })]);
    expect(result.current.loadId).toBeGreaterThan(antes);
  });

  it('a fresh load replaces what was on screen', async () => {
    vi.mocked(readSnapshot).mockReturnValue({ lists: [lista({ name: 'Velha' })], places: [], home: null, wishes: [], folders: [] } as any);
    const { result } = await carregado();
    expect(result.current.lists).toEqual([lista()]);
    expect(result.current.loadId).toBe(1);
  });

  it('an unchanged reload keeps the very same objects, so nothing re-renders', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    // Fresh copies on every answer, so only the reconcile step can keep the old objects.
    vi.mocked(data.fetchLists).mockImplementation(async () => [lista()] as any);
    vi.mocked(data.fetchPlaces).mockImplementation(async () => [lugar()] as any);
    const { result } = renderDados();
    await flush();
    const lista0 = result.current.lists[0];
    const lugar0 = result.current.places[0];
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    vi.setSystemTime(new Date('2026-01-01T10:31:00Z'));
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(2);
    expect(result.current.lists[0]).toBe(lista0);
    expect(result.current.places[0]).toBe(lugar0);
  });

  it('a reload that arrives after a local edit does not undo the edit', async () => {
    let entregar: (v: any) => void = () => {};
    const { result } = renderDados();
    vi.mocked(data.fetchLists).mockImplementation(() => new Promise(res => { entregar = res; }) as any);
    await flush();
    act(() => result.current.setLists([lista({ name: 'Editada' })]));
    await act(async () => { entregar([lista({ name: 'Servidor' })]); });
    expect(result.current.lists).toEqual([lista({ name: 'Editada' })]);
  });

  it('keeps the folders from the server when they are loaded', async () => {
    vi.mocked(data.fetchFolders).mockResolvedValue([pasta()] as any);
    const { result } = await carregado();
    expect(result.current.folders).toEqual([pasta()]);
  });

  it('signs the photo links that are missing and applies them', async () => {
    vi.mocked(data.signMissingPhotoUrls).mockResolvedValue({ 'o/p1/2.jpg': 'U2' } as any);
    const { result } = await carregado();
    await waitFor(() => expect(data.applyPhotoUrls).toHaveBeenCalled());
    expect(data.signMissingPhotoUrls).toHaveBeenCalledWith(expect.any(Array));
    expect(result.current.places).toEqual([lugar()]);
  });

  it('a failed photo signing is logged and does not stop the places from showing', async () => {
    vi.mocked(data.signMissingPhotoUrls).mockRejectedValue(new Error('storage'));
    const { result } = await carregado();
    await waitFor(() => expect(console.error).toHaveBeenCalledWith('[Mipas] não deu pra assinar URLs de foto:', expect.any(Error)));
    expect(result.current.places).toEqual([lugar()]);
  });

  it('nothing is applied when no photo link needed signing', async () => {
    await carregado();
    await flush();
    expect(data.applyPhotoUrls).not.toHaveBeenCalled();
  });

  it('a load that is superseded by a new user does not apply its answer', async () => {
    let entregar: (v: any) => void = () => {};
    vi.mocked(data.fetchLists).mockImplementation(() => new Promise(res => { entregar = res; }) as any);
    const { result, rerender } = renderDados();
    await flush();
    vi.mocked(data.fetchLists).mockResolvedValue([lista({ name: 'Nova' })] as any);
    rerender(base({ session: { user: { id: 'outro' } } }));
    await waitFor(() => expect(data.fetchLists).toHaveBeenCalledTimes(2));
    await act(async () => { entregar([lista({ name: 'Velha' })]); });
    expect(result.current.lists.map((l: any) => l.name)).not.toContain('Velha');
  });

  it('a superseded load that fails stays silent', async () => {
    let recusar: (e: any) => void = () => {};
    vi.mocked(data.fetchLists).mockImplementation(() => new Promise((_, rej) => { recusar = rej; }) as any);
    const { result, rerender } = renderDados();
    await flush();
    vi.mocked(data.fetchLists).mockResolvedValue([lista()] as any);
    rerender(base({ session: { user: { id: 'outro' } } }));
    await waitFor(() => expect(data.fetchLists).toHaveBeenCalledTimes(2));
    await act(async () => { recusar(new Error('tarde')); });
    expect(result.current.loadError).toBe('');
  });

  it('on unmount, a pending load is dropped quietly', async () => {
    let entregar: (v: any) => void = () => {};
    vi.mocked(data.fetchLists).mockImplementation(() => new Promise(res => { entregar = res; }) as any);
    const { unmount } = renderDados();
    unmount();
    await act(async () => { entregar([lista()]); });
    expect(data.fetchLists).toHaveBeenCalledTimes(1);
  });
});

describe('saving a copy for next time', () => {
  it('writes the loaded data once it has settled', async () => {
    await carregado();
    await waitFor(() => expect(writeSnapshot).toHaveBeenCalledWith(
      'key:-:u1',
      'u1',
      expect.objectContaining({ lists: [lista()], places: [lugar()] }),
    ), { timeout: 1500 });
  });

  it('does not write a copy before the first load has answered', () => {
    renderDados();
    expect(writeSnapshot).not.toHaveBeenCalled();
  });
});

describe('home and wishes', () => {
  it('a visitor has no home and no wishes', async () => {
    vi.mocked(data.fetchWishes).mockResolvedValue([{ id: 'w1' }] as any);
    const { result } = await carregado({ canEdit: false });
    expect(result.current.home).toBeNull();
    expect(data.fetchHome).not.toHaveBeenCalled();
  });

  it('the owner gets the home point and the wish list', async () => {
    vi.mocked(data.fetchHome).mockResolvedValue({ latitude: -23.6, longitude: -46.7 } as any);
    vi.mocked(data.fetchWishes).mockResolvedValue([{ id: 'w1', name: 'Quero ir' }] as any);
    const { result } = await carregado();
    await waitFor(() => expect(result.current.home).toEqual({ latitude: -23.6, longitude: -46.7 }));
    expect(result.current.wishes).toEqual([{ id: 'w1', name: 'Quero ir' }]);
  });

  it('a failed home or wish fetch is ignored', async () => {
    vi.mocked(data.fetchHome).mockRejectedValue(new Error('x'));
    vi.mocked(data.fetchWishes).mockRejectedValue(new Error('y'));
    const { result } = await carregado();
    await flush();
    expect(result.current.home).toBeNull();
    expect(result.current.wishes).toEqual([]);
  });

  it('a home point that arrives late is applied when the user has not edited it', async () => {
    let entregar: (v: any) => void = () => {};
    vi.mocked(data.fetchHome).mockImplementation(() => new Promise(res => { entregar = res; }) as any);
    const { result } = await carregado();
    await flush();
    await act(async () => { entregar({ latitude: 1, longitude: 2 }); });
    expect(result.current.home).toEqual({ latitude: 1, longitude: 2 });
  });

  it('a wishes fetch that lands after a local wish edit is not applied', async () => {
    let entregar: (v: any) => void = () => {};
    vi.mocked(data.fetchWishes).mockImplementation(() => new Promise(res => { entregar = res; }) as any);
    const { result } = await carregado();
    await flush();
    act(() => result.current.setWishes([{ id: 'local' } as any]));
    await act(async () => { entregar([{ id: 'servidor' }]); });
    expect(result.current.wishes).toEqual([{ id: 'local' }]);
  });

  it('a home fetch that lands after the hook unmounts is not applied', async () => {
    let entregar: (v: any) => void = () => {};
    vi.mocked(data.fetchHome).mockImplementation(() => new Promise(res => { entregar = res; }) as any);
    const { result, unmount } = await carregado();
    await flush();
    unmount();
    await act(async () => { entregar({ latitude: 9, longitude: 9 }); });
    expect(result.current.home).toBeNull();
  });

  it('a visitor who had wishes loses them, and keeps an empty list as it is', async () => {
    vi.mocked(data.fetchWishes).mockResolvedValue([{ id: 'w1' }] as any);
    const { result, rerender } = await carregado();
    await waitFor(() => expect(result.current.wishes).toEqual([{ id: 'w1' }]));
    rerender(base({ canEdit: false }));
    expect(result.current.wishes).toEqual([]);
    rerender(base({ canEdit: false, session: null }));
    expect(result.current.wishes).toEqual([]);
  });
});

describe('refreshing', () => {
  function stale(horas = 0) {
    vi.setSystemTime(new Date(Date.UTC(2026, 0, 1, 10, 0, 0) + horas * 60 * 60 * 1000));
  }

  it('reloads when the app comes back to the screen after 30 minutes away', async () => {
    vi.useFakeTimers();
    stale(0);
    renderDados();
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    stale(0.6);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(2);
  });

  it('does not reload when the data is fresh', async () => {
    vi.useFakeTimers();
    stale(0);
    renderDados();
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    stale(0.1);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(1);
  });

  it('does not reload while the app is in the background', async () => {
    vi.useFakeTimers();
    stale(0);
    renderDados();
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    stale(1);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(1);
  });

  it('does not start a second load while one is already running', async () => {
    vi.useFakeTimers();
    stale(0);
    vi.mocked(data.fetchLists).mockImplementation(() => new Promise(() => {}) as any);
    renderDados();
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    stale(1);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(1);
  });

  it('checks every five minutes, and reloads when the copy is stale', async () => {
    vi.useFakeTimers();
    stale(0);
    renderDados();
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    stale(0.6);
    await act(async () => { vi.advanceTimersByTime(5 * 60 * 1000); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(2);
  });

  it('reloads when the connection comes back', async () => {
    vi.useFakeTimers();
    stale(0);
    renderDados();
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    stale(0.6);
    act(() => { window.dispatchEvent(new Event('online')); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(2);
  });

  it('stops checking after unmount', async () => {
    vi.useFakeTimers();
    stale(0);
    const { unmount } = renderDados();
    await flush();
    unmount();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    stale(2);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); vi.advanceTimersByTime(10 * 60 * 1000); });
    await flush();
    expect(data.fetchLists).toHaveBeenCalledTimes(1);
  });
});

describe('list colors and folders', () => {
  it('changing a list color saves it at once', async () => {
    const { result } = await carregado();
    await act(async () => { await result.current.setListColor(lista(), '#abcdef'); });
    expect(data.updateList).toHaveBeenCalledWith('l1', { color: '#abcdef' });
    expect(result.current.lists[0].color).toBe('#abcdef');
  });

  it('picking the color the list already has does nothing', async () => {
    const { result } = await carregado();
    await act(async () => { await result.current.setListColor(lista(), '#111111'); });
    expect(data.updateList).not.toHaveBeenCalled();
  });

  it('a color that fails to save goes back and says so', async () => {
    vi.mocked(data.updateList).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.setListColor(lista(), '#abcdef'); });
    expect(result.current.lists[0].color).toBe('#111111');
    expect(fail).toHaveBeenCalledWith('Não deu pra mudar a cor da lista', expect.any(Error));
  });

  it('creates a folder and adds it to the list of folders', async () => {
    vi.mocked(data.createFolder).mockResolvedValue(pasta() as any);
    const { result } = await carregado();
    let criada: any;
    await act(async () => { criada = await result.current.createFolder({ name: 'Viagens' }); });
    expect(data.createFolder).toHaveBeenCalledWith({ name: 'Viagens', parent_id: null });
    expect(criada).toEqual(pasta());
    expect(result.current.folders).toEqual([pasta()]);
  });

  it('a folder that fails to be created reports it and returns nothing', async () => {
    vi.mocked(data.createFolder).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    let criada: any = 'nao';
    await act(async () => { criada = await result.current.createFolder({ name: 'Viagens', parent_id: 'd0' }); });
    expect(criada).toBeNull();
    expect(fail).toHaveBeenCalledWith('Não deu pra criar a pasta', expect.any(Error));
  });

  it('renames a folder with the server\'s answer', async () => {
    vi.mocked(data.updateFolder).mockResolvedValue(pasta({ name: 'Férias' }) as any);
    const { result } = await carregado();
    let ok = false;
    await act(async () => { ok = await result.current.renameFolder(pasta(), 'Férias'); });
    expect(ok).toBe(true);
  });

  it('a folder that fails to be renamed reports it', async () => {
    vi.mocked(data.updateFolder).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    let ok = true;
    await act(async () => { ok = await result.current.renameFolder(pasta(), 'Férias'); });
    expect(ok).toBe(false);
    expect(fail).toHaveBeenCalledWith('Não deu pra renomear a pasta', expect.any(Error));
  });

  it('moving a folder to the same place does nothing', async () => {
    const { result } = await carregado();
    await act(async () => { await result.current.moveFolder(pasta({ parent_id: null }), null); });
    expect(data.updateFolder).not.toHaveBeenCalled();
  });

  it('moving a folder into another one saves the new parent', async () => {
    vi.mocked(data.updateFolder).mockResolvedValue({} as any);
    const { result } = await carregado();
    await act(async () => { await result.current.moveFolder(pasta(), 'outra'); });
    expect(data.updateFolder).toHaveBeenCalledWith('d1', { parent_id: 'outra' });
  });

  it('a folder move that fails goes back to where it was', async () => {
    vi.mocked(data.updateFolder).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.moveFolder(pasta(), 'outra'); });
    expect(fail).toHaveBeenCalledWith('Não deu pra mover a pasta', expect.any(Error));
  });

  it('moves lists into a folder, saving them together', async () => {
    vi.mocked(data.moveListsToFolder).mockResolvedValue(undefined as any);
    const { result } = await carregado();
    await act(async () => { await result.current.moveListsToFolder(['l1'], 'd1'); });
    expect(data.moveListsToFolder).toHaveBeenCalledWith(['l1'], 'd1');
    expect(result.current.lists[0].folder_id).toBe('d1');
  });

  it('moving lists that are already there does nothing', async () => {
    const { result } = await carregado();
    await act(async () => { await result.current.moveListsToFolder(['l1'], null); });
    expect(data.moveListsToFolder).not.toHaveBeenCalled();
  });

  it('a failed list move goes back and names the one list', async () => {
    vi.mocked(data.moveListsToFolder).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.moveListsToFolder(['l1'], 'd1'); });
    expect(result.current.lists[0].folder_id).toBeNull();
    expect(fail).toHaveBeenCalledWith('Não deu pra mover a lista', expect.any(Error));
  });

  it('a failed move of several lists says so in the plural', async () => {
    vi.mocked(data.fetchLists).mockResolvedValue([lista(), lista({ id: 'l2', name: 'Praias' })] as any);
    vi.mocked(data.moveListsToFolder).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.moveListsToFolder(['l1', 'l2'], 'd1'); });
    expect(fail).toHaveBeenCalledWith('Não deu pra mover as listas', expect.any(Error));
  });

  it('deleting a folder asks first, and keeps the user\'s lists', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = await carregado();
    let apagou = true;
    await act(async () => { apagou = await result.current.deleteFolder(pasta(), { lists: 1, folders: 0 }); });
    expect(apagou).toBe(false);
    expect(data.deleteFolder).not.toHaveBeenCalled();
  });

  it('deleting a folder moves its lists and sub-folders up one level', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deleteFolder).mockResolvedValue(undefined as any);
    vi.mocked(data.fetchLists).mockResolvedValue([lista({ folder_id: 'd1' })] as any);
    vi.mocked(data.fetchFolders).mockResolvedValue([pasta({ id: 'pai' }), pasta({ id: 'd1', parent_id: 'pai' }), pasta({ id: 'filha', parent_id: 'd1' })] as any);
    const { result } = await carregado();
    let apagou = false;
    await act(async () => { apagou = await result.current.deleteFolder(pasta({ id: 'd1', parent_id: 'pai' }), { lists: 1, folders: 1 }); });
    expect(apagou).toBe(true);
    expect(result.current.lists[0].folder_id).toBe('pai');
    expect(result.current.folders.find((f: any) => f.id === 'filha').parent_id).toBe('pai');
    expect(result.current.folders.find((f: any) => f.id === 'd1')).toBeUndefined();
  });

  it('the delete warning counts in the singular and says where things go', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = await carregado();
    await act(async () => { await result.current.deleteFolder(pasta({ parent_id: 'pai' }), { lists: 1, folders: 0 }); });
    expect(confirm.mock.calls[0][0]).toContain('1 lista vai pra');
    expect(confirm.mock.calls[0][0]).toContain('Nenhuma lista é apagada');
    confirm.mockClear();
    await act(async () => { await result.current.deleteFolder(pasta(), { lists: 2, folders: 2 }); });
    expect(confirm.mock.calls[0][0]).toContain('2 pastas e 2 listas vão pra Minhas listas');
  });

  it('a folder with nothing inside gets a plain question', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = await carregado();
    await act(async () => { await result.current.deleteFolder(pasta(), { lists: 0, folders: 0 }); });
    expect(confirm.mock.calls[0][0]).toBe('Excluir a pasta "Viagens"?');
  });

  it('a folder that fails to delete reports it and stays', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deleteFolder).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    let apagou = true;
    await act(async () => { apagou = await result.current.deleteFolder(pasta(), { lists: 0, folders: 0 }); });
    expect(apagou).toBe(false);
    expect(fail).toHaveBeenCalledWith('Não deu pra excluir a pasta', expect.any(Error));
  });
});

describe('places in lists', () => {
  it('a place that would be left with no list is not taken out', async () => {
    const { result } = await carregado();
    await act(async () => { await result.current.removePlaceFromList(lugar({ list_ids: ['l1'] }), 'l1'); });
    expect(data.setPlaceLists).not.toHaveBeenCalled();
  });

  it('a place taken out of one of its lists keeps the others', async () => {
    vi.mocked(data.setPlaceLists).mockResolvedValue(undefined as any);
    const { result } = await carregado();
    await act(async () => { await result.current.removePlaceFromList(lugar({ list_ids: ['l1', 'l2'] }), 'l1'); });
    expect(data.setPlaceLists).toHaveBeenCalledWith('p1', ['l2']);
    expect(result.current.places[0].list_ids).toEqual(['l2']);
  });

  it('a failed removal reports it', async () => {
    vi.mocked(data.setPlaceLists).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.removePlaceFromList(lugar({ list_ids: ['l1', 'l2'] }), 'l1'); });
    expect(fail).toHaveBeenCalledWith('Não deu pra tirar o lugar desta lista', expect.any(Error));
  });
});

describe('sharing a list', () => {
  it('a private list asks before it becomes public, and stops if the user says no', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = await carregado();
    await act(async () => { await result.current.shareList(lista()); });
    expect(data.updateList).not.toHaveBeenCalled();
    expect(shareOrCopy).not.toHaveBeenCalled();
  });

  it('a private list becomes public and is handed to the share sheet', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.updateList).mockResolvedValue(lista({ is_public: true }) as any);
    vi.mocked(shareOrCopy).mockResolvedValue('shared' as any);
    const { result } = await carregado();
    await act(async () => { await result.current.shareList(lista()); });
    expect(data.updateList).toHaveBeenCalledWith('l1', { is_public: true });
    expect(result.current.lists[0].is_public).toBe(true);
    expect(shareOrCopy).toHaveBeenCalledWith({ title: 'Bares', text: 'Bares', url: 'https://app.test/?list=l1' });
  });

  it('after copying the link, confirms it with an alert', async () => {
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    const { result } = await carregado();
    await act(async () => { await result.current.shareList(lista({ is_public: true })); });
    expect(alerta).toHaveBeenCalledWith('Link da lista copiado:\nhttps://app.test/?list=l1');
  });

  it('when the sheet cannot open, shows the link to copy by hand', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    vi.mocked(shareOrCopy).mockResolvedValue(null as any);
    const { result } = await carregado();
    await act(async () => { await result.current.shareList(lista({ is_public: true })); });
    expect(prompt).toHaveBeenCalledWith('Copie o link da lista:', 'https://app.test/?list=l1');
  });

  it('a share that ends another way leaves the screen alone', async () => {
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const prompt = vi.spyOn(window, 'prompt');
    vi.mocked(shareOrCopy).mockResolvedValue('cancelled' as any);
    const { result } = await carregado();
    await act(async () => { await result.current.shareList(lista({ is_public: true })); });
    expect(alerta).not.toHaveBeenCalled();
    expect(prompt).not.toHaveBeenCalled();
  });

  it('a copy that throws is logged and falls back to the prompt', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    vi.mocked(shareOrCopy).mockRejectedValue(new Error('negado'));
    const { result } = await carregado();
    await act(async () => { await result.current.shareList(lista({ is_public: true })); });
    expect(console.error).toHaveBeenCalledWith('[Mipas] não deu pra copiar o link:', expect.any(Error));
    expect(prompt).toHaveBeenCalled();
  });

  it('a list that cannot be made public is not shared', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.updateList).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.shareList(lista()); });
    expect(fail).toHaveBeenCalledWith(expect.stringContaining('Não deu pra tornar a lista pública'), expect.any(Error));
    // The share sheet opens together with the write, straight from the click, as it does for a place.
    expect(shareOrCopy).toHaveBeenCalledTimes(1);
  });

  it('a visitor sharing a public list skips the question and the update', async () => {
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    const confirm = vi.spyOn(window, 'confirm');
    const { result } = await carregado({ canEdit: false });
    await act(async () => { await result.current.shareList(lista()); });
    expect(confirm).not.toHaveBeenCalled();
    expect(data.updateList).not.toHaveBeenCalled();
  });
});

describe('sharing a place', () => {
  it('the owner opens the place to anyone with the link, then the share sheet opens', async () => {
    vi.mocked(data.setPlaceShared).mockResolvedValue(undefined as any);
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { result } = await carregado();
    await act(async () => { await result.current.sharePlace(lugar()); });
    expect(data.setPlaceShared).toHaveBeenCalledWith('p1', true);
    expect(result.current.places[0].is_shared).toBe(true);
    expect(alerta).toHaveBeenCalledWith('Link do card copiado:\nhttps://app.test/?place=p1');
  });

  it('an already shared place is not written again', async () => {
    vi.mocked(shareOrCopy).mockResolvedValue(null as any);
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    const { result } = await carregado();
    await act(async () => { await result.current.sharePlace(lugar({ is_shared: true })); });
    expect(data.setPlaceShared).not.toHaveBeenCalled();
    expect(prompt).toHaveBeenCalledWith('Copie o link do card:', 'https://app.test/?place=p1');
  });

  it('a visitor passes on a link without opening the place', async () => {
    vi.mocked(shareOrCopy).mockResolvedValue('shared' as any);
    const { result } = await carregado({ canEdit: false });
    await act(async () => { await result.current.sharePlace(lugar()); });
    expect(data.setPlaceShared).not.toHaveBeenCalled();
  });

  it('if the place cannot be opened to others, the user is told before the share', async () => {
    vi.mocked(data.setPlaceShared).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const alerta = vi.spyOn(window, 'alert');
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.sharePlace(lugar()); });
    expect(fail).toHaveBeenCalledWith(expect.stringContaining('Não deu pra liberar o link desse lugar'), expect.any(Error));
    expect(alerta).not.toHaveBeenCalled();
  });

  it('a copy that throws during sharing is logged', async () => {
    vi.mocked(shareOrCopy).mockRejectedValue(new Error('x'));
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    const { result } = await carregado();
    await act(async () => { await result.current.sharePlace(lugar({ is_shared: true })); });
    expect(console.error).toHaveBeenCalledWith('[Mipas] não deu pra copiar o link:', expect.any(Error));
    expect(prompt).toHaveBeenCalled();
  });

  it('a share that ends another way leaves the screen alone', async () => {
    vi.mocked(shareOrCopy).mockResolvedValue('cancelled' as any);
    const alerta = vi.spyOn(window, 'alert');
    const prompt = vi.spyOn(window, 'prompt');
    const { result } = await carregado();
    await act(async () => { await result.current.sharePlace(lugar({ is_shared: true })); });
    expect(alerta).not.toHaveBeenCalled();
    expect(prompt).not.toHaveBeenCalled();
  });

  it('stopping a share asks first, and says whether the place stays open through a public list', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = await carregado();
    await act(async () => { await result.current.unsharePlace(lugar({ is_shared: true })); });
    expect(confirm.mock.calls[0][0]).toContain('Quem tiver o link do card não vai mais conseguir abrir.');
    expect(data.setPlaceShared).not.toHaveBeenCalled();
  });

  it('a place inside a public list keeps opening by its link when unshared', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.setPlaceShared).mockResolvedValue(undefined as any);
    vi.mocked(data.fetchLists).mockResolvedValue([lista({ is_public: true })] as any);
    const { result } = await carregado();
    await act(async () => { await result.current.unsharePlace(lugar({ is_shared: true })); });
    expect(confirm.mock.calls[0][0]).toContain('Ele continua abrindo pelo link enquanto estiver numa lista pública.');
    expect(data.setPlaceShared).toHaveBeenCalledWith('p1', false);
    expect(result.current.places[0].is_shared).toBe(false);
  });

  it('a place that fails to stop being shared goes back to shared and says so', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.setPlaceShared).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    act(() => result.current.setPlaces([lugar({ is_shared: true })]));
    await act(async () => { await result.current.unsharePlace(lugar({ is_shared: true })); });
    expect(result.current.places[0].is_shared).toBe(true);
    expect(fail).toHaveBeenCalledWith('Não deu pra parar de compartilhar esse lugar', expect.any(Error));
  });
});

describe('editing a place', () => {
  it('saves the lists, the place fields and the photo changes', async () => {
    vi.mocked(data.setPlaceLists).mockResolvedValue(undefined as any);
    vi.mocked(data.updatePlace).mockResolvedValue(lugar({ name: 'Novo' }) as any);
    vi.mocked(data.updatePhoto).mockResolvedValue({ id: 'f1', storage_path: 'o/p1/1.jpg', url: 'U1', title: 'capa' } as any);
    const { result } = await carregado();
    await act(async () => {
      await result.current.savePlaceEdits('p1', { name: 'Novo' }, [{ id: 'f1', patch: { title: 'capa' } }], ['l1', 'l2']);
    });
    expect(data.setPlaceLists).toHaveBeenCalledWith('p1', ['l1', 'l2']);
    expect(data.updatePlace).toHaveBeenCalledWith('p1', { name: 'Novo' });
    expect(data.updatePhoto).toHaveBeenCalledWith('f1', { title: 'capa' });
    expect(result.current.places[0].name).toBe('Novo');
    expect(result.current.places[0].photos[0].title).toBe('capa');
  });

  it('when only the lists change, they are updated on screen without a place write', async () => {
    vi.mocked(data.setPlaceLists).mockResolvedValue(undefined as any);
    const { result } = await carregado();
    await act(async () => { await result.current.savePlaceEdits('p1', {}, [], ['l3']); });
    expect(data.updatePlace).not.toHaveBeenCalled();
    expect(result.current.places[0].list_ids).toEqual(['l3']);
  });

  it('a failed save reports it and passes the error on to the form', async () => {
    vi.mocked(data.updatePlace).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    let erro: unknown = null;
    await act(async () => {
      try { await result.current.savePlaceEdits('p1', { name: 'x' }, [], null); } catch (e) { erro = e; }
    });
    expect(erro).toBeInstanceOf(Error);
    expect(fail).toHaveBeenCalledWith('Não deu pra salvar as alterações', expect.any(Error));
  });

  it('a place without changes is left as it is', async () => {
    const { result } = await carregado();
    await act(async () => { await result.current.savePlaceEdits('p1', null, null, null); });
    expect(data.updatePlace).not.toHaveBeenCalled();
    expect(data.setPlaceLists).not.toHaveBeenCalled();
    expect(result.current.places[0]).toEqual(lugar());
  });

  it('a photo that is not among the place\'s photos does not change anything', async () => {
    vi.mocked(data.updatePhoto).mockResolvedValue({ id: 'zz', storage_path: 'x', url: 'x' } as any);
    const { result } = await carregado();
    await act(async () => { await result.current.savePlaceEdits('p1', null, [{ id: 'zz', patch: {} }], null); });
    expect(result.current.places[0].photos).toEqual(lugar().photos);
  });
});

describe('photos', () => {
  it('adds an uploaded photo to the place', async () => {
    const nova = { id: 'f2', storage_path: 'o/p1/2.jpg', url: 'U2' };
    vi.mocked(data.uploadPhoto).mockResolvedValue(nova as any);
    const { result } = await carregado();
    await act(async () => { await result.current.addPhoto('p1', new File(['x'], 'a.jpg'), 'Praia'); });
    expect(data.uploadPhoto).toHaveBeenCalledWith('u1', 'p1', expect.any(File), 'Praia');
    expect(result.current.places[0].photos).toEqual([lugar().photos[0], nova]);
  });

  it('a failed upload reports it', async () => {
    vi.mocked(data.uploadPhoto).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.addPhoto('p1', new File(['x'], 'a.jpg'), ''); });
    expect(fail).toHaveBeenCalledWith('Não deu pra enviar a foto', expect.any(Error));
  });

  it('photos are reordered at once and saved', async () => {
    vi.mocked(data.reorderPhotos).mockResolvedValue(undefined as any);
    const f2 = { id: 'f2', storage_path: 'o/p1/2.jpg', url: 'U2' };
    const { result } = await carregado();
    act(() => result.current.setPlaces([lugar({ photos: [lugar().photos[0], f2] })]));
    await act(async () => { await result.current.reorderPhotos('p1', ['f2', 'f1']); });
    expect(data.reorderPhotos).toHaveBeenCalledWith(['f2', 'f1']);
    expect(result.current.places[0].photos.map((p: any) => p.id)).toEqual(['f2', 'f1']);
  });

  it('a failed reorder goes back to the previous order', async () => {
    vi.mocked(data.reorderPhotos).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.reorderPhotos('p1', ['f1']); });
    expect(result.current.places[0].photos).toEqual(lugar().photos);
    expect(fail).toHaveBeenCalledWith('Não deu pra salvar a ordem das fotos', expect.any(Error));
  });

  it('asks before removing a photo, and removes it from the place', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = await carregado();
    await act(async () => { await result.current.removePhoto('p1', lugar().photos[0]); });
    expect(data.deletePhoto).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    vi.mocked(data.deletePhoto).mockResolvedValue(undefined as any);
    await act(async () => { await result.current.removePhoto('p1', lugar().photos[0]); });
    expect(result.current.places[0].photos).toEqual([]);
    expect(result.current.places[0].cover_photo_id).toBeNull();
  });

  it('removing a photo that is not the cover keeps the cover', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deletePhoto).mockResolvedValue(undefined as any);
    const outra = { id: 'f2', storage_path: 'o/p1/2.jpg', url: 'U2' };
    const { result } = await carregado();
    act(() => result.current.setPlaces([lugar({ photos: [lugar().photos[0], outra] })]));
    await act(async () => { await result.current.removePhoto('p1', outra); });
    expect(result.current.places[0].cover_photo_id).toBe('f1');
  });

  it('a photo that fails to be removed reports it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deletePhoto).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.removePhoto('p1', lugar().photos[0]); });
    expect(fail).toHaveBeenCalledWith('Não deu pra excluir a foto', expect.any(Error));
  });

  it('choosing the cover photo shows at once and is saved', async () => {
    vi.mocked(data.updatePlace).mockResolvedValue({} as any);
    const { result } = await carregado();
    await act(async () => { await result.current.setCoverPhoto('p1', 'f2'); });
    expect(data.updatePlace).toHaveBeenCalledWith('p1', { cover_photo_id: 'f2' });
    expect(result.current.places[0].cover_photo_id).toBe('f2');
  });

  it('a cover that fails to save goes back', async () => {
    vi.mocked(data.updatePlace).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.setCoverPhoto('p1', 'f2'); });
    expect(result.current.places[0].cover_photo_id).toBe('f1');
    expect(fail).toHaveBeenCalledWith('Não deu pra escolher a foto do mapa', expect.any(Error));
  });
});

describe('wishes, home', () => {
  it('removing a wish asks first', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = await carregado();
    await act(async () => { await result.current.removeWish({ id: 'w1', name: 'Quero ir' }); });
    expect(confirm.mock.calls[0][0]).toContain('"Quero ir"');
    expect(data.deleteWish).not.toHaveBeenCalled();
  });

  it('a wish that is removed leaves the list', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deleteWish).mockResolvedValue(undefined as any);
    const { result } = await carregado();
    act(() => result.current.setWishes([{ id: 'w1' } as any, { id: 'w2' } as any]));
    await act(async () => { await result.current.removeWish({ id: 'w1', name: 'x' }); });
    expect(result.current.wishes).toEqual([{ id: 'w2' }]);
  });

  it('a wish that fails to be removed reports it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(data.deleteWish).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = await carregado({ fail });
    await act(async () => { await result.current.removeWish({ id: 'w1', name: 'x' }); });
    expect(fail).toHaveBeenCalledWith('Não deu pra tirar esse lugar do Quero ir', expect.any(Error));
  });

  it('saving the home point stores it', async () => {
    vi.mocked(data.saveHome).mockResolvedValue({ latitude: 1, longitude: 2 } as any);
    const { result } = await carregado();
    await act(async () => { await result.current.saveHome({ lat: 1, lng: 2 }); });
    expect(data.saveHome).toHaveBeenCalledWith('u1', { latitude: 1, longitude: 2 });
    expect(result.current.home).toEqual({ latitude: 1, longitude: 2 });
  });

  it('removing the home point clears it', async () => {
    vi.mocked(data.clearHome).mockResolvedValue(undefined as any);
    const { result } = await carregado();
    await act(async () => { await result.current.removeHome(); });
    expect(data.clearHome).toHaveBeenCalledWith('u1');
    expect(result.current.home).toBeNull();
  });
});
