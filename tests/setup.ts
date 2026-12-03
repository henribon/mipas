import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { resetFakeSupabase } from './fakes/supabase';

// Every test talks to the fake Supabase client, never to the network.
vi.mock('@supabase/supabase-js', async () => await import('./fakes/supabase'));

// matchMedia is not in jsdom. Each test sets the answer it needs through `setMedia`.
const mediaAnswers = new Map<string, boolean>();
export function setMedia(query: string, matches: boolean) {
  mediaAnswers.set(query, matches);
}

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  writable: true,
  value: (query: string) => {
    const listeners = new Set<(e: { matches: boolean }) => void>();
    return {
      get matches() { return mediaAnswers.get(query) ?? false; },
      media: query,
      onchange: null,
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.delete(fn),
      addListener: (fn: (e: { matches: boolean }) => void) => listeners.add(fn),
      removeListener: (fn: (e: { matches: boolean }) => void) => listeners.delete(fn),
      dispatchEvent: () => false,
    };
  },
});

afterEach(() => {
  cleanup();
  resetFakeSupabase();
  mediaAnswers.clear();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.className = '';
  document.documentElement.className = '';
});
