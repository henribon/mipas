import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as geocoding from '@/geocoding';
import {
  HomeButton, HomeSheet, PlaceCard, WishPanel, WishSheet,
} from '@/components/mipas';

vi.mock('@/geocoding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/geocoding')>()),
  geocodeAddress: vi.fn(),
}));

// The photo slider is a lazy chunk; the lightbox tests only need to know it was asked for.
vi.mock('@/components/ui/vertical-thumbnail-slider', () => ({
  default: ({ fotos, startIndex }: any) => <div data-testid="slider">{`${fotos.length} fotos a partir da ${startIndex}`}</div>,
}));

const lugar = {
  id: 'p1',
  name: 'Bar do Zé',
  address: 'Rua Silva, 24, Centro',
  latitude: -23.5,
  longitude: -46.6,
  category: 'Bar',
  rating: 8,
  avg_price: 30,
  instagram: '@dolugar',
  description: '<b>Bom</b> demais',
  photos: [
    { id: 'f1', url: 'https://img/1.jpg', title: 'Fachada' },
    { id: 'f2', url: 'https://img/2.jpg', title: '' },
  ],
  cover_photo_id: null,
  list_ids: ['l1'],
};
const lista = { id: 'l1', name: 'Bares', color: '#112233', icon: 'beer' };

const rota = {
  walking: { minutes: 12, km: 0.9, estimated: false },
  driving: { minutes: 5, km: 2.1, estimated: false },
};

// Every test sets up the geolocation it needs; afterEach removes it again.
const setGeolocation = (valor: any) => {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: valor });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(geocoding.geocodeAddress).mockResolvedValue([]);
});

afterEach(() => {
  delete (navigator as any).geolocation;
});

describe('HomeSheet (the home point)', () => {
  const noop = () => {};

  it('shows the saved home with its coordinates, and removing it calls onClear', () => {
    const onClear = vi.fn();
    render(<HomeSheet home={{ latitude: -23.55051, longitude: -46.63331 }} onCancel={noop} onSave={noop} onClear={onClear} />);
    expect(screen.getByText('Casa definida (-23.5505, -46.6333)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('with no home yet, shows no saved home line', () => {
    render(<HomeSheet home={null} onCancel={noop} onSave={noop} onClear={noop} />);
    expect(screen.queryByText(/Casa definida/)).not.toBeInTheDocument();
  });

  it('uses the current position when the browser gives one', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    setGeolocation({
      getCurrentPosition: (ok: any) => ok({ coords: { latitude: -23.1, longitude: -46.2 } }),
    });
    render(<HomeSheet home={null} onCancel={noop} onSave={onSave} onClear={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha localização atual' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ lat: -23.1, lng: -46.2 }));
  });

  it('says so when the browser has no geolocation at all', () => {
    const onSave = vi.fn();
    render(<HomeSheet home={null} onCancel={noop} onSave={onSave} onClear={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha localização atual' }));
    expect(screen.getByText('Este navegador não suporta geolocalização.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the locating state while waiting, then the error when the position is refused', () => {
    let recusar: any;
    setGeolocation({ getCurrentPosition: (_ok: any, err: any) => { recusar = err; } });
    render(<HomeSheet home={null} onCancel={noop} onSave={noop} onClear={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha localização atual' }));
    expect(screen.getByRole('button', { name: 'Localizando…' })).toBeDisabled();
    act(() => recusar());
    expect(screen.getByText('Não deu pra pegar sua localização. Tenta buscar o endereço.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Usar minha localização atual' })).not.toBeDisabled();
  });

  it('reports a failed save and lets the user try again', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('rede'));
    setGeolocation({ getCurrentPosition: (ok: any) => ok({ coords: { latitude: 1, longitude: 2 } }) });
    render(<HomeSheet home={null} onCancel={() => {}} onSave={onSave} onClear={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha localização atual' }));
    expect(await screen.findByText('Não deu pra salvar. Tenta de novo.')).toBeInTheDocument();
  });

  it('searches the typed address, and picking a result saves its coordinates', async () => {
    vi.mocked(geocoding.geocodeAddress).mockResolvedValue([
      { address: 'Av. Paulista, 1000', lat: -23.56, lng: -46.65 },
    ] as any);
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<HomeSheet home={null} onCancel={() => {}} onSave={onSave} onClear={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: 'Paulista' } });
    expect(await screen.findByText('Av. Paulista, 1000', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(geocoding.geocodeAddress).toHaveBeenCalledWith('Paulista');
    fireEvent.click(screen.getByText('Av. Paulista, 1000'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ lat: -23.56, lng: -46.65 }));
  });

  it('shows the searching state while the lookup is running', async () => {
    let terminar: any;
    vi.mocked(geocoding.geocodeAddress).mockReturnValue(new Promise(r => { terminar = r; }) as any);
    render(<HomeSheet home={null} onCancel={() => {}} onSave={() => {}} onClear={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: 'Centro' } });
    expect(await screen.findByText('Buscando…', {}, { timeout: 2000 })).toBeInTheDocument();
    terminar([]);
    await waitFor(() => expect(screen.queryByText('Buscando…')).not.toBeInTheDocument());
  });

  it('a failed lookup just shows no results', async () => {
    vi.mocked(geocoding.geocodeAddress).mockRejectedValue(new Error('offline'));
    render(<HomeSheet home={null} onCancel={() => {}} onSave={() => {}} onClear={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: 'Centro' } });
    await waitFor(() => expect(geocoding.geocodeAddress).toHaveBeenCalled(), { timeout: 2000 });
    await waitFor(() => expect(screen.queryByText('Buscando…')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Av\./ })).not.toBeInTheDocument();
  });

  it('a blank search does not look anything up', async () => {
    render(<HomeSheet home={null} onCancel={() => {}} onSave={() => {}} onClear={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: '   ' } });
    await new Promise(r => setTimeout(r, 700));
    expect(geocoding.geocodeAddress).not.toHaveBeenCalled();
  });

  it('closes from the overlay and from the Fechar button', () => {
    const onCancel = vi.fn();
    const { container } = render(<HomeSheet home={null} onCancel={onCancel} onSave={() => {}} onClear={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    fireEvent.click(container.firstElementChild!.firstElementChild!);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

describe('PlaceCard (the card on the map)', () => {
  it('shows the name, address, list, category, rating, price and handle', () => {
    render(<PlaceCard place={lugar} list={lista} onClose={() => {}} />);
    expect(screen.getByText('Bar do Zé')).toBeInTheDocument();
    expect(screen.getByTitle('Abrir no Google Maps')).toBeInTheDocument();
    expect(screen.getByText('Bares')).toBeInTheDocument();
    expect(screen.getByText('Bar')).toBeInTheDocument();
    expect(screen.getByText('★ 8')).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*30,00/)).toBeInTheDocument();
    expect(screen.getByText('INSTAGRAM')).toBeInTheDocument();
  });

  it('leaves out the optional fields a place does not have', () => {
    const vazio = { id: 'p2', name: 'Praça', address: 'Rua A, 1', latitude: 0, longitude: 0, list_ids: [] };
    render(<PlaceCard place={vazio} list={null} onClose={() => {}} />);
    expect(screen.getByText('Praça')).toBeInTheDocument();
    expect(screen.queryByText('INSTAGRAM')).not.toBeInTheDocument();
    expect(screen.queryByText(/★/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /FOTOS/ })).not.toBeInTheDocument();
  });

  it('the link to Google Maps is underlined on hover and not after', () => {
    render(<PlaceCard place={lugar} list={lista} onClose={() => {}} />);
    const link = screen.getByTitle('Abrir no Google Maps');
    fireEvent.mouseEnter(link);
    expect(link.style.textDecoration).toBe('underline');
    fireEvent.mouseLeave(link);
    expect(link.style.textDecoration).toBe('none');
  });

  it('the ✕ button closes the card', () => {
    const onClose = vi.fn();
    render(<PlaceCard place={lugar} list={lista} onClose={onClose} />);
    fireEvent.click(screen.getByText('✕'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shares the place when there is a share handler', () => {
    const onShare = vi.fn();
    render(<PlaceCard place={lugar} list={lista} onClose={() => {}} onShare={onShare} />);
    fireEvent.click(screen.getByRole('button', { name: /COMPARTILHAR/ }));
    expect(onShare).toHaveBeenCalledWith(lugar);
  });

  it('shows the route toggle with the distance from the reference, and its loading state', () => {
    const { rerender } = render(
      <PlaceCard place={lugar} list={lista} onClose={() => {}} refKm={1.4} refTipo="gps"
        onToggleRoute={() => {}} routeLoading={false} routeOpen={false} />,
    );
    const botao = screen.getByTitle('Ver o caminho desde onde você está');
    expect(botao).toHaveTextContent('📍');
    rerender(
      <PlaceCard place={lugar} list={lista} onClose={() => {}} refKm={1.4} refTipo="home"
        onToggleRoute={() => {}} routeLoading routeOpen={false} />,
    );
    expect(screen.getByTitle('Ver o caminho desde a sua casa')).toHaveTextContent('🏠');
    expect(screen.getByTitle('Ver o caminho desde a sua casa')).toHaveTextContent('traçando…');
  });

  it('an open route offers to hide it, and shows the legend for both ways of getting there', () => {
    const onToggleRoute = vi.fn();
    render(
      <PlaceCard place={lugar} list={lista} onClose={() => {}} refKm={1.4} refTipo="gps"
        onToggleRoute={onToggleRoute} routeOpen route={rota} />,
    );
    fireEvent.click(screen.getByTitle('Esconder o caminho'));
    expect(onToggleRoute).toHaveBeenCalledTimes(1);
    expect(screen.getByText('🚶 A pé')).toBeInTheDocument();
    expect(screen.getByText('🚗 De carro')).toBeInTheDocument();
    expect(screen.queryByText(/estimativa por linha reta/)).not.toBeInTheDocument();
  });

  it('marks the legend as an estimate when the router did not answer', () => {
    const estimado = { walking: { minutes: 9, km: 0.7, estimated: true }, driving: { minutes: 3, km: 1, estimated: false } };
    render(<PlaceCard place={lugar} list={lista} onClose={() => {}} refKm={1} refTipo="gps" routeOpen route={estimado} onToggleRoute={() => {}} />);
    expect(screen.getByText(/estimativa por linha reta/)).toBeInTheDocument();
  });

  it('the description is shown as formatted rich text', () => {
    render(<PlaceCard place={lugar} list={lista} onClose={() => {}} />);
    expect(screen.getByText('Bom').tagName).toBe('B');
  });

  it('opens the photos in a lightbox that closes on Escape', async () => {
    render(<PlaceCard place={lugar} list={lista} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /FOTOS \(2\)/ }));
    expect(await screen.findByTestId('slider')).toHaveTextContent('2 fotos a partir da 0');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('slider')).not.toBeInTheDocument();
  });

  it('a single photo is labelled without a count', () => {
    render(<PlaceCard place={{ ...lugar, photos: [lugar.photos[0]] }} list={lista} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'FOTOS' })).toBeInTheDocument();
  });
});

describe('WishSheet (a place the owner wants to visit)', () => {
  const rascunhoDesejo = { name: '', address: 'Rua Verde, 10', instagram: '', note: '' };

  it('shows the address and saves only once there is a name', () => {
    const onSave = vi.fn();
    render(<WishSheet draft={rascunhoDesejo} setDraft={() => {}} saving={false} onCancel={() => {}} onSave={onSave} />);
    expect(screen.getByText('Rua Verde, 10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar desejo' })).toBeDisabled();
  });

  it('typing updates the name, the handle and the note', () => {
    const setDraft = vi.fn();
    render(<WishSheet draft={rascunhoDesejo} setDraft={setDraft} saving={false} onCancel={() => {}} onSave={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: "Aquele japonês do centro"'), { target: { value: 'Sushi' } });
    fireEvent.change(screen.getByPlaceholderText('@dolugar'), { target: { value: '@sushi' } });
    fireEvent.change(screen.getByPlaceholderText('Quem indicou, o que querem provar…'), { target: { value: 'Indicado pelo Léo' } });
    const aplicadas = setDraft.mock.calls.map(c => c[0](rascunhoDesejo));
    expect(aplicadas[0]).toMatchObject({ name: 'Sushi' });
    expect(aplicadas[1]).toMatchObject({ instagram: '@sushi' });
    expect(aplicadas[2]).toMatchObject({ note: 'Indicado pelo Léo' });
  });

  it('with a name, Guardar desejo saves', () => {
    const onSave = vi.fn();
    render(<WishSheet draft={{ ...rascunhoDesejo, name: 'Sushi' }} setDraft={() => {}} saving={false} onCancel={() => {}} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar desejo' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('a name made of spaces does not count, and saving shows its progress', () => {
    const { rerender } = render(<WishSheet draft={{ ...rascunhoDesejo, name: '   ' }} setDraft={() => {}} saving={false} onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByRole('button', { name: 'Guardar desejo' })).toBeDisabled();
    rerender(<WishSheet draft={{ ...rascunhoDesejo, name: 'Sushi' }} setDraft={() => {}} saving onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
  });

  it('closes from the Cancelar button and the overlay', () => {
    const onCancel = vi.fn();
    const { container } = render(<WishSheet draft={rascunhoDesejo} setDraft={() => {}} saving={false} onCancel={onCancel} onSave={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(container.firstElementChild!.firstElementChild!);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

describe('HomeButton (the bonbap link)', () => {
  it('links to the bonbap site', () => {
    render(<HomeButton className="extra" />);
    const link = screen.getByTitle('Ir para o bonbap.com.br');
    expect(link).toHaveAttribute('href', 'https://bonbap.com.br');
    expect(link).toHaveClass('extra');
    expect(link).toHaveTextContent('bonbap');
  });
});

describe('WishPanel (the "Quero ir" list)', () => {
  const desejos = [
    { id: 'w1', name: 'Sushi', address: 'Rua Azul, 5', latitude: 0.0045, longitude: 0, instagram: '@sushi', note: 'Indicado pelo Léo' },
    { id: 'w2', name: 'Padaria', address: 'Rua Azul, 6', latitude: 0.045, longitude: 0, instagram: '', note: '' },
  ];
  const origem = { latitude: 0, longitude: 0 };

  it('the empty list says so and counts the wishes in the singular and plural', () => {
    const { rerender } = render(
      <WishPanel wishes={[]} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="panel" />,
    );
    expect(screen.getByText('nenhum lugar na fila ainda')).toBeInTheDocument();
    rerender(<WishPanel wishes={[desejos[0]]} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="panel" />);
    expect(screen.getByText('1 lugar na fila')).toBeInTheDocument();
    rerender(<WishPanel wishes={desejos} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="panel" />);
    expect(screen.getByText('2 lugares na fila')).toBeInTheDocument();
  });

  it('shows the distance from the origin in metres under a kilometre, and in km above it', () => {
    render(<WishPanel wishes={desejos} origem={origem} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="panel" />);
    expect(screen.getByText(/^\d+ m$/)).toBeInTheDocument();
    expect(screen.getByText(/^5\.0 km$/)).toBeInTheDocument();
  });

  it('without an origin, no distance is shown', () => {
    render(<WishPanel wishes={desejos} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="panel" />);
    expect(screen.queryByText(/ km$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d+ m$/)).not.toBeInTheDocument();
  });

  it('a wish without coordinates shows no distance even with an origin', () => {
    const semCoords = [{ id: 'w3', name: 'Sem mapa', address: 'Rua?', latitude: null, longitude: null }];
    render(<WishPanel wishes={semCoords} origem={origem} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="panel" />);
    expect(screen.queryByText(/ km$|^\d+ m$/)).not.toBeInTheDocument();
  });

  it('shows each wish with its note and handle, and FUI!/Excluir act on that wish', () => {
    const onFui = vi.fn();
    const onRemove = vi.fn();
    render(<WishPanel wishes={desejos} origem={null} onNew={() => {}} onFui={onFui} onRemove={onRemove} variant="panel" />);
    expect(screen.getByText('Sushi')).toBeInTheDocument();
    expect(screen.getByText('Indicado pelo Léo')).toBeInTheDocument();
    expect(screen.getByText('INSTAGRAM')).toBeInTheDocument();
    // The panel hands over each wish with its computed distance added.
    fireEvent.click(screen.getAllByRole('button', { name: 'FUI!' })[0]);
    expect(onFui).toHaveBeenCalledWith(expect.objectContaining({ id: 'w1', name: 'Sushi' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' })[1]);
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 'w2', name: 'Padaria' }));
  });

  it('the add button starts a new wish', () => {
    const onNew = vi.fn();
    render(<WishPanel wishes={[]} origem={null} onNew={onNew} onFui={() => {}} onRemove={() => {}} variant="panel" />);
    fireEvent.click(screen.getByRole('button', { name: 'Quero ir num lugar novo' }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('shows the selector above the title when one is given', () => {
    render(<WishPanel wishes={[]} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="panel" seletor={<span>Seletor de lista</span>} />);
    expect(screen.getByText('Seletor de lista')).toBeInTheDocument();
  });

  it('as an overlay it has the top row, with a way to the map when one is given', () => {
    const onViewMap = vi.fn();
    render(<WishPanel wishes={[]} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} onViewMap={onViewMap} variant="overlay" wide />);
    expect(screen.getByTitle('Ir para o bonbap.com.br')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver no mapa' }));
    expect(onViewMap).toHaveBeenCalledTimes(1);
  });

  it('as an overlay without a map handler, the top row has no map button', () => {
    render(<WishPanel wishes={[]} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} variant="overlay" />);
    expect(screen.queryByRole('button', { name: 'Ver no mapa' })).not.toBeInTheDocument();
  });
});
