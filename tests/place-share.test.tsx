import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as data from '@/data';
import { shareOrCopy } from '@/share';
import { PlaceSharePage } from '@/components/place-share';

// The header button and the description renderer live in mipas.tsx, which has its own tests.
vi.mock('@/components/mipas', () => ({
  HomeButton: () => null,
  RichText: () => null,
}));

vi.mock('@/data', () => ({
  fetchSharedPlace: vi.fn(),
  signMissingPhotoUrls: vi.fn(),
  applyPhotoUrls: vi.fn(),
}));

vi.mock('@/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/share')>()),
  shareOrCopy: vi.fn(),
}));

const ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

const lugar = (over: Record<string, any> = {}) => ({
  id: ID,
  name: 'BAR DO ZÉ',
  address: 'Rua Silva, 24, Pinheiros, São Paulo, Brasil',
  latitude: -23.5629,
  longitude: -46.6926,
  category: 'Boteco',
  rating: 8,
  avg_price: 45.5,
  instagram: '@bardoze',
  description: 'Chopp gelado',
  cover_photo_id: 'f2',
  photos: [
    { id: 'f1', url: 'https://img.test/1.jpg', title: 'Fachada' },
    { id: 'f2', url: 'https://img.test/2.jpg', title: null },
  ],
  lists: [
    { id: 'l1', name: 'Bares', color: '#112233', is_public: true },
    { id: 'l2', name: 'Privada', color: '#445566', is_public: false },
  ],
  ...over,
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar() as any);
  vi.mocked(data.signMissingPhotoUrls).mockResolvedValue(null as any);
  vi.mocked(data.applyPhotoUrls).mockImplementation((cur: any) => cur);
  // jsdom has no element scrolling; the carousel calls it.
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 300 });
});

afterEach(() => {
  vi.useRealTimers();
  delete (HTMLElement.prototype as any).scrollTo;
  delete (HTMLElement.prototype as any).clientWidth;
  document.title = '';
});

describe('opening a shared place', () => {
  it('shows a placeholder while the place loads', () => {
    vi.mocked(data.fetchSharedPlace).mockReturnValue(new Promise(() => {}) as any);
    render(<PlaceSharePage placeId={ID} />);
    expect(screen.getByLabelText('Carregando o lugar')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('link', { name: /Ver o mapa do Mipas/ })).toBeNull();
  });

  it('shows the place card and sets the tab title', async () => {
    render(<PlaceSharePage placeId={ID} />);
    expect(await screen.findByRole('heading', { name: 'BAR DO ZÉ' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('BAR DO ZÉ · Mipas'));
    expect(screen.getByRole('link', { name: /Ver o mapa do Mipas/ })).toBeInTheDocument();
    expect(data.fetchSharedPlace).toHaveBeenCalledWith(ID);
  });

  it('a link that is not a place id says the place is not available, without asking the server', () => {
    render(<PlaceSharePage placeId="nao-e-um-uuid" />);
    expect(screen.getByText('Esse lugar não está disponível')).toBeInTheDocument();
    expect(data.fetchSharedPlace).not.toHaveBeenCalled();
    expect(document.title).toBe('Mipas');
  });

  it('a place that is no longer shared says so', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(null as any);
    render(<PlaceSharePage placeId={ID} />);
    expect(await screen.findByText('Esse lugar não está disponível')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver o mapa do Mipas/ })).toBeInTheDocument();
  });

  it('a failed load shows the reason and can be tried again', async () => {
    vi.mocked(data.fetchSharedPlace)
      .mockRejectedValueOnce(new Error('sem rede'))
      .mockResolvedValueOnce(lugar() as any);
    render(<PlaceSharePage placeId={ID} />);
    expect(await screen.findByText('Não deu pra abrir esse lugar')).toBeInTheDocument();
    expect(screen.getByText('sem rede')).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith('[Mipas] não deu pra carregar o lugar compartilhado:', expect.any(Error));
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: 'BAR DO ZÉ' })).toBeInTheDocument();
    expect(data.fetchSharedPlace).toHaveBeenCalledTimes(2);
  });

  it('a load that finishes after leaving the page is ignored', async () => {
    let entregar: (v: any) => void = () => {};
    vi.mocked(data.fetchSharedPlace).mockImplementation(() => new Promise(res => { entregar = res; }) as any);
    const { unmount } = render(<PlaceSharePage placeId={ID} />);
    unmount();
    await act(async () => { entregar(lugar()); });
    expect(document.title).not.toContain('BAR DO ZÉ');
  });

  it('a failure that arrives after leaving the page is ignored', async () => {
    let recusar: (e: any) => void = () => {};
    vi.mocked(data.fetchSharedPlace).mockImplementation(() => new Promise((_, rej) => { recusar = rej; }) as any);
    const { unmount } = render(<PlaceSharePage placeId={ID} />);
    unmount();
    await act(async () => { recusar(new Error('tarde')); });
    expect(console.error).not.toHaveBeenCalledWith('[Mipas] não deu pra carregar o lugar compartilhado:', expect.any(Error));
  });
});

describe('photos arriving after the card', () => {
  it('signs the photo links that are missing and shows them', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({ photos: [{ id: 'f1', storage_path: 'o/1.jpg' }], cover_photo_id: null }) as any);
    vi.mocked(data.signMissingPhotoUrls).mockResolvedValue({ 'o/1.jpg': 'https://img.test/assinada.jpg' } as any);
    vi.mocked(data.applyPhotoUrls).mockImplementation((cur: any, urls: any) => cur.map((p: any) => ({
      ...p, photos: p.photos.map((ph: any) => ({ ...ph, url: urls[ph.storage_path] })),
    })));
    render(<PlaceSharePage placeId={ID} />);
    await waitFor(() => expect(data.applyPhotoUrls).toHaveBeenCalled());
    expect(await screen.findByAltText('BAR DO ZÉ')).toHaveAttribute('src', 'https://img.test/assinada.jpg');
  });

  it('a failed photo signing is logged and the card stays', async () => {
    vi.mocked(data.signMissingPhotoUrls).mockRejectedValue(new Error('storage'));
    render(<PlaceSharePage placeId={ID} />);
    expect(await screen.findByRole('heading', { name: 'BAR DO ZÉ' })).toBeInTheDocument();
    await waitFor(() => expect(console.error).toHaveBeenCalledWith('[Mipas] não deu pra assinar URLs de foto:', expect.any(Error)));
  });

  it('no signing is applied when every link is already there', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(data.applyPhotoUrls).not.toHaveBeenCalled();
  });
});

describe('the card', () => {
  it('leads with the cover photo, then the rest in the owner\'s order', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    const imagens = screen.getAllByRole('img');
    expect(imagens[0]).toHaveAttribute('src', 'https://img.test/2.jpg');
    expect(imagens[1]).toHaveAttribute('src', 'https://img.test/1.jpg');
  });

  it('shows only the public lists, each linking to the list', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    const link = screen.getByRole('link', { name: 'Bares' });
    expect(link).toHaveAttribute('href', expect.stringContaining('?list=l1'));
    expect(screen.queryByText('Privada')).toBeNull();
  });

  it('shows the rating, category and average price', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.getByTitle('Nota de quem guardou')).toHaveTextContent('8');
    expect(screen.getByText('Boteco')).toBeInTheDocument();
    expect(screen.getByTitle('Valor médio por pessoa')).toHaveTextContent('~ R$ 45,50');
  });

  it('a place with no rating, category or price shows none of them', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({ rating: null, category: '', avg_price: null }) as any);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.queryByTitle('Nota de quem guardou')).toBeNull();
    expect(screen.queryByTitle('Valor médio por pessoa')).toBeNull();
  });

  it('links the address to Google Maps and the handle to Instagram', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.getByTitle('Abrir no Google Maps')).toHaveAttribute('href', expect.stringContaining('google.com'));
    expect(screen.getByTitle('Abrir no Instagram')).toHaveAttribute('href', expect.stringContaining('instagram.com'));
    expect(screen.getByText('@bardoze')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Como chegar/ })).toHaveAttribute('href', expect.stringContaining('google.com'));
  });

  it('without an instagram handle, no Instagram button', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({ instagram: null }) as any);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.queryByTitle('Abrir no Instagram')).toBeNull();
  });

  it('a place with three or more photos loads the later ones lazily', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({
      photos: [
        { id: 'f1', url: 'https://img.test/1.jpg', title: 'A' },
        { id: 'f2', url: 'https://img.test/2.jpg', title: 'B' },
        { id: 'f3', url: 'https://img.test/3.jpg', title: 'C' },
      ],
    }) as any);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.getByAltText('A')).toHaveAttribute('loading', 'eager');
    expect(screen.getByAltText('C')).toHaveAttribute('loading', 'lazy');
  });

  it('a place with no photo or list fields still renders', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({ photos: undefined, lists: undefined }) as any);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('a place with no photos shows its map at the top instead', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({ photos: [], cover_photo_id: null }) as any);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    const mapas = screen.getAllByTitle('Mapa: BAR DO ZÉ');
    expect(mapas).toHaveLength(1);
    expect(screen.queryByText('No mapa')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('a place with photos shows its map below them, with a link to Google Maps', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.getByText('No mapa')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Abrir no Google Maps ↗/ })).toBeInTheDocument();
    expect(screen.getAllByTitle('Mapa: BAR DO ZÉ')).toHaveLength(1);
  });
});

describe('the photo carousel', () => {
  it('counts the photos and moves with the arrows', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Foto anterior' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima foto' }));
    expect(HTMLElement.prototype.scrollTo).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' });
  });

  it('the previous arrow appears once a later photo is showing', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    const track = screen.getByRole('img', { name: 'Fachada' }).closest('.overflow-x-auto') as HTMLElement;
    Object.defineProperty(track, 'scrollLeft', { configurable: true, value: 300 });
    fireEvent.scroll(track);
    expect(screen.getByText('2/2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Foto anterior' }));
    expect(HTMLElement.prototype.scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
  });

  it('a swipe updates the counter and the photo title, clamped to the photos', async () => {
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    const track = screen.getByRole('img', { name: 'BAR DO ZÉ' }).closest('.overflow-x-auto') as HTMLElement;
    Object.defineProperty(track, 'scrollLeft', { configurable: true, value: 9999 });
    fireEvent.scroll(track);
    expect(screen.getByText('2/2')).toBeInTheDocument();
    // The cover leads, so the captioned photo is the second one.
    expect(screen.getByText('Fachada')).toBeInTheDocument();
    Object.defineProperty(track, 'scrollLeft', { configurable: true, value: -500 });
    fireEvent.scroll(track);
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.queryByText('Fachada')).toBeNull();
  });

  it('a scroll with nothing to measure does not change the photo', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 0 });
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    const track = screen.getByRole('img', { name: 'Fachada' }).closest('.overflow-x-auto') as HTMLElement;
    Object.defineProperty(track, 'scrollLeft', { configurable: true, value: 300 });
    fireEvent.scroll(track);
    expect(screen.getByText('1/2')).toBeInTheDocument();
  });

  it('a photo still loading shows a placeholder', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({
      photos: [{ id: 'f1', storage_path: 'o/1.jpg' }, { id: 'f2', url: 'https://img.test/2.jpg', title: 'x' }],
      cover_photo_id: 'f2',
    }) as any);
    const { container } = render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });

  it('the single-photo card has no counter or arrows', async () => {
    vi.mocked(data.fetchSharedPlace).mockResolvedValue(lugar({ photos: [{ id: 'f1', url: 'https://img.test/1.jpg', title: null }], cover_photo_id: null }) as any);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    expect(screen.queryByText('1/1')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Próxima foto' })).toBeNull();
  });
});

describe('sending the place on', () => {
  it('shares the place and confirms with "Link copiado" for a while', async () => {
    vi.useFakeTimers();
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    render(<PlaceSharePage placeId={ID} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await act(async () => {});
    expect(shareOrCopy).toHaveBeenCalledWith(expect.objectContaining({ title: 'BAR DO ZÉ', url: expect.stringContaining(ID) }));
    expect(screen.getByRole('button', { name: 'Link copiado' })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2200); });
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeInTheDocument();
  });

  it('a share that is not a copy leaves the button as it is', async () => {
    vi.mocked(shareOrCopy).mockResolvedValue('shared' as any);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(shareOrCopy).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeInTheDocument();
  });

  it('a share that fails falls back to the prompt with the link', async () => {
    vi.mocked(shareOrCopy).mockRejectedValue(new Error('negado'));
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(prompt).toHaveBeenCalledWith('Copie o link:', expect.stringContaining(ID)));
  });

  it('a share that completes after leaving the page does not touch the screen', async () => {
    let concluir: (v: any) => void = () => {};
    vi.mocked(shareOrCopy).mockImplementation(() => new Promise(res => { concluir = res; }) as any);
    const { unmount } = render(<PlaceSharePage placeId={ID} />);
    await screen.findByRole('heading', { name: 'BAR DO ZÉ' });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    unmount();
    await act(async () => { concluir('copied'); });
    expect(shareOrCopy).toHaveBeenCalledTimes(1);
  });

  it('a second copy restarts the confirmation time', async () => {
    vi.useFakeTimers();
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    render(<PlaceSharePage placeId={ID} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await act(async () => {});
    act(() => { vi.advanceTimersByTime(1500); });
    fireEvent.click(screen.getByRole('button', { name: 'Link copiado' }));
    await act(async () => {});
    act(() => { vi.advanceTimersByTime(1500); });
    expect(screen.getByRole('button', { name: 'Link copiado' })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(800); });
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeInTheDocument();
  });

  it('unmounting with a confirmation pending clears its timer', async () => {
    vi.useFakeTimers();
    vi.mocked(shareOrCopy).mockResolvedValue('copied' as any);
    const { unmount } = render(<PlaceSharePage placeId={ID} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await act(async () => {});
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
