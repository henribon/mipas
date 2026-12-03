import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shortAddress } from '@/geocoding';
import { formatKm, formatMinutes } from '@/routing';
import { ItineraryPanel, MapLayersPanel, OriginPanel, PlaceHit } from '@/components/mipas';

const L1 = { id: 'l1', name: 'Bares', color: '#112233', icon: 'beer' };
const L2 = { id: 'l2', name: 'Praias', color: '#445566', icon: 'tree-palm' };
const LISTAS = [L1, L2];

const lugar = (over: Record<string, any> = {}) => ({
  id: 'p1',
  name: 'Bar Alfa',
  address: 'Rua Um, 1, Centro',
  latitude: -23.55,
  longitude: -46.63,
  category: 'Bar',
  rating: 8,
  list_ids: ['l1'],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OriginPanel (where distances are measured from)', () => {
  const base = () => ({
    origem: 'gps',
    onOrigem: vi.fn(),
    gpsEstado: 'off',
    gpsPos: null,
    onLigarGps: vi.fn(),
    onDesligarGps: vi.fn(),
    home: null,
    canEdit: false,
    onDefinirCasa: vi.fn(),
    onCentralizar: vi.fn(),
    onClose: vi.fn(),
    isDesktop: true,
  });

  it('with the location off, says so and offers to turn it on', () => {
    const p = base();
    render(<OriginPanel {...p} />);
    expect(screen.getByText('Referência')).toBeInTheDocument();
    expect(screen.getByText('desligado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ligar localização' }));
    expect(p.onLigarGps).toHaveBeenCalledTimes(1);
  });

  it('choosing the location while it is off turns it on, and marks it chosen', () => {
    const p = base();
    render(<OriginPanel {...p} />);
    fireEvent.click(screen.getByText('Onde estou'));
    expect(p.onOrigem).toHaveBeenCalledWith('gps');
    expect(p.onLigarGps).toHaveBeenCalledTimes(1);
    expect(screen.getByText('✓')).toBeInTheDocument();
  });

  it('choosing the location when it is already on does not turn it on again', () => {
    const p = { ...base(), gpsEstado: 'ligado', gpsPos: { accuracy: 12.4 } };
    render(<OriginPanel {...p} />);
    fireEvent.click(screen.getByText('Onde estou'));
    expect(p.onOrigem).toHaveBeenCalledWith('gps');
    expect(p.onLigarGps).not.toHaveBeenCalled();
  });

  it('while on, shows the accuracy, and centres or turns it off', () => {
    const p = { ...base(), gpsEstado: 'ligado', gpsPos: { accuracy: 12.4 } };
    render(<OriginPanel {...p} />);
    expect(screen.getByText('ligado · precisão de 12 m')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Centralizar no mapa' }));
    expect(p.onCentralizar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Desligar' }));
    expect(p.onDesligarGps).toHaveBeenCalledTimes(1);
  });

  it('on without a known accuracy, the accuracy is a question mark', () => {
    render(<OriginPanel {...base()} gpsEstado="ligado" gpsPos={null} />);
    expect(screen.getByText('ligado · precisão de ? m')).toBeInTheDocument();
  });

  it('while it is looking for a signal, the button says so and cannot be pressed', () => {
    render(<OriginPanel {...base()} gpsEstado="pedindo" />);
    expect(screen.getByText('procurando sinal…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Procurando…' })).toBeDisabled();
  });

  it('when the browser blocked it, explains where to allow it, and still offers to try', () => {
    render(<OriginPanel {...base()} gpsEstado="negado" />);
    expect(screen.getByText(/o navegador bloqueou/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ligar localização' })).not.toBeDisabled();
  });

  it('when the signal failed, says so; choosing the location tries again', () => {
    const p = base();
    render(<OriginPanel {...p} gpsEstado="erro" />);
    expect(screen.getByText('não deu pra pegar o sinal agora')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Onde estou'));
    expect(p.onLigarGps).toHaveBeenCalledTimes(1);
  });

  it('a browser without geolocation has no button to turn it on', () => {
    render(<OriginPanel {...base()} gpsEstado="indisponivel" />);
    expect(screen.getByText('este navegador não tem geolocalização')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ligar localização' })).not.toBeInTheDocument();
  });

  it('an unknown state falls back to "desligado"', () => {
    render(<OriginPanel {...base()} gpsEstado="qualquer" />);
    expect(screen.getByText('desligado')).toBeInTheDocument();
  });

  it('the owner can choose their home, which shows its coordinates, or set it when there is none', () => {
    const p = { ...base(), canEdit: true, home: { latitude: -23.55051, longitude: -46.63331 } };
    const { rerender } = render(<OriginPanel {...p} />);
    expect(screen.getByText('definida em -23.5505, -46.6333')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alterar' }));
    expect(p.onDefinirCasa).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Minha casa'));
    expect(p.onOrigem).toHaveBeenCalledWith('home');
    rerender(<OriginPanel {...p} home={null} />);
    expect(screen.getByText('ainda não definida')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Definir casa' }));
    expect(p.onDefinirCasa).toHaveBeenCalledTimes(2);
  });

  it('the footer says where the location lives, for the owner and for a visitor', () => {
    const { rerender } = render(<OriginPanel {...base()} canEdit={false} />);
    expect(screen.getByText(/Sua localização fica só neste navegador/)).toBeInTheDocument();
    rerender(<OriginPanel {...base()} canEdit />);
    expect(screen.getByText(/A localização nunca é guardada no banco/)).toBeInTheDocument();
  });

  it('a visitor has no home option at all', () => {
    render(<OriginPanel {...base()} canEdit={false} />);
    expect(screen.queryByText('Minha casa')).not.toBeInTheDocument();
  });

  it('closes from its header', () => {
    const p = base();
    render(<OriginPanel {...p} isDesktop={false} />);
    fireEvent.click(screen.getByText('✕'));
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('MapLayersPanel (what is shown on the map)', () => {
  const places = [
    lugar({ id: 'p1', list_ids: ['l1'], rating: 8 }),
    lugar({ id: 'p2', list_ids: ['l2'], rating: null }),
    lugar({ id: 'p3', list_ids: [], rating: 6 }),
  ];
  const base = (over: Record<string, any> = {}) => ({
    lists: LISTAS,
    places,
    hiddenListIds: [] as string[],
    onToggleList: vi.fn(),
    onSetHidden: vi.fn(),
    categories: [{ valor: 'Bar', rotulo: 'Bar' }, { valor: 'Praia', rotulo: 'Praia' }],
    pickedCategory: null,
    onPickCategory: vi.fn(),
    minRating: null,
    onMinRating: vi.fn(),
    visibleCount: 2,
    onReset: vi.fn(),
    onClose: vi.fn(),
    isDesktop: true,
    filtrando: false,
    ...over,
  });

  it('the header counts what is showing', () => {
    render(<MapLayersPanel {...base()} />);
    expect(screen.getByText('Camadas do mapa')).toBeInTheDocument();
    expect(screen.getByText('2 de 3 lugares aparecendo')).toBeInTheDocument();
  });

  it('a single place is worded in the singular', () => {
    render(<MapLayersPanel {...base({ visibleCount: 1, places: [places[0]] })} />);
    expect(screen.getByText('1 de 1 lugar aparecendo')).toBeInTheDocument();
  });

  it('each list has a checkbox that toggles it, and its count of places', () => {
    const p = base({ hiddenListIds: ['l2'] });
    render(<MapLayersPanel {...p} />);
    expect(screen.getByRole('checkbox', { name: /Bares/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Praias/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    expect(p.onToggleList).toHaveBeenCalledWith('l1');
  });

  it('"Todas" shows every list again, and "Nenhuma" hides them all', () => {
    const p = base({ hiddenListIds: ['l1'] });
    const { rerender } = render(<MapLayersPanel {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
    expect(p.onSetHidden).toHaveBeenCalledWith([]);
    fireEvent.click(screen.getByRole('button', { name: 'Nenhuma' }));
    expect(p.onSetHidden).toHaveBeenCalledWith(['l1', 'l2']);
    rerender(<MapLayersPanel {...p} hiddenListIds={[]} />);
    expect(screen.getByRole('button', { name: 'Todas' })).toBeDisabled();
    rerender(<MapLayersPanel {...p} hiddenListIds={['l1', 'l2']} />);
    expect(screen.getByRole('button', { name: 'Nenhuma' })).toBeDisabled();
  });

  it('a place with no list stays on the map, and says so', () => {
    const { rerender } = render(<MapLayersPanel {...base()} />);
    expect(screen.getByText('1 lugar sem lista continua no mapa')).toBeInTheDocument();
    rerender(<MapLayersPanel {...base({ places: [...places, lugar({ id: 'p4', list_ids: [] })] })} />);
    expect(screen.getByText('2 lugares sem lista continuam no mapa')).toBeInTheDocument();
  });

  it('the category choice filters the map, and "Todas as categorias" clears it', () => {
    const p = base({ pickedCategory: 'Bar' });
    render(<MapLayersPanel {...p} />);
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(select.value).toBe('Bar');
    fireEvent.change(select, { target: { value: 'Praia' } });
    expect(p.onPickCategory).toHaveBeenCalledWith('Praia');
    fireEvent.change(select, { target: { value: '' } });
    expect(p.onPickCategory).toHaveBeenCalledWith(null);
  });

  it('with no categories there is no category choice', () => {
    render(<MapLayersPanel {...base({ categories: [] })} />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('the minimum rating chips set it, and tapping the chosen one clears it', () => {
    const p = base({ minRating: 6 });
    render(<MapLayersPanel {...p} />);
    fireEvent.click(screen.getByText('Qualquer'));
    expect(p.onMinRating).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByText('★ 6+'));
    expect(p.onMinRating).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByText('★ 8+'));
    expect(p.onMinRating).toHaveBeenCalledWith(8);
    expect(screen.getByText(/Lugares sem nota ficam de fora/)).toBeInTheDocument();
  });

  it('without any rated place there are no rating chips', () => {
    render(<MapLayersPanel {...base({ places: [lugar({ rating: null })] })} />);
    expect(screen.queryByText('Nota mínima')).not.toBeInTheDocument();
  });

  it('"Limpar filtros" only shows while a filter is on', () => {
    const p = base({ filtrando: true });
    const { rerender } = render(<MapLayersPanel {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(p.onReset).toHaveBeenCalledTimes(1);
    rerender(<MapLayersPanel {...p} filtrando={false} />);
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument();
  });

  it('works as a bottom sheet on a phone too', () => {
    const p = base({ isDesktop: false });
    render(<MapLayersPanel {...p} />);
    fireEvent.click(screen.getByText('✕'));
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ItineraryPanel (stops, in order, joined by the route)', () => {
  const p1 = lugar({ id: 'p1', name: 'Bar Alfa', list_ids: ['l1'] });
  const p2 = lugar({ id: 'p2', name: 'Bistrô Beta', category: 'Almoço', address: 'Rua Dois, 2', list_ids: ['l2'] });

  const base = (over: Record<string, any> = {}) => ({
    candidatos: [p1, p2],
    lists: LISTAS,
    stopIds: [] as string[],
    ordenados: [] as string[],
    offset: 0,
    onToggleStop: vi.fn(),
    onMoveStop: vi.fn(),
    onClearStops: vi.fn(),
    mode: 'walking',
    onMode: vi.fn(),
    optimize: false,
    onOptimize: vi.fn(),
    fromOrigin: false,
    onFromOrigin: vi.fn(),
    origemTipo: null,
    itinerary: null,
    loading: false,
    onClose: vi.fn(),
    isDesktop: true,
    maxParadas: 5,
    ...over,
  });

  it('with no stops, asks for them, and says how a route appears', () => {
    render(<ItineraryPanel {...base()} />);
    expect(screen.getByText('Roteiro')).toBeInTheDocument();
    expect(screen.getByText('escolha as paradas e o Mipas liga os pontos')).toBeInTheDocument();
    expect(screen.getByText(/A partir de duas paradas o trajeto aparece/)).toBeInTheDocument();
  });

  it('while the route is being drawn, says so', () => {
    render(<ItineraryPanel {...base({ loading: true })} />);
    expect(screen.getByText('traçando…')).toBeInTheDocument();
  });

  it('with a route, the header gives the stops, the distance and the time', () => {
    const itinerary = { km: 3.2, minutes: 40, legs: [{ km: 1.2, minutes: 15 }], estimated: false };
    render(<ItineraryPanel {...base({ stopIds: ['p1', 'p2'], ordenados: ['p1', 'p2'], itinerary })} />);
    expect(screen.getByText(`2 paradas · ${formatKm(3.2)} · ${formatMinutes(40)}`)).toBeInTheDocument();
  });

  it('a single stop is worded in the singular', () => {
    const itinerary = { km: 0.5, minutes: 6, legs: [], estimated: false };
    render(<ItineraryPanel {...base({ stopIds: ['p1'], ordenados: ['p1'], itinerary })} />);
    expect(screen.getByText(`1 parada · ${formatKm(0.5)} · ${formatMinutes(6)}`)).toBeInTheDocument();
  });

  it('the walking and driving choices switch the mode', () => {
    const p = base();
    render(<ItineraryPanel {...p} />);
    fireEvent.click(screen.getByText('🚗 De carro'));
    expect(p.onMode).toHaveBeenCalledWith('driving');
    fireEvent.click(screen.getByText('🚶 A pé'));
    expect(p.onMode).toHaveBeenCalledWith('walking');
  });

  it('"Melhor ordem" and "Sair de casa" are switches', () => {
    const p = base({ origemTipo: 'home' });
    render(<ItineraryPanel {...p} />);
    fireEvent.click(screen.getByText('Melhor ordem'));
    expect(p.onOptimize).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByText('Sair de casa'));
    expect(p.onFromOrigin).toHaveBeenCalledWith(true);
  });

  it('from the location instead of home, the switch says "Sair daqui"', () => {
    const p = base({ origemTipo: 'gps', fromOrigin: true });
    render(<ItineraryPanel {...p} />);
    fireEvent.click(screen.getByText('Sair daqui'));
    expect(p.onFromOrigin).toHaveBeenCalledWith(false);
  });

  it('without a start point there is no "Sair" switch', () => {
    render(<ItineraryPanel {...base()} />);
    expect(screen.queryByText(/Sair (de casa|daqui)/)).not.toBeInTheDocument();
  });

  it('starting from the location adds it as the first point on the route', () => {
    render(<ItineraryPanel {...base({ origemTipo: 'gps', fromOrigin: true, stopIds: ['p1'], ordenados: ['p1'] })} />);
    // The title carries its icon in the same text, so match on the words.
    expect(screen.getByText(/Onde estou/)).toBeInTheDocument();
    expect(screen.getByText('ponto de partida')).toBeInTheDocument();
  });

  it('starting from home names it', () => {
    render(<ItineraryPanel {...base({ origemTipo: 'home', fromOrigin: true, stopIds: ['p1'], ordenados: ['p1'] })} />);
    expect(screen.getByText(/Sua casa/)).toBeInTheDocument();
  });

  it('each stop after the first shows the leg from the one before it', () => {
    const itinerary = { km: 3.2, minutes: 40, legs: [{ km: 1.2, minutes: 15 }], estimated: false };
    render(<ItineraryPanel {...base({ stopIds: ['p1', 'p2'], ordenados: ['p1', 'p2'], itinerary })} />);
    expect(screen.getByText(`${formatMinutes(15)} · ${formatKm(1.2)}`)).toBeInTheDocument();
  });

  it('stops are numbered from the offset given, and show their category, or their address without one', () => {
    const semCategoria = lugar({ id: 'p3', name: 'Praça Gama', category: null, address: 'Rua Dois, 2' });
    render(<ItineraryPanel {...base({ candidatos: [p1, p2, semCategoria], stopIds: ['p1', 'p2', 'p3'], ordenados: ['p1', 'p2', 'p3'], offset: 1 })} />);
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('Almoço')).toBeInTheDocument();
    expect(screen.getByText(shortAddress('Rua Dois, 2'))).toBeInTheDocument();
  });

  it('a stop can move up and down, and the first cannot go up nor the last go down', () => {
    const p = base({ stopIds: ['p1', 'p2'], ordenados: ['p1', 'p2'] });
    render(<ItineraryPanel {...p} />);
    expect(screen.getAllByText('Subir')).toHaveLength(1);
    expect(screen.getAllByText('Descer')).toHaveLength(1);
    fireEvent.click(screen.getByText('Descer').closest('button')!);
    expect(p.onMoveStop).toHaveBeenCalledWith('p1', 1);
    fireEvent.click(screen.getByText('Subir').closest('button')!);
    expect(p.onMoveStop).toHaveBeenCalledWith('p2', -1);
  });

  it('with the best order on, the stops cannot be moved by hand', () => {
    render(<ItineraryPanel {...base({ stopIds: ['p1', 'p2'], ordenados: ['p1', 'p2'], optimize: true })} />);
    expect(screen.queryByText('Subir')).not.toBeInTheDocument();
    expect(screen.queryByText('Descer')).not.toBeInTheDocument();
  });

  it('a stop can be taken off the route', () => {
    const p = base({ stopIds: ['p1', 'p2'], ordenados: ['p1', 'p2'] });
    render(<ItineraryPanel {...p} />);
    fireEvent.click(screen.getAllByText('Tirar do roteiro')[0].closest('button')!);
    expect(p.onToggleStop).toHaveBeenCalledWith('p1');
  });

  it('the best-order note appears with more than two stops, and the estimate note when the router failed', () => {
    const p3 = lugar({ id: 'p3', name: 'Café Gama', list_ids: [] });
    const itinerary = { km: 1, minutes: 9, legs: [{ km: 0.5, minutes: 4 }, { km: 0.5, minutes: 5 }], estimated: true };
    render(<ItineraryPanel {...base({ candidatos: [p1, p2, p3], stopIds: ['p1', 'p2', 'p3'], ordenados: ['p1', 'p2', 'p3'], optimize: true, itinerary })} />);
    expect(screen.getByText(/A ordem é calculada pra encurtar o caminho/)).toBeInTheDocument();
    expect(screen.getByText(/os trechos tracejados são estimativa por linha reta/)).toBeInTheDocument();
  });

  it('clearing the route is offered while there are stops', () => {
    const p = base({ stopIds: ['p1'], ordenados: ['p1'] });
    render(<ItineraryPanel {...p} />);
    fireEvent.click(screen.getByText('Limpar').closest('button')!);
    expect(p.onClearStops).toHaveBeenCalledTimes(1);
  });

  it('with no stops there is nothing to clear', () => {
    render(<ItineraryPanel {...base()} />);
    expect(screen.queryByText('Limpar')).not.toBeInTheDocument();
  });

  it('a place can be added as a stop from the list of places on the map', () => {
    const p = base();
    render(<ItineraryPanel {...p} />);
    fireEvent.click(screen.getByText('Bistrô Beta'));
    expect(p.onToggleStop).toHaveBeenCalledWith('p2');
  });

  it('with many places, a search box narrows them by name or category', () => {
    const muitos = Array.from({ length: 7 }, (_, i) => lugar({ id: `m${i}`, name: `Lugar ${i}`, category: i === 3 ? 'Cafeteria' : 'Bar' }));
    const p = base({ candidatos: muitos });
    render(<ItineraryPanel {...p} />);
    fireEvent.change(screen.getByPlaceholderText('Buscar lugar…'), { target: { value: 'cafe' } });
    expect(screen.getByText('Lugar 3')).toBeInTheDocument();
    expect(screen.queryByText('Lugar 4')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Buscar lugar…'), { target: { value: 'nada' } });
    expect(screen.getByText('Todos os lugares visíveis já estão no roteiro.')).toBeInTheDocument();
  });

  it('with no places on the map, says to review the layers', () => {
    render(<ItineraryPanel {...base({ candidatos: [] })} />);
    expect(screen.getByText('Nenhum lugar visível no mapa — reveja as camadas.')).toBeInTheDocument();
  });

  it('when every visible place is already a stop, says so', () => {
    render(<ItineraryPanel {...base({ stopIds: ['p1', 'p2'], ordenados: ['p1', 'p2'] })} />);
    expect(screen.getByText('Todos os lugares visíveis já estão no roteiro.')).toBeInTheDocument();
  });

  it('at the stop limit, no more places are offered', () => {
    render(<ItineraryPanel {...base({ stopIds: ['p1', 'p2'], ordenados: ['p1', 'p2'], maxParadas: 2 })} />);
    expect(screen.getByText('Máximo de 2 paradas')).toBeInTheDocument();
    expect(screen.queryByText('＋')).not.toBeInTheDocument();
  });

  it('the header clears the route with a tooltip, and closes from its ✕', () => {
    const p = base({ stopIds: ['p1'], ordenados: ['p1'] });
    render(<ItineraryPanel {...p} isDesktop={false} />);
    expect(screen.getByText('Apagar o roteiro do mapa')).toBeInTheDocument();
    // The header's ✕ comes before the stops' own ✕ buttons.
    fireEvent.click(screen.getAllByText('✕')[0].closest('button')!);
    expect(p.onClose).toHaveBeenCalled();
  });

  it('a stop whose place is no longer on the map is dropped from the route', () => {
    render(<ItineraryPanel {...base({ stopIds: ['fantasma'], ordenados: ['fantasma'] })} />);
    expect(screen.queryByText(/Subir|Descer/)).not.toBeInTheDocument();
  });
});

describe('PlaceHit (a search result)', () => {
  it('shows the name, the category, the lists it is in, the address and the rating', () => {
    render(<PlaceHit place={lugar({ list_ids: ['l1', 'l2'] })} lists={LISTAS} onClick={() => {}} />);
    expect(screen.getByText('Bar Alfa')).toBeInTheDocument();
    expect(screen.getByText(`Bar · Bares, Praias · ${shortAddress('Rua Um, 1, Centro')}`)).toBeInTheDocument();
    expect(screen.getByText('★ 8')).toBeInTheDocument();
  });

  it('a place with no list, category or rating shows only what it has', () => {
    render(<PlaceHit place={lugar({ category: null, rating: null, list_ids: [] })} lists={LISTAS} onClick={() => {}} />);
    expect(screen.getByText(shortAddress('Rua Um, 1, Centro'))).toBeInTheDocument();
    expect(screen.queryByText(/★/)).not.toBeInTheDocument();
  });

  it('choosing it calls back', () => {
    const onClick = vi.fn();
    render(<PlaceHit place={lugar()} lists={LISTAS} onClick={onClick} />);
    fireEvent.click(screen.getByText('Bar Alfa'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
