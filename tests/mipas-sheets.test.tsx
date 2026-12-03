import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as geocoding from '@/geocoding';
import { folderTree } from '@/folders';
import { listColors } from '@/theme';
import {
  Btn, FolderListsSheet, FolderSheet, FolderTile, ListSheet, RichText, SaveSheet,
  gradientForPlace, opcoesDePasta, panelSidePadding, sanitizeRichHtml,
} from '@/components/mipas';

vi.mock('@/geocoding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/geocoding')>()),
  geocodeAddress: vi.fn(),
}));

const rascunho = (over: Record<string, any> = {}) => ({
  name: '',
  address: '',
  lat: null,
  lng: null,
  list_ids: [],
  category: '',
  rating: null,
  avg_price: null,
  instagram: '',
  description: '',
  photos: [],
  ...over,
});

const listas = [
  { id: 'l1', name: 'Bares', color: '#112233', icon: 'beer' },
  { id: 'l2', name: 'Praias', color: '#445566', icon: 'tree-palm' },
];

// The overlay that dims the page behind a sheet: the first child of the sheet's root.
const overlayOf = (container: HTMLElement) => container.firstElementChild!.firstElementChild as HTMLElement;

// jsdom has no text selection, so the rich text tests stand one in: a selection over the
// editor's own content, or a collapsed one, or one over some other element.
function stubSelection(alvo: Node | null, colapsada = false) {
  const range = {
    commonAncestorContainer: alvo,
    extractContents: () => {
      const fragmento = document.createDocumentFragment();
      if (alvo) while ((alvo as HTMLElement).firstChild) fragmento.appendChild((alvo as HTMLElement).firstChild!);
      return fragmento;
    },
    insertNode: (no: Node) => { if (alvo) (alvo as HTMLElement).appendChild(no); },
    selectNodeContents: () => {},
  };
  const selecao = {
    rangeCount: alvo ? 1 : 0,
    isCollapsed: colapsada,
    getRangeAt: () => range,
    removeAllRanges: () => {},
    addRange: () => {},
  };
  Object.defineProperty(window, 'getSelection', { configurable: true, value: () => selecao });
  Object.defineProperty(document, 'createRange', { configurable: true, value: () => ({ selectNodeContents: () => {} }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(geocoding.geocodeAddress).mockResolvedValue([]);
});

afterEach(() => {
  delete (window as any).getSelection;
  delete (document as any).createRange;
  vi.unstubAllGlobals();
});

describe('sanitizeRichHtml', () => {
  it('returns nothing for nothing', () => {
    expect(sanitizeRichHtml('')).toBe('');
    expect(sanitizeRichHtml(undefined as unknown as string)).toBe('');
  });

  it('keeps the allowed formatting and drops every attribute', () => {
    expect(sanitizeRichHtml('<b class="x" onclick="y()">oi</b> <em>tudo</em>')).toBe('<b>oi</b> <em>tudo</em>');
  });

  it('removes scripts and other dangerous elements, with their contents', () => {
    expect(sanitizeRichHtml('antes<script>alert(1)</script><iframe src="x"></iframe>depois')).toBe('antesdepois');
  });

  it('removes comments and anything else that is not an element or text', () => {
    expect(sanitizeRichHtml('a<!-- escondido -->b')).toBe('ab');
  });

  it('unwraps tags that are not allowed and keeps their text', () => {
    expect(sanitizeRichHtml('<a href="http://x">link</a> <h1>titulo</h1>')).toBe('link titulo');
  });

  it('turns a legacy font size into a span with the matching size, and keeps plain text', () => {
    expect(sanitizeRichHtml('<font size="5">grande</font>')).toBe('<span style="font-size: 17px;">grande</span>');
  });

  it('a legacy font without a known size keeps the text in a plain span', () => {
    expect(sanitizeRichHtml('<font size="9">x</font>')).toBe('<span>x</span>');
  });

  it('caps a pixel size at the maximum, and keeps an em size', () => {
    expect(sanitizeRichHtml('<span style="font-size: 80px">muito</span>')).toBe('<span style="font-size: 20px;">muito</span>');
    expect(sanitizeRichHtml('<span style="font-size: 14px">ok</span>')).toBe('<span style="font-size: 14px;">ok</span>');
    expect(sanitizeRichHtml('<span style="font-size: 1.5em">em</span>')).toBe('<span style="font-size: 1.5em;">em</span>');
  });

  it('drops a size it does not recognise', () => {
    expect(sanitizeRichHtml('<span style="font-size: large">x</span>')).toBe('<span>x</span>');
  });

  it('keeps only the fonts from the allowed list, by name', () => {
    expect(sanitizeRichHtml('<span style="font-family: Georgia, serif">a</span>')).toBe('<span style="font-family: Georgia, serif;">a</span>');
    expect(sanitizeRichHtml('<span style="font-family: Wingdings">b</span>')).toBe('<span>b</span>');
  });

  it('a nested formatted tag is cleaned too', () => {
    expect(sanitizeRichHtml('<div><p><u style="color:red">sub</u></p></div>')).toBe('<div><p><u>sub</u></p></div>');
  });
});

describe('RichText', () => {
  it('shows plain text as it is, keeping its line breaks', () => {
    const { container } = render(<RichText html={'linha 1\nlinha 2'} style={{ color: 'red' }} />);
    const div = container.firstElementChild as HTMLElement;
    expect(div.style.whiteSpace).toBe('pre-wrap');
    expect(div.style.color).toBe('red');
    expect(div).toHaveTextContent('linha 1');
  });

  it('shows formatted text with the formatting, and sanitizes it first', () => {
    const { container } = render(<RichText html="<b>forte</b><script>x</script>" />);
    expect(container.querySelector('b')).toHaveTextContent('forte');
    expect(container.innerHTML).not.toContain('script');
  });

  it('handles missing text', () => {
    const { container } = render(<RichText html={undefined as unknown as string} />);
    expect(container.firstElementChild).toBeEmptyDOMElement();
  });
});

describe('Btn', () => {
  it('is a primary or a secondary button, and passes its handler through', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Btn primary onClick={onClick}>Salvar</Btn>);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(onClick).toHaveBeenCalled();
    rerender(<Btn disabled style={{ flex: 1 }}>Cancelar</Btn>);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  });
});

describe('layout helpers', () => {
  it('a wide panel is centered, a narrow one has a fixed side margin', () => {
    expect(panelSidePadding(false)).toBe('20px');
    expect(panelSidePadding(true)).toBe('max(20px, calc((100% - 1160px) / 2))');
  });

  it('a place takes its gradient from its list color, or the pin color with no list', () => {
    expect(gradientForPlace({}, { color: '#000000' })).toBe('linear-gradient(135deg, #00000033, #0000000D)');
    expect(gradientForPlace({}, null)).toBe('linear-gradient(135deg, #FF5C3833, #FF5C380D)');
  });

  it('the folder tile shows a folder icon in its box', () => {
    const { container } = render(<FolderTile size={40} radius={8} />);
    expect(container.firstElementChild).toHaveStyle({ width: '40px' });
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('opcoesDePasta (the "move to" choices)', () => {
  const pastas = [
    { id: 'a', name: 'Viagens', parent_id: null },
    { id: 'b', name: 'Europa', parent_id: 'a' },
    { id: 'c', name: 'Comida', parent_id: null },
  ];
  const arvore = folderTree(pastas as any, [{ id: 'l1', folder_id: 'b' }] as any);

  it('lists the top level first, then every folder as a tree with its depth', () => {
    const onEscolher = vi.fn();
    const opcoes = opcoesDePasta(arvore, { atual: null, onEscolher });
    expect(opcoes[0]).toMatchObject({ rotulo: 'Minhas listas', atual: true });
    expect(opcoes.slice(1, 4).map((o: any) => [o.rotulo, o.nivel])).toEqual([['Viagens', 0], ['Europa', 1], ['Comida', 0]]);
    opcoes[2].onClick();
    expect(onEscolher).toHaveBeenCalledWith('b');
    opcoes[0].onClick();
    expect(onEscolher).toHaveBeenLastCalledWith(null);
  });

  it('marks the folder it is already in, and not the top level', () => {
    const opcoes = opcoesDePasta(arvore, { atual: 'c', onEscolher: () => {} });
    expect(opcoes[0].atual).toBe(false);
    expect(opcoes.find((o: any) => o.rotulo === 'Comida').atual).toBe(true);
  });

  it('leaves out a folder being moved and everything inside it', () => {
    const opcoes = opcoesDePasta(arvore, { atual: null, excluir: 'a', onEscolher: () => {} });
    expect(opcoes.filter(Boolean).map((o: any) => o.rotulo)).toEqual(['Minhas listas', 'Comida']);
  });

  it('adds the "new folder" choice last, when there is one', () => {
    const onNova = vi.fn();
    const opcoes = opcoesDePasta(arvore, { atual: null, onEscolher: () => {}, onNova });
    const ultima = opcoes[opcoes.length - 1];
    expect(ultima).toMatchObject({ rotulo: 'Nova pasta…', separadorAntes: true });
    ultima.onClick();
    expect(onNova).toHaveBeenCalled();
    expect(opcoesDePasta(arvore, { atual: null, onEscolher: () => {} }).some((o: any) => o?.rotulo === 'Nova pasta…')).toBe(false);
  });
});

describe('SaveSheet (a new place or an edit)', () => {
  function renderSave(over: Record<string, any> = {}, props: Record<string, any> = {}) {
    const setDraft = vi.fn();
    const onSave = vi.fn();
    const onCancel = vi.fn();
    const onNewList = vi.fn();
    const r = render(
      <SaveSheet
        draft={rascunho(over)}
        setDraft={setDraft}
        lists={listas}
        onNewList={onNewList}
        onCancel={onCancel}
        onSave={onSave}
        saving={false}
        {...props}
      />,
    );
    return { ...r, setDraft, onSave, onCancel, onNewList };
  }

  it('asks for an address first, when there is no location yet', () => {
    renderSave();
    expect(screen.getByText('Novo lugar')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Rua, praça, avenida…')).toBeInTheDocument();
  });

  it('finds addresses as the user types, and picking one fills the location', async () => {
    vi.mocked(geocoding.geocodeAddress).mockResolvedValue([{ address: 'Rua Silva, 24', lat: -23.5, lng: -46.6 }] as any);
    const { setDraft } = renderSave();
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: 'Rua Silva' } });
    expect(await screen.findByText('Rua Silva, 24', {}, { timeout: 2000 })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Rua Silva, 24'));
    const atualizar = setDraft.mock.calls[0][0];
    expect(atualizar(rascunho())).toMatchObject({ address: 'Rua Silva, 24', lat: -23.5, lng: -46.6 });
  });

  it('shows the searching note, and a note when nothing matches', async () => {
    vi.mocked(geocoding.geocodeAddress).mockResolvedValue([]);
    renderSave();
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: 'nada' } });
    expect(await screen.findByText('Nada por aqui... tenta outro endereço', {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it('a blank address search shows neither note', () => {
    renderSave();
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: '   ' } });
    expect(screen.queryByText(/Buscando/)).toBeNull();
    expect(screen.queryByText(/Nada por aqui/)).toBeNull();
  });

  it('a failed address search shows nothing to pick', async () => {
    vi.mocked(geocoding.geocodeAddress).mockRejectedValue(new Error('offline'));
    renderSave();
    fireEvent.change(screen.getByPlaceholderText('Rua, praça, avenida…'), { target: { value: 'rua' } });
    expect(await screen.findByText('Nada por aqui... tenta outro endereço', {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it('with a location, shows the address and a way to change it', () => {
    const { setDraft } = renderSave({ address: 'Rua Silva, 24', lat: -23.5, lng: -46.6 });
    expect(screen.getByText('Guardar esse lugar')).toBeInTheDocument();
    expect(screen.getByText('Rua Silva, 24')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'trocar' }));
    expect(setDraft.mock.calls[0][0](rascunho({ address: 'x', lat: 1, lng: 2 }))).toMatchObject({ address: '', lat: null, lng: null });
  });

  it('typing the name, category, rating, price, handle and description updates the draft', () => {
    const { setDraft, container } = renderSave({ address: 'x', lat: 1, lng: 2 });
    fireEvent.change(screen.getByPlaceholderText('Ex: "Melhor pastel da cidade"'), { target: { value: 'Pastel' } });
    fireEvent.change(screen.getByPlaceholderText('Ex: "Bar", "Pizzaria", "Mirante"…'), { target: { value: 'Bar' } });
    const [nota, preco] = Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
    fireEvent.change(nota, { target: { value: '8' } });
    fireEvent.change(preco, { target: { value: '30' } });
    fireEvent.change(screen.getByPlaceholderText('@dolugar'), { target: { value: '@pastel' } });
    const campos = setDraft.mock.calls.map(c => c[0](rascunho()));
    expect(campos.find(c => c.name === 'Pastel')).toBeTruthy();
    expect(campos.find(c => c.category === 'Bar')).toBeTruthy();
    expect(campos.find(c => c.rating === '8')).toBeTruthy();
    expect(campos.find(c => c.avg_price === '30')).toBeTruthy();
    expect(campos.find(c => c.instagram === '@pastel')).toBeTruthy();
  });

  it('picking a list toggles it on and off the draft', () => {
    const { setDraft } = renderSave({ address: 'x', lat: 1, lng: 2, list_ids: ['l1'] });
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    expect(setDraft.mock.calls[0][0](rascunho({ list_ids: ['l1'] })).list_ids).toEqual([]);
    fireEvent.click(screen.getByRole('checkbox', { name: /Praias/ }));
    expect(setDraft.mock.calls[1][0](rascunho({ list_ids: ['l1'] })).list_ids).toEqual(['l1', 'l2']);
  });

  it('the save button needs a name, a list and a location', () => {
    const { rerender, setDraft, onSave } = renderSave({ address: 'x', lat: 1, lng: 2, name: 'Pastel', list_ids: ['l1'] });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    rerender(
      <SaveSheet draft={rascunho({ address: 'x', lat: 1, lng: 2, name: '   ', list_ids: ['l1'] })} setDraft={setDraft}
        lists={listas} onNewList={() => {}} onCancel={() => {}} onSave={onSave} saving={false} />,
    );
    expect(screen.getByRole('button', { name: 'Guardar lugar' })).toBeDisabled();
    rerender(
      <SaveSheet draft={rascunho({ address: 'x', lat: 1, lng: 2, name: 'Pastel', list_ids: [] })} setDraft={setDraft}
        lists={listas} onNewList={() => {}} onCancel={() => {}} onSave={onSave} saving={false} />,
    );
    expect(screen.getByRole('button', { name: 'Guardar lugar' })).toBeDisabled();
    rerender(
      <SaveSheet draft={rascunho({ name: 'Pastel', list_ids: ['l1'] })} setDraft={setDraft}
        lists={listas} onNewList={() => {}} onCancel={() => {}} onSave={onSave} saving={false} />,
    );
    expect(screen.getByRole('button', { name: 'Guardar lugar' })).toBeDisabled();
  });

  it('while saving, the button says so', () => {
    renderSave({ address: 'x', lat: 1, lng: 2, name: 'Pastel', list_ids: ['l1'] }, { saving: true });
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
  });

  it('cancel works from the button and from the dimmed background', () => {
    const { onCancel, container } = renderSave();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('.absolute.inset-0') || container.firstElementChild!.firstElementChild!);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('a new list can be started from the picker', () => {
    const { onNewList } = renderSave({ address: 'x', lat: 1, lng: 2 });
    fireEvent.click(screen.getByRole('button', { name: /Nova lista/ }));
    expect(onNewList).toHaveBeenCalled();
  });

  it('the rich text description reports what is typed, and shows the placeholder when empty', () => {
    const { setDraft } = renderSave({ address: 'x', lat: 1, lng: 2 });
    expect(screen.getByText('Como é o lugar, o que pedir, vibe geral…')).toBeInTheDocument();
    const editor = document.querySelector('[contenteditable]') as HTMLElement;
    editor.innerHTML = '<b>Chopp</b> <script>x</script>gelado';
    fireEvent.input(editor);
    const alterado = setDraft.mock.calls.find(c => c[0](rascunho()).description !== undefined)[0](rascunho());
    expect(alterado.description).toContain('<b>Chopp</b>');
    expect(alterado.description).not.toContain('script');
  });

  it('the description toolbar formats the selection with the browser commands', () => {
    renderSave({ address: 'x', lat: 1, lng: 2 });
    const exec = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });
    fireEvent.mouseDown(screen.getByRole('button', { name: 'B' }));
    fireEvent.click(screen.getByRole('button', { name: 'B' }));
    fireEvent.click(screen.getByRole('button', { name: 'I' }));
    fireEvent.click(screen.getByRole('button', { name: 'U' }));
    // mouseDown only stops the editor losing its selection; it runs no command.
    expect(exec.mock.calls.map(c => c[0])).toEqual(['bold', 'italic', 'underline']);
    delete (document as any).execCommand;
  });

  it('a font size on a selection wraps it in a span at that size', () => {
    renderSave({ address: 'x', lat: 1, lng: 2 });
    const editor = document.querySelector('[contenteditable]') as HTMLElement;
    editor.innerHTML = 'texto grande';
    stubSelection(editor);
    fireEvent.change(screen.getByTitle(/Tamanho do texto/), { target: { value: '16' } });
    expect(editor.innerHTML).toContain('font-size: 16px');
  });

  it('a font size with nothing selected changes nothing', () => {
    renderSave({ address: 'x', lat: 1, lng: 2 });
    const editor = document.querySelector('[contenteditable]') as HTMLElement;
    editor.innerHTML = 'texto';
    stubSelection(editor, true);
    fireEvent.change(screen.getByTitle(/Tamanho do texto/), { target: { value: '16' } });
    expect(editor.innerHTML).toBe('texto');
  });

  it('a font family is applied to the selection the same way', () => {
    renderSave({ address: 'x', lat: 1, lng: 2 });
    const editor = document.querySelector('[contenteditable]') as HTMLElement;
    editor.innerHTML = 'texto';
    stubSelection(editor);
    fireEvent.change(screen.getByTitle('Fonte'), { target: { value: 'Georgia, serif' } });
    expect(editor.innerHTML).toContain('font-family: Georgia');
  });

  it('a selection outside the editor is not formatted', () => {
    renderSave({ address: 'x', lat: 1, lng: 2 });
    const editor = document.querySelector('[contenteditable]') as HTMLElement;
    editor.innerHTML = 'dentro';
    const fora = document.createElement('div');
    fora.textContent = 'fora';
    document.body.appendChild(fora);
    stubSelection(fora);
    fireEvent.change(screen.getByTitle('Fonte'), { target: { value: 'Georgia, serif' } });
    expect(editor.innerHTML).toBe('dentro');
    fora.remove();
  });

  it('a font size with no selection at all changes nothing', () => {
    renderSave({ address: 'x', lat: 1, lng: 2 });
    const editor = document.querySelector('[contenteditable]') as HTMLElement;
    editor.innerHTML = 'texto';
    Object.defineProperty(window, 'getSelection', { configurable: true, value: () => null });
    fireEvent.change(screen.getByTitle(/Tamanho do texto/), { target: { value: '16' } });
    expect(editor.innerHTML).toBe('texto');
  });

  it('photos are added from the picker, and can be removed and retitled', () => {
    const createObjectURL = vi.fn(() => 'blob:foto');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const { setDraft } = renderSave({ address: 'x', lat: 1, lng: 2 });
    const arquivo = new File(['x'], 'praia.jpg', { type: 'image/jpeg' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [arquivo] } });
    const adicionada = setDraft.mock.calls[0][0](rascunho());
    expect(adicionada.photos).toEqual([{ file: arquivo, preview: 'blob:foto', title: '' }]);
    vi.stubGlobal('URL', URL);
  });

  it('a photo can be dropped on the picker', () => {
    const { setDraft } = renderSave({ address: 'x', lat: 1, lng: 2 });
    const arquivo = new File(['x'], 'praia.jpg', { type: 'image/jpeg' });
    const zona = screen.getByRole('button', { name: '+' }).parentElement!;
    const dados = { types: ['Files'], files: [arquivo] };
    fireEvent.dragEnter(zona, { dataTransfer: dados });
    expect(screen.getByText('Solte as fotos aqui')).toBeInTheDocument();
    fireEvent.dragLeave(zona, { dataTransfer: dados });
    fireEvent.drop(zona, { dataTransfer: dados });
    expect(setDraft).toHaveBeenCalled();
  });

  it('an empty file pick adds nothing', () => {
    const { setDraft } = renderSave({ address: 'x', lat: 1, lng: 2 });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(setDraft).not.toHaveBeenCalled();
  });

  it('a photo can be removed or retitled from the draft', () => {
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL }));
    const fotos = [{ file: new File([''], 'a.jpg'), preview: 'blob:a', title: 'antes' }, { file: new File([''], 'b.jpg'), preview: 'blob:b', title: '' }];
    const { setDraft } = renderSave({ address: 'x', lat: 1, lng: 2, photos: fotos });
    fireEvent.change(screen.getAllByPlaceholderText('Título')[0], { target: { value: 'depois' } });
    expect(setDraft.mock.calls[0][0](rascunho({ photos: fotos })).photos[0].title).toBe('depois');
    fireEvent.click(screen.getAllByText('✕')[1]);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:b');
    expect(setDraft.mock.calls[1][0](rascunho({ photos: fotos })).photos).toHaveLength(1);
    vi.stubGlobal('URL', URL);
  });
});

describe('ListSheet (a list)', () => {
  it('creates a list with its name, color and icon', () => {
    const onCreate = vi.fn();
    render(<ListSheet onCancel={() => {}} onCreate={onCreate} creating={false} />);
    expect(screen.getByText('Nova lista')).toBeInTheDocument();
    const criar = screen.getByRole('button', { name: 'Criar lista' });
    expect(criar).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Ex: "Sorveterias pra testar"'), { target: { value: '  Praias  ' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Praia' }));
    // The color swatches are plain buttons in the row under "Cor".
    fireEvent.click(screen.getByText('Cor').nextElementSibling!.querySelectorAll('button')[2]);
    fireEvent.click(criar);
    expect(onCreate).toHaveBeenCalledWith({ name: 'Praias', icon: 'tree-palm', color: listColors[2] });
  });

  it('starts with the pin and the first color', () => {
    render(<ListSheet onCancel={() => {}} onCreate={() => {}} creating={false} />);
    expect(screen.getByRole('radio', { name: 'Pin' })).toHaveAttribute('aria-checked', 'true');
  });

  it('edits an existing list, keeping its own icon and color', () => {
    const onCreate = vi.fn();
    render(<ListSheet list={{ name: 'Bares', icon: 'beer', color: '#112233' }} onCancel={() => {}} onCreate={onCreate} creating={false} />);
    expect(screen.getByText('Editar lista')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Cerveja' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(onCreate).toHaveBeenCalledWith({ name: 'Bares', icon: 'beer', color: '#112233' });
  });

  it('a list with no icon yet starts with none chosen', () => {
    render(<ListSheet list={{ name: 'Antiga', icon: null, color: '#112233' }} onCancel={() => {}} onCreate={() => {}} creating={false} />);
    expect(screen.getAllByRole('radio').every(r => r.getAttribute('aria-checked') === 'false')).toBe(true);
  });

  it('shows progress while it is being saved', () => {
    const { rerender } = render(<ListSheet onCancel={() => {}} onCreate={() => {}} creating />);
    expect(screen.getByRole('button', { name: 'Criando…' })).toBeDisabled();
    rerender(<ListSheet list={{ name: 'A', icon: null, color: '#112233' }} onCancel={() => {}} onCreate={() => {}} creating />);
    expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
  });

  it('cancel works from the button and from the background', () => {
    const onCancel = vi.fn();
    const { container } = render(<ListSheet onCancel={onCancel} onCreate={() => {}} creating={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(overlayOf(container));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('a blank name cannot be created even when the button is forced', () => {
    const onCreate = vi.fn();
    render(<ListSheet onCancel={() => {}} onCreate={onCreate} creating={false} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: "Sorveterias pra testar"'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));
    expect(onCreate).not.toHaveBeenCalled();
  });
});

describe('FolderSheet (a folder)', () => {
  it('creates a folder with its name, by button or Enter', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onCancel = vi.fn();
    render(<FolderSheet onCancel={onCancel} onSave={onSave} />);
    expect(screen.getByText('Junte listas parecidas num lugar só.')).toBeInTheDocument();
    const campo = screen.getByPlaceholderText('Ex: "Viagens", "Comida"');
    fireEvent.change(campo, { target: { value: 'Viagens' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar pasta' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Viagens'));
  });

  it('Enter creates the folder, and other keys do not', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(<FolderSheet onCancel={() => {}} onSave={onSave} />);
    const campo = screen.getByPlaceholderText('Ex: "Viagens", "Comida"');
    fireEvent.change(campo, { target: { value: 'Comida' } });
    fireEvent.keyDown(campo, { key: 'a' });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(campo, { key: 'Enter' });
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Comida'));
  });

  it('a folder made inside another says where it goes', () => {
    render(<FolderSheet dentroDe="Viagens" onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByText('Dentro de "Viagens"')).toBeInTheDocument();
  });

  it('a failed save lets the user try again', async () => {
    const onSave = vi.fn().mockResolvedValue(false);
    render(<FolderSheet onCancel={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: "Viagens", "Comida"'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar pasta' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Criar pasta' })).not.toBeDisabled());
  });

  it('renames a folder, and the save waits until the name really changes', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(<FolderSheet folder={{ id: 'a', name: 'Viagens' }} onCancel={() => {}} onSave={onSave} />);
    expect(screen.getByText('Renomear pasta')).toBeInTheDocument();
    expect(screen.getByText('As listas dela continuam onde estão.')).toBeInTheDocument();
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Ex: "Viagens", "Comida"'), { target: { value: 'Férias' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Férias'));
  });

  it('shows progress while it is being created', async () => {
    let concluir: (v: boolean) => void = () => {};
    const onSave = vi.fn(() => new Promise<boolean>(res => { concluir = res; }));
    render(<FolderSheet onCancel={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: "Viagens", "Comida"'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar pasta' }));
    expect(screen.getByRole('button', { name: 'Criando…' })).toBeDisabled();
    await act(async () => { concluir(true); });
  });

  it('cannot be saved with a blank name, or while saving', async () => {
    const onSave = vi.fn(() => new Promise<boolean>(() => {}));
    render(<FolderSheet onCancel={() => {}} onSave={onSave} />);
    const campo = screen.getByPlaceholderText('Ex: "Viagens", "Comida"');
    fireEvent.change(campo, { target: { value: '   ' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: 'Ok' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar pasta' }));
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('the dimmed background cancels', () => {
    const onCancel = vi.fn();
    const { container } = render(<FolderSheet onCancel={onCancel} onSave={() => {}} />);
    fireEvent.click(overlayOf(container));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('FolderListsSheet (the lists inside a folder)', () => {
  const pastas = [
    { id: 'pai', name: 'Lazer', parent_id: null },
    { id: 'f', name: 'Viagens', parent_id: 'pai' },
    { id: 'outra', name: 'Comida', parent_id: null },
  ];
  const todas = [
    { id: 'l1', name: 'Bares', color: '#112233', icon: 'beer', folder_id: 'f' },
    { id: 'l2', name: 'Praias', color: '#445566', icon: 'tree-palm', folder_id: 'outra' },
    { id: 'l3', name: 'Parques', color: '#778899', icon: 'trees', folder_id: null },
  ];

  it('starts with the lists already inside the folder checked', () => {
    const tree = folderTree(pastas as any, todas as any);
    render(<FolderListsSheet folder={pastas[1]} lists={todas} tree={tree} onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByRole('checkbox', { name: /Bares/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Praias/ })).not.toBeChecked();
  });

  it('checking a list from elsewhere moves it in, and unchecking one moves it out to the parent', async () => {
    const tree = folderTree(pastas as any, todas as any);
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<FolderListsSheet folder={pastas[1]} lists={todas} tree={tree} onCancel={() => {}} onSave={onSave} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Praias/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    expect(screen.getByText(/A desmarcada sai da pasta e vai pra "Lazer"/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ entrar: ['l2'], sair: ['l1'] }));
  });

  it('shows where a list is kept, and a top-level folder sends unchecked lists to "Minhas listas"', () => {
    // Bares sits right in the top-level "Lazer" folder, so unchecking it sends it to the top level.
    const naLazer = todas.map(l => (l.id === 'l1' ? { ...l, folder_id: 'pai' } : l));
    const tree = folderTree(pastas as any, naLazer as any);
    render(<FolderListsSheet folder={pastas[0]} lists={naLazer} tree={tree} onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByText('Lazer')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    expect(screen.getByText(/vai pra Minhas listas/)).toBeInTheDocument();
  });

  it('several lists leaving are counted together', () => {
    const dois = [
      { ...todas[0] },
      { ...todas[0], id: 'l4', name: 'Mais uma' },
      todas[1],
    ];
    const tree = folderTree(pastas as any, dois as any);
    render(<FolderListsSheet folder={pastas[1]} lists={dois} tree={tree} onCancel={() => {}} onSave={() => {}} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Mais uma/ }));
    expect(screen.getByText(/As 2 desmarcadas saem da pasta/)).toBeInTheDocument();
  });

  it('with no change there is nothing to save', () => {
    const tree = folderTree(pastas as any, todas as any);
    render(<FolderListsSheet folder={pastas[1]} lists={todas} tree={tree} onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  it('with no lists at all, it says so', () => {
    const tree = folderTree(pastas as any, []);
    render(<FolderListsSheet folder={pastas[1]} lists={[]} tree={tree} onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByText('Você ainda não tem nenhuma lista.')).toBeInTheDocument();
  });

  it('shows progress while it saves', async () => {
    const tree = folderTree(pastas as any, todas as any);
    let concluir: () => void = () => {};
    const onSave = vi.fn(() => new Promise<void>(res => { concluir = res; }));
    render(<FolderListsSheet folder={pastas[1]} lists={todas} tree={tree} onCancel={() => {}} onSave={onSave} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Praias/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
    await act(async () => { concluir(); });
  });
});
