import { afterEach, describe, expect, it, vi } from 'vitest';
import { setMedia } from './setup';
import { debounce, geocodeAddress, haversineKm, shortAddress } from '@/geocoding';
import {
  SHARE_PARAM, appUrl, googleMapsDirectionsUrl, googleMapsEmbedUrl, googleMapsSearchUrl,
  instagramHandle, instagramUrl, isPlaceId, placeShareUrl, shareOrCopy, sharedPlaceIdFromUrl,
} from '@/share';
import { getTheme, initialTheme, listColors, setTheme } from '@/theme';
import { cn } from '@/lib/utils';

const UUID = '3f9c2a1e-7b4d-4e8a-9c0f-1a2b3c4d5e6f';

function setUrl(path: string) {
  window.history.replaceState({}, '', path);
}

describe('geocodeAddress', () => {
  it('asks Nominatim in pt-BR and maps each result to address and coordinates', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        { display_name: 'Rua Silva, 24, Pinheiros', lat: '-23.56', lon: '-46.68' },
        { display_name: 'Praça Silva', lat: '-23.5', lon: '-46.6' },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);

    const out = await geocodeAddress('Rua Silva 24');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('nominatim.openstreetmap.org/search');
    expect(url).toContain('q=Rua%20Silva%2024');
    expect(init.headers['Accept-Language']).toBe('pt-BR');
    expect(out).toEqual([
      { address: 'Rua Silva, 24, Pinheiros', lat: -23.56, lng: -46.68 },
      { address: 'Praça Silva', lat: -23.5, lng: -46.6 },
    ]);
    vi.unstubAllGlobals();
  });

  it('throws a readable error when the service answers with a failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    await expect(geocodeAddress('x')).rejects.toThrow('Falha ao buscar endereço');
    vi.unstubAllGlobals();
  });
});

describe('debounce', () => {
  it('runs the function once, after the last call, with the last arguments', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const later = debounce(fn, 600);
    later('a');
    vi.advanceTimersByTime(300);
    later('ab');
    vi.advanceTimersByTime(599);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('ab');
  });

  it('keeps the caller as this', () => {
    vi.useFakeTimers();
    const owner = { name: 'dono' };
    const seen: unknown[] = [];
    const later = debounce(function (this: unknown) { seen.push(this); }, 10);
    later.call(owner);
    vi.advanceTimersByTime(10);
    expect(seen).toEqual([owner]);
  });
});

describe('haversineKm', () => {
  it('is zero for the same point', () => {
    expect(haversineKm(-23.5, -46.6, -23.5, -46.6)).toBe(0);
  });

  it('measures about 1 km per 0.009 degrees of latitude', () => {
    const km = haversineKm(0, 0, 0.009, 0);
    expect(km).toBeGreaterThan(0.99);
    expect(km).toBeLessThan(1.01);
  });

  it('measures the distance between São Paulo and Rio as roughly 360 km', () => {
    const km = haversineKm(-23.5505, -46.6333, -22.9068, -43.1729);
    expect(km).toBeGreaterThan(340);
    expect(km).toBeLessThan(380);
  });
});

describe('shortAddress', () => {
  // Nominatim writes the house number first: "24, Rua Silva, Pinheiros, São Paulo, Brasil".
  it('reads the house number first and keeps the district after the street', () => {
    expect(shortAddress('24, Rua Silva, Pinheiros, São Paulo, Brasil')).toBe('Rua Silva, 24 – Pinheiros');
  });

  it('accepts a number with a letter suffix', () => {
    expect(shortAddress('24A, Rua Silva, Pinheiros, São Paulo')).toBe('Rua Silva, 24A – Pinheiros');
  });

  it('joins street and district with a dash when there is no house number', () => {
    expect(shortAddress('Avenida Paulista, Bela Vista, São Paulo')).toBe('Avenida Paulista – Bela Vista');
  });

  it('keeps a numbered address with no district as street and number', () => {
    expect(shortAddress('24, Rua Silva')).toBe('Rua Silva, 24');
    expect(shortAddress('Rua Silva, 24, ')).toBe('Rua Silva – 24');
  });

  it('returns a single-part address unchanged', () => {
    expect(shortAddress('Só um pedaço')).toBe('Só um pedaço');
    expect(shortAddress('')).toBe('');
  });
});

describe('share links', () => {
  it('reads the place id from the URL, trimmed', () => {
    setUrl(`/?${SHARE_PARAM}=%20${UUID}%20`);
    expect(sharedPlaceIdFromUrl()).toBe(UUID);
  });

  it('is null when the URL has no place or an empty one', () => {
    setUrl('/');
    expect(sharedPlaceIdFromUrl()).toBeNull();
    setUrl(`/?${SHARE_PARAM}=`);
    expect(sharedPlaceIdFromUrl()).toBeNull();
  });

  it('recognizes UUIDs only', () => {
    expect(isPlaceId(UUID)).toBe(true);
    expect(isPlaceId(UUID.toUpperCase())).toBe(true);
    expect(isPlaceId('not-a-uuid')).toBe(false);
    expect(isPlaceId(`${UUID}0`)).toBe(false);
  });

  it('builds the place card link on the current page', () => {
    setUrl('/mipas/');
    expect(placeShareUrl(UUID)).toBe(`${window.location.origin}/mipas/?place=${UUID}`);
  });

  it('builds app links with optional query parameters', () => {
    setUrl('/mipas/');
    expect(appUrl()).toBe(`${window.location.origin}/mipas/`);
    expect(appUrl('?list=abc')).toBe(`${window.location.origin}/mipas/?list=abc`);
  });

  it('points Google Maps search at the name and address together', () => {
    const url = googleMapsSearchUrl({ name: 'Bar do Zé', address: 'Rua Silva, 24' });
    expect(url).toBe('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Bar do Zé, Rua Silva, 24'));
  });

  it('routes to the coordinates rather than the name', () => {
    expect(googleMapsDirectionsUrl({ latitude: -23.5, longitude: -46.6 }))
      .toBe('https://www.google.com/maps/dir/?api=1&destination=-23.5,-46.6');
  });

  it('embeds the map at zoom 16 by default, in Portuguese', () => {
    const embed = googleMapsEmbedUrl({ latitude: -23.5, longitude: -46.6 });
    expect(embed).toBe('https://maps.google.com/maps?q=-23.5,-46.6&z=16&hl=pt-BR&output=embed');
    expect(googleMapsEmbedUrl({ latitude: 1, longitude: 2 }, 11)).toContain('&z=11&');
  });
});

describe('instagram helpers', () => {
  it('reads a handle from a bare name, an @ name, a profile link or a path', () => {
    expect(instagramHandle('bardoze')).toBe('bardoze');
    expect(instagramHandle('@bardoze')).toBe('bardoze');
    expect(instagramHandle('https://www.instagram.com/bardoze/?hl=pt')).toBe('bardoze');
    expect(instagramHandle('http://instagram.com/bardoze')).toBe('bardoze');
    expect(instagramHandle('bardoze/extra#x')).toBe('bardoze');
  });

  it('is empty for a missing value', () => {
    expect(instagramHandle(undefined as unknown as string)).toBe('');
    expect(instagramHandle('   ')).toBe('');
  });

  it('keeps a profile link as it is and turns a handle into one', () => {
    expect(instagramUrl('https://instagram.com/bardoze')).toBe('https://instagram.com/bardoze');
    expect(instagramUrl('@bardoze')).toBe('https://instagram.com/bardoze');
    expect(instagramUrl(undefined as unknown as string)).toBe('https://instagram.com/');
  });
});

describe('shareOrCopy', () => {
  const url = 'https://mipas.example/?place=1';
  let clipboard: { writeText: ReturnType<typeof vi.fn> };

  function setShare(impl: ((data: unknown) => Promise<void>) | undefined) {
    if (impl) Object.defineProperty(navigator, 'share', { value: vi.fn(impl), configurable: true, writable: true });
    else delete (navigator as any).share;
    return (navigator as any).share as ReturnType<typeof vi.fn> | undefined;
  }

  function setClipboard() {
    clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  }

  afterEach(() => {
    delete (navigator as any).share;
    delete (navigator as any).clipboard;
  });

  it('opens the system share sheet on a touch screen', async () => {
    setMedia('(pointer: coarse)', true);
    setClipboard();
    const share = setShare(async () => {})!;
    const outcome = await shareOrCopy({ title: 'Bar', text: 'Bar', url });
    expect(outcome).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'Bar', text: 'Bar', url });
    expect(clipboard.writeText).not.toHaveBeenCalled();
  });

  it('reports a cancelled share sheet without copying anything', async () => {
    setMedia('(pointer: coarse)', true);
    setClipboard();
    setShare(() => Promise.reject(Object.assign(new Error('cancel'), { name: 'AbortError' })));
    expect(await shareOrCopy({ title: 'Bar', url })).toBe('cancelled');
    expect(clipboard.writeText).not.toHaveBeenCalled();
  });

  it('copies the link when the share sheet fails for another reason', async () => {
    setMedia('(pointer: coarse)', true);
    setClipboard();
    setShare(() => Promise.reject(new Error('NotAllowedError')));
    expect(await shareOrCopy({ title: 'Bar', url })).toBe('copied');
    expect(clipboard.writeText).toHaveBeenCalledWith(url);
  });

  it('copies the link when the share sheet failed without a reason', async () => {
    setMedia('(pointer: coarse)', true);
    setClipboard();
    setShare(() => Promise.reject(undefined));
    expect(await shareOrCopy({ title: 'Bar', url })).toBe('copied');
  });

  it('copies the link on a touch screen without a share sheet', async () => {
    setMedia('(pointer: coarse)', true);
    setClipboard();
    setShare(undefined);
    expect(await shareOrCopy({ title: 'Bar', url })).toBe('copied');
  });

  it('copies the link on a computer, never opening the share sheet', async () => {
    setClipboard();
    const share = setShare(async () => {});
    expect(await shareOrCopy({ title: 'Bar', url })).toBe('copied');
    expect(share).not.toHaveBeenCalled();
    expect(clipboard.writeText).toHaveBeenCalledWith(url);
  });

  it('copies the link where matchMedia is missing', async () => {
    setClipboard();
    const real = window.matchMedia;
    (window as any).matchMedia = undefined;
    try {
      expect(await shareOrCopy({ title: 'Bar', url })).toBe('copied');
    } finally {
      window.matchMedia = real;
    }
  });
});

describe('theme', () => {
  it('starts with the fallback palette before any theme is set', () => {
    expect(getTheme().paper).toBe('#E9E4D8');
  });

  it('applies dark mode to the document and body and persists it', () => {
    setTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.body.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('mipas-tema')).toBe('dark');
  });

  it('switches back to light without persisting when asked not to', () => {
    setTheme('dark');
    setTheme('light', false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.body.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('mipas-tema')).toBe('dark');
  });

  it('reads the palette from CSS variables, falling back per variable', () => {
    document.body.style.setProperty('--paper', '#101010');
    setTheme('dark', false);
    expect(getTheme().paper).toBe('#101010');
    expect(getTheme().ink).toBe('#1E1E1E');
    document.body.style.removeProperty('--paper');
  });

  it('tolerates storage that refuses writes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => setTheme('light')).not.toThrow();
  });

  it('starts dark unless the visitor chose light', () => {
    expect(initialTheme()).toBe('dark');
    localStorage.setItem('mipas-tema', 'light');
    expect(initialTheme()).toBe('light');
  });

  it('drops the old theme key on the way in', () => {
    localStorage.setItem('mipas-theme', 'light');
    initialTheme();
    expect(localStorage.getItem('mipas-theme')).toBeNull();
  });

  it('starts dark when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(initialTheme()).toBe('dark');
  });

  it('offers seven list colors', () => {
    expect(listColors).toHaveLength(7);
    expect(listColors[0]).toBe('#036D9A');
  });
});

describe('cn', () => {
  it('joins class names and lets the later Tailwind utility win', () => {
    expect(cn('p-2', false, undefined, 'text-sm', 'p-4')).toBe('text-sm p-4');
  });
});
