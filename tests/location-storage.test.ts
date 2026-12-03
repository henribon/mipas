import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLiveLocation } from '@/location';

// Some browsers block localStorage (private mode, storage disabled). The GPS
// toggle must still work, it just cannot remember the choice across visits.
describe('useLiveLocation when localStorage is blocked', () => {
  afterEach(() => {
    delete (navigator as any).geolocation;
  });

  it('turns on and off without remembering the choice', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    const watchPosition = vi.fn(() => 7);
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition, clearWatch },
    });

    const { result } = renderHook(() => useLiveLocation());
    expect(result.current.estado).toBe('off');

    act(() => result.current.ligar());
    expect(result.current.estado).toBe('pedindo');

    act(() => {
      watchPosition.mock.calls[0][0]({ coords: { latitude: -23.5, longitude: -46.6, accuracy: 12 } });
    });
    expect(result.current.estado).toBe('ligado');
    expect(result.current.pos).toEqual({ latitude: -23.5, longitude: -46.6, accuracy: 12 });

    act(() => result.current.desligar());
    expect(result.current.estado).toBe('off');
    expect(result.current.pos).toBeNull();
    expect(clearWatch).toHaveBeenCalledWith(7);
  });
});
