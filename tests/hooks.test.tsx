import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auth } from '@/auth';
import { clearCachesOfOtherUsers, clearPrivateCaches } from '@/cache';
import { loadDraft, saveDraft } from '@/drafts';
import * as geocoding from '@/geocoding';
import { useLiveLocation } from '@/location';
import { useDrafts } from '@/hooks/useDrafts';
import { useIsDesktop, MQ_DESKTOP, telaGrande } from '@/hooks/useIsDesktop';
import { useItinerary } from '@/hooks/useItinerary';
import { useOrigin } from '@/hooks/useOrigin';
import { usePlaceFilters } from '@/hooks/usePlaceFilters';
import { useSearch } from '@/hooks/useSearch';
import { useSession } from '@/hooks/useSession';
import { useThemeMode } from '@/hooks/useThemeMode';
import { MAX_PARADAS } from '@/routing';

vi.mock('@/auth', () => ({
  auth: { storedSession: null, getSession: vi.fn(), onChange: vi.fn(), signOut: vi.fn() },
}));

vi.mock('@/cache', () => ({
  clearCachesOfOtherUsers: vi.fn(),
  clearPrivateCaches: vi.fn(),
}));

vi.mock('@/location', () => ({ useLiveLocation: vi.fn() }));

vi.mock('@/geocoding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/geocoding')>()),
  geocodeAddress: vi.fn(),
}));

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  (auth as any).storedSession = null;
});

describe('useDrafts', () => {
  it('restores the saved drafts once the user can edit', () => {
    saveDraft('place', { name: 'Salvo' });
    saveDraft('wish', { name: 'Desejo', address: 'Rua 1' });
    const { result } = renderHook(() => useDrafts(true));
    expect(result.current.draft).toMatchObject({ name: 'Salvo' });
    expect(result.current.wishDraft).toMatchObject({ name: 'Desejo', address: 'Rua 1' });
  });

  it('does not load drafts while the user cannot edit', () => {
    saveDraft('place', { name: 'Salvo' });
    const { result } = renderHook(() => useDrafts(false));
    expect(result.current.draft).toBeNull();
  });

  it('saves a filled draft and clears an emptied one', () => {
    const { result } = renderHook(() => useDrafts(true));
    act(() => result.current.setDraft({ name: 'Bar' }));
    expect(loadDraft('place')).toMatchObject({ name: 'Bar' });
    act(() => result.current.setDraft({ name: '' }));
    expect(loadDraft('place')).toBeFalsy();
    act(() => result.current.setWishDraft({ name: 'Wish', address: 'Rua 2' }));
    expect(loadDraft('wish')).toMatchObject({ name: 'Wish', address: 'Rua 2' });
    // Emptying the state is the caller's job too (App clears storage next to it), so the hook leaves storage alone.
    act(() => result.current.setWishDraft(null));
    expect(result.current.wishDraft).toBeNull();
  });

  it('discards a filled place draft only when the user confirms', () => {
    saveDraft('place', { name: 'Salvo' });
    const { result } = renderHook(() => useDrafts(true));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    act(() => result.current.descartarDraft());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(result.current.draft).toMatchObject({ name: 'Salvo' });
    confirm.mockReturnValueOnce(true);
    act(() => result.current.descartarDraft());
    expect(result.current.draft).toBeNull();
    expect(loadDraft('place')).toBeFalsy();
  });

  it('discards an empty draft without asking', () => {
    const { result } = renderHook(() => useDrafts(true));
    act(() => result.current.setDraft({ name: '' }));
    const confirm = vi.spyOn(window, 'confirm');
    act(() => result.current.descartarDraft());
    expect(confirm).not.toHaveBeenCalled();
    expect(result.current.draft).toBeNull();
  });

  it('discards the wish draft with the same confirmation', () => {
    saveDraft('wish', { name: 'Desejo', address: 'Rua 1' });
    const { result } = renderHook(() => useDrafts(true));
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    act(() => result.current.descartarWishDraft());
    expect(result.current.wishDraft).toBeNull();
    expect(loadDraft('wish')).toBeFalsy();
  });

  it('discards an empty wish draft without asking', () => {
    const { result } = renderHook(() => useDrafts(true));
    act(() => result.current.setWishDraft({ name: '' }));
    const confirm = vi.spyOn(window, 'confirm');
    act(() => result.current.descartarWishDraft());
    expect(confirm).not.toHaveBeenCalled();
    expect(result.current.wishDraft).toBeNull();
  });
});

describe('useIsDesktop', () => {
  it('reads the screen width on mount and follows the media query', () => {
    let onChange: ((e: { matches: boolean }) => void) | undefined;
    const removeEventListener = vi.fn();
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: true,
      media: query,
      addEventListener: (_: string, fn: any) => { onChange = fn; },
      removeEventListener,
    }) as any);

    expect(telaGrande()).toBe(true);
    const { result, unmount } = renderHook(() => useIsDesktop());
    expect(result.current).toBe(true);
    act(() => onChange!({ matches: false }));
    expect(result.current).toBe(false);
    unmount();
    expect(removeEventListener).toHaveBeenCalledWith('change', onChange);
    expect(MQ_DESKTOP).toBe('(min-width: 720px)');
  });
});

describe('useItinerary', () => {
  it('starts empty, driving, optimized and from the origin off', () => {
    const { result } = renderHook(() => useItinerary());
    expect(result.current.itineraryOpen).toBe(false);
    expect(result.current.stopIds).toEqual([]);
    expect(result.current.itineraryMode).toBe('driving');
    expect(result.current.optimize).toBe(true);
    expect(result.current.fromOrigin).toBe(false);
  });

  it('toggles a stop on and off, and never goes past the limit', () => {
    const { result } = renderHook(() => useItinerary());
    act(() => result.current.toggleStop('a'));
    act(() => result.current.toggleStop('b'));
    expect(result.current.stopIds).toEqual(['a', 'b']);
    act(() => result.current.toggleStop('a'));
    expect(result.current.stopIds).toEqual(['b']);

    act(() => result.current.setStopIds(Array.from({ length: MAX_PARADAS }, (_, i) => `p${i}`)));
    act(() => result.current.toggleStop('extra'));
    expect(result.current.stopIds).toHaveLength(MAX_PARADAS);
    expect(result.current.stopIds).not.toContain('extra');
  });

  it('moves a stop up and down, and ignores moves off the ends or unknown stops', () => {
    const { result } = renderHook(() => useItinerary());
    act(() => result.current.setStopIds(['a', 'b', 'c']));
    act(() => result.current.moveStop('b', -1));
    expect(result.current.stopIds).toEqual(['b', 'a', 'c']);
    act(() => result.current.moveStop('b', 1));
    expect(result.current.stopIds).toEqual(['a', 'b', 'c']);
    act(() => result.current.moveStop('a', -1));
    expect(result.current.stopIds).toEqual(['a', 'b', 'c']);
    act(() => result.current.moveStop('c', 1));
    expect(result.current.stopIds).toEqual(['a', 'b', 'c']);
    act(() => result.current.moveStop('zzz', 1));
    expect(result.current.stopIds).toEqual(['a', 'b', 'c']);
  });

  it('exposes its setters', () => {
    const { result } = renderHook(() => useItinerary());
    act(() => {
      result.current.setItineraryOpen(true);
      result.current.setItineraryMode('walking');
      result.current.setOptimize(false);
      result.current.setFromOrigin(true);
    });
    expect(result.current.itineraryOpen).toBe(true);
    expect(result.current.itineraryMode).toBe('walking');
    expect(result.current.optimize).toBe(false);
    expect(result.current.fromOrigin).toBe(true);
  });
});

describe('useOrigin', () => {
  const gpsAt = (lat: number, lng: number) => ({
    pos: { latitude: lat, longitude: lng, accuracy: 10 }, estado: 'ligado', ligar: vi.fn(), desligar: vi.fn(),
  });
  const semGps = { pos: null, estado: 'off', ligar: vi.fn(), desligar: vi.fn() };
  const casa = { latitude: -23.6, longitude: -46.7 };

  it('has no origin when there is neither a GPS fix nor a home', () => {
    vi.mocked(useLiveLocation).mockReturnValue(semGps as any);
    const { result } = renderHook(() => useOrigin(null));
    expect(result.current.origem).toBeNull();
    expect(result.current.origemRota).toBeNull();
    expect(result.current.origemPref).toBe('gps');
  });

  it('uses the GPS fix when there is one, and the home otherwise', () => {
    vi.mocked(useLiveLocation).mockReturnValue(gpsAt(-23.5, -46.6) as any);
    const comGps = renderHook(() => useOrigin(casa));
    expect(comGps.result.current.origem).toEqual({ tipo: 'gps', latitude: -23.5, longitude: -46.6 });

    vi.mocked(useLiveLocation).mockReturnValue(semGps as any);
    const soCasa = renderHook(() => useOrigin(casa));
    expect(soCasa.result.current.origem).toEqual({ tipo: 'home', latitude: -23.6, longitude: -46.7 });
  });

  it('prefers home when the user picks it, falling back to the GPS fix when there is no home', () => {
    vi.mocked(useLiveLocation).mockReturnValue(gpsAt(-23.5, -46.6) as any);
    const { result } = renderHook(() => useOrigin(casa));
    act(() => result.current.setOrigemPref('home'));
    expect(result.current.origem?.tipo).toBe('home');

    const semCasa = renderHook(() => useOrigin(null));
    act(() => semCasa.result.current.setOrigemPref('home'));
    expect(semCasa.result.current.origem?.tipo).toBe('gps');
  });

  it('keeps the last route origin while the user barely moves, and replaces it after 50 m', () => {
    vi.mocked(useLiveLocation).mockReturnValue(gpsAt(-23.5, -46.6) as any);
    const { result, rerender } = renderHook(() => useOrigin(null));
    const primeira = result.current.origemRota;

    vi.mocked(useLiveLocation).mockReturnValue(gpsAt(-23.50001, -46.60001) as any);
    rerender();
    expect(result.current.origemRota).toBe(primeira);

    vi.mocked(useLiveLocation).mockReturnValue(gpsAt(-23.6, -46.7) as any);
    rerender();
    expect(result.current.origemRota).not.toBe(primeira);
    expect(result.current.origemRota).toMatchObject({ latitude: -23.6 });
  });

  it('replaces the route origin when the kind of origin changes', () => {
    vi.mocked(useLiveLocation).mockReturnValue(gpsAt(-23.5, -46.6) as any);
    const { result, rerender } = renderHook(() => useOrigin(casa));
    const doGps = result.current.origemRota;
    act(() => result.current.setOrigemPref('home'));
    rerender();
    expect(result.current.origemRota).toMatchObject({ tipo: 'home' });
    expect(result.current.origemRota).not.toBe(doGps);
  });

  it('clears the route origin when there is no origin at all', () => {
    vi.mocked(useLiveLocation).mockReturnValue(gpsAt(-23.5, -46.6) as any);
    const { result, rerender } = renderHook(() => useOrigin(null));
    expect(result.current.origemRota).not.toBeNull();
    vi.mocked(useLiveLocation).mockReturnValue(semGps as any);
    rerender();
    expect(result.current.origemRota).toBeNull();
  });

  it('exposes the GPS hook and the panel state', () => {
    const gps = gpsAt(-23.5, -46.6);
    vi.mocked(useLiveLocation).mockReturnValue(gps as any);
    const { result } = renderHook(() => useOrigin(null));
    expect(result.current.gps).toBe(gps);
    act(() => result.current.setOriginOpen(true));
    expect(result.current.originOpen).toBe(true);
  });
});

describe('usePlaceFilters', () => {
  const lugares = [
    { id: 'a', name: 'Bar do Zé', category: 'Comida de boteco', rating: 5, list_ids: ['l1'] },
    { id: 'b', name: 'Padaria', category: 'comida de Boteco ', rating: 3, list_ids: ['l2'] },
    { id: 'c', name: 'Museu', category: 'Cultura', rating: null, list_ids: [] },
    { id: 'd', name: 'Sem categoria', category: null, rating: 4, list_ids: ['l1', 'l2'] },
  ];

  it('lists each category once, with the first spelling, sorted', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    expect(result.current.categories).toEqual([
      { valor: 'comida de boteco', rotulo: 'Comida de boteco' },
      { valor: 'cultura', rotulo: 'Cultura' },
    ]);
  });

  it('shows everything when no filter is on', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    expect(result.current.filtrando).toBe(false);
    expect(result.current.visiblePlaces).toHaveLength(4);
  });

  it('hides a place only when all of its lists are hidden', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    act(() => result.current.setHiddenListIds(['l1']));
    expect(result.current.filtrando).toBe(true);
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual(['b', 'c', 'd']);
    act(() => result.current.setHiddenListIds(['l1', 'l2']));
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual(['c']);
  });

  it('filters by category ignoring case and spaces', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    act(() => result.current.setPickedCategory('comida de boteco'));
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual(['a', 'b']);
  });

  it('filters by minimum rating, dropping places without one', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    act(() => result.current.setMinRating(4));
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual(['a', 'd']);
  });

  it('forgets a picked category that no place has any more', () => {
    const { result, rerender } = renderHook(({ lista }) => usePlaceFilters(lista), {
      initialProps: { lista: lugares },
    });
    act(() => result.current.setPickedCategory('cultura'));
    expect(result.current.pickedCategory).toBe('cultura');
    rerender({ lista: lugares.filter(p => p.category !== 'Cultura') });
    expect(result.current.pickedCategory).toBeNull();
  });

  it('revealing a place un-hides its lists and clears filters it does not match', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    act(() => {
      result.current.setHiddenListIds(['l1', 'l2']);
      result.current.setPickedCategory('cultura');
      result.current.setMinRating(6);
    });
    act(() => result.current.revelarLugar(lugares[0]));
    expect(result.current.hiddenListIds).toEqual(['l2']);
    expect(result.current.pickedCategory).toBeNull();
    expect(result.current.minRating).toBeNull();
  });

  it('revealing a place keeps a filter it matches', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    act(() => {
      result.current.setPickedCategory('comida de boteco');
      result.current.setMinRating(4);
    });
    act(() => result.current.revelarLugar(lugares[0]));
    expect(result.current.pickedCategory).toBe('comida de boteco');
    expect(result.current.minRating).toBe(4);
  });

  it('showing only one list hides every other list and clears the filters', () => {
    const lists = [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }];
    const { result } = renderHook(() => usePlaceFilters(lugares));
    act(() => {
      result.current.setPickedCategory('cultura');
      result.current.setMinRating(2);
    });
    act(() => result.current.mostrarSomente('l2', lists));
    expect(result.current.hiddenListIds).toEqual(['l1', 'l3']);
    expect(result.current.pickedCategory).toBeNull();
    expect(result.current.minRating).toBeNull();
  });

  it('exposes the layers panel state and its setters', () => {
    const { result } = renderHook(() => usePlaceFilters(lugares));
    act(() => {
      result.current.setLayersOpen(true);
      result.current.setMinRating(1);
    });
    expect(result.current.layersOpen).toBe(true);
    expect(result.current.minRating).toBe(1);
  });
});

describe('useSearch', () => {
  const lists = [{ id: 'l1', name: 'Bares favoritos' }];
  const places = [
    { id: 'a', name: 'Bar do Zé', address: 'Rua Silva, 24', category: 'Boteco', description: '<b>Chopp</b> gelado', list_ids: ['l1'] },
    { id: 'b', name: 'Padaria Pão', address: 'Av. Paulista, 1', category: 'Café', description: null, list_ids: [] },
  ];

  it('finds saved places ignoring accents and case, through any field', () => {
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: false }));
    act(() => result.current.setQuery('ZE'));
    expect(result.current.matchPlaces.map(p => p.id)).toEqual(['a']);
    act(() => result.current.setQuery('pao'));
    expect(result.current.matchPlaces.map(p => p.id)).toEqual(['b']);
    act(() => result.current.setQuery('favoritos'));
    expect(result.current.matchPlaces.map(p => p.id)).toEqual(['a']);
    act(() => result.current.setQuery('chopp'));
    expect(result.current.matchPlaces.map(p => p.id)).toEqual(['a']);
  });

  it('requires every typed word to match', () => {
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: false }));
    act(() => result.current.setQuery('bar silva'));
    expect(result.current.matchPlaces.map(p => p.id)).toEqual(['a']);
    act(() => result.current.setQuery('bar paulista'));
    expect(result.current.matchPlaces).toEqual([]);
  });

  it('finds nothing for a blank query', () => {
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: false }));
    act(() => result.current.setQuery('   '));
    expect(result.current.matchPlaces).toEqual([]);
  });

  it('caps the matches at twelve', () => {
    const muitos = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: 'Lugar', list_ids: [] }));
    const { result } = renderHook(() => useSearch({ places: muitos, lists, canEdit: false }));
    act(() => result.current.setQuery('lugar'));
    expect(result.current.matchPlaces).toHaveLength(12);
  });

  it('looks up addresses after the user stops typing, when they can edit', async () => {
    vi.mocked(geocoding.geocodeAddress).mockResolvedValue([{ display_name: 'Rua X' }] as any);
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: true }));
    act(() => result.current.setQuery('Rua X'));
    await waitFor(() => expect(result.current.results).toEqual([{ display_name: 'Rua X' }]), { timeout: 2000 });
    expect(geocoding.geocodeAddress).toHaveBeenCalledWith('Rua X');
    expect(result.current.searching).toBe(false);
  });

  it('does not look up a blank query', async () => {
    vi.mocked(geocoding.geocodeAddress).mockClear();
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: true }));
    act(() => result.current.debouncedSearch('   '));
    await waitFor(() => expect(result.current.results).toEqual([]), { timeout: 2000 });
    expect(geocoding.geocodeAddress).not.toHaveBeenCalled();
  });

  it('keeps no results when the address lookup fails', async () => {
    vi.mocked(geocoding.geocodeAddress).mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: true }));
    act(() => result.current.debouncedSearch('Rua Y'));
    await waitFor(() => expect(result.current.searching).toBe(false), { timeout: 2000 });
    expect(result.current.results).toEqual([]);
  });

  it('clears the results when the user cannot edit', () => {
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: false }));
    act(() => result.current.setResults([{ display_name: 'x' }] as any));
    act(() => result.current.setQuery('algo'));
    expect(result.current.results).toEqual([]);
  });

  it('closing the search resets it', () => {
    const { result } = renderHook(() => useSearch({ places, lists, canEdit: false }));
    act(() => {
      result.current.setSearchOpen(true);
      result.current.setSearchTarget('wish');
      result.current.setQuery('algo');
    });
    expect(result.current.searchTarget).toBe('wish');
    act(() => result.current.fecharBusca());
    expect(result.current.searchOpen).toBe(false);
    expect(result.current.query).toBe('');
    expect(result.current.results).toEqual([]);
  });
});

describe('useSession', () => {
  const sessao = { user: { id: 'dono' } } as any;

  function prepararAuth(sessaoAtual: any = null) {
    vi.mocked(auth.getSession).mockResolvedValue(sessaoAtual);
    const unsubscribe = vi.fn();
    let ouvinte: ((event: string, s: any) => void) | undefined;
    vi.mocked(auth.onChange).mockImplementation((fn: any) => { ouvinte = fn; return { unsubscribe }; });
    return { unsubscribe, ouvir: (event: string, s: any) => act(() => ouvinte!(event, s)) };
  }

  it('starts with the stored session and marks auth ready once checked', async () => {
    prepararAuth(sessao);
    const { result } = renderHook(() => useSession(false));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    expect(result.current.session).toBe(sessao);
    expect(clearCachesOfOtherUsers).toHaveBeenCalledWith('dono');
    expect(result.current.canEdit).toBe(true);
  });

  it('clears other users caches with null when nobody is signed in', async () => {
    prepararAuth(null);
    const { result } = renderHook(() => useSession(false));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    expect(clearCachesOfOtherUsers).toHaveBeenLastCalledWith(null);
    expect(result.current.canEdit).toBe(false);
  });

  it('never lets a shared visitor edit, even when signed in', async () => {
    prepararAuth(sessao);
    const { result } = renderHook(() => useSession(true));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    expect(result.current.canEdit).toBe(false);
  });

  it('follows the auth state and drops private caches on sign out', async () => {
    const { ouvir } = prepararAuth(null);
    const { result } = renderHook(() => useSession(false));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    ouvir('SIGNED_IN', sessao);
    expect(result.current.session).toBe(sessao);
    expect(clearPrivateCaches).not.toHaveBeenCalled();
    ouvir('SIGNED_OUT', null);
    expect(clearPrivateCaches).toHaveBeenCalledTimes(1);
    expect(result.current.session).toBeNull();
  });

  it('unsubscribes from auth changes on unmount', async () => {
    const { unsubscribe } = prepararAuth(null);
    const { result, unmount } = renderHook(() => useSession(false));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('shows the failure with its reason, without offering to log in for ordinary errors', () => {
    prepararAuth(null);
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useSession(false));
    const chamadasAntes = vi.mocked(auth.getSession).mock.calls.length;
    act(() => result.current.fail('Não consegui salvar', new Error('falhou aqui')));
    expect(alerta).toHaveBeenCalledWith(expect.stringContaining('Não consegui salvar'));
    expect(alerta.mock.calls[0][0]).toContain('falhou aqui');
    expect(alerta.mock.calls[0][0]).not.toContain('sessão expirou');
    expect(vi.mocked(auth.getSession).mock.calls.length).toBe(chamadasAntes);
    expect(result.current.loginOpen).toBe(false);
  });

  it('after a session error, asks to log in again when the session is gone', async () => {
    prepararAuth(null);
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useSession(false));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    act(() => result.current.fail('Não consegui salvar', { status: 401, message: 'nope' }));
    expect(alerta.mock.calls[0][0]).toContain('sessão expirou');
    await waitFor(() => expect(result.current.loginOpen).toBe(true));
  });

  it('after a session error, keeps the user signed in when the session is still valid', async () => {
    prepararAuth(sessao);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useSession(false));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    act(() => result.current.fail('Falhou', { code: 'PGRST301', message: 'x' }));
    await waitFor(() => expect(auth.getSession).toHaveBeenCalledTimes(2));
    expect(result.current.loginOpen).toBe(false);
  });

  it('the auth button signs out when signed in, and opens the login otherwise', async () => {
    prepararAuth(sessao);
    const { result } = renderHook(() => useSession(false));
    await waitFor(() => expect(result.current.authReady).toBe(true));
    act(() => result.current.handleAuthButtonClick());
    expect(auth.signOut).toHaveBeenCalledTimes(1);

    prepararAuth(null);
    const sem = renderHook(() => useSession(false));
    await waitFor(() => expect(sem.result.current.authReady).toBe(true));
    act(() => sem.result.current.handleAuthButtonClick());
    expect(sem.result.current.loginOpen).toBe(true);
    act(() => sem.result.current.setLoginOpen(false));
    expect(sem.result.current.loginOpen).toBe(false);
  });
});

describe('useThemeMode', () => {
  afterEach(() => {
    document.documentElement.classList.remove('dark');
    document.body.classList.remove('dark');
    localStorage.clear();
  });

  it('starts in the mode the page already has', () => {
    document.documentElement.classList.add('dark');
    const { result } = renderHook(() => useThemeMode());
    expect(result.current.themeMode).toBe('dark');
  });

  it('starts light when the page is not dark', () => {
    const { result } = renderHook(() => useThemeMode());
    expect(result.current.themeMode).toBe('light');
  });

  it('toggles the theme and remembers the choice', () => {
    const { result } = renderHook(() => useThemeMode());
    act(() => result.current.toggleTheme());
    expect(result.current.themeMode).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    act(() => result.current.toggleTheme());
    expect(result.current.themeMode).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
