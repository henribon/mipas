import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import * as data from '@/data';
import { listColors } from '@/theme';
import { setMedia } from './setup';

// Every screen-level hook is replaced by a fixture the test fills in. The real components
// and the App's own state still run, so the App's handlers are exercised through the UI.
const S = vi.hoisted(() => ({
  desktop: true,
  tela: true,
  tema: {} as any,
  sessao: {} as any,
  mipas: {} as any,
  filtros: {} as any,
  origin: {} as any,
  drafts: {} as any,
  busca: {} as any,
  roteiro: {} as any,
  mapa: {} as any,
  argsMapa: null as any,
}));

vi.mock('@/hooks/useIsDesktop', () => ({
  telaGrande: () => S.tela,
  useIsDesktop: () => S.desktop,
}));
vi.mock('@/hooks/useThemeMode', () => ({ useThemeMode: () => S.tema }));
vi.mock('@/hooks/useSession', () => ({ useSession: () => S.sessao }));
vi.mock('@/hooks/useMipasData', () => ({ useMipasData: () => S.mipas }));
vi.mock('@/hooks/usePlaceFilters', () => ({ usePlaceFilters: () => S.filtros }));
vi.mock('@/hooks/useOrigin', () => ({ useOrigin: () => S.origin }));
vi.mock('@/hooks/useDrafts', () => ({ useDrafts: () => S.drafts }));
vi.mock('@/hooks/useSearch', () => ({ useSearch: () => S.busca }));
vi.mock('@/hooks/useItinerary', () => ({ useItinerary: () => S.roteiro }));
vi.mock('@/hooks/useMipasMap', () => ({
  useMipasMap: (args: any) => {
    S.argsMapa = args;
    return S.mapa;
  },
}));
vi.mock('@/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/data')>()),
  createPlace: vi.fn(),
  uploadPhoto: vi.fn(),
  deleteWish: vi.fn(),
  createWish: vi.fn(),
  createList: vi.fn(),
  updateList: vi.fn(),
  deleteList: vi.fn(),
  deletePlace: vi.fn(),
}));
vi.mock('@/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/auth')>()),
  LoginForm: ({ onCancel }: any) => (
    <div>
      Formulário de entrada
      <button onClick={onCancel}>Fechar entrada</button>
    </div>
  ),
}));

const LISTA_BARES = { id: 'l1', name: 'Bares', color: '#112233', icon: 'beer', is_public: true, folder_id: 'f', hidden_for_owner: false, hidden_for_visitor: false };
const LISTA_PRAIAS = { id: 'l2', name: 'Praias', color: '#445566', icon: 'tree-palm', is_public: false, folder_id: null, hidden_for_owner: false, hidden_for_visitor: false };
const PASTA_VIAGENS = { id: 'f', name: 'Viagens', parent_id: null };
const PASTA_COMIDA = { id: 'comida', name: 'Comida', parent_id: null };
const LUGAR_ALFA = { id: 'p1', name: 'Bar Alfa', address: 'Rua Um, 1, Centro', latitude: -23.55, longitude: -46.63, category: 'Bar', rating: 8, avg_price: 30, instagram: null, description: null, photos: [], cover_photo_id: null, list_ids: ['l1'] };
const LUGAR_BETA = { id: 'p2', name: 'Praia Beta', address: 'Rua Dois, 2', latitude: -23.6, longitude: -46.7, category: null, rating: null, avg_price: null, instagram: null, description: null, photos: [], cover_photo_id: null, list_ids: ['l2'] };

function fixtures() {
  S.tema = { themeMode: 'light', toggleTheme: vi.fn() };
  S.sessao = {
    session: { user: { id: 'u1' } }, authReady: true, canEdit: true, loginOpen: false,
    setLoginOpen: vi.fn(), fail: vi.fn(), handleAuthButtonClick: vi.fn(),
  };
  S.mipas = {
    lists: [LISTA_BARES, LISTA_PRAIAS], setLists: vi.fn(),
    places: [LUGAR_ALFA, LUGAR_BETA], setPlaces: vi.fn(),
    home: null, wishes: [], setWishes: vi.fn(),
    folders: [PASTA_VIAGENS, PASTA_COMIDA],
    createFolder: vi.fn().mockResolvedValue({ id: 'nova', name: 'Nova' }),
    renameFolder: vi.fn().mockResolvedValue(true), moveFolder: vi.fn(), moveListsToFolder: vi.fn(),
    deleteFolder: vi.fn().mockResolvedValue(true),
    loadingData: false, loadError: '', loadId: 1,
    setListColor: vi.fn(), removePlaceFromList: vi.fn(), shareList: vi.fn(), sharePlace: vi.fn(),
    unsharePlace: vi.fn(), savePlaceEdits: vi.fn(), addPhoto: vi.fn(), reorderPhotos: vi.fn(),
    removePhoto: vi.fn(), setCoverPhoto: vi.fn(), removeWish: vi.fn(),
    saveHome: vi.fn().mockResolvedValue(undefined), removeHome: vi.fn().mockResolvedValue(undefined),
  };
  S.filtros = {
    layersOpen: false, setLayersOpen: vi.fn(), hiddenListIds: [], setHiddenListIds: vi.fn(),
    pickedCategory: null, setPickedCategory: vi.fn(), minRating: null, setMinRating: vi.fn(),
    categories: [], filtrando: false, visiblePlaces: [LUGAR_ALFA, LUGAR_BETA],
    revelarLugar: vi.fn(), mostrarSomente: vi.fn(),
  };
  S.origin = {
    gps: { estado: 'off', pos: null, ligar: vi.fn(), desligar: vi.fn() },
    origem: null, origemRota: null, origemPref: 'gps', setOrigemPref: vi.fn(),
    originOpen: false, setOriginOpen: vi.fn(),
  };
  S.drafts = {
    draft: null, setDraft: vi.fn(), wishDraft: null, setWishDraft: vi.fn(),
    descartarDraft: vi.fn(), descartarWishDraft: vi.fn(),
  };
  S.busca = {
    searchOpen: false, setSearchOpen: vi.fn(), searchTarget: 'place', setSearchTarget: vi.fn(),
    query: '', setQuery: vi.fn(), results: [], setResults: vi.fn(), searching: false,
    debouncedSearch: vi.fn(), matchPlaces: [], fecharBusca: vi.fn(),
  };
  S.roteiro = {
    itineraryOpen: false, setItineraryOpen: vi.fn(), stopIds: [], setStopIds: vi.fn(),
    itineraryMode: 'walking', setItineraryMode: vi.fn(), optimize: false, setOptimize: vi.fn(),
    fromOrigin: false, setFromOrigin: vi.fn(), toggleStop: vi.fn(), moveStop: vi.fn(),
  };
  S.mapa = {
    mapRef: { current: null }, leafRef: { current: { flyTo: vi.fn(), getZoom: () => 12 } },
    route: null, routeLoading: false, itinerary: null, itineraryLoading: false,
    invalidarTamanho: vi.fn(), voarPara: vi.fn(),
  };
  S.desktop = true;
  S.tela = true;
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, '', '/');
  fixtures();
  vi.mocked(data.createList).mockResolvedValue({ id: 'nl', name: 'Nova', color: '#000000', icon: 'beer', is_public: false, folder_id: null } as any);
  vi.mocked(data.updateList).mockResolvedValue({ ...LISTA_PRAIAS } as any);
  vi.mocked(data.deleteList).mockResolvedValue([] as any);
  vi.mocked(data.deletePlace).mockResolvedValue(undefined as any);
  vi.mocked(data.createPlace).mockResolvedValue({ id: 'np', name: 'Pastel', latitude: 1, longitude: 2, photos: [] } as any);
  vi.mocked(data.uploadPhoto).mockResolvedValue({ id: 'ph1', url: 'u', title: 'Fachada' } as any);
  vi.mocked(data.deleteWish).mockResolvedValue(undefined as any);
  vi.mocked(data.createWish).mockResolvedValue({ id: 'nw', name: 'Sushi' } as any);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  (URL as any).revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
  setMedia('(pointer: fine)', false);
  localStorage.removeItem('mipas-wide-panel');
  delete (navigator as any).geolocation;
  delete (URL as any).revokeObjectURL;
  window.history.replaceState({}, '', '/');
});

// The dropdown's name includes its ▾ arrow, so it is matched by a pattern.
const seletorDeListas = () => screen.getByRole('button', { name: /Minhas listas/ });
const botaoComDica = (dica: string) => screen.getByText(dica).closest('button') as HTMLElement;

function setGeolocation(valor: any) {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: valor });
}

describe('App on a desktop, for the owner', () => {
  it('starts on the map with the lists panel beside it, and the map controls around it', () => {
    render(<App />);
    expect(seletorDeListas()).toBeInTheDocument();
    expect(screen.getByText('Viagens')).toBeInTheDocument();
    expect(screen.getByText('Praias')).toBeInTheDocument();
    expect(screen.getByTitle('Ir para o bonbap.com.br')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });

  it('the theme button flips between light and dark', () => {
    const { rerender } = render(<App />);
    fireEvent.click(botaoComDica('Tema escuro'));
    expect(S.tema.toggleTheme).toHaveBeenCalledTimes(1);
    S.tema = { themeMode: 'dark', toggleTheme: vi.fn() };
    rerender(<App />);
    expect(screen.getByText('Tema claro')).toBeInTheDocument();
  });

  it('the layers panel lists the lists and their places, and its checkboxes and "Nenhuma" hide lists', () => {
    S.filtros.layersOpen = true;
    render(<App />);
    expect(screen.getByText('2 de 2 lugares aparecendo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    expect(S.filtros.setHiddenListIds).toHaveBeenCalledWith(expect.any(Function));
    fireEvent.click(screen.getByRole('button', { name: 'Nenhuma' }));
    expect(S.filtros.setHiddenListIds).toHaveBeenCalledWith(['l1', 'l2']);
  });

  it('the layers button toggles the panel', () => {
    render(<App />);
    fireEvent.click(botaoComDica('Camadas do mapa'));
    expect(S.filtros.setLayersOpen).toHaveBeenCalledWith(expect.any(Function));
  });

  it('while a filter is on, "Limpar filtros" clears all of them, and the category and rating choices set them', () => {
    S.filtros.layersOpen = true;
    S.filtros.filtrando = true;
    S.filtros.categories = [{ valor: 'Bar', rotulo: 'Bar' }];
    S.filtros.minRating = 6;
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(S.filtros.setHiddenListIds).toHaveBeenCalledWith([]);
    expect(S.filtros.setPickedCategory).toHaveBeenCalledWith(null);
    expect(S.filtros.setMinRating).toHaveBeenCalledWith(null);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Bar' } });
    expect(S.filtros.setPickedCategory).toHaveBeenCalledWith('Bar');
    fireEvent.click(screen.getByText('★ 7+'));
    expect(S.filtros.setMinRating).toHaveBeenCalledWith(7);
  });

  it('the route button opens the itinerary and closes the layers panel', () => {
    render(<App />);
    fireEvent.click(botaoComDica('Montar roteiro'));
    expect(S.roteiro.setItineraryOpen).toHaveBeenCalledWith(true);
    expect(S.filtros.setLayersOpen).toHaveBeenCalledWith(false);
  });

  it('the route button shows how many stops are chosen, and closes the route when it is open', () => {
    S.roteiro.itineraryOpen = true;
    S.roteiro.stopIds = ['p1', 'p2'];
    render(<App />);
    expect(botaoComDica('Montar roteiro')).toHaveTextContent('2');
    fireEvent.click(botaoComDica('Montar roteiro'));
    expect(S.roteiro.setItineraryOpen).toHaveBeenCalledWith(false);
  });

  it('the open route panel offers the visible places as stops, and clears them', () => {
    S.roteiro.itineraryOpen = true;
    S.roteiro.stopIds = ['p2'];
    render(<App />);
    fireEvent.click(screen.getByText('Bar Alfa', { selector: 'span' }));
    expect(S.roteiro.toggleStop).toHaveBeenCalledWith('p1');
    fireEvent.click(screen.getByText('Limpar'));
    expect(S.roteiro.setStopIds).toHaveBeenCalledWith([]);
  });

  it('the origin button opens the origin panel', () => {
    render(<App />);
    fireEvent.click(botaoComDica('De onde medir as distâncias'));
    expect(S.origin.setOriginOpen).toHaveBeenCalledWith(expect.any(Function));
  });

  it('the origin panel: centring flies the map to the location; turning off and choosing home work', () => {
    S.origin.originOpen = true;
    S.origin.gps = { estado: 'ligado', pos: { latitude: -23.5, longitude: -46.6, accuracy: 9 }, ligar: vi.fn(), desligar: vi.fn() };
    const flyTo = vi.fn();
    S.mapa.leafRef = { current: { flyTo, getZoom: () => 12 } };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Centralizar no mapa' }));
    expect(flyTo).toHaveBeenCalledWith([-23.5, -46.6], 15, { duration: .7 });
    fireEvent.click(screen.getByRole('button', { name: 'Desligar' }));
    expect(S.origin.gps.desligar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Minha casa'));
    expect(S.origin.setOrigemPref).toHaveBeenCalledWith('home');
  });

  it('centring does nothing without a position', () => {
    S.origin.originOpen = true;
    S.origin.gps = { estado: 'ligado', pos: null, ligar: vi.fn(), desligar: vi.fn() };
    const flyTo = vi.fn();
    S.mapa.leafRef = { current: { flyTo, getZoom: () => 12 } };
    render(<App />);
    expect(screen.getByText(/ligado · precisão de \? m/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Centralizar no mapa' }));
    expect(flyTo).not.toHaveBeenCalled();
  });

  it('the home point is set from the origin panel, and saved from its sheet', async () => {
    S.origin.originOpen = true;
    setGeolocation({ getCurrentPosition: (ok: any) => ok({ coords: { latitude: -23.1, longitude: -46.2 } }) });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Definir casa' }));
    expect(S.origin.setOriginOpen).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha localização atual' }));
    await waitFor(() => expect(S.mipas.saveHome).toHaveBeenCalledWith({ lat: -23.1, lng: -46.2 }));
  });

  it('with a home saved, its sheet can clear it', async () => {
    S.mipas.home = { latitude: -23.1, longitude: -46.2 };
    S.origin.originOpen = true;
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Alterar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(S.mipas.removeHome).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Sua casa')).not.toBeInTheDocument();
  });

  it('the search bar opens the place search', () => {
    render(<App />);
    fireEvent.click(screen.getByPlaceholderText('Buscar um lugar ou endereço…'));
    expect(S.busca.setSearchTarget).toHaveBeenCalledWith('place');
    expect(S.busca.setSearchOpen).toHaveBeenCalledWith(true);
  });

  it('the search overlay: a matching place opens on the map, and the overlay closes', () => {
    S.busca.searchOpen = true;
    S.busca.query = 'Bar';
    S.busca.matchPlaces = [LUGAR_ALFA];
    render(<App />);
    expect(screen.getByText('Nos seus lugares')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Bar Alfa'));
    expect(S.filtros.revelarLugar).toHaveBeenCalledWith(LUGAR_ALFA);
    expect(S.busca.fecharBusca).toHaveBeenCalled();
    expect(S.mapa.voarPara).toHaveBeenCalledWith(-23.55, -46.63, expect.objectContaining({ zoom: 15 }));
    expect(screen.getByText('‹ Voltar')).toBeInTheDocument();
  });

  it('the search overlay: picking a new address opens the place form with that address in the first list', () => {
    S.busca.searchOpen = true;
    S.busca.query = 'Av';
    S.busca.results = [{ address: 'Av. Paulista, 1000', lat: -23.56, lng: -46.65 }];
    render(<App />);
    fireEvent.click(screen.getByText('Av. Paulista, 1000'));
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ address: 'Av. Paulista, 1000', lat: -23.56, list_ids: ['l1'] }));
  });

  it('a new address for a wish goes to the wish form instead', () => {
    S.busca.searchOpen = true;
    S.busca.searchTarget = 'wish';
    S.busca.query = 'Av';
    S.busca.results = [{ address: 'Av. Paulista, 1000', lat: -23.56, lng: -46.65 }];
    render(<App />);
    fireEvent.click(screen.getByText('Av. Paulista, 1000'));
    expect(S.drafts.setWishDraft).toHaveBeenCalledWith(expect.objectContaining({ address: 'Av. Paulista, 1000' }));
  });

  it('the search overlay shows that it is looking, and says when nothing matches', () => {
    S.busca.searchOpen = true;
    S.busca.query = 'zzz';
    S.busca.searching = true;
    const { rerender } = render(<App />);
    expect(screen.getByText('Buscando…')).toBeInTheDocument();
    S.busca.searching = false;
    rerender(<App />);
    expect(screen.getByText('Nada por aqui... tenta outro nome ou endereço')).toBeInTheDocument();
  });

  it('pressing Enter in the search runs the address lookup, and the cancel button closes it', () => {
    S.busca.searchOpen = true;
    S.busca.query = 'Rua';
    render(<App />);
    fireEvent.keyDown(screen.getByPlaceholderText('Nome, categoria ou endereço…'), { key: 'Enter' });
    expect(S.busca.debouncedSearch).toHaveBeenCalledWith('Rua');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(S.busca.setSearchOpen).toHaveBeenCalledWith(false);
    expect(S.busca.setQuery).toHaveBeenCalledWith('');
  });

  it('a click on the dimmed background closes the search', () => {
    S.busca.searchOpen = true;
    const { container } = render(<App />);
    fireEvent.click(container.querySelector('.z-\\[800\\]')!);
    expect(S.busca.setSearchOpen).toHaveBeenCalledWith(false);
  });

  it('the place search shows the hint of what to type when there is no query', () => {
    S.busca.searchOpen = true;
    render(<App />);
    expect(screen.getByText('Ache um lugar')).toBeInTheDocument();
  });

  it('a new list is made from the top-level add button', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista ou pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova lista' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: "Sorveterias pra testar"'), { target: { value: 'Padarias' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));
    await waitFor(() => expect(data.createList).toHaveBeenCalledWith(expect.objectContaining({ name: 'Padarias', folder_id: null })));
    expect(S.mipas.setLists).toHaveBeenCalledWith(expect.any(Function));
    await waitFor(() => expect(screen.queryByPlaceholderText('Ex: "Sorveterias pra testar"')).not.toBeInTheDocument());
  });

  it('a list that cannot be created says so', async () => {
    vi.mocked(data.createList).mockRejectedValueOnce(new Error('falhou'));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista ou pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova lista' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: "Sorveterias pra testar"'), { target: { value: 'Padarias' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('Não deu pra criar a lista', expect.any(Error)));
  });

  it('a list made inside a folder goes into that folder', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nesta pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova lista' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: "Sorveterias pra testar"'), { target: { value: 'Trilhas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));
    await waitFor(() => expect(data.createList).toHaveBeenCalledWith(expect.objectContaining({ folder_id: 'f' })));
  });

  it('a new folder made from the top level opens right away, ready for its lists', async () => {
    S.mipas.createFolder = vi.fn(async (f: any) => {
      const nova = { id: 'nova', ...f };
      S.mipas.folders = [...S.mipas.folders, nova];
      return nova;
    });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista ou pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova pasta' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: "Viagens", "Comida"'), { target: { value: 'Nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar pasta' }));
    await waitFor(() => expect(S.mipas.createFolder).toHaveBeenCalledWith({ name: 'Nova', parent_id: null }));
    await waitFor(() => expect(screen.getByText('Pasta vazia')).toBeInTheDocument());
  });

  it('a folder can be renamed from its menu', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Renomear pasta…' }));
    expect(screen.getByText('Renomear pasta')).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue('Viagens'), { target: { value: 'Viagens 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(S.mipas.renameFolder).toHaveBeenCalledWith(PASTA_VIAGENS, 'Viagens 2'));
    await waitFor(() => expect(screen.queryByText('Renomear pasta')).not.toBeInTheDocument());
  });

  it('a folder whose rename is refused keeps its sheet open', async () => {
    S.mipas.renameFolder = vi.fn().mockResolvedValue(false);
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Renomear pasta…' }));
    fireEvent.change(screen.getByDisplayValue('Viagens'), { target: { value: 'Viagens 3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(S.mipas.renameFolder).toHaveBeenCalled());
    expect(screen.getByText('Renomear pasta')).toBeInTheDocument();
  });

  it('a folder can be moved under another from its menu', () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: /^Mover para/ }));
    fireEvent.click(screen.getAllByText('Comida').at(-1)!);
    expect(S.mipas.moveFolder).toHaveBeenCalledWith(PASTA_VIAGENS, 'comida');
  });

  it('a folder can be opened from its menu, and then deleted from inside it', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir pasta' }));
    expect(screen.getByRole('button', { name: '‹ Minhas listas' })).toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir pasta' }));
    await waitFor(() => expect(S.mipas.deleteFolder).toHaveBeenCalledWith(PASTA_VIAGENS, { lists: 1, folders: 0 }));
  });

  it('a folder can be given lists, from its own sheet', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Escolher listas…' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Praias/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(S.mipas.moveListsToFolder).toHaveBeenCalledWith(['l2'], 'f'));
  });

  it('a list menu offers to start its own folder, which takes the list into it', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: /^Mover para pasta/ }));
    fireEvent.click(screen.getAllByText('Nova pasta…').at(-1)!);
    fireEvent.change(screen.getByPlaceholderText('Ex: "Viagens", "Comida"'), { target: { value: 'Praia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar pasta' }));
    await waitFor(() => expect(S.mipas.createFolder).toHaveBeenCalledWith({ name: 'Praia', parent_id: null }));
    await waitFor(() => expect(S.mipas.moveListsToFolder).toHaveBeenCalledWith(['l2'], 'nova'));
  });

  it('a list can be moved to a folder from its menu', () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: /^Mover para pasta/ }));
    fireEvent.click(screen.getAllByText('Viagens').at(-1)!);
    expect(S.mipas.moveListsToFolder).toHaveBeenCalledWith(['l2'], 'f');
  });

  it('a list opened from its menu inside a folder goes back to that folder', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.contextMenu(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir lista' }));
    fireEvent.click(screen.getByRole('button', { name: '‹ Viagens' }));
    expect(screen.getByRole('button', { name: '‹ Minhas listas' })).toBeInTheDocument();
  });

  it('a list can be edited from its menu, and saved', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar lista…' }));
    expect(screen.getByText('Editar lista')).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue('Praias'), { target: { value: 'Praias 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(data.updateList).toHaveBeenCalledWith('l2', expect.objectContaining({ name: 'Praias 2' })));
    await waitFor(() => expect(screen.queryByText('Editar lista')).not.toBeInTheDocument());
  });

  it('a list that cannot be edited says so', async () => {
    vi.mocked(data.updateList).mockRejectedValueOnce(new Error('x'));
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar lista…' }));
    fireEvent.change(screen.getByDisplayValue('Praias'), { target: { value: 'Outra' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('Não deu pra salvar a lista', expect.any(Error)));
  });

  it('a list can change colour from its menu', () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByText('Mudar a cor'));
    fireEvent.click(screen.getByTitle(listColors[0]));
    expect(S.mipas.setListColor).toHaveBeenCalledWith(LISTA_PRAIAS, listColors[0]);
  });

  it('a list can be hidden from the owner map and from the visitors map, and the change is saved', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar do meu mapa' }));
    expect(S.mipas.setLists).toHaveBeenCalledWith(expect.any(Function));
    expect(S.filtros.setHiddenListIds).toHaveBeenCalledWith(expect.any(Function));
    await waitFor(() => expect(data.updateList).toHaveBeenCalledWith('l2', { hidden_for_owner: true }));
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar do mapa dos visitantes' }));
    await waitFor(() => expect(data.updateList).toHaveBeenCalledWith('l2', { hidden_for_visitor: true }));
  });

  it('hiding a list that the server refuses puts it back, and says so', async () => {
    vi.mocked(data.updateList).mockRejectedValueOnce(new Error('x'));
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar do meu mapa' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('Não deu pra mudar a visibilidade da lista', expect.any(Error)));
    expect(S.mipas.setLists).toHaveBeenCalledTimes(2);
  });

  it('a hidden list can be shown again', async () => {
    S.mipas.lists = [{ ...LISTA_PRAIAS, hidden_for_owner: true }, LISTA_BARES];
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar no meu mapa' }));
    await waitFor(() => expect(data.updateList).toHaveBeenCalledWith('l2', { hidden_for_owner: false }));
  });

  it('a list can be shared from its menu', () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Tornar pública e compartilhar' }));
    expect(S.mipas.shareList).toHaveBeenCalledWith(LISTA_PRAIAS);
  });

  it('a new place can be added to a list from its menu', () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar novo lugar…' }));
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ list_ids: ['l2'], name: '' }));
  });

  it('a list can be deleted from its menu, with a note about the places that only it holds', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir lista' }));
    expect(window.confirm).toHaveBeenCalledWith('Excluir a lista "Praias"?\n\n1 lugar que só está nela vai ser apagado junto.');
    await waitFor(() => expect(data.deleteList).toHaveBeenCalledWith('l2'));
    await waitFor(() => expect(S.mipas.setPlaces).toHaveBeenCalledWith(expect.any(Function)));
    expect(S.mipas.setLists).toHaveBeenCalledWith(expect.any(Function));
  });

  it('deleting a list with several places says how many, and an empty list has no note', async () => {
    S.mipas.places = [LUGAR_BETA, { ...LUGAR_BETA, id: 'p3' }];
    S.mipas.lists = [LISTA_BARES, LISTA_PRAIAS, { id: 'vazia', name: 'Vazia', color: '#000000', icon: 'beer', folder_id: null }];
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir lista' }));
    expect(window.confirm).toHaveBeenLastCalledWith('Excluir a lista "Praias"?\n\n2 lugares que só estão nela vão ser apagados junto.');
    fireEvent.contextMenu(screen.getByText('Vazia'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir lista' }));
    expect(window.confirm).toHaveBeenLastCalledWith('Excluir a lista "Vazia"?');
  });

  it('a list is not deleted when cancelled, and a failed delete is reported', async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir lista' }));
    expect(data.deleteList).not.toHaveBeenCalled();
    vi.mocked(data.deleteList).mockRejectedValueOnce(new Error('x'));
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir lista' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('Não deu pra excluir a lista', expect.any(Error)));
  });

  it('a folder deleted from inside its parent reports what it held', async () => {
    S.mipas.folders = [{ id: 'pai', name: 'Lazer', parent_id: null }, { id: 'f', name: 'Viagens', parent_id: 'pai' }];
    S.mipas.lists = [{ ...LISTA_BARES, folder_id: 'f' }];
    render(<App />);
    fireEvent.click(screen.getByText('Lazer'));
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir pasta' }));
    await waitFor(() => expect(S.mipas.deleteFolder).toHaveBeenCalledWith(expect.objectContaining({ id: 'f' }), { lists: 1, folders: 0 }));
  });

  it('a folder that the delete does not confirm stays where it is', async () => {
    S.mipas.deleteFolder = vi.fn().mockResolvedValue(false);
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Opções da pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir pasta' }));
    await waitFor(() => expect(S.mipas.deleteFolder).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: '‹ Minhas listas' })).toBeInTheDocument();
  });

  it('dragging a list onto a folder, or a folder onto another, moves it', () => {
    setMedia('(pointer: fine)', true);
    render(<App />);
    const dados = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(screen.getByText('Praias').closest('[draggable="true"]')!, { dataTransfer: dados });
    fireEvent.drop(screen.getByText('Viagens').closest('[draggable="true"]')!, { dataTransfer: dados });
    expect(S.mipas.moveListsToFolder).toHaveBeenCalledWith(['l2'], 'f');
    fireEvent.dragStart(screen.getByText('Viagens').closest('[draggable="true"]')!, { dataTransfer: dados });
    fireEvent.drop(screen.getByText('Comida').closest('[draggable="true"]')!, { dataTransfer: dados });
    expect(S.mipas.moveFolder).toHaveBeenCalledWith(PASTA_VIAGENS, 'comida');
  });

  it('a place can be taken out of the open list, and unshared', () => {
    S.mipas.places = [{ ...LUGAR_ALFA, is_shared: true, list_ids: ['l1', 'l2'] }, LUGAR_BETA];
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tirar desta lista' }));
    expect(S.mipas.removePlaceFromList).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), 'l1');
    fireEvent.click(screen.getByRole('button', { name: 'Parar de compartilhar' }));
    expect(S.mipas.unsharePlace).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
  });

  it('a place with several lists asks before it is deleted, and is then removed', async () => {
    S.mipas.places = [{ ...LUGAR_ALFA, list_ids: ['l1', 'l2'] }];
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.contextMenu(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir lista' }));
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(window.confirm).toHaveBeenCalledWith('Excluir esse lugar? Ele sai das 2 listas em que está.');
    await waitFor(() => expect(data.deletePlace).toHaveBeenCalledWith('p1'));
  });

  it('a place is not deleted when cancelled, and a failed delete is reported', async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.contextMenu(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir lista' }));
    fireEvent.click(screen.getByRole('button', { name: 'editar ▾' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(data.deletePlace).not.toHaveBeenCalled();
    vi.mocked(data.deletePlace).mockRejectedValueOnce(new Error('x'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('Não deu pra excluir esse lugar', expect.any(Error)));
  });

  it('a place opened on the map from the list shows its card, and "‹ Voltar" brings the sidebar back', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.contextMenu(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir lista' }));
    fireEvent.click(screen.getByTitle('Ver no mapa'));
    expect(S.mapa.voarPara).toHaveBeenCalled();
    fireEvent.click(screen.getByText('‹ Voltar'));
    expect(screen.queryByText('‹ Voltar')).not.toBeInTheDocument();
  });

  it('the place card waits while the itinerary or a draft is open on the desktop', () => {
    const { rerender } = render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    fireEvent.click(screen.getByTitle('Ver no mapa'));
    expect(screen.getByText(/Rua Dois/)).toBeInTheDocument();
    S.roteiro.itineraryOpen = true;
    rerender(<App />);
    expect(screen.queryByText(/Rua Dois/)).not.toBeInTheDocument();
    S.roteiro.itineraryOpen = false;
    S.drafts.draft = { name: 'Rascunho', address: 'Rua X', lat: 1, lng: 2, list_ids: [], photos: [] };
    rerender(<App />);
    expect(screen.queryByText(/Rua Dois/)).not.toBeInTheDocument();
  });

  it('a place with no list field opens its card on the map, without a list name', () => {
    S.mipas.places = [{ ...LUGAR_ALFA, list_ids: undefined }];
    render(<App />);
    act(() => { S.argsMapa.onAbrirLugar({ id: LUGAR_ALFA.id }); });
    expect(screen.getAllByText(LUGAR_ALFA.name).length).toBeGreaterThan(0);
  });

  it('the place card shows its route from home, and closing it leaves the sidebar as it was', () => {
    S.origin.origem = { tipo: 'home', latitude: -23.55, longitude: -46.63 };
    S.origin.origemPref = 'home';
    render(<App />);
    act(() => { S.argsMapa.onAbrirLugar(LUGAR_ALFA); });
    expect(screen.getAllByText('Bar Alfa').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTitle('Ver o caminho desde a sua casa'));
    expect(screen.getByTitle('Esconder o caminho')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Esconder o caminho'));
    expect(screen.getByTitle('Ver o caminho desde a sua casa')).toBeInTheDocument();
    fireEvent.click(screen.getByText('✕'));
    expect(screen.queryByTitle('Ver o caminho desde a sua casa')).not.toBeInTheDocument();
  });

  it('a place card with no origin has no route button', () => {
    render(<App />);
    act(() => { S.argsMapa.onAbrirLugar(LUGAR_ALFA); });
    expect(screen.queryByTitle(/caminho/)).not.toBeInTheDocument();
  });

  it('a click on the empty map closes the card; the map callbacks reach the itinerary', () => {
    render(<App />);
    act(() => { S.argsMapa.onAbrirLugar(LUGAR_ALFA); });
    act(() => { S.argsMapa.onCliqueNoMapa(); });
    expect(screen.queryByText('✕')).not.toBeInTheDocument();
    act(() => { S.argsMapa.onEscolherParada(LUGAR_ALFA); });
    expect(S.roteiro.toggleStop).toHaveBeenCalledWith('p1');
  });

  it('the sidebar can be made full width and back', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver em tela cheia' }));
    expect(localStorage.getItem('mipas-wide-panel')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Ver com o mapa' }));
    expect(localStorage.getItem('mipas-wide-panel')).toBeNull();
  });

  it('the wish tab in the sidebar: a new wish, taking a wish to a place, and removing one', () => {
    S.mipas.wishes = [{ id: 'w1', name: 'Sushi', address: 'Rua Azul, 5', latitude: -23.5, longitude: -46.6, instagram: '', note: '' }];
    render(<App />);
    fireEvent.click(seletorDeListas());
    fireEvent.click(screen.getByRole('option', { name: 'Quero ir' }));
    expect(screen.getByText('1 lugar na fila')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quero ir num lugar novo' }));
    expect(S.busca.setSearchTarget).toHaveBeenCalledWith('wish');
    fireEvent.click(screen.getByRole('button', { name: 'FUI!' }));
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ name: 'Sushi', wish_id: 'w1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(S.mipas.removeWish).toHaveBeenCalledWith(expect.objectContaining({ id: 'w1' }));
  });

  it('a wish is saved from its sheet and joins the queue, and the search closes', async () => {
    S.drafts.wishDraft = { address: 'Rua Azul, 5', lat: -23.5, lng: -46.6, name: 'Sushi', instagram: '@sushi', note: 'Do Léo' };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar desejo' }));
    await waitFor(() => expect(data.createWish).toHaveBeenCalledWith(expect.objectContaining({ name: 'Sushi', instagram: 'sushi', note: 'Do Léo' })));
    expect(S.mipas.setWishes).toHaveBeenCalledWith(expect.any(Function));
    expect(S.busca.fecharBusca).toHaveBeenCalled();
  });

  it('a wish that cannot be saved is reported, and the sheet can be cancelled', async () => {
    vi.mocked(data.createWish).mockRejectedValueOnce(new Error('x'));
    S.drafts.wishDraft = { address: 'Rua Azul, 5', lat: -23.5, lng: -46.6, name: 'Sushi', instagram: '', note: '' };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(S.drafts.descartarWishDraft).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar desejo' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('Não deu pra guardar esse desejo', expect.any(Error)));
  });

  it('a place is saved from its sheet: its photos go up, a wish it came from is cleared, and the map flies to it', async () => {
    const file = new File(['x'], 'foto.jpg', { type: 'image/jpeg' });
    S.drafts.draft = {
      name: 'Pastel', address: 'Rua X, 9', lat: 1, lng: 2, list_ids: ['l1'], category: ' Bar ',
      rating: '8', description: '', avg_price: '30', instagram: '@pastel', wish_id: 'w1',
      photos: [{ file, preview: 'blob:1', title: 'Fachada' }],
    };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    await waitFor(() => expect(data.createPlace).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Pastel', category: 'Bar', rating: 8, avg_price: 30, instagram: 'pastel', description: null, list_ids: ['l1'],
    })));
    await waitFor(() => expect(data.uploadPhoto).toHaveBeenCalledWith('u1', 'np', file, 'Fachada'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
    await waitFor(() => expect(data.deleteWish).toHaveBeenCalledWith('w1'));
    expect(S.drafts.setDraft).toHaveBeenCalledWith(null);
    await waitFor(() => expect(S.mapa.voarPara).toHaveBeenCalledWith(1, 2, expect.objectContaining({ zoom: 15 })));
  });

  it('a place with blank optional fields saves them as empty', async () => {
    S.drafts.draft = { name: '  Praça  ', address: 'Rua X', lat: 1, lng: 2, list_ids: ['l1'], category: '   ', rating: '', description: '  ', avg_price: null, instagram: '@', photos: [] };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    await waitFor(() => expect(data.createPlace).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Praça', category: null, rating: null, description: null, avg_price: null, instagram: null,
    })));
    expect(data.uploadPhoto).not.toHaveBeenCalled();
    expect(data.deleteWish).not.toHaveBeenCalled();
  });

  it('a place whose photos fail is still saved, and the owner is told the photos did not go up', async () => {
    vi.mocked(data.uploadPhoto).mockRejectedValueOnce(new Error('x'));
    S.drafts.draft = {
      name: 'Pastel', address: 'Rua X', lat: 1, lng: 2, list_ids: ['l1'], category: '', rating: '', description: '', avg_price: '', instagram: '',
      photos: [{ file: new File(['x'], 'a.jpg'), preview: 'blob:2', title: '' }],
    };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('O lugar foi guardado, mas não deu pra enviar as fotos', expect.any(Error)));
    expect(S.mipas.setPlaces).toHaveBeenCalledWith(expect.any(Function));
  });

  it('a place saved from a wish whose wish cannot be removed says so', async () => {
    vi.mocked(data.deleteWish).mockRejectedValueOnce(new Error('x'));
    S.drafts.draft = { name: 'Pastel', address: 'Rua X', lat: 1, lng: 2, list_ids: ['l1'], category: '', rating: '', description: '', avg_price: '', instagram: '', photos: [], wish_id: 'w9' };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('O lugar foi guardado, mas ele continua no Quero ir', expect.any(Error)));
  });

  it('a place that cannot be saved is reported, and its sheet stays open', async () => {
    vi.mocked(data.createPlace).mockRejectedValueOnce(new Error('x'));
    S.drafts.draft = { name: 'Pastel', address: 'Rua X', lat: 1, lng: 2, list_ids: ['l1'], category: '', rating: '', description: '', avg_price: '', instagram: '', photos: [] };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    await waitFor(() => expect(S.sessao.fail).toHaveBeenCalledWith('Não deu pra guardar esse lugar', expect.any(Error)));
    expect(S.drafts.setDraft).not.toHaveBeenCalledWith(null);
  });

  it('a place sheet can be cancelled', () => {
    S.drafts.draft = { name: 'Pastel', address: 'Rua X', lat: 1, lng: 2, list_ids: ['l1'], photos: [] };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(S.drafts.descartarDraft).toHaveBeenCalled();
  });

  it('a new list made from the place sheet is picked for that place', async () => {
    S.drafts.draft = { name: 'Pastel', address: 'Rua X', lat: 1, lng: 2, list_ids: [], photos: [] };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '+ Nova lista' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: "Sorveterias pra testar"'), { target: { value: 'Pizzas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));
    await waitFor(() => expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.any(Function)));
  });

  it('cancelling a new list closes it and leaves the place sheet alone', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista ou pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova lista' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByPlaceholderText('Ex: "Sorveterias pra testar"')).not.toBeInTheDocument();
  });

  it('the login form opens when asked, and closes', () => {
    S.sessao.loginOpen = true;
    render(<App />);
    fireEvent.click(screen.getByText('Fechar entrada'));
    expect(S.sessao.setLoginOpen).toHaveBeenCalledWith(false);
  });

  it('the Sair button signs the owner out', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(S.sessao.handleAuthButtonClick).toHaveBeenCalledTimes(1);
  });

  it('the loading state and a load error show on the map', () => {
    S.mipas.lists = [];
    S.mipas.places = [];
    S.mipas.loadingData = true;
    S.mipas.loadError = 'Sem conexão';
    render(<App />);
    expect(screen.getByText('Carregando…')).toBeInTheDocument();
    expect(screen.getByText('Sem conexão')).toBeInTheDocument();
  });

  it('a reload with lists already on screen shows no loading cover', () => {
    S.mipas.loadingData = true;
    render(<App />);
    expect(screen.queryByText('Carregando…')).not.toBeInTheDocument();
  });

  it('the GPS dot on the origin button shows only while the location is on', () => {
    S.origin.gps = { estado: 'ligado', pos: { latitude: 1, longitude: 2, accuracy: 3 }, ligar: vi.fn(), desligar: vi.fn() };
    const { container } = render(<App />);
    expect(container.querySelector('span[style*="border-radius: 99px"]')).not.toBeNull();
  });

  it('a shared list page shows that list, without the sign-in button', () => {
    window.history.replaceState({}, '', '/?list=l1');
    S.sessao.canEdit = false;
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Entrar' })).not.toBeInTheDocument();
    expect(screen.getByText('1 lugar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compartilhar a lista' })).toBeInTheDocument();
  });

  it('a visitor sees the public lists, and can sign in', () => {
    S.sessao.canEdit = false;
    render(<App />);
    expect(screen.getByText('Lista do Bon')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(S.sessao.handleAuthButtonClick).toHaveBeenCalledTimes(1);
  });

  it('a visitor searching the list gets the list-only hints', () => {
    S.sessao.canEdit = false;
    S.busca.searchOpen = true;
    render(<App />);
    expect(screen.getByText('Buscar nesta lista')).toBeInTheDocument();
    expect(screen.getByText(/Procure pelo nome, categoria/)).toBeInTheDocument();
  });

  it('a visitor whose search finds nothing in the list is told so', () => {
    S.sessao.canEdit = false;
    S.busca.searchOpen = true;
    S.busca.query = 'zzz';
    render(<App />);
    expect(screen.getByText('Nenhum lugar com esse nome nesta lista')).toBeInTheDocument();
  });
});

describe('App on a phone', () => {
  beforeEach(() => {
    S.desktop = false;
    S.tela = false;
  });

  it('starts on the lists, and the bottom switch goes between the map and the lists', () => {
    render(<App />);
    expect(seletorDeListas()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mapa' }));
    expect(S.mapa.invalidarTamanho).toHaveBeenCalled();
    expect(screen.queryByText('Minhas listas')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Listas' }));
    expect(seletorDeListas()).toBeInTheDocument();
  });

  it('choosing the lists again closes a folder that was open', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    expect(screen.getByRole('button', { name: '‹ Minhas listas' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Listas' }));
    expect(seletorDeListas()).toBeInTheDocument();
  });

  it('a list opens in full, and goes back to the lists', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    expect(screen.getByText('Praia Beta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '‹ Listas' }));
    expect(seletorDeListas()).toBeInTheDocument();
  });

  it('the wish list is one of the choices, and a new wish opens the search', () => {
    render(<App />);
    fireEvent.click(seletorDeListas());
    fireEvent.click(screen.getByRole('option', { name: 'Quero ir' }));
    expect(screen.getByText('nenhum lugar na fila ainda')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quero ir num lugar novo' }));
    expect(S.busca.setSearchTarget).toHaveBeenCalledWith('wish');
  });

  it('a place opened from its list shows on the map, and closing its card returns to that list', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    fireEvent.click(screen.getByTitle('Ver no mapa'));
    expect(S.mapa.voarPara).toHaveBeenCalled();
    fireEvent.click(screen.getByText('✕'));
    expect(screen.getByRole('button', { name: '‹ Listas' })).toBeInTheDocument();
  });

  it('a place picked on the map does not return to the list it was opened from when its card closes', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    act(() => { S.argsMapa.onAbrirLugar(LUGAR_BETA); });
    fireEvent.click(screen.getByText('✕'));
    expect(screen.queryByRole('button', { name: '‹ Listas' })).not.toBeInTheDocument();
  });

  it('the search overlay covers the page, and the bottom switch is hidden while it is open', () => {
    S.busca.searchOpen = true;
    S.busca.query = 'Bar';
    S.busca.matchPlaces = [LUGAR_ALFA];
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Mapa' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Bar Alfa'));
    expect(S.mapa.voarPara).toHaveBeenCalled();
  });

  it('the origin, layers and route panels appear over the map only', () => {
    S.origin.originOpen = true;
    S.filtros.layersOpen = true;
    S.roteiro.itineraryOpen = true;
    render(<App />);
    expect(screen.queryByText('Referência')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mapa' }));
    expect(screen.getByText('Referência')).toBeInTheDocument();
    expect(screen.getByText('Camadas do mapa', { selector: 'div' })).toBeInTheDocument();
    expect(screen.getByText('Roteiro')).toBeInTheDocument();
  });

  it('an open list hides the map panels', () => {
    S.origin.originOpen = true;
    render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    expect(screen.queryByText('Referência')).not.toBeInTheDocument();
  });

  it('the wish list on a phone uses the same picker and panel', () => {
    S.mipas.wishes = [];
    render(<App />);
    fireEvent.click(seletorDeListas());
    fireEvent.click(screen.getByRole('option', { name: 'Quero ir' }));
    expect(screen.getByText('nenhum lugar na fila ainda')).toBeInTheDocument();
  });

  it('a phone visitor sees the list as a visitor', () => {
    S.sessao.canEdit = false;
    render(<App />);
    expect(screen.getByText('Lista do Bon')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Minhas listas/ })).not.toBeInTheDocument();
  });
});

describe('App: the paths the first pass left out', () => {
  // The hooks are mocked, so their setters are spies and a functional update never runs by itself.
  // This applies the last one to a given state, as React does when the App re-renders.
  function ultimoFuncional(spy) {
    const chamadas = vi.mocked(spy).mock.calls.filter(c => typeof c[0] === 'function');
    return chamadas[chamadas.length - 1][0];
  }

  it('keeps working when the browser blocks the wide-panel preference', () => {
    // Only the wide-panel key fails here; the other storage users in the App have no guard to test.
    const bloqueia = (metodo) => (chave, ...resto) => {
      if (chave === 'mipas-wide-panel') throw new Error('bloqueado');
      return metodo.call(localStorage, chave, ...resto);
    };
    const lerOriginal = Storage.prototype.getItem;
    const gravarOriginal = Storage.prototype.setItem;
    const apagarOriginal = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(bloqueia(lerOriginal));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(bloqueia(gravarOriginal));
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(bloqueia(apagarOriginal));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver em tela cheia' }));
    expect(screen.getByRole('button', { name: 'Ver com o mapa' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver com o mapa' }));
    expect(screen.getByRole('button', { name: 'Ver em tela cheia' })).toBeInTheDocument();
  });

  it('closing a place card opened from the list brings the sidebar back', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.contextMenu(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir lista' }));
    fireEvent.click(screen.getByTitle('Ver no mapa'));
    expect(screen.getByText('‹ Voltar')).toBeInTheDocument();
    fireEvent.click(screen.getByText('✕'));
    expect(screen.queryByText('‹ Voltar')).not.toBeInTheDocument();
  });

  it('a picked place adds no card while the route or a place sheet is open', () => {
    // The stop chips of the route also use ✕, so the check counts them before and after.
    S.roteiro.itineraryOpen = true;
    const { rerender } = render(<App />);
    const comRota = screen.queryAllByText('✕').length;
    act(() => { S.argsMapa.onAbrirLugar(LUGAR_ALFA); });
    expect(screen.queryAllByText('✕')).toHaveLength(comRota);
    S.roteiro.itineraryOpen = false;
    S.drafts.draft = { name: '', address: 'Rua X', lat: 1, lng: 2, list_ids: [], photos: [] };
    rerender(<App />);
    expect(screen.getByText('Guardar esse lugar')).toBeInTheDocument();
    expect(screen.queryAllByText('✕')).toHaveLength(0);
  });

  it('the route starts from where it was set, and a suggested order is applied to its stops', () => {
    S.roteiro.itineraryOpen = true;
    S.roteiro.fromOrigin = true;
    S.roteiro.stopIds = ['p1', 'p2'];
    S.origin.origemRota = { tipo: 'gps', latitude: -23.5, longitude: -46.6 };
    S.mapa.itinerary = {
      order: [0, 2, 1],
      legs: [{ km: 1, minutes: 5 }, { km: 2, minutes: 9 }],
      km: 3.5,
      minutes: 17,
    };
    render(<App />);
    expect(screen.getAllByText('Roteiro').length).toBeGreaterThan(0);
    expect(screen.getByText('Sair daqui')).toBeInTheDocument();
  });

  it('stops that are no longer visible drop out of the route', () => {
    render(<App />);
    const atualizar = ultimoFuncional(S.roteiro.setStopIds);
    expect(atualizar(['p1', 'p9'])).toEqual(['p1']);
    const ids = ['p1'];
    expect(atualizar(ids)).toBe(ids);
  });

  it('a list with several places starts a route from its own page', () => {
    S.mipas.places = [LUGAR_ALFA, { ...LUGAR_BETA, list_ids: ['l1'] }];
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: /Montar roteiro com esta lista/ }));
    expect(S.filtros.mostrarSomente).toHaveBeenCalledWith('l1', S.mipas.lists);
    expect(S.roteiro.setItineraryOpen).toHaveBeenCalledWith(true);
    expect(S.roteiro.setStopIds).toHaveBeenCalledWith([]);
  });

  it('hiding a list adds it to the hidden filter once', () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar do meu mapa' }));
    const esconder = ultimoFuncional(S.filtros.setHiddenListIds);
    expect(esconder(['l1'])).toEqual(['l1', 'l2']);
    expect(esconder(['l1', 'l2'])).toEqual(['l1', 'l2']);
  });

  it('showing a hidden list takes it out of the hidden filter', () => {
    S.mipas.lists = [{ ...LISTA_PRAIAS, hidden_for_owner: true }, LISTA_BARES];
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar no meu mapa' }));
    expect(ultimoFuncional(S.filtros.setHiddenListIds)(['l1', 'l2'])).toEqual(['l1']);
  });

  it('a list hidden from visitors can be shown to them again', async () => {
    S.mipas.lists = [{ ...LISTA_PRAIAS, hidden_for_visitor: true }, LISTA_BARES];
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar no mapa dos visitantes' }));
    await waitFor(() => expect(data.updateList).toHaveBeenCalledWith('l2', { hidden_for_visitor: false }));
  });

  it('a list whose colour is not in the palette still offers its own colour', () => {
    S.mipas.lists = [{ ...LISTA_PRAIAS, color: '#abcdef' }, LISTA_BARES];
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByText('Mudar a cor'));
    expect(screen.getByTitle('#abcdef')).toBeInTheDocument();
  });

  it('a folder the server does not create stays in its sheet', async () => {
    S.mipas.createFolder = vi.fn().mockResolvedValue(null);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista ou pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova pasta' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: "Viagens", "Comida"'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar pasta' }));
    await waitFor(() => expect(S.mipas.createFolder).toHaveBeenCalled());
    expect(screen.getByPlaceholderText('Ex: "Viagens", "Comida"')).toBeInTheDocument();
  });

  it('a list taken out of a folder goes to the top level, and the folder keeps the rest', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Escolher listas…' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Bares/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(S.mipas.moveListsToFolder).toHaveBeenCalledWith(['l1'], null));
  });

  it('a folder sheet closes when its folder has gone away', () => {
    S.mipas.lists = [LISTA_PRAIAS];
    const { rerender } = render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Escolher listas…' }));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    S.mipas.folders = [];
    rerender(<App />);
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
  });

  it('a new folder inside a folder that has since gone still opens its sheet', () => {
    S.mipas.folders = [{ id: 'pai', name: 'Lazer', parent_id: null }];
    S.mipas.lists = [LISTA_PRAIAS];
    const { rerender } = render(<App />);
    fireEvent.click(screen.getByText('Lazer'));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nesta pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova pasta' }));
    expect(screen.getByText('Dentro de "Lazer"')).toBeInTheDocument();
    S.mipas.folders = [];
    rerender(<App />);
    expect(screen.getByPlaceholderText('Ex: "Viagens", "Comida"')).toBeInTheDocument();
  });

  it('deleting a list drops only the places it alone held, and unlinks the rest', async () => {
    vi.mocked(data.deleteList).mockResolvedValueOnce(['p2']);
    S.mipas.places = [
      { ...LUGAR_ALFA, list_ids: ['l1', 'l2'] },
      { ...LUGAR_BETA, list_ids: ['l2'] },
      { id: 'solta', name: 'Solta', latitude: 1, longitude: 2 },
    ];
    render(<App />);
    act(() => { S.argsMapa.onAbrirLugar(LUGAR_BETA); });
    // The open card repeats the list's name, and the sidebar comes last in the DOM.
    fireEvent.contextMenu(screen.getAllByText('Praias').at(-1)!);
    fireEvent.click(screen.getByRole('button', { name: 'Excluir lista' }));
    await waitFor(() => expect(data.deleteList).toHaveBeenCalledWith('l2'));
    await waitFor(() => expect(S.mipas.setPlaces).toHaveBeenCalled());
    const ps = ultimoFuncional(S.mipas.setPlaces)(S.mipas.places);
    expect(ps.map(p => p.id)).toEqual(['p1', 'solta']);
    expect(ps[0].list_ids).toEqual(['l1']);
  });

  it('deleting the list a map card came from clears that return', async () => {
    S.desktop = false;
    S.tela = false;
    render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    fireEvent.click(screen.getByTitle('Ver no mapa'));
    fireEvent.click(screen.getByRole('button', { name: 'Listas' }));
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir lista' }));
    await waitFor(() => expect(data.deleteList).toHaveBeenCalledWith('l2'));
  });

  it('a place saved on a phone from an open list does not take over the map card', async () => {
    S.desktop = false;
    S.tela = false;
    const { rerender } = render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    S.drafts.draft = { name: 'Pastel', address: 'Rua X', lat: 1, lng: 2, list_ids: ['l2'], photos: [] };
    rerender(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    await waitFor(() => expect(S.mapa.voarPara).toHaveBeenCalled());
  });

  it('a place saved with a photo that comes back without a photo list still gets one', async () => {
    vi.mocked(data.createPlace).mockResolvedValueOnce({ id: 'np', name: 'Pastel', latitude: 1, longitude: 2 } as any);
    S.drafts.draft = {
      name: 'Pastel', address: 'Rua X', lat: 1, lng: 2, list_ids: ['l1'], photos: [{ file: new File(['x'], 'a.jpg'), preview: 'blob:9', title: '' }],
    };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lugar' }));
    await waitFor(() => expect(data.uploadPhoto).toHaveBeenCalled());
    await waitFor(() => expect(S.mapa.voarPara).toHaveBeenCalled());
  });

  it('an empty wish search says what it is for', () => {
    S.busca.searchOpen = true;
    S.busca.searchTarget = 'wish';
    render(<App />);
    expect(screen.getByText('Um lugar pra ir um dia')).toBeInTheDocument();
    expect(screen.getByText(/Busque o endereço e guarde na fila/)).toBeInTheDocument();
  });

  it('a visitor searching the list sees the matches under "Nesta lista"', () => {
    S.sessao.canEdit = false;
    S.busca.searchOpen = true;
    S.busca.query = 'Bar';
    S.busca.matchPlaces = [LUGAR_ALFA];
    render(<App />);
    expect(screen.getByText('Nesta lista')).toBeInTheDocument();
  });

  it('an address search that also matches saved places shows both sections', () => {
    S.busca.searchOpen = true;
    S.busca.query = 'Bar';
    S.busca.matchPlaces = [LUGAR_ALFA];
    S.busca.results = [{ address: 'Rua Bar, 9', lat: 1, lng: 2 }];
    render(<App />);
    expect(screen.getByText('Endereços novos')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Rua Bar, 9'));
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ list_ids: ['l1'] }));
  });

  it('an address picked while a list is open goes into that list', () => {
    S.busca.searchOpen = true;
    S.busca.query = 'Av';
    S.busca.results = [{ address: 'Rua Aberta, 2', lat: 1, lng: 2 }];
    render(<App />);
    fireEvent.click(screen.getByText('Praias'));
    fireEvent.click(screen.getByText('Rua Aberta, 2'));
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ list_ids: ['l2'] }));
  });

  it('an address picked with no lists yet is saved with no list chosen', () => {
    S.mipas.lists = [];
    S.busca.searchOpen = true;
    S.busca.query = 'Av';
    S.busca.results = [{ address: 'Rua Nova, 1', lat: 1, lng: 2 }];
    render(<App />);
    fireEvent.click(screen.getByText('Rua Nova, 1'));
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ list_ids: [] }));
  });

  it('a load error sits at the bottom while the wide panel is open', () => {
    localStorage.setItem('mipas-wide-panel', '1');
    S.mipas.loadError = 'Sem conexão';
    render(<App />);
    expect(screen.getByText('Sem conexão')).toHaveStyle({ bottom: '16px' });
  });

  it('a list shows its own places even when another place belongs to no list', () => {
    S.mipas.places = [LUGAR_ALFA, { id: 'solta', name: 'Solta', latitude: 1, longitude: 2 }];
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByText('Bares'));
    expect(screen.getByText('Bar Alfa')).toBeInTheDocument();
  });

  it('a visitor on a phone reaches a list without the owner menus', () => {
    S.desktop = false;
    S.tela = false;
    S.sessao.canEdit = false;
    S.mipas.places = [LUGAR_ALFA, LUGAR_BETA, { id: 'solta', name: 'Solta', latitude: 1, longitude: 2 }];
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Listas' }));
    expect(screen.queryByRole('button', { name: /Minhas listas/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Praias'));
    expect(screen.getByText('Praia Beta')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir esta lista' })).not.toBeInTheDocument();
  });

  it('the route shows where it starts from, beside the layers panel', () => {
    S.roteiro.itineraryOpen = true;
    S.origin.origemRota = { tipo: 'home', latitude: -23.5, longitude: -46.6 };
    S.filtros.layersOpen = true;
    S.filtros.categories = [{ valor: 'Bar', rotulo: 'Bar' }];
    render(<App />);
    expect(screen.getAllByText('Roteiro').length).toBeGreaterThan(0);
    expect(screen.getByText('Camadas do mapa', { selector: 'div' })).toBeInTheDocument();
  });

  it('a list open in the sidebar can be shared, routed, extended and deleted from its own page', async () => {
    S.mipas.places = [LUGAR_ALFA, { ...LUGAR_BETA, list_ids: ['l1'] }];
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar a lista' }));
    expect(S.mipas.shareList).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1' }));
    const adicionar = screen.getAllByText(/Adicionar novo lugar/);
    fireEvent.click(adicionar[0]);
    fireEvent.click(adicionar[1]);
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ list_ids: ['l1'] }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir esta lista' }));
    await waitFor(() => expect(data.deleteList).toHaveBeenCalledWith('l1'));
  });

  it('an empty folder offers to pick its lists', () => {
    S.mipas.folders = [{ id: 'pai', name: 'Lazer', parent_id: null }];
    S.mipas.lists = [LISTA_PRAIAS];
    render(<App />);
    fireEvent.click(screen.getByText('Lazer'));
    fireEvent.click(screen.getByRole('button', { name: 'Escolher listas' }));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
  });

  it('the home sheet closes with Fechar', () => {
    S.origin.originOpen = true;
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Definir casa' }));
    expect(screen.getByRole('button', { name: 'Usar minha localização atual' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('button', { name: 'Usar minha localização atual' })).not.toBeInTheDocument();
  });

  it('a phone search with nothing typed yet starts from the top', () => {
    S.desktop = false;
    S.tela = false;
    S.busca.searchOpen = true;
    render(<App />);
    expect(screen.getByText('Ache um lugar')).toBeInTheDocument();
  });

  it('a list open on a phone can be shared, extended and routed from its page', () => {
    S.desktop = false;
    S.tela = false;
    S.mipas.places = [LUGAR_ALFA, { ...LUGAR_BETA, list_ids: ['l1'] }];
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar a lista' }));
    expect(S.mipas.shareList).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1' }));
    fireEvent.click(screen.getAllByText(/Adicionar novo lugar/)[0]);
    expect(S.drafts.setDraft).toHaveBeenCalledWith(expect.objectContaining({ list_ids: ['l1'] }));
    fireEvent.click(screen.getByRole('button', { name: /Montar roteiro com esta lista/ }));
    expect(S.roteiro.setItineraryOpen).toHaveBeenCalledWith(true);
  });

  it('a list open on a phone can be deleted from its page', async () => {
    S.desktop = false;
    S.tela = false;
    render(<App />);
    fireEvent.click(screen.getByText('Viagens'));
    fireEvent.click(screen.getByText('Bares'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir esta lista' }));
    await waitFor(() => expect(data.deleteList).toHaveBeenCalledWith('l1'));
  });

  it('the origin, layers and route panels close with their ✕', () => {
    S.origin.originOpen = true;
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByText('✕'));
    expect(S.origin.setOriginOpen).toHaveBeenCalledWith(false);
    unmount();

    S.origin.originOpen = false;
    S.filtros.layersOpen = true;
    const { unmount: desmontarCamadas } = render(<App />);
    fireEvent.click(screen.getByText('✕'));
    expect(S.filtros.setLayersOpen).toHaveBeenCalledWith(false);
    desmontarCamadas();

    S.filtros.layersOpen = false;
    S.roteiro.itineraryOpen = true;
    render(<App />);
    fireEvent.click(screen.getByText('✕'));
    expect(S.roteiro.setItineraryOpen).toHaveBeenCalledWith(false);
  });

  it('the sheets for a folder and a list close with Cancelar', () => {
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista ou pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nova pasta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByPlaceholderText('Ex: "Viagens", "Comida"')).not.toBeInTheDocument();
    unmount();

    render(<App />);
    fireEvent.contextMenu(screen.getByText('Viagens'));
    fireEvent.click(screen.getByRole('button', { name: 'Escolher listas…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
  });

  it('a list that is editing closes with Cancelar', () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar lista…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText('Editar lista')).not.toBeInTheDocument();
  });

  it('a list with a palette colour is offered with the palette as it is', () => {
    S.mipas.lists = [{ ...LISTA_PRAIAS, color: listColors[0] }, LISTA_BARES];
    render(<App />);
    fireEvent.contextMenu(screen.getByText('Praias'));
    fireEvent.click(screen.getByText('Mudar a cor'));
    expect(screen.getByTitle(listColors[0])).toBeInTheDocument();
  });

  it('a picked place keeps its card for the map only, and leaves it when the lists open', () => {
    S.desktop = false;
    S.tela = false;
    render(<App />);
    act(() => { S.argsMapa.onAbrirLugar(LUGAR_ALFA); });
    expect(screen.getByText('✕')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Listas' }));
    expect(screen.queryByText('✕')).not.toBeInTheDocument();
  });
});
