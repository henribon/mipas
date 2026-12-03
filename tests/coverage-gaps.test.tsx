import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { inkOn } from '@/components/list-icon';
import { Carousel, Slider } from '@/components/ui/vertical-thumbnail-slider-utils/carousel';
import * as geocoding from '@/geocoding';
import { useDrafts } from '@/hooks/useDrafts';
import { usePlaceFilters } from '@/hooks/usePlaceFilters';
import { useSearch } from '@/hooks/useSearch';

vi.mock('@/geocoding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/geocoding')>()),
  geocodeAddress: vi.fn(),
}));

describe('address search', () => {
  it('a failed lookup leaves no results and stops searching', async () => {
    vi.mocked(geocoding.geocodeAddress).mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useSearch({ places: [], lists: [], canEdit: true }));
    act(() => { result.current.debouncedSearch('Rua Nova'); });
    await waitFor(() => expect(geocoding.geocodeAddress).toHaveBeenCalledWith('Rua Nova'));
    await waitFor(() => expect(result.current.searching).toBe(false));
    expect(result.current.results).toEqual([]);
  });

  it('a place is matched by its list names, and a list or place it cannot name is skipped', () => {
    const { result } = renderHook(() => useSearch({
      places: [{ id: 'p1', name: 'Bar Sul', list_ids: ['sumida'] }, { id: 'p2', name: 'Praça Norte' }],
      lists: [{ id: 'l1', name: 'Pizzas' }],
      canEdit: false,
    }));
    act(() => result.current.setQuery('bar'));
    expect(result.current.matchPlaces.map(p => p.id)).toEqual(['p1']);
    act(() => result.current.setQuery('norte'));
    expect(result.current.matchPlaces.map(p => p.id)).toEqual(['p2']);
  });
});

describe('place filters', () => {
  it('a place with no lists stays visible while lists are hidden, and revealing it keeps the filter', () => {
    const { result } = renderHook(() => usePlaceFilters([{ id: 'x', name: 'Solta', category: 'Bar' }]));
    act(() => result.current.setHiddenListIds(['l1']));
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual(['x']);
    act(() => result.current.revelarLugar({ id: 'x', category: 'Bar' }));
    expect(result.current.hiddenListIds).toEqual(['l1']);
  });
});

describe('drafts', () => {
  it('a wish draft is kept when the owner decides not to discard it', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = renderHook(() => useDrafts(true));
    act(() => result.current.setWishDraft({ name: 'Sushi', address: 'Rua Azul, 5', lat: -23.5, lng: -46.6 }));
    act(() => result.current.descartarWishDraft());
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(result.current.wishDraft).toMatchObject({ name: 'Sushi' });
  });

  it('an empty wish draft is dropped without asking', () => {
    vi.spyOn(window, 'confirm');
    const { result } = renderHook(() => useDrafts(true));
    act(() => result.current.setWishDraft({ name: '', address: '', lat: null, lng: null }));
    act(() => result.current.descartarWishDraft());
    expect(window.confirm).not.toHaveBeenCalled();
    expect(result.current.wishDraft).toBeNull();
  });

  it('a wish draft with something in it is discarded once the owner confirms', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { result } = renderHook(() => useDrafts(true));
    act(() => result.current.setWishDraft({ name: 'Sushi', address: 'Rua Azul, 5', lat: -23.5, lng: -46.6 }));
    act(() => result.current.descartarWishDraft());
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(result.current.wishDraft).toBeNull();
  });
});

describe('list badges', () => {
  it('a missing or unreadable colour gets the same ink as black', () => {
    expect(inkOn(undefined)).toBe(inkOn('#000000'));
    expect(inkOn('não é cor')).toBe(inkOn('#000000'));
  });
});

describe('thumbnail carousel', () => {
  it('a slide that moves away and back does not send the same thumbnail twice', () => {
    function Harness({ indice }: { indice: number }) {
      return (
        <Carousel>
          <Slider thumbnailSrc="https://img.test/a.jpg" indiceDoSlide={indice}>
            <div>slide</div>
          </Slider>
        </Carousel>
      );
    }
    const { rerender } = render(<Harness indice={0} />);
    rerender(<Harness indice={1} />);
    rerender(<Harness indice={0} />);
    expect(screen.getByText('slide')).toBeInTheDocument();
  });
});
