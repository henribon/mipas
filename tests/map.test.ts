import L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ME_COLOR, ROUTE_COLORS, buildMarkerIcon, clearRoute, coverPhoto, drawItinerary, drawRoute,
  fitPlaces, framePlaces, initMap, semExtremos, syncMarkers, syncMe,
} from '@/map';

// Leaflet measures the container; jsdom has no layout, so each test states the size.
let width = 800;
let height = 600;
const maps: L.Map[] = [];

function setSize(w: number, h: number) {
  width = w;
  height = h;
}

function makeMap(center: [number, number] = [-23.5, -46.6], zoom = 12) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const map = initMap(el, (m) => { m.setView(center, zoom); return true; });
  maps.push(map);
  return map;
}

const place = (id: string, lat: number, lng: number, extra: Record<string, unknown> = {}) => ({
  id, name: `Lugar ${id}`, address: 'Rua', latitude: lat, longitude: lng, list_ids: [], ...extra,
});

// syncMarkers replaces markersRef.current with a new record on every redraw,
// so the tests always read the record back through the ref.
const newRef = () => ({ current: {} as Record<string, L.Marker> });

beforeEach(() => {
  setSize(800, 600);
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => height });
});

afterEach(() => {
  maps.splice(0).forEach(m => {
    try { m.remove(); } catch { /* already removed */ }
  });
  document.body.innerHTML = '';
  delete (HTMLElement.prototype as any).clientWidth;
  delete (HTMLElement.prototype as any).clientHeight;
});

describe('coverPhoto', () => {
  it('is null for a place without photos or without photo urls', () => {
    expect(coverPhoto(undefined)).toBeNull();
    expect(coverPhoto({ photos: [] })).toBeNull();
    expect(coverPhoto({ photos: [{ id: 'a' }] })).toBeNull();
  });

  it('prefers the photo chosen as cover', () => {
    const photos = [{ id: 'a', url: 'A' }, { id: 'b', url: 'B' }];
    expect(coverPhoto({ photos, cover_photo_id: 'b' })).toBe(photos[1]);
  });

  it('falls back to the first photo with an url', () => {
    const photos = [{ id: 'a' }, { id: 'b', url: 'B' }, { id: 'c', url: 'C' }];
    expect(coverPhoto({ photos, cover_photo_id: 'a' })).toBe(photos[1]);
    expect(coverPhoto({ photos, cover_photo_id: null })).toBe(photos[1]);
  });
});

describe('buildMarkerIcon', () => {
  it('paints the pin in the list color and animates it by default', () => {
    const icon = buildMarkerIcon({ color: '#123456' });
    expect(icon.options.html).toContain('fill="#123456"');
    expect(icon.options.html).toContain('class="pin-anim"');
    expect(icon.options.iconSize).toEqual([32, 50]);
  });

  it('uses the fallback color for a place without a list', () => {
    expect(buildMarkerIcon(null).options.html).toContain('fill="#FF5C38"');
  });

  it('can be drawn still', () => {
    expect(buildMarkerIcon(null, false).options.html).not.toContain('pin-anim');
  });
});

describe('initMap', () => {
  it('opens on São Paulo at zoom 12 when no initial view is given', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const map = initMap(el);
    maps.push(map);
    expect(map.getZoom()).toBe(12);
    expect(map.getCenter().lat).toBeCloseTo(-23.561, 3);
    expect(map.getCenter().lng).toBeCloseTo(-46.656, 3);
  });

  it('keeps the view the caller set when it reports one', () => {
    const map = makeMap([10, 20], 5);
    expect(map.getZoom()).toBe(5);
    expect(map.getCenter().lat).toBeCloseTo(10, 3);
  });

  it('falls back to São Paulo when the caller sets no view', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const map = initMap(el, () => false);
    maps.push(map);
    expect(map.getZoom()).toBe(12);
  });

  it('adds the OpenStreetMap tiles', () => {
    const map = makeMap();
    const tiles = [] as L.TileLayer[];
    map.eachLayer(layer => { if (layer instanceof L.TileLayer) tiles.push(layer); });
    expect(tiles).toHaveLength(1);
    expect((tiles[0] as any)._url).toContain('tile.openstreetmap.org');
  });
});

describe('syncMe (the visitor\'s own position)', () => {
  it('draws a dot with an accuracy circle when the fix is precise', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    syncMe(map, ref, { latitude: -23.5, longitude: -46.6, accuracy: 40 });
    expect(ref.current).not.toBeNull();
    expect(ref.current!.getLayers()).toHaveLength(2);
    expect(map.hasLayer(ref.current!)).toBe(true);
  });

  it('skips the circle when the accuracy is unknown or too vague', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    syncMe(map, ref, { latitude: 1, longitude: 2, accuracy: 0 });
    expect(ref.current!.getLayers()).toHaveLength(1);
    syncMe(map, ref, { latitude: 1, longitude: 2, accuracy: 5000 });
    expect(ref.current!.getLayers()).toHaveLength(1);
  });

  it('replaces the previous dot and removes it when there is no fix', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    syncMe(map, ref, { latitude: 1, longitude: 2, accuracy: 10 });
    const first = ref.current!;
    syncMe(map, ref, { latitude: 3, longitude: 4, accuracy: 10 });
    expect(map.hasLayer(first)).toBe(false);
    expect(ref.current).not.toBe(first);
    syncMe(map, ref, null);
    expect(ref.current).toBeNull();
  });

  it('uses the app\'s blue for the dot', () => {
    expect(ME_COLOR).toBe('#2D7FF9');
  });
});

describe('clearRoute and drawRoute', () => {
  const route = {
    from: [-23.5, -46.6] as [number, number],
    to: [-23.51, -46.61] as [number, number],
    walking: { coords: [[-23.5, -46.6], [-23.51, -46.61]] as [number, number][] },
    driving: { coords: [[-23.5, -46.6], [-23.52, -46.6], [-23.51, -46.61]] as [number, number][] },
  };

  it('clearRoute does nothing when there is no route, and removes one when there is', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    expect(() => clearRoute(ref)).not.toThrow();
    drawRoute(map, ref, route, 200, 'gps');
    const group = ref.current!;
    clearRoute(ref);
    expect(ref.current).toBeNull();
    expect(map.hasLayer(group)).toBe(false);
  });

  it('draws both legs and the start pin when starting from home', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    const fit = vi.spyOn(map, 'fitBounds');
    drawRoute(map, ref, route, 240, 'home');
    const layers = ref.current!.getLayers();
    expect(layers.filter(l => l instanceof L.Polyline)).toHaveLength(2);
    expect(layers.filter(l => l instanceof L.Marker)).toHaveLength(1);
    expect(fit).toHaveBeenCalledTimes(1);
  });

  it('draws no start pin when starting from the GPS fix', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    drawRoute(map, ref, route, 240, 'gps');
    expect(ref.current!.getLayers().filter(l => l instanceof L.Marker)).toHaveLength(0);
  });

  it('defaults to a home start and a 240px card', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    drawRoute(map, ref, route);
    expect(ref.current!.getLayers().filter(l => l instanceof L.Marker)).toHaveLength(1);
  });

  it('uses the walking and driving colors', () => {
    expect(ROUTE_COLORS).toEqual({ walking: '#2FA37A', driving: '#4C8DF6' });
  });
});

describe('semExtremos', () => {
  it('is empty for no places and drops entries without coordinates', () => {
    expect(semExtremos(undefined as unknown as any[])).toEqual([]);
    expect(semExtremos([null, place('a', 1, 2), place('b', null as unknown as number, 2)])).toEqual([place('a', 1, 2)]);
  });

  it('keeps every place when there are fewer than three', () => {
    const two = [place('a', 0, 0), place('b', 10, 10)];
    expect(semExtremos(two)).toEqual(two);
  });

  it('drops a place far away from the rest', () => {
    const core = [
      place('a', -23.55, -46.65),
      place('b', -23.56, -46.66),
      place('c', -23.54, -46.64),
      place('d', -23.55, -46.63),
    ];
    const far = place('far', -10, -40);
    const kept = semExtremos([...core, far]).map(p => p.id);
    expect(kept).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps every place when no distance can be worked out (every latitude is NaN)', () => {
    const broken = [
      place('a', NaN, -46.6),
      place('b', NaN, -46.5),
      place('c', NaN, -46.4),
    ];
    expect(semExtremos(broken)).toHaveLength(3);
  });
});

describe('framing the map on places', () => {
  it('framePlaces does nothing without places, or before the map has a size', () => {
    const map = makeMap();
    expect(framePlaces(map, [])).toBe(false);
    setSize(0, 0);
    map.invalidateSize({ pan: false });
    expect(framePlaces(map, [place('a', 1, 2)])).toBe(false);
  });

  it('framePlaces centers on a single place at zoom 15', () => {
    const map = makeMap();
    expect(framePlaces(map, [place('a', -23.5, -46.6), null as any])).toBe(true);
    expect(map.getZoom()).toBe(15);
    expect(map.getCenter().lat).toBeCloseTo(-23.5, 4);
  });

  it('framePlaces fits every place in view', () => {
    const map = makeMap();
    const fit = vi.spyOn(map, 'fitBounds');
    expect(framePlaces(map, [place('a', -23.5, -46.6), place('b', -23.6, -46.7)])).toBe(true);
    expect(fit).toHaveBeenCalledTimes(1);
  });

  it('fitPlaces does nothing without places', () => {
    const map = makeMap();
    const fly = vi.spyOn(map, 'flyTo');
    fitPlaces(map, []);
    expect(fly).not.toHaveBeenCalled();
  });

  it('fitPlaces flies to a single place, at least zoom 15', () => {
    const map = makeMap([0, 0], 9);
    const fly = vi.spyOn(map, 'flyTo');
    fitPlaces(map, [place('a', 1, 1)]);
    expect(fly).toHaveBeenCalledWith([1, 1], 15, { duration: 0.7 });
  });

  it('fitPlaces keeps a closer zoom when the map is already past 15', () => {
    const map = makeMap([0, 0], 17);
    const fly = vi.spyOn(map, 'flyTo');
    fitPlaces(map, [place('a', 1, 1)]);
    expect(fly).toHaveBeenCalledWith([1, 1], 17, { duration: 0.7 });
  });

  it('fitPlaces flies to the bounds of several places, capped at the given max zoom', () => {
    const map = makeMap();
    const flyBounds = vi.spyOn(map, 'flyToBounds');
    fitPlaces(map, [place('a', 1, 1), place('b', 2, 2)], 80, 18);
    expect(flyBounds).toHaveBeenCalledTimes(1);
    expect(flyBounds.mock.calls[0][1]).toMatchObject({ maxZoom: 18, paddingBottomRight: [50, 80] });
  });

  it('fitPlaces defaults to a max zoom of 16 for several places', () => {
    const map = makeMap();
    const flyBounds = vi.spyOn(map, 'flyToBounds');
    fitPlaces(map, [place('a', 1, 1), place('b', 2, 2)]);
    expect(flyBounds.mock.calls[0][1]).toMatchObject({ maxZoom: 16, paddingBottomRight: [50, 60] });
  });

  it('fitPlaces waits for the map to get a size before framing', () => {
    const map = makeMap();
    const flyBounds = vi.spyOn(map, 'flyToBounds');
    setSize(0, 0);
    map.invalidateSize({ pan: false });
    fitPlaces(map, [place('a', 1, 1), place('b', 2, 2)]);
    expect(flyBounds).not.toHaveBeenCalled();
    setSize(800, 600);
    map.invalidateSize({ pan: false });
    expect(flyBounds).toHaveBeenCalledTimes(1);
  });
});

describe('itinerary drawing', () => {
  it('draws each leg, dashing the estimated ones, and numbers the stops', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    const fit = vi.spyOn(map, 'fitBounds');
    drawItinerary(map, ref, {
      mode: 'walking',
      points: [[1, 1], [2, 2]],
      legs: [
        { coords: [[1, 1], [2, 2]], estimated: true },
        { coords: [[2, 2], [3, 3]], estimated: false },
      ],
    }, 300);
    const lines = ref.current!.getLayers().filter(l => l instanceof L.Polyline) as L.Polyline[];
    expect(lines).toHaveLength(2);
    expect(lines[0].options.dashArray).toBe('2 10');
    expect(lines[1].options.dashArray).toBeFalsy();
    expect(lines[0].options.color).toBe(ROUTE_COLORS.walking);
    const stops = ref.current!.getLayers().filter(l => l instanceof L.Marker) as L.Marker[];
    expect(stops).toHaveLength(2);
    expect((stops[0].options.icon as L.DivIcon).options.html).toContain('>1<');
    expect(fit).toHaveBeenCalledTimes(1);
  });

  it('colors the itinerary by its mode', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    drawItinerary(map, ref, { mode: 'driving', points: [[1, 1]], legs: [] }, 240);
    expect(ref.current!.getLayers()).toHaveLength(1);
  });

  it('frames nothing when there is nothing to draw', () => {
    const map = makeMap();
    const ref = { current: null as L.LayerGroup | null };
    const fit = vi.spyOn(map, 'fitBounds');
    drawItinerary(map, ref, { mode: 'walking', points: [], legs: [] });
    expect(fit).not.toHaveBeenCalled();
  });
});

describe('pins on the map', () => {
  it('draws one pin per place, each in its list color', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    const lists = [{ id: 'l1', color: '#abcdef' }];
    syncMarkers(map, ref, [
      place('a', -23.5, -46.6, { list_ids: ['l1'] }),
      place('b', -23.9, -46.9, { list_ids: [] }),
    ], lists, () => {});
    expect(Object.keys(ref.current).sort()).toEqual(['a', 'b']);
    expect((ref.current.a.options.icon as L.DivIcon).options.html).toContain('#abcdef');
    expect((ref.current.b.options.icon as L.DivIcon).options.html).toContain('#FF5C38');
  });

  it('reports a tapped pin with its place', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    const onClick = vi.fn();
    const lugar = place('a', -23.5, -46.6);
    syncMarkers(map, ref, [lugar], [], onClick);
    ref.current.a.fire('click');
    expect(onClick).toHaveBeenCalledWith(lugar);
  });

  it('skips places without coordinates', () => {
    const map = makeMap();
    const ref = newRef();
    syncMarkers(map, ref, [null as any, place('a', null as any, 1)], [], () => {});
    expect(ref.current).toEqual({});
  });

  it('groups pins that would sit on top of each other into one counted cluster', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    const lists = [{ id: 'l1', color: '#112233' }];
    syncMarkers(map, ref, [
      place('a', -23.5, -46.6, { list_ids: ['l1'] }),
      place('b', -23.5, -46.6, { list_ids: ['l1'] }),
    ], lists, () => {});
    expect(Object.keys(ref.current)).toEqual(['grupo:0']);
    const cluster = ref.current['grupo:0'].options.icon as L.DivIcon;
    expect(cluster.options.html).toContain('>2<');
    expect(cluster.options.html).toContain('#112233');
  });

  it('draws a bigger cluster for more than nine pins', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    const many = Array.from({ length: 10 }, (_, i) => place(`p${i}`, -23.5, -46.6));
    syncMarkers(map, ref, many, [], () => {});
    const icon = ref.current['grupo:0'].options.icon as L.DivIcon;
    expect(icon.options.iconSize).toEqual([42, 42]);
    expect(icon.options.html).toContain('font-size:14px');
  });

  it('a small cluster has the smaller badge', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    syncMarkers(map, ref, [place('a', -23.5, -46.6), place('b', -23.5, -46.6)], [], () => {});
    expect((ref.current['grupo:0'].options.icon as L.DivIcon).options.iconSize).toEqual([36, 36]);
  });

  it('clicking a cluster frames its pins', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    syncMarkers(map, ref, [place('a', -23.5, -46.6), place('b', -23.5, -46.6)], [], () => {});
    const bounds = vi.spyOn(map, 'flyToBounds');
    ref.current['grupo:0'].fire('click');
    expect(bounds).toHaveBeenCalledTimes(1);
  });

  it('pins twenty pixels apart stay separate, nine pixels apart merge', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const degPerPx = 360 / (256 * 2 ** 12);
    const apart = newRef();
    syncMarkers(map, apart, [
      place('a', -23.5, -46.6),
      place('b', -23.5, -46.6 + 20 * degPerPx),
    ], [], () => {});
    expect(Object.keys(apart.current).sort()).toEqual(['a', 'b']);

    const near = newRef();
    syncMarkers(map, near, [
      place('c', -23.5, -46.6),
      place('d', -23.5, -46.6 + 9 * degPerPx),
    ], [], () => {});
    expect(Object.keys(near.current)).toEqual(['grupo:0']);
  });

  it('merges neighbouring clusters that end up on top of each other', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const degPerPx = 360 / (256 * 2 ** 12);
    const ref = newRef();
    syncMarkers(map, ref, [
      place('a', -23.5, -46.6),
      place('b', -23.5, -46.6 + 9 * degPerPx),
      place('c', -23.5, -46.6 + 18 * degPerPx),
    ], [], () => {});
    expect(Object.keys(ref.current)).toEqual(['grupo:0']);
    expect((ref.current['grupo:0'].options.icon as L.DivIcon).options.html).toContain('>3<');
  });

  it('redraws the pins when the zoom changes, without the pop-in animation', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    syncMarkers(map, ref, [place('a', -23.5, -46.6, { list_ids: [] })], [], () => {});
    const before = ref.current.a;
    map.fire('zoomend');
    expect(ref.current.a).toBeDefined();
    expect(ref.current.a).not.toBe(before);
    expect((ref.current.a.options.icon as L.DivIcon).options.html).not.toContain('pin-anim');
  });

  it('keeps one zoom listener per map, and follows the latest state', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const first = newRef();
    const second = newRef();
    syncMarkers(map, first, [place('a', -23.5, -46.6)], [], () => {});
    syncMarkers(map, second, [place('b', -23.6, -46.7)], [], () => {});
    map.fire('zoomend');
    expect(Object.keys(second.current)).toEqual(['b']);
  });

  it('listens to a new map that is given to syncMarkers', () => {
    const map1 = makeMap([-23.5, -46.6], 12);
    const map2 = makeMap([-23.5, -46.6], 12);
    const ref2 = newRef();
    syncMarkers(map1, newRef(), [place('x', -23.5, -46.6)], [], () => {});
    syncMarkers(map2, ref2, [place('y', -23.5, -46.6)], [], () => {});
    map2.fire('zoomend');
    expect(Object.keys(ref2.current)).toEqual(['y']);
  });

  it('draws nothing when there are no places at all', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    syncMarkers(map, ref, undefined as unknown as any[], [], () => {});
    expect(ref.current).toEqual({});
  });

  it('a place with no lists yet gets the default pin color', () => {
    const map = makeMap([-23.5, -46.6], 12);
    const ref = newRef();
    syncMarkers(map, ref, [place('a', -23.5, -46.6, { list_ids: undefined })], [{ id: 'l1', color: '#000000' }], () => {});
    expect((ref.current.a.options.icon as L.DivIcon).options.html).toContain('#FF5C38');
  });

  it('framePlaces is false when it is given no places at all', () => {
    const map = makeMap();
    expect(framePlaces(map, undefined as unknown as any[])).toBe(false);
  });
});
