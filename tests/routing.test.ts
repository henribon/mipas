import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_PARADAS, decodePolyline, fetchItinerary, fetchRoutes, formatKm, formatMinutes } from '@/routing';

// Google's polyline example: (38.5,-120.2) (40.7,-120.95) (43.252,-126.453), precision 5.
const GOOGLE_SHAPE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

let seq = 0;
// Each test gets its own coordinates, so the module's route cache never answers for another test.
function pt(): [number, number] {
  seq += 1;
  return [-23 - seq / 1e4, -46 - seq / 1e4];
}

const trip = (length: number, minutes: number, shape = GOOGLE_SHAPE) => ({
  summary: { length, time: minutes * 60 },
  legs: [{ shape, summary: { length, time: minutes * 60 } }],
});

function respondJson(body: unknown, ok = true, status = 200) {
  return vi.fn().mockResolvedValue({ ok, status, json: async () => body });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('decodePolyline', () => {
  it('decodes Google\'s example at precision 5', () => {
    const points = decodePolyline(GOOGLE_SHAPE, 5);
    expect(points).toHaveLength(3);
    expect(points[0][0]).toBeCloseTo(38.5, 5);
    expect(points[0][1]).toBeCloseTo(-120.2, 5);
    expect(points[1][0]).toBeCloseTo(40.7, 5);
    expect(points[1][1]).toBeCloseTo(-120.95, 5);
    expect(points[2][0]).toBeCloseTo(43.252, 5);
    expect(points[2][1]).toBeCloseTo(-126.453, 5);
  });

  it('defaults to precision 6', () => {
    const six = decodePolyline(GOOGLE_SHAPE);
    expect(six[0][0]).toBeCloseTo(3.85, 5);
  });

  it('decodes an empty string to no points', () => {
    expect(decodePolyline('')).toEqual([]);
  });
});

describe('fetchRoutes', () => {
  it('asks Valhalla for a walking and a driving leg in parallel', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const costing = JSON.parse(decodeURIComponent(url.split('?json=')[1])).costing;
      return { ok: true, status: 200, json: async () => ({ trip: trip(costing === 'auto' ? 5 : 2, costing === 'auto' ? 10 : 30) }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const from = pt();
    const to = pt();
    const routes = await fetchRoutes(from, to);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(routes.walking.km).toBe(2);
    expect(routes.walking.minutes).toBe(30);
    expect(routes.driving.km).toBe(5);
    expect(routes.driving.estimated).toBe(false);
    expect(routes.from).toBe(from);
    expect(routes.to).toBe(to);
    expect(routes.walking.coords.length).toBe(3);
  });

  it('answers from the cache the second time for the same pair', async () => {
    const fetchMock = respondJson({ trip: trip(1, 1) });
    vi.stubGlobal('fetch', fetchMock);
    const from = pt();
    const to = pt();
    await fetchRoutes(from, to);
    await fetchRoutes(from, to);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back to a straight-line estimate when the router answers with an error', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson({}, false, 503));
    const from = pt();
    const to = pt();
    const routes = await fetchRoutes(from, to);
    expect(routes.walking.estimated).toBe(true);
    expect(routes.driving.estimated).toBe(true);
    expect(routes.walking.coords).toEqual([from, to]);
    expect(routes.driving.minutes).toBeGreaterThan(0);
    expect(routes.walking.minutes).toBeGreaterThan(routes.driving.minutes);
    expect(console.warn).toHaveBeenCalled();
  });

  it('estimates when the route has no geometry', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson({ trip: { summary: { length: 1, time: 60 }, legs: [{}] } }));
    const routes = await fetchRoutes(pt(), pt());
    expect(routes.driving.estimated).toBe(true);
  });

  it('estimates when the answer has no trip at all', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson(null));
    const routes = await fetchRoutes(pt(), pt());
    expect(routes.walking.estimated).toBe(true);
  });

  it('estimates when the trip has no legs list', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson({ trip: {} }));
    const routes = await fetchRoutes(pt(), pt());
    expect(routes.walking.estimated).toBe(true);
  });

  it('estimates when the summary of the leg is missing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson({ trip: { legs: [{ shape: GOOGLE_SHAPE }] } }));
    const routes = await fetchRoutes(pt(), pt());
    expect(routes.driving.estimated).toBe(true);
  });

  it('gives up on a router that does not answer within 12 seconds', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn((_url: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => {
      init.signal.addEventListener('abort', () => rej(new Error('aborted')));
    })));
    const pending = fetchRoutes(pt(), pt());
    await vi.advanceTimersByTimeAsync(12000);
    const routes = await pending;
    expect(routes.walking.estimated).toBe(true);
    vi.useRealTimers();
  });
});

describe('fetchItinerary', () => {
  const stops = () => [pt(), pt(), pt()] as [number, number][];

  it('uses the optimized order the router suggests', async () => {
    const pts = stops();
    const legs = [trip(1, 2), trip(3, 4)];
    const body = {
      trip: {
        legs: legs.map(l => l.legs[0]),
        locations: [{ original_index: 0 }, { original_index: 2 }, { original_index: 1 }],
      },
    };
    const fetchMock = respondJson(body);
    vi.stubGlobal('fetch', fetchMock);
    const roteiro = await fetchItinerary(pts, 'walking', true);
    expect(fetchMock.mock.calls[0][0]).toContain('optimized_route');
    expect(roteiro.order).toEqual([0, 2, 1]);
    expect(roteiro.points).toEqual([pts[0], pts[2], pts[1]]);
    expect(roteiro.km).toBeCloseTo(4);
    expect(roteiro.minutes).toBeCloseTo(6);
    expect(roteiro.estimated).toBe(false);
    expect(roteiro.mode).toBe('walking');
  });

  it('keeps the given order when the router returns none usable', async () => {
    const pts = stops();
    const body = {
      trip: {
        legs: [trip(1, 1).legs[0], trip(1, 1).legs[0]],
        locations: [{ original_index: 0 }, { original_index: 0 }, { original_index: 1 }],
      },
    };
    vi.stubGlobal('fetch', respondJson(body));
    const roteiro = await fetchItinerary(pts, 'driving', true);
    expect(roteiro.order).toEqual([0, 1, 2]);
  });

  it('asks the fixed route when the optimized one fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pts = stops();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true, status: 200,
        json: async () => ({ trip: { legs: [trip(1, 1).legs[0], trip(2, 2).legs[0]] } }),
      });
    vi.stubGlobal('fetch', fetchMock);
    const roteiro = await fetchItinerary(pts, 'driving', true);
    expect(fetchMock.mock.calls[1][0]).toContain('valhalla1.openstreetmap.de/route?');
    expect(roteiro.order).toEqual([0, 1, 2]);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('otimizar'), expect.anything());
  });

  it('keeps the stops\' order when the router reports a leg count that does not match', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pts = stops();
    vi.stubGlobal('fetch', respondJson({ trip: { legs: [trip(1, 1).legs[0]] } }));
    const roteiro = await fetchItinerary(pts, 'walking', false);
    expect(roteiro.estimated).toBe(true);
    expect(roteiro.legs).toHaveLength(2);
    expect(roteiro.legs.every(l => l.estimated)).toBe(true);
  });

  it('estimates each leg in a straight line when no route can be had', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson({}, false, 500));
    const pts = stops();
    const roteiro = await fetchItinerary(pts, 'walking', false);
    expect(roteiro.estimated).toBe(true);
    expect(roteiro.legs[0].coords).toEqual([pts[0], pts[1]]);
    expect(roteiro.order).toEqual([0, 1, 2]);
    expect(roteiro.km).toBeGreaterThan(0);
  });

  it('a leg without geometry makes the whole route an estimate', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson({
      trip: { legs: [trip(1, 1).legs[0], { summary: { length: 1, time: 1 } }] },
    }));
    const roteiro = await fetchItinerary(stops(), 'driving', false);
    expect(roteiro.estimated).toBe(true);
  });

  it('a leg with no summary is treated as missing geometry', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', respondJson({
      trip: { legs: [trip(1, 1).legs[0], { shape: GOOGLE_SHAPE }] },
    }));
    const roteiro = await fetchItinerary(stops(), 'driving', false);
    expect(roteiro.estimated).toBe(true);
  });

  it('answers from the cache for the same stops, mode and optimization', async () => {
    const pts = stops();
    const fetchMock = respondJson({ trip: { legs: [trip(1, 1).legs[0], trip(1, 1).legs[0]] } });
    vi.stubGlobal('fetch', fetchMock);
    const first = await fetchItinerary(pts, 'driving', false);
    const second = await fetchItinerary(pts, 'driving', false);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ignores a location list of the wrong length and keeps the order', async () => {
    const pts = stops();
    vi.stubGlobal('fetch', respondJson({
      trip: { legs: [trip(1, 1).legs[0], trip(1, 1).legs[0]], locations: [{}] },
    }));
    const roteiro = await fetchItinerary(pts, 'walking', true);
    expect(roteiro.order).toEqual([0, 1, 2]);
  });

  it('keeps the order when the location list is missing', async () => {
    const pts = stops();
    vi.stubGlobal('fetch', respondJson({
      trip: { legs: [trip(1, 1).legs[0], trip(1, 1).legs[0]] },
    }));
    const roteiro = await fetchItinerary(pts, 'walking', true);
    expect(roteiro.order).toEqual([0, 1, 2]);
  });

  it('reads a location with no original index as its own position', async () => {
    const pts = stops();
    vi.stubGlobal('fetch', respondJson({
      trip: {
        legs: [trip(1, 1).legs[0], trip(1, 1).legs[0]],
        locations: [null, { original_index: 1 }, { original_index: 2 }],
      },
    }));
    const roteiro = await fetchItinerary(pts, 'walking', true);
    expect(roteiro.order).toEqual([0, 1, 2]);
  });

  it('rejects an order with a non-integer or out-of-range index', async () => {
    const pts = stops();
    vi.stubGlobal('fetch', respondJson({
      trip: {
        legs: [trip(1, 1).legs[0], trip(1, 1).legs[0]],
        locations: [{ original_index: 0 }, { original_index: 1.5 }, { original_index: 2 }],
      },
    }));
    expect((await fetchItinerary(pts, 'walking', true)).order).toEqual([0, 1, 2]);

    const pts2 = stops();
    vi.stubGlobal('fetch', respondJson({
      trip: {
        legs: [trip(1, 1).legs[0], trip(1, 1).legs[0]],
        locations: [{ original_index: 0 }, { original_index: 5 }, { original_index: 2 }],
      },
    }));
    expect((await fetchItinerary(pts2, 'walking', true)).order).toEqual([0, 1, 2]);
  });

  it('exposes the stop limit used by the panel', () => {
    expect(MAX_PARADAS).toBe(10);
  });
});

describe('formatKm', () => {
  it('shows short distances in meters', () => {
    expect(formatKm(0.4)).toBe('400 m');
    expect(formatKm(0)).toBe('0 m');
  });

  it('shows longer distances in kilometers with a decimal comma', () => {
    expect(formatKm(1.25)).toBe('1,3 km');
    expect(formatKm(12)).toBe('12,0 km');
  });
});

describe('formatMinutes', () => {
  it('shows under an hour in minutes, never less than one', () => {
    expect(formatMinutes(0)).toBe('1 min');
    expect(formatMinutes(42.4)).toBe('42 min');
  });

  it('shows hours and the rest of the minutes', () => {
    expect(formatMinutes(75)).toBe('1 h 15 min');
    expect(formatMinutes(120)).toBe('2 h');
  });
});
