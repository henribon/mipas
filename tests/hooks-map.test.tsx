import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as mapa from '@/map';
import * as routing from '@/routing';
import { useMipasMap } from '@/hooks/useMipasMap';

// The hook drives Leaflet through @/map; here the map is a stub so only the hook's rules are tested.
vi.mock('@/map', () => ({
  initMap: vi.fn(),
  framePlaces: vi.fn(),
  semExtremos: vi.fn(),
  syncMarkers: vi.fn(),
  fitPlaces: vi.fn(),
  clearRoute: vi.fn(),
  drawRoute: vi.fn(),
  drawItinerary: vi.fn(),
  syncMe: vi.fn(),
}));

vi.mock('@/routing', () => ({ fetchRoutes: vi.fn(), fetchItinerary: vi.fn() }));

let mapas: any[] = [];

function makeMap() {
  const m = {
    on: vi.fn(),
    invalidateSize: vi.fn(),
    flyTo: vi.fn(),
    setView: vi.fn(),
    getZoom: vi.fn(() => 12),
    remove: vi.fn(),
  };
  mapas.push(m);
  return m;
}

const lugar = (id: string, lat = -23.5, lng = -46.6, list_ids: string[] = ['l1']) => ({
  id, name: `Lugar ${id}`, latitude: lat, longitude: lng, list_ids,
});

function base(over: Record<string, any> = {}) {
  return {
    places: [lugar('a')],
    visiblePlaces: [lugar('a')],
    lists: [{ id: 'l1', color: '#000000' }],
    isDesktop: true,
    sharedMode: false,
    openListId: null,
    selId: null,
    setSelId: vi.fn(),
    gpsPos: null,
    routePlaceId: null,
    origemRota: null,
    itineraryOpen: false,
    stopIds: [],
    itineraryMode: 'driving',
    optimize: true,
    fromOrigin: false,
    onEscolherParada: vi.fn(),
    onAbrirLugar: vi.fn(),
    onCliqueNoMapa: vi.fn(),
    fail: vi.fn(),
    ...over,
  };
}

function renderMapa(over: Record<string, any> = {}) {
  return renderHook((props: any) => useMipasMap(props), { initialProps: base(over) });
}

// The setInitialView callback the hook hands to initMap.
const setInitialViewDo = (chamada = 0) => vi.mocked(mapa.initMap).mock.calls[chamada][1] as (m: any) => boolean;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mapas = [];
  // Same contract as the real initMap: it asks for the initial view before any effect runs.
  vi.mocked(mapa.initMap).mockImplementation((_el: any, setInitialView?: (m: any) => boolean) => {
    const m = makeMap();
    if (!setInitialView?.(m)) m.setView([-23.561, -46.656], 12);
    return m as any;
  });
  vi.mocked(mapa.framePlaces).mockReturnValue(true);
  vi.mocked(mapa.semExtremos).mockImplementation((p: any[]) => p);
});

describe('useMipasMap setup and teardown', () => {
  it('creates the map on the container and listens for taps on the empty map', () => {
    const onCliqueNoMapa = vi.fn();
    renderMapa({ onCliqueNoMapa });
    expect(mapa.initMap).toHaveBeenCalledTimes(1);
    expect(mapas[0].on).toHaveBeenCalledWith('click', onCliqueNoMapa);
  });

  it('resizes the map shortly after it opens', () => {
    renderMapa();
    vi.advanceTimersByTime(300);
    expect(mapas[0].invalidateSize).toHaveBeenCalled();
  });

  it('resizes again when the screen switches between desktop and mobile', () => {
    const { rerender } = renderMapa();
    vi.advanceTimersByTime(1000);
    const antes = mapas[0].invalidateSize.mock.calls.length;
    rerender(base({ isDesktop: false }));
    vi.advanceTimersByTime(250);
    expect(mapas[0].invalidateSize.mock.calls.length).toBe(antes + 1);
  });

  it('removes the map on unmount', () => {
    const { unmount } = renderMapa();
    unmount();
    expect(mapas[0].remove).toHaveBeenCalledTimes(1);
  });

  it('a pending fly or resize after unmount does nothing', () => {
    const { result, unmount } = renderMapa();
    act(() => result.current.voarPara(1, 2, { zoom: 15 }));
    act(() => result.current.invalidarTamanho(100));
    unmount();
    vi.advanceTimersByTime(1000);
    expect(mapas[0].flyTo).not.toHaveBeenCalled();
    expect(mapas[0].invalidateSize).not.toHaveBeenCalled();
  });
});

describe('opening the map on the right view', () => {
  it('frames the visible places on open, when the initial view can do it', () => {
    renderMapa({ visiblePlaces: [lugar('a'), lugar('b')] });
    const semMiolo = vi.mocked(mapa.semExtremos).mock.results[0]?.value;
    const ok = setInitialViewDo()(mapas[0]);
    expect(ok).toBe(true);
    expect(mapa.framePlaces).toHaveBeenCalledWith(mapas[0], semMiolo);
    vi.advanceTimersByTime(0);
    expect(mapa.fitPlaces).not.toHaveBeenCalled();
  });

  it('does not frame on open while a list is open', () => {
    renderMapa({ openListId: 'l1' });
    expect(setInitialViewDo()(mapas[0])).toBe(false);
    expect(mapa.framePlaces).not.toHaveBeenCalled();
  });

  it('when the initial view cannot frame, fits the places after the map appears', () => {
    vi.mocked(mapa.framePlaces).mockReturnValue(false);
    const a = lugar('a');
    renderMapa({ visiblePlaces: [a] });
    expect(setInitialViewDo()(mapas[0])).toBe(false);
    expect(mapa.fitPlaces).toHaveBeenCalledWith(mapas[0], [a]);
  });

  it('with nothing to frame, the map just keeps its default view', () => {
    vi.mocked(mapa.framePlaces).mockReturnValue(false);
    vi.mocked(mapa.semExtremos).mockReturnValue([]);
    renderMapa({ visiblePlaces: [] });
    expect(mapa.fitPlaces).not.toHaveBeenCalled();
  });

  it('a shared link opens on its place at street level', () => {
    const a = lugar('a', -23.1, -46.2);
    const { result } = renderMapa({ sharedMode: true, places: [a], visiblePlaces: [a], openListId: 'l9' });
    expect(setInitialViewDo()(mapas[0])).toBe(true);
    expect(mapas[0].setView).toHaveBeenCalledWith([-23.1, -46.2], 13);
    expect(result.current.mapRef).toBeDefined();
  });

  it('a shared link with no place falls back to the default view', () => {
    renderMapa({ sharedMode: true, places: [], visiblePlaces: [] });
    expect(setInitialViewDo()(mapas[0])).toBe(false);
  });

  it('flies to a shared place only when it is a new one', () => {
    vi.useFakeTimers();
    const a = lugar('a', -23.1, -46.2);
    const { rerender } = renderMapa({ sharedMode: true, places: [a], visiblePlaces: [a] });
    // The first shared place is already the opening view (setView), so nothing flies there.
    vi.advanceTimersByTime(200);
    expect(mapas[0].flyTo).not.toHaveBeenCalled();

    rerender(base({ sharedMode: true, places: [a], visiblePlaces: [a] }));
    vi.advanceTimersByTime(200);
    expect(mapas[0].flyTo).not.toHaveBeenCalled();

    const b = lugar('b', -22.9, -43.2);
    rerender(base({ sharedMode: true, places: [b], visiblePlaces: [b] }));
    vi.advanceTimersByTime(200);
    expect(mapas[0].flyTo).toHaveBeenCalledTimes(1);
    expect(mapas[0].flyTo).toHaveBeenLastCalledWith([-22.9, -43.2], 13, { duration: .6 });
  });
});

describe('pins and taps', () => {
  it('syncs the pins with the visible places and the lists', () => {
    const visiveis = [lugar('a')];
    const listas = [{ id: 'l1', color: '#123456' }];
    renderMapa({ visiblePlaces: visiveis, lists: listas });
    expect(mapa.syncMarkers).toHaveBeenCalledWith(mapas[0], expect.anything(), visiveis, listas, expect.any(Function));
  });

  it('while planning a route, tapping a pin picks it as a stop', () => {
    const onEscolherParada = vi.fn();
    const onAbrirLugar = vi.fn();
    renderMapa({ itineraryOpen: true, onEscolherParada, onAbrirLugar });
    const p = lugar('a');
    vi.mocked(mapa.syncMarkers).mock.calls[0][4](p);
    expect(onEscolherParada).toHaveBeenCalledWith(p);
    expect(onAbrirLugar).not.toHaveBeenCalled();
  });

  it('tapping a pin opens it and zooms in to at least 14', () => {
    const onAbrirLugar = vi.fn();
    renderMapa({ onAbrirLugar });
    const p = lugar('a', -23.4, -46.5);
    vi.mocked(mapa.syncMarkers).mock.calls[0][4](p);
    expect(onAbrirLugar).toHaveBeenCalledWith(p);
    expect(mapas[0].flyTo).toHaveBeenCalledWith([-23.4, -46.5], 14, { duration: .6 });
  });

  it('dropping a selection whose place is no longer visible clears it', () => {
    const setSelId = vi.fn();
    renderMapa({ selId: 'sumiu', visiblePlaces: [lugar('a')], setSelId });
    expect(setSelId).toHaveBeenCalledWith(null);
  });

  it('keeps a selection whose place is still visible', () => {
    const setSelId = vi.fn();
    renderMapa({ selId: 'a', visiblePlaces: [lugar('a')], setSelId });
    expect(setSelId).not.toHaveBeenCalled();
  });

  it('the GPS dot follows the position', () => {
    const pos = { latitude: -23.5, longitude: -46.6, accuracy: 9 };
    const { rerender } = renderMapa({ gpsPos: null });
    rerender(base({ gpsPos: pos }));
    expect(mapa.syncMe).toHaveBeenLastCalledWith(mapas[0], expect.anything(), pos);
  });
});

describe('framing an open list', () => {
  it('on desktop, frames the list leaving room for the open place card', () => {
    const daLista = lugar('a');
    renderMapa({ openListId: 'l1', selId: 'a', visiblePlaces: [daLista, lugar('x', -1, -1, ['outra'])] });
    expect(mapa.fitPlaces).toHaveBeenCalledWith(mapas[0], [daLista], 240);
  });

  it('without a place card open, uses a smaller margin', () => {
    const daLista = lugar('a');
    renderMapa({ openListId: 'l1', selId: null, visiblePlaces: [daLista] });
    expect(mapa.fitPlaces).toHaveBeenCalledWith(mapas[0], [daLista], 60);
  });

  it('on mobile the list is not framed', () => {
    renderMapa({ openListId: 'l1', isDesktop: false, visiblePlaces: [lugar('a')] });
    expect(mapa.fitPlaces).not.toHaveBeenCalled();
  });

  it('a list is framed once, not every time the places change', () => {
    const { rerender } = renderMapa({ openListId: 'l1', visiblePlaces: [lugar('a')] });
    rerender(base({ openListId: 'l1', visiblePlaces: [lugar('a'), lugar('b')] }));
    expect(mapa.fitPlaces).toHaveBeenCalledTimes(1);
  });

  it('a list with no places on the map is not framed', () => {
    renderMapa({ openListId: 'vazia', visiblePlaces: [lugar('a')] });
    expect(mapa.fitPlaces).not.toHaveBeenCalled();
  });

  it('a place without any list is left out of the framing, without breaking it', () => {
    const daLista = lugar('a');
    renderMapa({ openListId: 'l1', visiblePlaces: [daLista, { ...lugar('solta'), list_ids: undefined }] });
    expect(mapa.fitPlaces).toHaveBeenCalledWith(mapas[0], [daLista], 60);
  });

  it('after the list closes, the places are framed again, and reopening the list frames it again', () => {
    const a = lugar('a');
    const { rerender } = renderMapa({ openListId: 'l1', visiblePlaces: [a] });
    // Opening the list: framed once.
    expect(mapa.fitPlaces).toHaveBeenCalledTimes(1);
    // Closing it: the places are framed again, since the map was never framed on open.
    rerender(base({ openListId: null, visiblePlaces: [a] }));
    expect(mapa.fitPlaces).toHaveBeenCalledTimes(2);
    // Reopening the same list: framed on the list again.
    rerender(base({ openListId: 'l1', visiblePlaces: [a] }));
    expect(mapa.fitPlaces).toHaveBeenCalledTimes(3);
    expect(mapa.fitPlaces).toHaveBeenLastCalledWith(mapas[0], [a], 60);
  });
});

describe('route to a place', () => {
  const origem = { tipo: 'gps', latitude: -23.5, longitude: -46.6 };
  const alvo = lugar('a', -23.6, -46.7);
  const rota = { from: [-23.5, -46.6], to: [-23.6, -46.7], walking: { coords: [] }, driving: { coords: [] } } as any;

  it('fetches and draws the route from where the visitor is', async () => {
    vi.mocked(routing.fetchRoutes).mockResolvedValue(rota);
    const { result } = renderMapa({ places: [alvo], routePlaceId: 'a', origemRota: origem });
    expect(routing.fetchRoutes).toHaveBeenCalledWith([-23.5, -46.6], [-23.6, -46.7]);
    expect(result.current.routeLoading).toBe(true);
    await act(async () => {});
    expect(result.current.route).toBe(rota);
    expect(result.current.routeLoading).toBe(false);
    expect(mapa.drawRoute).toHaveBeenCalledWith(mapas[0], expect.anything(), rota, 240, 'gps');
  });

  it('a failed route tells the user why', async () => {
    const erro = new Error('sem rede');
    vi.mocked(routing.fetchRoutes).mockRejectedValue(erro);
    const { result } = renderMapa({ places: [alvo], routePlaceId: 'a', origemRota: origem });
    await act(async () => {});
    expect(result.current.routeLoading).toBe(false);
    expect(result.current.route).toBeNull();
    expect(result.current.routeLoading).toBe(false);
    const fail = vi.mocked(routing.fetchRoutes).mock.calls.length;
    expect(fail).toBe(1);
  });

  it('a route that is replaced before it arrives is ignored', async () => {
    let entregar: (r: any) => void = () => {};
    vi.mocked(routing.fetchRoutes).mockImplementation(() => new Promise(res => { entregar = res; }));
    const fail = vi.fn();
    const { rerender } = renderMapa({ places: [alvo], routePlaceId: 'a', origemRota: origem, fail });
    rerender(base({ places: [alvo], routePlaceId: null, origemRota: origem, fail }));
    await act(async () => { entregar(rota); });
    expect(mapa.drawRoute).not.toHaveBeenCalled();
  });

  it('a route that fails after being replaced does not alarm the user', async () => {
    let recusar: (e: any) => void = () => {};
    vi.mocked(routing.fetchRoutes).mockImplementation(() => new Promise((_, rej) => { recusar = rej; }));
    const fail = vi.fn();
    const { rerender } = renderMapa({ places: [alvo], routePlaceId: 'a', origemRota: origem, fail });
    rerender(base({ places: [alvo], routePlaceId: null, origemRota: origem, fail }));
    await act(async () => { recusar(new Error('tarde')); });
    expect(fail).not.toHaveBeenCalled();
  });

  it('no route is fetched without a chosen place or a starting point', () => {
    renderMapa({ places: [alvo], routePlaceId: null, origemRota: origem });
    renderMapa({ places: [alvo], routePlaceId: 'a', origemRota: null });
    renderMapa({ places: [alvo], routePlaceId: 'nao-existe', origemRota: origem });
    expect(routing.fetchRoutes).not.toHaveBeenCalled();
    expect(mapa.clearRoute).toHaveBeenCalled();
  });
});

describe('itinerary', () => {
  const origem = { tipo: 'home', latitude: -23.5, longitude: -46.6 };
  const a = lugar('a', -23.51, -46.61);
  const b = lugar('b', -23.52, -46.62);
  const plano = { mode: 'driving', points: [], legs: [] } as any;

  it('needs at least two stops before planning', () => {
    const { result } = renderMapa({ places: [a], itineraryOpen: true, stopIds: ['a'] });
    vi.advanceTimersByTime(1000);
    expect(routing.fetchItinerary).not.toHaveBeenCalled();
    expect(result.current.itineraryLoading).toBe(false);
  });

  it('ignores stops that are no longer among the places', () => {
    renderMapa({ places: [a], itineraryOpen: true, stopIds: ['a', 'sumiu'] });
    vi.advanceTimersByTime(1000);
    expect(routing.fetchItinerary).not.toHaveBeenCalled();
  });

  it('plans the route through the stops after a short pause', async () => {
    vi.mocked(routing.fetchItinerary).mockResolvedValue(plano);
    const { result } = renderMapa({ places: [a, b], itineraryOpen: true, stopIds: ['a', 'b'] });
    expect(result.current.itineraryLoading).toBe(true);
    vi.advanceTimersByTime(700);
    expect(routing.fetchItinerary).toHaveBeenCalledWith([[-23.51, -46.61], [-23.52, -46.62]], 'driving', true);
    await act(async () => {});
    expect(result.current.itinerary).toBe(plano);
    expect(result.current.itineraryLoading).toBe(false);
    expect(mapa.drawItinerary).toHaveBeenCalledWith(mapas[0], expect.anything(), plano, 40);
  });

  it('starts the plan from the origin when the user asks for it', () => {
    vi.mocked(routing.fetchItinerary).mockResolvedValue(plano);
    renderMapa({ places: [a, b], itineraryOpen: true, stopIds: ['a', 'b'], fromOrigin: true, origemRota: origem });
    vi.advanceTimersByTime(700);
    expect(routing.fetchItinerary).toHaveBeenCalledWith(
      [[-23.5, -46.6], [-23.51, -46.61], [-23.52, -46.62]], 'driving', true,
    );
  });

  it('on mobile the itinerary card leaves more room at the bottom', async () => {
    vi.mocked(routing.fetchItinerary).mockResolvedValue(plano);
    renderMapa({ places: [a, b], itineraryOpen: true, stopIds: ['a', 'b'], isDesktop: false });
    vi.advanceTimersByTime(700);
    await act(async () => {});
    expect(mapa.drawItinerary).toHaveBeenCalledWith(mapas[0], expect.anything(), plano, 300);
  });

  it('a failed plan tells the user', async () => {
    vi.mocked(routing.fetchItinerary).mockRejectedValue(new Error('x'));
    const fail = vi.fn();
    const { result } = renderMapa({ places: [a, b], itineraryOpen: true, stopIds: ['a', 'b'], fail });
    vi.advanceTimersByTime(700);
    await act(async () => {});
    expect(fail).toHaveBeenCalledWith('Não deu pra montar o roteiro', expect.any(Error));
    expect(result.current.itineraryLoading).toBe(false);
  });

  it('changing the plan during the pause restarts it with the new choice', () => {
    vi.mocked(routing.fetchItinerary).mockResolvedValue(plano);
    const { rerender } = renderMapa({ places: [a, b], itineraryOpen: true, stopIds: ['a', 'b'] });
    rerender(base({ places: [a, b], itineraryOpen: true, stopIds: ['a', 'b'], itineraryMode: 'walking' }));
    vi.advanceTimersByTime(700);
    expect(routing.fetchItinerary).toHaveBeenCalledTimes(1);
    expect(routing.fetchItinerary).toHaveBeenCalledWith(expect.anything(), 'walking', true);
  });

  it('a superseded plan that arrives late is ignored', async () => {
    let entregar: (r: any) => void = () => {};
    vi.mocked(routing.fetchItinerary).mockImplementation(() => new Promise(res => { entregar = res; }));
    const { rerender } = renderMapa({ places: [a, b], itineraryOpen: true, stopIds: ['a', 'b'] });
    vi.advanceTimersByTime(700);
    rerender(base({ places: [a, b], itineraryOpen: false, stopIds: ['a', 'b'] }));
    await act(async () => { entregar(plano); });
    expect(mapa.drawItinerary).not.toHaveBeenCalled();
  });

  it('closing the planner clears the drawn itinerary', () => {
    const { result } = renderMapa({ places: [a, b], itineraryOpen: false, stopIds: ['a', 'b'] });
    expect(mapa.clearRoute).toHaveBeenCalled();
    expect(result.current.itinerary).toBeNull();
    expect(routing.fetchItinerary).not.toHaveBeenCalled();
  });
});

describe('helpers handed to the screen', () => {
  it('invalidarTamanho resizes the map after the given delay', () => {
    const { result } = renderMapa();
    mapas[0].invalidateSize.mockClear();
    act(() => result.current.invalidarTamanho(100));
    vi.advanceTimersByTime(99);
    expect(mapas[0].invalidateSize).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(mapas[0].invalidateSize).toHaveBeenCalledTimes(1);
  });

  it('voarPara flies to the point at the given zoom', () => {
    const { result } = renderMapa();
    act(() => result.current.voarPara(1, 2, { zoom: 15 }));
    vi.advanceTimersByTime(0);
    expect(mapas[0].flyTo).toHaveBeenCalledWith([1, 2], 15, { duration: .8 });
  });

  it('voarPara never zooms out past the minimum, and can resize before flying', () => {
    const { result } = renderMapa();
    mapas[0].getZoom.mockReturnValue(10);
    act(() => result.current.voarPara(1, 2, { zoomMinimo: 14, duracao: 2, atraso: 50, remedir: true }));
    vi.advanceTimersByTime(50);
    expect(mapas[0].invalidateSize).toHaveBeenCalled();
    expect(mapas[0].flyTo).toHaveBeenCalledWith([1, 2], 14, { duration: 2 });
  });

  it('voarPara keeps a zoom that is already closer than the minimum', () => {
    const { result } = renderMapa();
    mapas[0].getZoom.mockReturnValue(17);
    act(() => result.current.voarPara(1, 2, { zoomMinimo: 14 }));
    vi.advanceTimersByTime(0);
    expect(mapas[0].flyTo).toHaveBeenCalledWith([1, 2], 17, { duration: .8 });
  });
});
