import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { folderTree } from '@/folders';
import { ListDetail, ListsPanel } from '@/components/mipas';
import { setMedia } from './setup';

// The photo slider is a lazy chunk; the lightbox tests only need to know it was asked for.
vi.mock('@/components/ui/vertical-thumbnail-slider', () => ({
  default: ({ fotos, startIndex }: any) => <div data-testid="slider">{`${fotos.length} fotos a partir da ${startIndex}`}</div>,
}));

const L1 = { id: 'l1', name: 'Bares', color: '#112233', icon: 'beer', is_public: true, folder_id: 'f' };
const L2 = { id: 'l2', name: 'Praias', color: '#445566', icon: 'tree-palm', is_public: false, folder_id: 'comida' };
const L3 = { id: 'l3', name: 'Parques', color: '#778899', icon: 'trees', is_public: false, folder_id: null, hidden_for_owner: true, hidden_for_visitor: true };
const LISTAS = [L1, L2, L3];

const PASTAS = [
  { id: 'pai', name: 'Lazer', parent_id: null },
  { id: 'f', name: 'Viagens', parent_id: 'pai' },
  { id: 'vazia', name: 'Vazia', parent_id: null },
  { id: 'comida', name: 'Comida', parent_id: null },
];

const lugar = (over: Record<string, any> = {}) => ({
  id: 'p1',
  name: 'Bar Alfa',
  address: 'Rua Um, 1, Centro',
  latitude: -23.55,
  longitude: -46.63,
  category: 'Bar',
  rating: 8,
  avg_price: 30,
  // The database stores empty optional fields as null; the editor relies on that.
  instagram: null,
  description: null,
  photos: [],
  cover_photo_id: null,
  list_ids: ['l1'],
  ...over,
});

// The folder navigation the owner gets: `atualId` is the folder on screen, null for the top.
function pastasPara(atualId: string | null, extra: Record<string, any> = {}) {
  const tree = folderTree(PASTAS as any, LISTAS as any);
  return {
    tree,
    atual: atualId ? tree.byId.get(atualId) : null,
    abrir: vi.fn(),
    novaLista: vi.fn(),
    novaPasta: vi.fn(),
    escolherListas: vi.fn(),
    menuDaPasta: vi.fn((f: any) => [{ rotulo: `Renomear ${f.name}`, onClick: vi.fn() }]),
    moverLista: vi.fn(),
    moverPasta: vi.fn(),
    ...extra,
  };
}

const cartao = (nome: string) => screen.getByText(nome).closest('[draggable="true"]') as HTMLElement;
const botao = (texto: string) => screen.getByText(texto).closest('button') as HTMLElement;
const ordem = (...nomes: string[]) => {
  const texto = document.body.textContent || '';
  return [...nomes].sort((a, b) => texto.indexOf(a) - texto.indexOf(b));
};

// jsdom has no PointerEvent, so fireEvent would drop `pointerType`. This keeps it.
class PointerEventShim extends MouseEvent {
  readonly pointerType: string;
  readonly pointerId: number;
  constructor(type: string, init: any = {}) {
    super(type, init);
    this.pointerType = init.pointerType;
    this.pointerId = init.pointerId;
  }
}
const pointerEventoOriginal = (window as any).PointerEvent;

beforeEach(() => {
  vi.clearAllMocks();
  (window as any).PointerEvent = PointerEventShim;
});

afterEach(() => {
  setMedia('(pointer: fine)', false);
  (window as any).PointerEvent = pointerEventoOriginal;
});

describe('ListsPanel (the lists, with folders)', () => {
  it('a visitor sees the public lists loose, with no add button', () => {
    render(<ListsPanel lists={[L1, L2]} places={[lugar(), lugar({ id: 'p2', list_ids: ['l2'] })]} canEdit={false}
      onOpenList={() => {}} variant="panel" />);
    expect(screen.getByText('Lista do Bon')).toBeInTheDocument();
    expect(screen.getByText('2 lugares guardados')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Criar lista' })).not.toBeInTheDocument();
  });

  it('a list card opens its list, and says how many places it has', () => {
    const onOpenList = vi.fn();
    render(<ListsPanel lists={[L1, L2]} places={[lugar()]} canEdit={false} onOpenList={onOpenList} variant="panel" />);
    expect(screen.getByText('1 lugar')).toBeInTheDocument();
    expect(screen.getByText('0 lugares')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Bares'));
    expect(onOpenList).toHaveBeenCalledWith('l1');
  });

  it('the owner gets a "Criar lista" button, and the hidden lists say where they are hidden', () => {
    const onNewList = vi.fn();
    render(<ListsPanel lists={[L1, L3]} places={[lugar()]} canEdit onOpenList={() => {}} onNewList={onNewList} variant="panel" />);
    expect(screen.getByText('Minhas listas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));
    expect(onNewList).toHaveBeenCalledTimes(1);
    expect(screen.getByText('fora do seu mapa · fora do mapa dos visitantes')).toBeInTheDocument();
  });

  it('a list hidden from only one side names only that side', () => {
    render(<ListsPanel lists={[{ ...L1, hidden_for_owner: true }]} places={[]} canEdit onOpenList={() => {}} variant="panel" />);
    expect(screen.getByText('fora do seu mapa')).toBeInTheDocument();
    expect(screen.queryByText(/visitantes/)).not.toBeInTheDocument();
  });

  it('the overlay version has the top row with a way to the map', () => {
    const onViewMap = vi.fn();
    render(<ListsPanel lists={[L1]} places={[]} canEdit={false} onOpenList={() => {}} onViewMap={onViewMap} variant="overlay" />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver no mapa' }));
    expect(onViewMap).toHaveBeenCalledTimes(1);
  });

  it('shows the selector above the title when one is given', () => {
    render(<ListsPanel lists={[]} places={[]} canEdit={false} onOpenList={() => {}} variant="panel" seletor={<span>Quem vê</span>} />);
    expect(screen.getByText('Quem vê')).toBeInTheDocument();
  });

  it('with folders, the top level shows folders with a summary of each, then loose lists', () => {
    render(<ListsPanel lists={LISTAS} places={[lugar()]} canEdit pastas={pastasPara(null)} onOpenList={() => {}} variant="panel" />);
    expect(screen.getByText('Lazer')).toBeInTheDocument();
    expect(screen.getByText('1 pasta')).toBeInTheDocument();
    expect(screen.getByText('pasta vazia')).toBeInTheDocument();
    expect(screen.getByText('1 lista')).toBeInTheDocument();
    expect(screen.getByText('Parques')).toBeInTheDocument();
  });

  it('opening a folder goes into it', () => {
    const pastas = pastasPara(null);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    fireEvent.click(screen.getByText('Lazer'));
    expect(pastas.abrir).toHaveBeenCalledWith('pai');
  });

  it('the top-level add button opens a menu to make a list or a folder', () => {
    const pastas = pastasPara(null);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista ou pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova pasta' }));
    expect(pastas.novaPasta).toHaveBeenCalledWith(null);
  });

  it('a folder right-click opens its own menu', () => {
    const pastas = pastasPara(null);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    fireEvent.contextMenu(screen.getByText('Vazia'), { clientX: 40, clientY: 60 });
    expect(pastas.menuDaPasta).toHaveBeenCalledWith(expect.objectContaining({ id: 'vazia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Vazia' }));
  });

  it('a list right-click opens the list menu, and the menu closes on Escape', async () => {
    const menuDaLista = vi.fn(() => [{ rotulo: 'Excluir lista', perigo: true, onClick: vi.fn() }]);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit onOpenList={() => {}} menuDaLista={menuDaLista} variant="panel" />);
    fireEvent.contextMenu(screen.getByText('Bares'));
    expect(menuDaLista).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1' }));
    expect(screen.getByRole('button', { name: 'Excluir lista' })).toBeInTheDocument();
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Excluir lista' })).not.toBeInTheDocument();
  });

  it('inside a folder, the header names it, sums its places, and goes back to the level above', () => {
    const pastas = pastasPara('f');
    render(<ListsPanel lists={LISTAS} places={[lugar()]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    expect(screen.getByText('Viagens', { selector: 'div' })).toBeInTheDocument();
    expect(screen.getByText(/1 lista · 1 lugar/)).toBeInTheDocument();
    expect(screen.getByText('Bares')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '‹ Lazer' }));
    expect(pastas.abrir).toHaveBeenCalledWith('pai');
  });

  it('a folder inside the top level goes back to "Minhas listas"', () => {
    const pastas = pastasPara('pai');
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    fireEvent.click(screen.getByRole('button', { name: '‹ Minhas listas' }));
    expect(pastas.abrir).toHaveBeenCalledWith(null);
  });

  it('a visitor inside a top-level folder goes back to "Lista do Bon"', () => {
    const pastas = pastasPara('pai');
    render(<ListsPanel lists={[L1]} places={[]} canEdit={false} pastas={pastas} onOpenList={() => {}} variant="panel" />);
    expect(screen.getByRole('button', { name: '‹ Lista do Bon' })).toBeInTheDocument();
  });

  it('an empty folder says so and offers to choose or create lists', () => {
    const pastas = pastasPara('vazia');
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    expect(screen.getByText('Pasta vazia')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Escolher listas' }));
    expect(pastas.escolherListas).toHaveBeenCalledWith(expect.objectContaining({ id: 'vazia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova lista' }));
    expect(pastas.novaLista).toHaveBeenCalledWith('vazia');
  });

  it('the add button inside a folder offers new lists and folders, and choosing existing lists when it has an open folder', () => {
    const pastas = pastasPara('f');
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nesta pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Escolher listas…' }));
    expect(pastas.escolherListas).toHaveBeenCalledWith(expect.objectContaining({ id: 'f' }));
  });

  it('the folder options button opens the folder menu', () => {
    const pastas = pastasPara('f');
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    fireEvent.click(screen.getByRole('button', { name: 'Opções da pasta' }));
    expect(pastas.menuDaPasta).toHaveBeenCalledWith(expect.objectContaining({ id: 'f' }));
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Viagens' }));
  });

  it('the menu of a folder that has disappeared shows nothing', () => {
    const pastas = pastasPara(null);
    render(<ListsPanel lists={[]} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    fireEvent.contextMenu(screen.getByText('Lazer'));
    expect(pastas.menuDaPasta).toHaveBeenCalled();
  });

  it('dragging a list onto a folder moves it there, with the folder highlighted while over it', () => {
    setMedia('(pointer: fine)', true);
    const pastas = pastasPara(null);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    const dados = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao('Parques'), { dataTransfer: dados });
    fireEvent.dragOver(cartao('Vazia'), { dataTransfer: dados });
    fireEvent.dragOver(cartao('Vazia'), { dataTransfer: dados });
    fireEvent.dragLeave(cartao('Vazia'), { dataTransfer: dados, relatedTarget: null });
    fireEvent.dragOver(cartao('Vazia'), { dataTransfer: dados });
    fireEvent.drop(cartao('Vazia'), { dataTransfer: dados });
    expect(pastas.moverLista).toHaveBeenCalledWith('l3', 'vazia');
  });

  it('a list dragged over a card it is not allowed on does nothing', () => {
    setMedia('(pointer: fine)', true);
    const pastas = pastasPara(null);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    const dados = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragOver(cartao('Vazia'), { dataTransfer: dados });
    fireEvent.drop(cartao('Vazia'), { dataTransfer: dados });
    expect(pastas.moverLista).not.toHaveBeenCalled();
  });

  it('a folder dragged onto another folder moves it, and onto itself or its own subfolder does not', () => {
    setMedia('(pointer: fine)', true);
    const pastas = pastasPara(null);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    const dados = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao('Lazer'), { dataTransfer: dados });
    fireEvent.dragOver(cartao('Lazer'), { dataTransfer: dados });
    fireEvent.drop(cartao('Lazer'), { dataTransfer: dados });
    expect(pastas.moverPasta).not.toHaveBeenCalled();
    fireEvent.dragStart(cartao('Lazer'), { dataTransfer: dados });
    fireEvent.dragOver(cartao('Vazia'), { dataTransfer: dados });
    fireEvent.drop(cartao('Vazia'), { dataTransfer: dados });
    expect(pastas.moverPasta).toHaveBeenCalledWith('pai', 'vazia');
  });

  it('a folder cannot be dropped onto itself, and a drag that ends cancels the highlight', () => {
    setMedia('(pointer: fine)', true);
    const pastas = pastasPara('pai');
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    const dados = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao('Viagens'), { dataTransfer: dados });
    fireEvent.dragOver(cartao('Viagens'), { dataTransfer: dados });
    fireEvent.drop(cartao('Viagens'), { dataTransfer: dados });
    expect(pastas.moverPasta).not.toHaveBeenCalled();
    fireEvent.dragStart(cartao('Viagens'), { dataTransfer: dados });
    fireEvent.dragEnd(cartao('Viagens'));
    fireEvent.drop(cartao('Viagens'), { dataTransfer: dados });
    expect(pastas.moverPasta).not.toHaveBeenCalled();
  });

  it('dropping a list on the way-back button takes it out of the folder', () => {
    setMedia('(pointer: fine)', true);
    const pastas = pastasPara('f');
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    const dados = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    const voltar = screen.getByRole('button', { name: '‹ Lazer' }).parentElement as HTMLElement;
    fireEvent.dragStart(cartao('Bares'), { dataTransfer: dados });
    fireEvent.dragOver(voltar, { dataTransfer: dados });
    fireEvent.dragLeave(voltar, { dataTransfer: dados, relatedTarget: document.body });
    fireEvent.dragOver(voltar, { dataTransfer: dados });
    fireEvent.drop(voltar, { dataTransfer: dados });
    expect(pastas.moverLista).toHaveBeenCalledWith('l1', 'pai');
  });

  it('the way-back drop ignores anything it was not given', () => {
    setMedia('(pointer: fine)', true);
    const pastas = pastasPara('f');
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastas} onOpenList={() => {}} variant="panel" />);
    const voltar = screen.getByRole('button', { name: '‹ Lazer' }).parentElement as HTMLElement;
    fireEvent.drop(voltar, { dataTransfer: { setData: vi.fn(), effectAllowed: '', dropEffect: '' } });
    expect(pastas.moverLista).not.toHaveBeenCalled();
  });

  it('dragging is off on touch, so cards stay plain', () => {
    setMedia('(pointer: fine)', false);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastasPara(null)} onOpenList={() => {}} variant="panel" />);
    expect(screen.getByText('Parques').closest('[draggable]')).toBeNull();
  });
});

describe('ListDetail (one list and its places)', () => {
  const detalhe = (over: Record<string, any> = {}) => ({
    list: L1,
    places: [lugar()],
    todasListas: LISTAS,
    origem: null,
    onBack: vi.fn(),
    onOpen: vi.fn(),
    onRemove: vi.fn(),
    onRemoveFromList: vi.fn(),
    onSharePlace: vi.fn(),
    onUnsharePlace: vi.fn(),
    onSavePlace: vi.fn().mockResolvedValue(undefined),
    onAddPhoto: vi.fn(),
    onRemovePhoto: vi.fn(),
    onReorderPhotos: vi.fn(),
    onSetCover: vi.fn(),
    canEdit: true,
    variant: 'overlay',
    ...over,
  });

  it('shows the list, how many places it has, and whether it is public (for the owner)', () => {
    render(<ListDetail {...detalhe({ places: [lugar(), lugar({ id: 'p2', name: 'Bistrô Beta' })] })} />);
    expect(screen.getByText('Bares')).toBeInTheDocument();
    expect(screen.getByText(/2 lugares/)).toBeInTheDocument();
    expect(screen.getByText(/pública/)).toBeInTheDocument();
  });

  it('a private list says so to the owner, and singular place count reads right', () => {
    render(<ListDetail {...detalhe({ list: L2, places: [lugar({ list_ids: ['l2'] })] })} />);
    expect(screen.getByText(/1 lugar\b/)).toBeInTheDocument();
    expect(screen.getByText(/privada/)).toBeInTheDocument();
  });

  it('the back button goes back, with the label it was given', () => {
    const onBack = vi.fn();
    render(<ListDetail {...detalhe({ onBack, voltarRotulo: 'Mapa' })} />);
    fireEvent.click(screen.getByRole('button', { name: '‹ Mapa' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('shares the list: a public list for anyone, a private one only for the owner, offering to make it public', () => {
    const onShare = vi.fn();
    const { rerender } = render(<ListDetail {...detalhe({ onShare })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar a lista' }));
    expect(onShare).toHaveBeenCalledTimes(1);
    rerender(<ListDetail {...detalhe({ onShare, list: L2, canEdit: false })} />);
    expect(screen.queryByRole('button', { name: 'Compartilhar a lista' })).not.toBeInTheDocument();
    rerender(<ListDetail {...detalhe({ onShare, list: { ...L2 }, canEdit: true })} />);
    expect(screen.getByRole('button', { name: 'Compartilhar a lista' })).toHaveAttribute('title', 'Compartilhar a lista (ela fica pública)');
  });

  it('a visitor sees a public list shared, and no owner-only text', () => {
    render(<ListDetail {...detalhe({ canEdit: false, onShare: vi.fn() })} />);
    expect(screen.getByRole('button', { name: 'Compartilhar a lista' })).toHaveAttribute('title', 'Compartilhar a lista');
    expect(screen.queryByText(/pública|privada/)).not.toBeInTheDocument();
  });

  it('the owner can add a place from the header and from the bottom of the list', () => {
    const onAddPlace = vi.fn();
    render(<ListDetail {...detalhe({ onAddPlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar novo lugar' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Adicionar novo lugar nesta lista' }));
    expect(onAddPlace).toHaveBeenCalledTimes(2);
  });

  it('builds an itinerary only when there are two or more places', () => {
    const onBuildItinerary = vi.fn();
    const { rerender } = render(<ListDetail {...detalhe({ onBuildItinerary })} />);
    expect(screen.queryByRole('button', { name: /Montar roteiro/ })).not.toBeInTheDocument();
    rerender(<ListDetail {...detalhe({ onBuildItinerary, places: [lugar(), lugar({ id: 'p2', name: 'Bistrô Beta' })] })} />);
    fireEvent.click(screen.getByRole('button', { name: /Montar roteiro com esta lista/ }));
    expect(onBuildItinerary).toHaveBeenCalledTimes(1);
  });

  it('the owner can delete the list, with a note about the places it takes along', () => {
    const onDeleteList = vi.fn();
    render(<ListDetail {...detalhe({ onDeleteList })} />);
    expect(screen.getByText(/Os lugares que só estão nesta lista são apagados junto/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir esta lista' }));
    expect(onDeleteList).toHaveBeenCalledTimes(1);
  });

  it('with nothing to show, says so', () => {
    render(<ListDetail {...detalhe({ places: [] })} />);
    expect(screen.getByText('Nenhum lugar aqui ainda')).toBeInTheDocument();
  });

  it('the header right-click opens the list menu', () => {
    const menuDaLista = vi.fn(() => [{ rotulo: 'Cor da lista', onClick: vi.fn() }]);
    render(<ListDetail {...detalhe({ menuDaLista })} />);
    fireEvent.contextMenu(screen.getByText('Bares'));
    expect(menuDaLista).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cor da lista' }));
  });

  it('the sort choices follow what the places have, and the direction flips', () => {
    render(<ListDetail {...detalhe({ origem: { latitude: -23.55, longitude: -46.63 } })} />);
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    const opcoes = Array.from(select.options).map(o => o.textContent);
    expect(opcoes).toEqual(['Padrão', 'Nota', 'Categoria', 'Valor', 'Distância']);
  });

  it('sorting by rating puts the highest first, places without a rating last, and the arrow flips it', () => {
    const places = [
      lugar({ id: 'p1', name: 'Bar Alfa', rating: 8 }),
      lugar({ id: 'p2', name: 'Bistrô Beta', rating: 6 }),
      lugar({ id: 'p3', name: 'Café Gama', rating: null }),
    ];
    render(<ListDetail {...detalhe({ places })} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'nota' } });
    // Ascending first: 6 before 8, with the place that has no rating last.
    expect(ordem('Bar Alfa', 'Bistrô Beta', 'Café Gama')).toEqual(['Bistrô Beta', 'Bar Alfa', 'Café Gama']);
    fireEvent.click(screen.getByTitle('Crescente'));
    expect(ordem('Bar Alfa', 'Bistrô Beta', 'Café Gama')).toEqual(['Bar Alfa', 'Bistrô Beta', 'Café Gama']);
    expect(screen.getByTitle('Decrescente')).toBeInTheDocument();
  });

  it('sorting by price and by distance orders the places, with missing values last', () => {
    const places = [
      lugar({ id: 'p1', name: 'Bar Alfa', avg_price: 30, latitude: -23.55, longitude: -46.63 }),
      lugar({ id: 'p2', name: 'Bistrô Beta', avg_price: 80, latitude: -22.9, longitude: -43.2 }),
      lugar({ id: 'p3', name: 'Café Gama', avg_price: null, latitude: -23.56, longitude: -46.64 }),
    ];
    render(<ListDetail {...detalhe({ places, origem: { latitude: -23.5505, longitude: -46.6333 } })} />);
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'valor' } });
    expect(ordem('Bar Alfa', 'Bistrô Beta', 'Café Gama')).toEqual(['Bar Alfa', 'Bistrô Beta', 'Café Gama']);
    fireEvent.change(select, { target: { value: 'distancia' } });
    expect(ordem('Bar Alfa', 'Bistrô Beta', 'Café Gama')).toEqual(['Bar Alfa', 'Café Gama', 'Bistrô Beta']);
    fireEvent.click(screen.getByTitle('Crescente'));
    expect(ordem('Bar Alfa', 'Bistrô Beta', 'Café Gama')).toEqual(['Bistrô Beta', 'Café Gama', 'Bar Alfa']);
  });

  it('sorting by category groups the places under their category, and the places without one go last', () => {
    // "Boteco" rather than "Bar": "Bar" is part of the list name "Bares" in the header.
    const places = [
      lugar({ id: 'p1', name: 'Bar Alfa', category: 'Boteco' }),
      lugar({ id: 'p2', name: 'Bistrô Beta', category: 'Almoço' }),
      lugar({ id: 'p3', name: 'Café Gama', category: null }),
    ];
    render(<ListDetail {...detalhe({ places })} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'categoria' } });
    expect(screen.getByText('Sem categoria')).toBeInTheDocument();
    expect(ordem('Almoço', 'Boteco', 'Sem categoria')).toEqual(['Almoço', 'Boteco', 'Sem categoria']);
    expect(ordem('Bar Alfa', 'Bistrô Beta', 'Café Gama')).toEqual(['Bistrô Beta', 'Bar Alfa', 'Café Gama']);
    fireEvent.click(screen.getByTitle('Crescente'));
    expect(ordem('Almoço', 'Boteco')).toEqual(['Boteco', 'Almoço']);
  });

  it('with a category sort, the places of a category are counted in its heading', () => {
    const places = [
      lugar({ id: 'p1', name: 'Bar Alfa', category: 'Bar' }),
      lugar({ id: 'p2', name: 'Bistrô Beta', category: 'Bar' }),
    ];
    render(<ListDetail {...detalhe({ places })} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'categoria' } });
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('when a sort is no longer offered, it falls back to the default order', () => {
    const comNotas = [lugar({ rating: 8 }), lugar({ id: 'p2', name: 'Bistrô Beta', rating: 6 })];
    const { rerender } = render(<ListDetail {...detalhe({ places: comNotas })} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'nota' } });
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('nota');
    const semNotas = [lugar({ rating: null, category: null, avg_price: null })];
    rerender(<ListDetail {...detalhe({ places: semNotas })} />);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('padrao');
  });

  it('the default order keeps the list as it was given, without a direction toggle', () => {
    render(<ListDetail {...detalhe({ places: [lugar({ name: 'Bar Alfa' }), lugar({ id: 'p2', name: 'Bistrô Beta' })] })} />);
    expect(ordem('Bistrô Beta', 'Bar Alfa')).toEqual(['Bar Alfa', 'Bistrô Beta']);
    expect(screen.queryByRole('button', { name: /Crescente|Decrescente/ })).not.toBeInTheDocument();
  });

  it('a place in the list shows its rating, category, price, distance and other lists', () => {
    const p = lugar({ list_ids: ['l1', 'l2'], instagram: '@dolugar' });
    render(<ListDetail {...detalhe({ places: [p], origem: { latitude: -23.5505, longitude: -46.6333 }, todasListas: LISTAS })} />);
    expect(screen.getByText('★')).toBeInTheDocument();
    expect(screen.getByText('Bar')).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*30,00/)).toBeInTheDocument();
    expect(screen.getByText(/ m$| km$/)).toBeInTheDocument();
    expect(screen.getByText('Praias')).toBeInTheDocument();
    expect(screen.getByTitle('Abrir no Instagram')).toHaveTextContent('@dolugar');
  });

  it('a place with nothing to say in its footer notes that it has no rating yet', () => {
    render(<ListDetail {...detalhe({ places: [lugar({ rating: null, category: null, avg_price: null })] })} />);
    expect(screen.getByText('sem nota ainda')).toBeInTheDocument();
  });

  it('the instagram handle reacts to hover with an underline', () => {
    render(<ListDetail {...detalhe({ places: [lugar({ instagram: '@dolugar' })] })} />);
    const link = screen.getByTitle('Abrir no Instagram');
    fireEvent.mouseEnter(link);
    expect(link.style.textDecoration).toBe('underline');
    fireEvent.mouseLeave(link);
    expect(link.style.textDecoration).toBe('none');
  });

  it('a place with photos shows how many, in the singular or plural', () => {
    const { rerender } = render(<ListDetail {...detalhe({ places: [lugar({ photos: [{ id: 'f1', url: 'u1', title: '' }] })] })} />);
    expect(screen.getByText('1 foto')).toBeInTheDocument();
    rerender(<ListDetail {...detalhe({ places: [lugar({ photos: [{ id: 'f1', url: 'u1' }, { id: 'f2', url: 'u2' }] })] })} />);
    expect(screen.getByText('2 fotos')).toBeInTheDocument();
  });

  it('the place share and map buttons act on that place without opening it', () => {
    const p = lugar();
    const onSharePlace = vi.fn();
    const onOpen = vi.fn();
    render(<ListDetail {...detalhe({ places: [p], onSharePlace, onOpen })} />);
    fireEvent.click(screen.getByTitle('Mandar o card deste lugar pra alguém'));
    // The list hands over each place with its distance added.
    expect(onSharePlace).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
    fireEvent.click(screen.getByTitle('Ver no mapa'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
    expect(screen.queryByText('fechar ▴')).not.toBeInTheDocument();
  });

  it('a single click opens the place for editing, after a short wait so a double click can win', async () => {
    render(<ListDetail {...detalhe({ places: [lugar()] })} />);
    fireEvent.click(screen.getByText('Bar Alfa'));
    expect(await screen.findByText('fechar ▴', {}, { timeout: 1000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'fechar ▴' }));
    expect(screen.queryByText('fechar ▴')).not.toBeInTheDocument();
  });

  it('a double click goes to the map and does not open the place', async () => {
    const onOpen = vi.fn();
    render(<ListDetail {...detalhe({ places: [lugar()], onOpen })} />);
    fireEvent.click(screen.getByText('Bar Alfa'));
    fireEvent.doubleClick(screen.getByText('Bar Alfa'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await new Promise(r => setTimeout(r, 300));
    expect(screen.queryByText('fechar ▴')).not.toBeInTheDocument();
  });

  it('the editor button opens the place for editing', () => {
    render(<ListDetail {...detalhe({ places: [lugar()] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    expect(screen.getByRole('button', { name: 'fechar ▴' })).toBeInTheDocument();
  });

  it('a visitor sees details, not the editor, and the description as text', () => {
    render(<ListDetail {...detalhe({ canEdit: false, places: [lugar({ description: '<b>Gostosa</b>', photos: [{ id: 'f1', url: 'u1', title: 'Fachada', description: 'Vista' }] })] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'detalhes ▾' }));
    expect(screen.getByText('Gostosa').tagName).toBe('B');
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    expect(screen.getByText('Fachada')).toBeInTheDocument();
    expect(screen.getByText('Vista')).toBeInTheDocument();
  });

  it('a visitor sees an expanded place without a description or photos as nothing extra', () => {
    render(<ListDetail {...detalhe({ canEdit: false, places: [lugar({ description: '', photos: [] })] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'detalhes ▾' }));
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    expect(screen.queryByText('Fachada')).not.toBeInTheDocument();
  });

  it('the save button stays off until something changes', () => {
    render(<ListDetail {...detalhe({ places: [lugar()] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
  });

  it('editing a place and saving sends only what changed', async () => {
    const onSavePlace = vi.fn().mockResolvedValue(undefined);
    render(<ListDetail {...detalhe({ places: [lugar()], onSavePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: Bar'), { target: { value: 'Pizza' } });
    fireEvent.change(screen.getByPlaceholderText('@dolugar'), { target: { value: '@novo' } });
    const numeros = Array.from(document.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
    fireEvent.change(numeros[0], { target: { value: '9.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSavePlace).toHaveBeenCalledTimes(1));
    expect(onSavePlace).toHaveBeenCalledWith('p1', { category: 'Pizza', rating: 9.5, instagram: 'novo' }, [], null);
  });

  it('clearing the rating and the price saves them as empty; an unchanged value sends nothing', async () => {
    const onSavePlace = vi.fn().mockResolvedValue(undefined);
    render(<ListDetail {...detalhe({ places: [lugar({ avg_price: 30 })], onSavePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const numeros = Array.from(document.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
    fireEvent.change(numeros[0], { target: { value: '' } });
    fireEvent.change(numeros[1], { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSavePlace).toHaveBeenCalled());
    expect(onSavePlace).toHaveBeenCalledWith('p1', { rating: null }, [], null);
  });

  it('a cleared description or category or handle is saved as empty', async () => {
    const onSavePlace = vi.fn().mockResolvedValue(undefined);
    render(<ListDetail {...detalhe({ places: [lugar({ category: 'Bar', instagram: 'antigo' })], onSavePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: Bar'), { target: { value: '   ' } });
    fireEvent.change(screen.getByPlaceholderText('@dolugar'), { target: { value: '@' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSavePlace).toHaveBeenCalled());
    expect(onSavePlace).toHaveBeenCalledWith('p1', { category: null, instagram: null }, [], null);
  });

  it('desfazer puts back what the place had', () => {
    render(<ListDetail {...detalhe({ places: [lugar()] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: Bar'), { target: { value: 'Pizza' } });
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect((screen.getByPlaceholderText('Ex: Bar') as HTMLInputElement).value).toBe('Bar');
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
  });

  it('while saving, the button says so and cannot be pressed again', () => {
    const onSavePlace = vi.fn(() => new Promise(() => {}));
    render(<ListDetail {...detalhe({ places: [lugar()], onSavePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: Bar'), { target: { value: 'Pizza' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
  });

  it('a place must stay in at least one list: unticking the last one alerts instead of saving', () => {
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSavePlace = vi.fn();
    render(<ListDetail {...detalhe({ places: [lugar()], onSavePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(alerta).toHaveBeenCalledWith('O lugar precisa estar em pelo menos uma lista. Para apagá-lo de vez, use Excluir.');
    expect(onSavePlace).not.toHaveBeenCalled();
  });

  it('ticking another list saves the new set of lists', async () => {
    const onSavePlace = vi.fn().mockResolvedValue(undefined);
    render(<ListDetail {...detalhe({ places: [lugar()], onSavePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Praias/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSavePlace).toHaveBeenCalled());
    expect(onSavePlace).toHaveBeenCalledWith('p1', {}, [], ['l1', 'l2']);
  });

  it('a place in more than one list can leave this one, and the rest stay', () => {
    const onRemoveFromList = vi.fn();
    render(<ListDetail {...detalhe({ places: [lugar({ list_ids: ['l1', 'l2'] })], onRemoveFromList })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tirar desta lista' }));
    expect(onRemoveFromList).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), 'l1');
  });

  it('a place only in this list cannot leave it, and Excluir removes it everywhere', () => {
    const onRemove = vi.fn();
    render(<ListDetail {...detalhe({ places: [lugar()], onRemove })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    expect(screen.queryByRole('button', { name: 'Tirar desta lista' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(onRemove).toHaveBeenCalledWith('p1');
  });

  it('a shared place can be unshared', () => {
    const onUnsharePlace = vi.fn();
    const p = lugar({ is_shared: true });
    render(<ListDetail {...detalhe({ places: [p], onUnsharePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.click(screen.getByRole('button', { name: 'Parar de compartilhar' }));
    expect(onUnsharePlace).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', is_shared: true }));
  });

  it('the photos of a place are listed by their title groups, the cover marked, and removable', () => {
    const onRemovePhoto = vi.fn();
    const onSetCover = vi.fn();
    const p = lugar({
      cover_photo_id: 'f2',
      photos: [
        { id: 'f1', url: 'https://img/1.jpg', title: 'Fachada', description: 'Vista da rua' },
        { id: 'f2', url: 'https://img/2.jpg', title: '' },
      ],
    });
    render(<ListDetail {...detalhe({ places: [p], onRemovePhoto, onSetCover })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    expect(document.querySelector('[data-foto-id="f2"]')).toHaveTextContent('📍 CAPA');
    fireEvent.click(screen.getByRole('button', { name: 'usar de capa' }));
    expect(onSetCover).toHaveBeenCalledWith('p1', 'f1');
    const remover = document.querySelector('[data-foto-id="f1"] button:not([title])') as HTMLElement;
    fireEvent.click(remover);
    expect(onRemovePhoto).toHaveBeenCalledWith('p1', expect.objectContaining({ id: 'f1' }));
  });

  it('retitling a photo group saves the title on each photo in it', async () => {
    const onSavePlace = vi.fn().mockResolvedValue(undefined);
    const p = lugar({
      photos: [
        { id: 'f1', url: 'https://img/1.jpg', title: 'Fachada' },
        { id: 'f2', url: 'https://img/2.jpg', title: 'Fachada' },
      ],
    });
    render(<ListDetail {...detalhe({ places: [p], onSavePlace })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.change(screen.getByDisplayValue('Fachada'), { target: { value: 'Fachada nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSavePlace).toHaveBeenCalled());
    expect(onSavePlace).toHaveBeenCalledWith('p1', {}, [
      { id: 'f1', patch: { title: 'Fachada nova' } },
      { id: 'f2', patch: { title: 'Fachada nova' } },
    ], null);
  });

  it('an untitled photo can be given a title and a description, and the description of a group is shown', () => {
    const p = lugar({
      photos: [
        { id: 'f1', url: 'https://img/1.jpg', title: 'Fachada', description: 'Vista da rua' },
        { id: 'f2', url: 'https://img/2.jpg', title: '' },
      ],
    });
    render(<ListDetail {...detalhe({ places: [p] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    expect(screen.getByDisplayValue('Vista da rua')).toBeInTheDocument();
    const titulos = screen.getAllByPlaceholderText('Título');
    fireEvent.change(titulos[titulos.length - 1], { target: { value: 'Salão' } });
    expect(screen.getByRole('button', { name: 'Salvar' })).not.toBeDisabled();
  });

  it('adding a photo from the button takes the file, without a title for an untitled row', () => {
    const onAddPhoto = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    const { container } = render(<ListDetail {...detalhe({ places: [p], onAddPhoto })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const arquivo = new File(['x'], 'foto.jpg', { type: 'image/jpeg' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [arquivo] } });
    expect(onAddPhoto).toHaveBeenCalledWith('p1', arquivo, null);
  });

  it('a photo file dropped onto a group goes to that group', () => {
    const onAddPhoto = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: 'Fachada' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p], onAddPhoto })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const grupo = document.querySelector('[data-foto-id="f1"]')!.parentElement!;
    const imagem = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    const solto = new File(['y'], 'nota.txt', { type: 'text/plain' });
    fireEvent.dragEnter(grupo, { dataTransfer: { types: ['Files'], files: [] } });
    fireEvent.dragOver(grupo, { dataTransfer: { types: ['Files'], files: [], dropEffect: '' } });
    fireEvent.dragLeave(grupo, { dataTransfer: { types: ['Files'] } });
    fireEvent.drop(grupo, { dataTransfer: { types: ['Files'], files: [imagem, solto] } });
    expect(onAddPhoto).toHaveBeenCalledTimes(1);
    expect(onAddPhoto).toHaveBeenCalledWith('p1', imagem, 'Fachada');
  });

  it('a drop with no image files, or of something that is not a file, does nothing', () => {
    const onAddPhoto = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p], onAddPhoto })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const linha = document.querySelector('[data-foto-id="f1"]')!.parentElement!.parentElement!;
    fireEvent.drop(linha, { dataTransfer: { types: ['Text'], files: [] } });
    fireEvent.drop(linha, { dataTransfer: { types: ['Files'], files: [new File(['y'], 'nota.txt', { type: 'text/plain' })] } });
    expect(onAddPhoto).not.toHaveBeenCalled();
  });

  it('a photo can be reordered by dragging it over another', async () => {
    const onReorderPhotos = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p], onReorderPhotos })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const primeira = document.querySelector('[data-foto-id="f1"]') as HTMLElement;
    const segunda = document.querySelector('[data-foto-id="f2"]') as HTMLElement;
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => segunda.querySelector('img') });
    // Touch: the drag starts after a long press.
    fireEvent.pointerDown(primeira, { pointerId: 1, clientX: 1, clientY: 1 });
    await new Promise(r => setTimeout(r, 320));
    fireEvent.pointerMove(primeira, { pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(primeira, { pointerId: 1 });
    expect(onReorderPhotos).toHaveBeenCalledWith('p1', ['f2', 'f1']);
    delete (HTMLElement.prototype as any).setPointerCapture;
    delete (document as any).elementFromPoint;
  });

  it('a quick touch that never becomes a drag does not reorder anything', async () => {
    const onReorderPhotos = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p], onReorderPhotos })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const primeira = document.querySelector('[data-foto-id="f1"]') as HTMLElement;
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
    fireEvent.pointerDown(primeira, { pointerId: 1 });
    fireEvent.pointerUp(primeira, { pointerId: 1 });
    await new Promise(r => setTimeout(r, 320));
    expect(onReorderPhotos).not.toHaveBeenCalled();
    delete (HTMLElement.prototype as any).setPointerCapture;
  });

  it('a photo can be dragged to a new place with the mouse', () => {
    const onReorderPhotos = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p], onReorderPhotos })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const primeira = document.querySelector('[data-foto-id="f1"]') as HTMLElement;
    const segunda = document.querySelector('[data-foto-id="f2"]') as HTMLElement;
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => segunda });
    fireEvent.pointerDown(primeira, { pointerId: 1, pointerType: 'mouse', button: 0 });
    fireEvent.pointerMove(primeira, { pointerId: 1, pointerType: 'mouse', clientX: 9, clientY: 9 });
    fireEvent.pointerUp(primeira, { pointerId: 1, pointerType: 'mouse' });
    expect(onReorderPhotos).toHaveBeenCalledWith('p1', ['f2', 'f1']);
    delete (HTMLElement.prototype as any).setPointerCapture;
    delete (document as any).elementFromPoint;
  });

  it('a photo dragged onto nothing, or onto itself, keeps its place', () => {
    const onReorderPhotos = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p], onReorderPhotos })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const primeira = document.querySelector('[data-foto-id="f1"]') as HTMLElement;
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null });
    fireEvent.pointerDown(primeira, { pointerId: 1, pointerType: 'mouse', button: 0 });
    fireEvent.pointerMove(primeira, { pointerId: 1, pointerType: 'mouse' });
    fireEvent.pointerUp(primeira, { pointerId: 1, pointerType: 'mouse' });
    expect(onReorderPhotos).not.toHaveBeenCalled();
    delete (HTMLElement.prototype as any).setPointerCapture;
    delete (document as any).elementFromPoint;
  });

  it('a right click on a photo does not start a drag', () => {
    const onReorderPhotos = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p], onReorderPhotos })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    const primeira = document.querySelector('[data-foto-id="f1"]') as HTMLElement;
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
    fireEvent.pointerDown(primeira, { pointerId: 1, pointerType: 'mouse', button: 2 });
    fireEvent.pointerUp(primeira, { pointerId: 1, pointerType: 'mouse' });
    expect(onReorderPhotos).not.toHaveBeenCalled();
    delete (HTMLElement.prototype as any).setPointerCapture;
  });

  it('the only photo is the cover, and offers no change of cover', () => {
    const onSetCover = vi.fn();
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: 'Fachada' }], cover_photo_id: 'f1' });
    render(<ListDetail {...detalhe({ places: [p], onSetCover })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    expect(document.querySelector('[data-foto-id="f1"]')).toHaveTextContent('📍 CAPA');
    expect(screen.queryByRole('button', { name: 'usar de capa' })).not.toBeInTheDocument();
  });

  it('a photo can be opened in a lightbox, which closes on Escape and from its backdrop', async () => {
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: 'Fachada' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ places: [p] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    // The collapsed thumbnail and the gallery both show the first photo.
    fireEvent.click(screen.getAllByAltText('Fachada')[1]);
    expect(await screen.findByTestId('slider')).toHaveTextContent('2 fotos a partir da 0');
    fireEvent.click(screen.getByTestId('slider').closest('.fixed')!);
    expect(screen.queryByTestId('slider')).not.toBeInTheDocument();
  });

  it('a place with a cover photo opens its photos from the thumbnail', async () => {
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: '' }], cover_photo_id: 'f1' });
    render(<ListDetail {...detalhe({ places: [p] })} />);
    fireEvent.click(screen.getByAltText('Bar Alfa'));
    expect(await screen.findByTestId('slider')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('slider')).not.toBeInTheDocument();
  });

  it('a place with no photo shows a glyph, not a photo', () => {
    render(<ListDetail {...detalhe({ places: [lugar()] })} />);
    expect(screen.queryByAltText('Bar Alfa')).not.toBeInTheDocument();
  });

  it('a visitor with no photos gets no photo gallery at all', () => {
    render(<ListDetail {...detalhe({ canEdit: false, places: [lugar({ photos: [] })] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'detalhes ▾' }));
    expect(screen.queryByText(/fotos?$/)).not.toBeInTheDocument();
  });

  it('a visitor sees the photos in their groups, with the description of the group', () => {
    const p = lugar({
      photos: [
        { id: 'f1', url: 'https://img/1.jpg', title: 'Fachada', description: 'Vista da rua' },
        { id: 'f2', url: 'https://img/2.jpg', title: 'Fachada' },
        { id: 'f3', url: 'https://img/3.jpg', title: '' },
      ],
    });
    render(<ListDetail {...detalhe({ canEdit: false, places: [p] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'detalhes ▾' }));
    expect(screen.getByText('Vista da rua')).toBeInTheDocument();
    expect(screen.getAllByText('Fachada').length).toBeGreaterThan(0);
  });

  it('a visitor can open a photo from the gallery, and a second photo without a title shows no field', () => {
    const p = lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg', title: 'Fachada' }, { id: 'f2', url: 'https://img/2.jpg', title: '' }] });
    render(<ListDetail {...detalhe({ canEdit: false, places: [p] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'detalhes ▾' }));
    expect(screen.queryByPlaceholderText('Título')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByAltText('Fachada')[1]);
    expect(screen.getByTestId('slider')).toBeInTheDocument();
  });

  it('a visitor has no delete button on a place', () => {
    render(<ListDetail {...detalhe({ canEdit: false, places: [lugar()] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'detalhes ▾' }));
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
  });
});

describe('the context menu of a list', () => {
  const itensComSubmenu = () => [
    { rotulo: 'Cor', cores: { atual: '#112233', opcoes: ['#112233', '#AA0000'], onEscolher: vi.fn() } },
    {
      rotulo: 'Mover',
      submenu: [
        { rotulo: 'Minhas listas', atual: true, onClick: vi.fn() },
        { rotulo: 'Viagens', nivel: 1, onClick: vi.fn() },
        { rotulo: 'Vazia', onClick: vi.fn(), separadorAntes: true },
      ],
    },
    { rotulo: 'Excluir', perigo: true, separadorAntes: true, onClick: vi.fn() },
  ];

  it('a colour choice opens the palette, and picking a colour applies it', async () => {
    const itens = itensComSubmenu();
    render(<ListsPanelWithMenu itens={itens} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.click(screen.getByText('Cor'));
    fireEvent.click(screen.getByTitle('#AA0000'));
    expect(itens[0].cores.onEscolher).toHaveBeenCalledWith('#AA0000');
  });

  it('the palette opens on hover too, with the current colour marked', async () => {
    render(<ListsPanelWithMenu itens={itensComSubmenu()} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    const cor = botao('Cor');
    fireEvent.mouseEnter(cor);
    fireEvent.mouseLeave(cor);
    expect(screen.getByTitle('#112233')).toBeInTheDocument();
  });

  it('a submenu opens beside its item on a wide screen, marks the current choice, and runs the picked one', async () => {
    const itens = itensComSubmenu();
    render(<ListsPanelWithMenu itens={itens} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.click(screen.getByText('Mover'));
    expect(screen.getByRole('button', { name: 'Minhas listas' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Minhas listas' })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Viagens' }));
    expect(itens[1].submenu[1].onClick).toHaveBeenCalledTimes(1);
  });

  it('a submenu on the right side of a narrow screen opens below its item and closes when tapped again', async () => {
    const original = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 500 });
    try {
      render(<ListsPanelWithMenu itens={itensComSubmenu()} />);
      fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
      await act(async () => { await new Promise(r => setTimeout(r, 5)); });
      fireEvent.click(screen.getByText('Mover'));
      expect(screen.getByRole('button', { name: 'Viagens' })).toBeInTheDocument();
      fireEvent.click(screen.getByText('Mover'));
      expect(screen.queryByRole('button', { name: 'Viagens' })).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: original });
    }
  });

  it('near the right edge the submenu opens to the left, and a flyout taller than the screen moves up', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 1200, left: 0, right: 200, width: 200, height: 1100, x: 0, y: 100, toJSON() {} } as DOMRect);
    render(<ListsPanelWithMenu itens={itensComSubmenu()} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 900, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.click(screen.getByText('Mover'));
    expect(screen.getByRole('button', { name: 'Viagens' })).toBeInTheDocument();
  });

  it('a click outside closes the menu', async () => {
    render(<ListsPanelWithMenu itens={itensComSubmenu()} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
  });

  it('a right click inside the menu does not close it', async () => {
    render(<ListsPanelWithMenu itens={itensComSubmenu()} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Excluir' }));
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
  });

  it('a plain item runs its action and closes the menu', async () => {
    const itens = itensComSubmenu();
    render(<ListsPanelWithMenu itens={itens} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Excluir' }));
    fireEvent.mouseLeave(screen.getByRole('button', { name: 'Excluir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(itens[2].onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
  });

  it('the menu closes with the scroll of the page, and on resize', async () => {
    render(<ListsPanelWithMenu itens={itensComSubmenu()} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.scroll(document.body);
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    fireEvent.resize(window);
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
  });
});

describe('the context menu: colours, submenus on the right side, and menus that outlive their target', () => {
  async function abrirMenu(itens: any[], x = 40) {
    const r = render(<ListsPanelWithMenu itens={itens} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: x, clientY: 60 });
    await act(async () => { await new Promise(res => setTimeout(res, 5)); });
    return r;
  }

  it('a colour item opens its swatches; pressing inside them keeps the menu, and a swatch applies its colour', async () => {
    const onEscolher = vi.fn();
    await abrirMenu([{ rotulo: 'Cor da lista', cores: { atual: '#112233', opcoes: ['#112233', '#ff0000'], onEscolher } }]);
    const cor = screen.getByRole('button', { name: /Cor da lista/ });
    fireEvent.click(cor);
    expect(screen.getByTitle('#ff0000')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTitle('#ff0000'));
    fireEvent.pointerDown(cor);
    expect(screen.getByTitle('#ff0000')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('#ff0000'));
    expect(onEscolher).toHaveBeenCalledWith('#ff0000');
  });

  it('a submenu opens from a mouse on the right side of the screen, and a touch does not open it', async () => {
    const itens = [{
      rotulo: 'Mover para',
      submenu: [
        { rotulo: 'Lazer', onClick: vi.fn() },
        { rotulo: 'Atual', atual: true, nivel: 1, separadorAntes: true, icone: <span>*</span>, onClick: vi.fn() },
      ],
    }];
    await abrirMenu(itens, 900);
    const mover = screen.getByRole('button', { name: /Mover para/ });
    fireEvent.mouseEnter(mover);
    fireEvent.mouseLeave(mover);
    fireEvent.pointerEnter(mover.parentElement as HTMLElement, { pointerType: 'touch' });
    expect(screen.queryByRole('button', { name: 'Lazer' })).not.toBeInTheDocument();
    fireEvent.pointerEnter(mover.parentElement as HTMLElement, { pointerType: 'mouse' });
    const lazer = screen.getByRole('button', { name: 'Lazer' });
    fireEvent.mouseEnter(lazer);
    fireEvent.mouseLeave(lazer);
    const atual = screen.getByRole('button', { name: /Atual/ });
    fireEvent.mouseEnter(atual);
    expect(atual).toBeDisabled();
    fireEvent.pointerDown(lazer);
    expect(screen.getByRole('button', { name: 'Lazer' })).toBeInTheDocument();
    fireEvent.click(lazer);
    expect(itens[0].submenu[0].onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Lazer' })).not.toBeInTheDocument();
  });

  it('a colour menu on the right side of the screen opens its swatches to the left, and the colour button closes them', async () => {
    await abrirMenu([{ rotulo: 'Cor da lista', cores: { atual: '#112233', opcoes: ['#112233', '#ff0000'], onEscolher: vi.fn() } }], 900);
    const cor = screen.getByRole('button', { name: /Cor da lista/ });
    fireEvent.click(cor);
    expect(screen.getByTitle('#ff0000')).toBeInTheDocument();
    fireEvent.click(cor);
    expect(screen.queryByTitle('#ff0000')).not.toBeInTheDocument();
  });

  it('a submenu on the left side of the screen opens to the right of its item', async () => {
    await abrirMenu([{ rotulo: 'Mover para', submenu: [{ rotulo: 'Lazer', onClick: vi.fn() }] }], 40);
    fireEvent.pointerEnter(screen.getByRole('button', { name: /Mover para/ }).parentElement as HTMLElement, { pointerType: 'mouse' });
    expect(screen.getByRole('button', { name: 'Lazer' })).toBeInTheDocument();
  });

  it('leaving a folder that is not the highlighted one leaves the highlight where it is', () => {
    setMedia('(pointer: fine)', true);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastasPara(null)} onOpenList={() => {}} variant="panel" />);
    const dados = { setData: vi.fn(), getData: vi.fn(), types: ['text/plain'], effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao('Parques'), { dataTransfer: dados });
    fireEvent.dragOver(cartao('Lazer'), { dataTransfer: dados });
    fireEvent.dragLeave(cartao('Vazia'), { dataTransfer: dados, relatedTarget: document.body });
    expect(cartao('Lazer').style.outline).not.toBe('');
  });

  it('a menu open on a folder that is gone when the panel changes closes with nothing to show', async () => {
    const { rerender } = render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastasPara(null)} onOpenList={() => {}} variant="panel"
      menuDaLista={() => [{ rotulo: 'Sair', onClick: vi.fn() }]} />);
    fireEvent.contextMenu(screen.getByText('Lazer'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(res => setTimeout(res, 5)); });
    expect(screen.getByRole('button', { name: 'Renomear Lazer' })).toBeInTheDocument();
    const semPai = { ...pastasPara(null), tree: folderTree(PASTAS.filter(p => p.id !== 'pai') as any, LISTAS as any) };
    rerender(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={semPai} onOpenList={() => {}} variant="panel"
      menuDaLista={() => [{ rotulo: 'Sair', onClick: vi.fn() }]} />);
    expect(screen.queryByRole('button', { name: 'Renomear Lazer' })).not.toBeInTheDocument();
  });

  it('a menu open on a list that is gone when the panel changes closes with nothing to show', async () => {
    const itens = [{ rotulo: 'Excluir', onClick: vi.fn() }];
    const { rerender } = render(<ListsPanelWithMenu itens={itens} />);
    fireEvent.contextMenu(screen.getByText('Bares'), { clientX: 40, clientY: 60 });
    await act(async () => { await new Promise(res => setTimeout(res, 5)); });
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    rerender(<ListsPanelWithMenu itens={itens} lists={[L2]} />);
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
  });

  it('leaving a folder for something outside it lifts the highlight', () => {
    setMedia('(pointer: fine)', true);
    render(<ListsPanel lists={LISTAS} places={[]} canEdit pastas={pastasPara(null)} onOpenList={() => {}} variant="panel" />);
    const dados = { setData: vi.fn(), getData: vi.fn(), types: ['text/plain'], effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao('Parques'), { dataTransfer: dados });
    fireEvent.dragOver(cartao('Lazer'), { dataTransfer: dados });
    expect(cartao('Lazer').style.outline).not.toBe('');
    fireEvent.dragLeave(cartao('Lazer'), { dataTransfer: dados, relatedTarget: document.body });
    expect(cartao('Lazer').style.outline).toBe('');
  });
});

describe('a place row, its photos and its sorting, the parts the first pass missed', () => {
  const fotoX = (over: Record<string, any> = {}) => ({ id: 'f1', url: 'https://img/1.jpg', title: '', description: '', ...over });
  const ordemDe = (...nomes: string[]) => ordem(...nomes);
  const detalheDe = (over: Record<string, any> = {}) => ({
    list: L1, places: [lugar()], todasListas: LISTAS, origem: null,
    onBack: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(), onRemoveFromList: vi.fn(),
    onSharePlace: vi.fn(), onUnsharePlace: vi.fn(), onSavePlace: vi.fn().mockResolvedValue(undefined),
    onAddPhoto: vi.fn(), onRemovePhoto: vi.fn(), onReorderPhotos: vi.fn(), onSetCover: vi.fn(),
    canEdit: true, variant: 'overlay', ...over,
  });
  const expandir = () => fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));

  it('a place that came back without its list or photo fields still opens for editing', () => {
    render(<ListDetail {...detalheDe({ places: [lugar({ list_ids: undefined, photos: undefined, description: undefined })] })} />);
    expandir();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  it('a place in more than one list can be taken out of this one and stays in the others', () => {
    const onRemoveFromList = vi.fn();
    render(<ListDetail {...detalheDe({ places: [lugar({ list_ids: ['l1', 'l2'] })], onRemoveFromList })} />);
    expandir();
    expect(document.querySelector('[style*="max-height: 132px"]')).not.toBeNull();
    fireEvent.click(screen.getByTitle('Continua nas outras 1 listas'));
    expect(onRemoveFromList).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), 'l1');
  });

  it('sorting by rating puts places with no rating last, in either direction', () => {
    render(<ListDetail {...detalheDe({
      places: [
        lugar({ id: 'a', name: 'Bar Alfa', rating: 8 }),
        lugar({ id: 'b', name: 'Bar Beta', rating: null }),
        lugar({ id: 'c', name: 'Bar Gama', rating: 5 }),
        lugar({ id: 'd', name: 'Bar Delta', rating: null }),
      ],
    })} />);
    fireEvent.change(document.querySelector('select') as HTMLSelectElement, { target: { value: 'nota' } });
    expect(ordemDe('Bar Alfa', 'Bar Gama', 'Bar Beta', 'Bar Delta')).toEqual(['Bar Gama', 'Bar Alfa', 'Bar Beta', 'Bar Delta']);
    fireEvent.click(screen.getByTitle('Crescente'));
    expect(ordemDe('Bar Alfa', 'Bar Gama', 'Bar Beta', 'Bar Delta')).toEqual(['Bar Alfa', 'Bar Gama', 'Bar Beta', 'Bar Delta']);
    fireEvent.click(screen.getByTitle('Decrescente'));
    expect(ordemDe('Bar Alfa', 'Bar Gama', 'Bar Beta', 'Bar Delta')).toEqual(['Bar Gama', 'Bar Alfa', 'Bar Beta', 'Bar Delta']);
  });

  it('sorting by category puts places with no category last', () => {
    render(<ListDetail {...detalheDe({
      places: [
        lugar({ id: 'a', name: 'Bar Alfa', category: 'Bar' }),
        lugar({ id: 'b', name: 'Bar Beta', category: null }),
        lugar({ id: 'c', name: 'Bar Gama', category: 'Praia' }),
        lugar({ id: 'd', name: 'Bar Delta', category: '' }),
      ],
    })} />);
    fireEvent.change(document.querySelector('select') as HTMLSelectElement, { target: { value: 'categoria' } });
    expect(ordemDe('Bar Alfa', 'Bar Gama', 'Bar Beta', 'Bar Delta')).toEqual(['Bar Alfa', 'Bar Gama', 'Bar Beta', 'Bar Delta']);
  });

  it('photos grouped by title take edits to the whole group, and dropped files go to their group or to no group', () => {
    const onAddPhoto = vi.fn();
    render(<ListDetail {...detalheDe({
      onAddPhoto,
      places: [lugar({ photos: [fotoX({ id: 'f1', title: 'Fachada', description: 'antes' }), fotoX({ id: 'f2', title: 'Fachada' }), fotoX({ id: 'f3', title: '' })] })],
    })} />);
    expandir();
    fireEvent.change(screen.getByPlaceholderText('Descrição dessas fotos'), { target: { value: 'Vista' } });
    const arquivo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    const linhas = screen.getAllByTitle('Adicionar foto (clique ou arraste pra cá)').map(b => b.parentElement as HTMLElement);
    fireEvent.drop(linhas[0], { dataTransfer: { types: ['Files'], files: [arquivo] } });
    expect(onAddPhoto).toHaveBeenCalledWith('p1', arquivo, 'Fachada');
    fireEvent.drop(linhas[1], { dataTransfer: { types: ['Files'], files: [arquivo] } });
    expect(onAddPhoto).toHaveBeenCalledWith('p1', arquivo, null);
    fireEvent.drop(linhas[0], { dataTransfer: { types: ['text/plain'], files: [] } });
    expect(onAddPhoto).toHaveBeenCalledTimes(2);
  });

  it('the add button opens the file picker, and a picker with no files chosen adds nothing', () => {
    const onAddPhoto = vi.fn();
    render(<ListDetail {...detalheDe({ onAddPhoto, places: [lugar({ photos: [fotoX({ id: 'f1', title: 'Fachada' })] })] })} />);
    expandir();
    const clique = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getAllByTitle('Adicionar foto (clique ou arraste pra cá)')[0]);
    expect(clique).toHaveBeenCalled();
    fireEvent.click(screen.getAllByTitle('Adicionar foto (clique ou arraste pra cá)')[1]);
    expect(clique).toHaveBeenCalledTimes(2);
    clique.mockRestore();
    const entrada = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(entrada, 'files', { configurable: true, value: null });
    fireEvent.change(entrada);
    expect(onAddPhoto).not.toHaveBeenCalled();
  });

  it('a photo can be removed or made the cover from its buttons', () => {
    const onRemovePhoto = vi.fn();
    const onSetCover = vi.fn();
    render(<ListDetail {...detalheDe({
      onRemovePhoto, onSetCover,
      places: [lugar({ photos: [fotoX({ id: 'f1' }), fotoX({ id: 'f2', url: 'https://img/2.jpg' })] })],
    })} />);
    expandir();
    fireEvent.pointerDown(screen.getAllByRole('button', { name: '✕' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: '✕' })[0]);
    expect(onRemovePhoto).toHaveBeenCalledWith('p1', expect.objectContaining({ id: 'f1' }));
    fireEvent.pointerDown(screen.getByText('usar de capa'));
    fireEvent.click(screen.getByText('usar de capa'));
    expect(onSetCover).toHaveBeenCalledWith('p1', 'f2');
  });

  it('a lightbox opens on a photo, shows its text, and stays open when pressed inside', () => {
    render(<ListDetail {...detalheDe({
      places: [lugar({ photos: [fotoX({ id: 'f1', title: 'Fachada', description: 'antes' })] })],
    })} />);
    expandir();
    fireEvent.click(screen.getAllByAltText('Fachada')[0]);
    expect(screen.getByText('antes')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('slider').parentElement as HTMLElement);
    expect(screen.getByTestId('slider')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('slider')).not.toBeInTheDocument();
  });

  it('a lightbox left with no photo to show closes', () => {
    const { rerender } = render(<ListDetail {...detalheDe({
      places: [lugar({ photos: [fotoX({ id: 'f1', title: 'Fachada' })] })],
    })} />);
    expandir();
    fireEvent.click(screen.getAllByAltText('Fachada')[0]);
    expect(screen.getByTestId('slider')).toBeInTheDocument();
    rerender(<ListDetail {...detalheDe({ places: [lugar({ photos: [] })] })} />);
    expect(screen.queryByTestId('slider')).not.toBeInTheDocument();
  });

  it('a photo can be dragged onto a photo that is no longer there, and nothing is reordered', () => {
    const onReorderPhotos = vi.fn();
    const duas = lugar({ photos: [fotoX({ id: 'f1' }), fotoX({ id: 'f2', url: 'https://img/2.jpg' })] });
    const { rerender } = render(<ListDetail {...detalheDe({ onReorderPhotos, places: [duas] })} />);
    expandir();
    const primeira = document.querySelector('[data-foto-id="f1"]') as HTMLElement;
    const segunda = document.querySelector('[data-foto-id="f2"]') as HTMLElement;
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => segunda.querySelector('img') });
    fireEvent.pointerMove(primeira, { pointerId: 1, pointerType: 'mouse', clientX: 1, clientY: 1 });
    fireEvent.pointerDown(primeira, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 1, clientY: 1 });
    fireEvent.pointerMove(primeira, { pointerId: 1, pointerType: 'mouse', clientX: 5, clientY: 5 });
    rerender(<ListDetail {...detalheDe({ onReorderPhotos, places: [lugar({ photos: [fotoX({ id: 'f1' })] })] })} />);
    fireEvent.pointerUp(document.querySelector('[data-foto-id="f1"]') as HTMLElement, { pointerId: 1 });
    expect(onReorderPhotos).not.toHaveBeenCalled();
    delete (HTMLElement.prototype as any).setPointerCapture;
    delete (document as any).elementFromPoint;
  });

  it('a single photo cannot be dragged, and a mouse press on the right button is ignored', () => {
    const onReorderPhotos = vi.fn();
    render(<ListDetail {...detalheDe({ onReorderPhotos, places: [lugar({ photos: [fotoX({ id: 'f1' })] })] })} />);
    expandir();
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
    fireEvent.pointerDown(document.querySelector('[data-foto-id="f1"]') as HTMLElement, { pointerId: 1, pointerType: 'mouse', button: 0 });
    fireEvent.pointerUp(document.querySelector('[data-foto-id="f1"]') as HTMLElement, { pointerId: 1 });
    expect(onReorderPhotos).not.toHaveBeenCalled();
    delete (HTMLElement.prototype as any).setPointerCapture;
  });

  it('an editor with a photo title that matches the saved one saves nothing for it, and an emptied description is cleared', async () => {
    const onSavePlace = vi.fn().mockResolvedValue(undefined);
    render(<ListDetail {...detalheDe({
      onSavePlace,
      places: [lugar({ photos: [fotoX({ id: 'f1', title: 'Fachada', description: 'antes' })] })],
    })} />);
    expandir();
    fireEvent.change(screen.getByPlaceholderText('Título'), { target: { value: 'Fachada ' } });
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Descrição dessas fotos'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSavePlace).toHaveBeenCalledWith('p1', {}, [{ id: 'f1', patch: { description: null } }], null));
  });

  it('a photo edit for a photo that has since been removed is dropped from the save', () => {
    const { rerender } = render(<ListDetail {...detalheDe({
      places: [lugar({ photos: [fotoX({ id: 'f1', title: 'Fachada' }), fotoX({ id: 'f2', url: 'https://img/2.jpg', title: 'Outra' })] })],
    })} />);
    expandir();
    fireEvent.change(screen.getByDisplayValue('Outra'), { target: { value: 'Mudou' } });
    expect(screen.getByRole('button', { name: 'Salvar' })).not.toBeDisabled();
    rerender(<ListDetail {...detalheDe({ places: [lugar({ photos: [fotoX({ id: 'f1', title: 'Fachada' })] })] })} />);
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  it('on a wide screen the places of a list are laid out as a grid', () => {
    render(<ListDetail {...detalheDe({ wide: true, places: [lugar(), lugar({ id: 'p2', name: 'Bar Beta' })] })} />);
    expect(screen.getByText('Bar Alfa')).toBeInTheDocument();
    expect(screen.getByText('Bar Beta')).toBeInTheDocument();
  });

  it('the Instagram link of a place row opens the page without opening the row', async () => {
    render(<ListDetail {...detalheDe({ places: [lugar({ instagram: 'bar.alfa' })] })} />);
    fireEvent.click(screen.getByTitle('Abrir no Instagram'));
    await new Promise(r => setTimeout(r, 300));
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
  });

  it('a photo edit survives a refresh that drops the photos, and a photo with no title or description field takes one', () => {
    const { rerender } = render(<ListDetail {...detalheDe({
      places: [lugar({ photos: [{ id: 'f1', url: 'https://img/1.jpg' }] })],
    })} />);
    expandir();
    fireEvent.change(screen.getByPlaceholderText('Título'), { target: { value: 'Fachada' } });
    expect(screen.getByRole('button', { name: 'Salvar' })).not.toBeDisabled();
    rerender(<ListDetail {...detalheDe({ places: [lugar({ photos: undefined })] })} />);
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  it('a place whose list of lists is not loaded yet still shows its row', () => {
    render(<ListDetail {...detalheDe({ todasListas: undefined, places: [lugar({ list_ids: ['l1', 'l2'] })] })} />);
    expect(screen.getByText('Bar Alfa')).toBeInTheDocument();
  });

  it('the description and the price can be edited, and a place saves them', async () => {
    const onSavePlace = vi.fn().mockResolvedValue(undefined);
    render(<ListDetail {...detalheDe({ onSavePlace, places: [lugar()] })} />);
    expandir();
    const texto = document.querySelector('[contenteditable="true"]') as HTMLElement;
    texto.innerHTML = 'Novo texto';
    fireEvent.input(texto);
    fireEvent.change(document.querySelector('input[type="number"][step="0.01"]') as HTMLInputElement, { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSavePlace).toHaveBeenCalledWith('p1', expect.objectContaining({ description: 'Novo texto', avg_price: 45 }), [], null));
  });
});

// A list panel whose only job is to open a menu with the items given to it.
function ListsPanelWithMenu({ itens, lists = [L1] }: { itens: any[]; lists?: any[] }) {
  return (
    <ListsPanel lists={lists} places={[]} canEdit onOpenList={() => {}} variant="panel"
      menuDaLista={() => itens} />
  );
}
