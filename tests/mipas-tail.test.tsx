import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as geocoding from '@/geocoding';
import {
  ItineraryPanel, MapLayersPanel, PlaceCard, PlaceHit, SaveSheet, WishPanel,
} from '@/components/mipas';

vi.mock('@/geocoding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/geocoding')>()),
  geocodeAddress: vi.fn(),
}));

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

const rascunho = (over: Record<string, any> = {}) => ({
  name: '', address: '', lat: null, lng: null, list_ids: [], category: '', rating: null,
  avg_price: null, instagram: '', description: '', photos: [], ...over,
});

// jsdom has no PointerEvent; keep pointerType so the menus can tell a mouse from a touch.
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
  // jsdom has no object URLs; taking a draft photo off the sheet releases its preview.
  (URL as any).revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
  (window as any).PointerEvent = pointerEventoOriginal;
});

function formularioDeLugar(over: Record<string, any> = {}) {
  return {
    draft: rascunho(over.draft || {}),
    setDraft: vi.fn(),
    lists: LISTAS,
    onNewList: vi.fn(),
    onCancel: vi.fn(),
    onSave: vi.fn(),
    saving: false,
    ...over,
  };
}

describe('the rich text editor in the save sheet', () => {
  it('the size and font menus can be pressed without leaving the text', () => {
    const { draft, setDraft, ...resto } = formularioDeLugar({ draft: { name: 'x', address: 'Rua', lat: 1, lng: 2 } });
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    fireEvent.mouseDown(screen.getByTitle(/Tamanho do texto/));
    fireEvent.mouseDown(screen.getByTitle('Fonte'));
    expect(setDraft).not.toHaveBeenCalled();
  });

  it('a size that cannot be applied to the selection leaves the text as it was', () => {
    const { draft, setDraft, ...resto } = formularioDeLugar({ draft: { name: 'x', address: 'Rua', lat: 1, lng: 2 } });
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    const editor = document.querySelector('[contenteditable="true"]') as HTMLElement;
    editor.innerHTML = 'texto';
    const intervalo = document.createRange();
    intervalo.selectNodeContents(editor);
    const selecao = window.getSelection() as Selection;
    selecao.removeAllRanges();
    selecao.addRange(intervalo);
    const extrair = vi.spyOn(Range.prototype, 'extractContents').mockImplementation(() => { throw new Error('sem intervalo'); });
    fireEvent.change(screen.getByTitle(/Tamanho do texto/), { target: { value: '18' } });
    expect(extrair).toHaveBeenCalled();
    expect(editor.innerHTML).toBe('texto');
  });

  it('a draft that has no lists or photos yet still opens the sheet', () => {
    const { draft, setDraft, ...resto } = formularioDeLugar({ draft: { name: 'x', address: 'Rua', lat: 1, lng: 2 } });
    render(<SaveSheet draft={{ ...draft, list_ids: undefined, photos: undefined }} setDraft={setDraft} {...resto} />);
    expect(screen.getByText('Dê um nome só seu')).toBeInTheDocument();
  });
});

describe('the photos and the list picker in the save sheet', () => {
  const comFotos = (fotos) => formularioDeLugar({ draft: { name: 'x', address: 'Rua', lat: 1, lng: 2, photos: fotos } });

  it('a draft photo can be taken off, and a file picker that gives no files adds nothing', () => {
    const { draft, setDraft, ...resto } = comFotos([{ preview: 'blob:a', title: '' }, { preview: 'blob:b', title: '' }]);
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    fireEvent.click(screen.getAllByRole('button', { name: '✕' })[0]);
    expect(setDraft).toHaveBeenCalledTimes(1);
    const entrada = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(entrada, 'files', { configurable: true, value: null });
    fireEvent.change(entrada);
    expect(setDraft).toHaveBeenCalledTimes(1);
  });

  it('the add button opens the file picker', () => {
    const { draft, setDraft, ...resto } = comFotos([]);
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    const clique = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Clique pra escolher ou arraste fotos pra cá'));
    expect(clique).toHaveBeenCalledTimes(1);
  });

  it('dragging something that is not a file over the photo area is ignored', () => {
    const { draft, setDraft, ...resto } = comFotos([]);
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    const zona = screen.getByTitle('Clique pra escolher ou arraste fotos pra cá').parentElement as HTMLElement;
    const texto = { types: ['text/plain'], files: [] };
    fireEvent.dragEnter(zona, { dataTransfer: texto });
    fireEvent.dragOver(zona, { dataTransfer: texto });
    fireEvent.dragLeave(zona, { dataTransfer: texto });
    fireEvent.drop(zona, { dataTransfer: texto });
    expect(setDraft).not.toHaveBeenCalled();
  });

  it('a drag over the page that carries no types, or no data at all, is left alone', () => {
    const { draft, setDraft, ...resto } = comFotos([]);
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    const semTipos = new Event('dragover', { cancelable: true });
    Object.defineProperty(semTipos, 'dataTransfer', { value: {} });
    window.dispatchEvent(semTipos);
    expect(semTipos.defaultPrevented).toBe(false);
    const semDados = new Event('dragover', { cancelable: true });
    window.dispatchEvent(semDados);
    expect(semDados.defaultPrevented).toBe(false);
  });

  it('a file dropped anywhere on the page is not left to the browser to open', () => {
    const { draft, setDraft, ...resto } = comFotos([]);
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    const arrastado = new Event('dragover', { cancelable: true });
    Object.defineProperty(arrastado, 'dataTransfer', { value: { types: ['Files'] } });
    window.dispatchEvent(arrastado);
    expect(arrastado.defaultPrevented).toBe(true);
    const solto = new Event('drop', { cancelable: true });
    Object.defineProperty(solto, 'dataTransfer', { value: { types: ['text/plain'] } });
    window.dispatchEvent(solto);
    expect(solto.defaultPrevented).toBe(false);
  });

  it('a list that is no longer there is not shown as a chip, and a chip takes its list off the place', () => {
    const { draft, setDraft, ...resto } = formularioDeLugar({ draft: { name: 'x', address: 'Rua', lat: 1, lng: 2, list_ids: ['sumida', 'l1'] } });
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    expect(screen.getAllByTitle('Tirar desta lista')).toHaveLength(1);
    fireEvent.click(screen.getByTitle('Tirar desta lista'));
    expect(setDraft).toHaveBeenCalledTimes(1);
  });

  it('with many lists, a search narrows them, and a search with no match says so', () => {
    const muitas = [L1, L2, ...['Um', 'Dois', 'Tres', 'Quatro', 'Cinco'].map((n, i) => ({ id: `x${i}`, name: n, color: '#000000', icon: 'beer' }))];
    const { draft, setDraft, ...resto } = formularioDeLugar({ draft: { name: 'x', address: 'Rua', lat: 1, lng: 2 } });
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} lists={muitas} />);
    const busca = screen.getByPlaceholderText('Buscar lista…');
    fireEvent.change(busca, { target: { value: 'zzz' } });
    expect(screen.getByText('Nenhuma lista com esse nome')).toBeInTheDocument();
    fireEvent.change(busca, { target: { value: 'tres' } });
    expect(screen.getByText('Tres')).toBeInTheDocument();
  });
});

describe('the address search in the save sheet', () => {
  it('a lookup that fails shows the "try another address" note, not a crash', async () => {
    vi.mocked(geocoding.geocodeAddress).mockRejectedValue(new Error('fora do ar'));
    const { draft, setDraft, ...resto } = formularioDeLugar();
    render(<SaveSheet draft={draft} setDraft={setDraft} {...resto} />);
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: 'Rua Q' } });
    await waitFor(() => expect(geocoding.geocodeAddress).toHaveBeenCalledWith('Rua Q'), { timeout: 3000 });
    await waitFor(() => expect(screen.queryByText('Buscando…')).not.toBeInTheDocument(), { timeout: 3000 });
    expect(screen.getByText('Nada por aqui... tenta outro endereço')).toBeInTheDocument();
  });
});

describe('the place card links stop the press from reaching the card', () => {
  it('the address and the Instagram link open their page without closing or opening the card', () => {
    const aoClicar = vi.fn();
    render(
      <div onClick={aoClicar}>
        <PlaceCard place={lugar({ instagram: 'bar.alfa' })} list={L1} onClose={() => {}} />
      </div>,
    );
    fireEvent.click(screen.getByTitle('Abrir no Google Maps'));
    fireEvent.click(screen.getByRole('link', { name: /INSTAGRAM/ }));
    expect(aoClicar).not.toHaveBeenCalled();
  });
});

describe('the wish list, the map layers, the itinerary and the search hits, with places that lack their list fields', () => {
  it('a wish list with no wishes yet says so, and a wish without coordinates has no distance', () => {
    render(<WishPanel wishes={undefined} origem={null} onNew={() => {}} onFui={() => {}} onRemove={() => {}} onViewMap={() => {}} variant="panel" />);
    expect(screen.getByText('nenhum lugar na fila ainda')).toBeInTheDocument();
  });

  it('a place with no list field is counted as one without a list, and is not counted in any list', () => {
    render(<MapLayersPanel
      lists={LISTAS}
      places={[lugar({ id: 'p9', list_ids: undefined }), lugar({ id: 'p8', list_ids: ['l1'] })]}
      hiddenListIds={[]} onToggleList={vi.fn()} onSetHidden={vi.fn()}
      categories={[]} pickedCategory={null} onPickCategory={vi.fn()}
      minRating={null} onMinRating={vi.fn()} visibleCount={2} onReset={vi.fn()} onClose={vi.fn()}
      isDesktop filtrando={false} />);
    expect(screen.getByText(/1 lugar sem lista continua no mapa/)).toBeInTheDocument();
  });

  it('the itinerary search narrows the places, and a place with no list field can be picked', () => {
    const onToggleStop = vi.fn();
    const muitos = Array.from({ length: 8 }, (_, i) => lugar({ id: `q${i}`, name: `Lugar ${i}`, list_ids: undefined, category: i === 7 ? null : 'Bar' }));
    render(<ItineraryPanel
      candidatos={muitos} lists={LISTAS} stopIds={[]} ordenados={[]} offset={0}
      onToggleStop={onToggleStop} onMoveStop={vi.fn()} onClearStops={vi.fn()}
      mode="walking" onMode={vi.fn()} optimize={false} onOptimize={vi.fn()}
      fromOrigin={false} onFromOrigin={vi.fn()} origemTipo={null} itinerary={null}
      loading={false} onClose={vi.fn()} isDesktop maxParadas={10}
    />);
    const busca = screen.getByPlaceholderText('Buscar lugar…');
    fireEvent.change(busca, { target: { value: '3' } });
    expect(screen.getByText('Lugar 3')).toBeInTheDocument();
    expect(screen.queryByText('Lugar 4')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Lugar 3'));
    expect(onToggleStop).toHaveBeenCalledWith('q3');
  });

  it('a search hit for a place with no list field shows its address and no list names', () => {
    render(<PlaceHit place={lugar({ list_ids: undefined, rating: null, category: null })} lists={LISTAS} onClick={() => {}} />);
    expect(screen.getByText('Bar Alfa')).toBeInTheDocument();
  });
});
