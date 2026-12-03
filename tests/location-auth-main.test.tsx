import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { db, emitAuthChange } from './fakes/supabase';
import { AUTH_STORAGE_KEY } from '@/data';
import { auth, LoginForm } from '@/auth';
import { useLiveLocation } from '@/location';

type Watcher = { ok: (p: any) => void; fail: (e: any) => void };

function stubGeolocation() {
  const watchers: Watcher[] = [];
  const geo = {
    watchPosition: vi.fn((ok: any, fail: any) => {
      watchers.push({ ok, fail });
      return watchers.length;
    }),
    clearWatch: vi.fn(),
  };
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  return { geo, watchers };
}

function stubPermissions(state: 'granted' | 'prompt' | 'reject' | null) {
  if (state === null) {
    delete (navigator as any).permissions;
    return null;
  }
  const query = state === 'reject'
    ? vi.fn().mockRejectedValue(new Error('no'))
    : vi.fn().mockResolvedValue({ state });
  Object.defineProperty(navigator, 'permissions', { value: { query }, configurable: true });
  return query;
}

const removeGeo = () => {
  delete (navigator as any).geolocation;
  delete (navigator as any).permissions;
};

describe('useLiveLocation', () => {
  beforeEach(() => {
    removeGeo();
  });

  afterEach(() => {
    // Unmount first: the hook's cleanup still calls navigator.geolocation.clearWatch.
    cleanup();
    removeGeo();
  });

  it('starts off and asks for nothing', () => {
    const { result } = renderHook(() => useLiveLocation());
    expect(result.current.estado).toBe('off');
    expect(result.current.pos).toBeNull();
  });

  it('reports that the browser has no geolocation', () => {
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    expect(result.current.estado).toBe('indisponivel');
  });

  it('turns on, keeps the fix and remembers the choice', () => {
    const { watchers } = stubGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    expect(result.current.estado).toBe('pedindo');
    act(() => watchers[0].ok({ coords: { latitude: -23.5, longitude: -46.6, accuracy: 12 } }));
    expect(result.current.estado).toBe('ligado');
    expect(result.current.pos).toEqual({ latitude: -23.5, longitude: -46.6, accuracy: 12 });
    expect(localStorage.getItem('mipas-gps')).toBe('1');
  });

  it('does not start a second watch while one is running', () => {
    const { geo, watchers } = stubGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    act(() => result.current.ligar());
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
    expect(watchers).toHaveLength(1);
  });

  it('marks the permission as denied, forgets the fix and the choice', () => {
    const { geo, watchers } = stubGeolocation();
    localStorage.setItem('mipas-gps', '1');
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    act(() => watchers[0].ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 } }));
    act(() => watchers[0].fail({ code: 1, PERMISSION_DENIED: 1 }));
    expect(result.current.estado).toBe('negado');
    expect(result.current.pos).toBeNull();
    expect(localStorage.getItem('mipas-gps')).toBeNull();
    expect(geo.clearWatch).toHaveBeenCalledWith(1);
  });

  it('reports an error only while no position has come yet', () => {
    const { watchers } = stubGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    act(() => watchers[0].fail({ code: 2, PERMISSION_DENIED: 1 }));
    expect(result.current.estado).toBe('erro');
  });

  it('keeps the fix when a later reading fails', () => {
    const { watchers } = stubGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    act(() => watchers[0].ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 } }));
    act(() => watchers[0].fail({ code: 3, PERMISSION_DENIED: 1 }));
    expect(result.current.estado).toBe('ligado');
  });

  it('desligar stops the watch, clears the fix and forgets the choice', () => {
    const { geo, watchers } = stubGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    act(() => watchers[0].ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 } }));
    act(() => result.current.desligar());
    expect(geo.clearWatch).toHaveBeenCalledWith(1);
    expect(result.current.estado).toBe('off');
    expect(result.current.pos).toBeNull();
    expect(localStorage.getItem('mipas-gps')).toBeNull();
  });

  it('turns itself back on at load when it was on and the permission is granted', async () => {
    const { geo } = stubGeolocation();
    localStorage.setItem('mipas-gps', '1');
    const query = stubPermissions('granted');
    const { result } = renderHook(() => useLiveLocation());
    await waitFor(() => expect(result.current.estado).toBe('pedindo'));
    expect(query).toHaveBeenCalledWith({ name: 'geolocation' });
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
  });

  it('stays off at load when the permission was not granted', async () => {
    const { geo } = stubGeolocation();
    localStorage.setItem('mipas-gps', '1');
    stubPermissions('prompt');
    const { result } = renderHook(() => useLiveLocation());
    await act(async () => {});
    expect(result.current.estado).toBe('off');
    expect(geo.watchPosition).not.toHaveBeenCalled();
  });

  it('stays off at load when the permission check fails', async () => {
    stubGeolocation();
    localStorage.setItem('mipas-gps', '1');
    stubPermissions('reject');
    const { result } = renderHook(() => useLiveLocation());
    await act(async () => {});
    expect(result.current.estado).toBe('off');
  });

  it('does nothing at load when the browser cannot ask about permissions', async () => {
    const { geo } = stubGeolocation();
    localStorage.setItem('mipas-gps', '1');
    stubPermissions(null);
    renderHook(() => useLiveLocation());
    await act(async () => {});
    expect(geo.watchPosition).not.toHaveBeenCalled();
  });

  it('does nothing at load when the permission query is not available', async () => {
    const { geo } = stubGeolocation();
    localStorage.setItem('mipas-gps', '1');
    Object.defineProperty(navigator, 'permissions', { value: {}, configurable: true });
    renderHook(() => useLiveLocation());
    await act(async () => {});
    expect(geo.watchPosition).not.toHaveBeenCalled();
  });

  it('does not turn on when it was not remembered', async () => {
    const { geo } = stubGeolocation();
    const query = stubPermissions('granted');
    renderHook(() => useLiveLocation());
    await act(async () => {});
    expect(query).not.toHaveBeenCalled();
    expect(geo.watchPosition).not.toHaveBeenCalled();
  });

  it('does not check permission without a geolocation API', async () => {
    localStorage.setItem('mipas-gps', '1');
    const query = stubPermissions('granted');
    renderHook(() => useLiveLocation());
    await act(async () => {});
    expect(query).not.toHaveBeenCalled();
  });

  it('does not turn on if the permission answer comes after unmount', async () => {
    const { geo } = stubGeolocation();
    localStorage.setItem('mipas-gps', '1');
    let answer: (v: any) => void = () => {};
    Object.defineProperty(navigator, 'permissions', {
      value: { query: () => new Promise(res => { answer = res; }) },
      configurable: true,
    });
    const { unmount } = renderHook(() => useLiveLocation());
    unmount();
    await act(async () => { answer({ state: 'granted' }); });
    expect(geo.watchPosition).not.toHaveBeenCalled();
  });

  it('tolerates storage that cannot be read or written', async () => {
    const { geo } = stubGeolocation();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    const { result, unmount } = renderHook(() => useLiveLocation());
    expect(() => unmount()).not.toThrow();
    expect(geo.watchPosition).not.toHaveBeenCalled();
    expect(result.current.estado).toBe('off');
  });

  it('stops the watch when the component goes away', () => {
    const { geo, watchers } = stubGeolocation();
    const { result, unmount } = renderHook(() => useLiveLocation());
    act(() => result.current.ligar());
    expect(watchers).toHaveLength(1);
    unmount();
    expect(geo.clearWatch).toHaveBeenCalledWith(1);
  });
});

describe('auth', () => {
  it('signs in with email and password and returns the session', async () => {
    const session = await auth.signIn('a@b.com', 'segredo');
    expect(session).toEqual({ user: { id: 'u1' } });
  });

  it('lets a failed sign-in reach the caller', async () => {
    db.auth.signInResult = () => ({ data: null, error: new Error('Invalid login') });
    await expect(auth.signIn('a@b.com', 'x')).rejects.toThrow('Invalid login');
  });

  it('signs out through the client', async () => {
    await auth.signOut();
    expect(db.auth.signOutCalls).toBe(1);
  });

  it('reads the current session from the client', async () => {
    db.auth.session = { user: { id: 'u9' } };
    expect(await auth.getSession()).toEqual({ user: { id: 'u9' } });
    db.auth.session = null;
    expect(await auth.getSession()).toBeNull();
  });

  it('reads the stored session only when it has a user id', () => {
    expect(auth.storedSession()).toBeNull();
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user: { id: 'u1' } }));
    expect(auth.storedSession()).toEqual({ user: { id: 'u1' } });
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user: {} }));
    expect(auth.storedSession()).toBeNull();
    localStorage.setItem(AUTH_STORAGE_KEY, '{broken');
    expect(auth.storedSession()).toBeNull();
  });

  it('a storage that refuses reads gives no stored session', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(auth.storedSession()).toBeNull();
  });

  it('forwards auth state changes to the callback, and can unsubscribe', () => {
    const cb = vi.fn();
    const sub = auth.onChange(cb);
    emitAuthChange('SIGNED_IN', { user: { id: 'u1' } });
    expect(cb).toHaveBeenCalledWith('SIGNED_IN', { user: { id: 'u1' } });
    sub.unsubscribe();
    expect(db.auth.unsubscribed).toBe(1);
  });
});

describe('LoginForm', () => {
  it('signs in with what was typed and closes on success', async () => {
    const onCancel = vi.fn();
    const signIn = vi.spyOn(auth, 'signIn').mockResolvedValue({ user: { id: 'u1' } } as any);
    render(<LoginForm onCancel={onCancel} />);
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'eu@x.com' } });
    fireEvent.change(screen.getByPlaceholderText('Senha'), { target: { value: 'pw' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form')!);
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(signIn).toHaveBeenCalledWith('eu@x.com', 'pw');
  });

  it('shows a generic message and stays open when the password is wrong', async () => {
    const onCancel = vi.fn();
    vi.spyOn(auth, 'signIn').mockRejectedValue(new Error('nope'));
    render(<LoginForm onCancel={onCancel} />);
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form')!);
    expect(await screen.findByText('Email ou senha incorretos.')).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('shows a busy state while signing in', async () => {
    let finish: (v: unknown) => void = () => {};
    vi.spyOn(auth, 'signIn').mockImplementation(() => new Promise(res => { finish = res; }));
    render(<LoginForm onCancel={() => {}} />);
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form')!);
    const busy = await screen.findByRole('button', { name: '...' });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { finish({}); });
  });

  it('closes from the cancel button and from the dimmed background', () => {
    const onCancel = vi.fn();
    const { container } = render(<LoginForm onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    const overlay = container.firstElementChild!.firstElementChild as HTMLElement;
    fireEvent.click(overlay);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

describe('main entry point', () => {
  const App = () => null;
  const PlaceSharePage = () => null;

  async function boot(url: string) {
    window.history.replaceState({}, '', url);
    document.body.innerHTML = '<div id="root"></div>';
    vi.resetModules();
    const render = vi.fn();
    const createRoot = vi.fn(() => ({ render }));
    vi.doMock('react-dom/client', () => ({ default: { createRoot }, createRoot }));
    vi.doMock('@/App', () => ({ default: App }));
    vi.doMock('@/components/place-share', () => ({ PlaceSharePage }));
    await import('@/main');
    return { createRoot, render };
  }

  afterEach(() => {
    vi.doUnmock('react-dom/client');
    vi.doUnmock('@/App');
    vi.doUnmock('@/components/place-share');
    window.history.replaceState({}, '', '/');
  });

  it('mounts the app in the root element and applies the saved theme on the way in', async () => {
    localStorage.setItem('mipas-tema', 'light');
    const { createRoot, render } = await boot('/');
    expect(createRoot).toHaveBeenCalledWith(document.getElementById('root'));
    const inner = render.mock.calls[0][0].props.children;
    expect(inner.type).toBe(App);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('mounts the shared place page when a place link is opened', async () => {
    const { render } = await boot('/?place=3f9c2a1e-7b4d-4e8a-9c0f-1a2b3c4d5e6f');
    const inner = render.mock.calls[0][0].props.children;
    expect(inner.type).toBe(PlaceSharePage);
    expect(inner.props.placeId).toBe('3f9c2a1e-7b4d-4e8a-9c0f-1a2b3c4d5e6f');
  });
});
