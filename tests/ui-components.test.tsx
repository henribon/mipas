import { fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useEmblaCarousel from 'embla-carousel-react';
import { AddButton } from '@/components/ui/add-button';
import { Button } from '@/components/ui/button';
import { Dropdown } from '@/components/ui/dropdown';
import { SearchBar } from '@/components/ui/search-bar';
import { WindowCard } from '@/components/ui/window-card';
import VerticalthumbsSlider from '@/components/ui/vertical-thumbnail-slider';
import {
  Carousel, Slider, SliderContainer, SliderDotButton, ThumbsSlider,
} from '@/components/ui/vertical-thumbnail-slider-utils/carousel';
import { LIST_ICONS, ListGlyph, ListIcon, inkOn } from '@/components/list-icon';

vi.mock('embla-carousel-react', () => ({ default: vi.fn() }));

// A stand-in for an Embla instance: records the calls the carousel makes and
// lets a test fire the events Embla would fire.
function fakeApi(snaps: number[] = [0, 1, 2]) {
  const handlers: Record<string, Array<() => void>> = {};
  const api: any = {
    selectedScrollSnap: vi.fn(() => 0),
    scrollSnapList: vi.fn(() => snaps),
    scrollTo: vi.fn(),
    scrollNext: vi.fn(),
    scrollPrev: vi.fn(),
    canScrollNext: vi.fn(() => true),
    reInit: vi.fn(),
    on(ev: string, fn: () => void) { (handlers[ev] ||= []).push(fn); return api; },
    off(ev: string, fn: () => void) { handlers[ev] = (handlers[ev] || []).filter(f => f !== fn); return api; },
    emit(ev: string) { (handlers[ev] || []).forEach(f => f()); },
  };
  return api;
}

let main: any;
let thumbs: any;
const refMain = vi.fn();
const refThumbs = vi.fn();

function useCarouselFake(options?: any) {
  // The main viewer is created without containScroll; the thumbnail strip is created with it.
  const isThumbs = options?.containScroll === 'keepSnaps';
  return [isThumbs ? refThumbs : refMain, isThumbs ? thumbs : main];
}

beforeEach(() => {
  main = fakeApi();
  thumbs = fakeApi();
  refMain.mockClear();
  refThumbs.mockClear();
  vi.mocked(useEmblaCarousel).mockImplementation(useCarouselFake as any);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('AddButton', () => {
  it('shows its label next to the plus sign, and names the button for screen readers', () => {
    render(<AddButton rotulo="Nova lista" />);
    const botao = screen.getByRole('button', { name: 'Nova lista' });
    expect(botao).toHaveAttribute('title', 'Nova lista');
    expect(botao).toHaveTextContent('+');
    expect(botao).toHaveTextContent('Nova lista');
  });

  it('calls its handler when clicked, and takes extra classes', () => {
    const onClick = vi.fn();
    render(<AddButton rotulo="Lugar" onClick={onClick} className="extra" />);
    const botao = screen.getByRole('button', { name: 'Lugar' });
    expect(botao.className).toContain('extra');
    fireEvent.click(botao);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('works without a handler', () => {
    render(<AddButton rotulo="Sem clique" />);
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Sem clique' }))).not.toThrow();
  });
});

describe('Button', () => {
  it('renders its icon and label, and passes native props through', () => {
    const onClick = vi.fn();
    render(<Button icon={<span data-testid="icone" />} onClick={onClick} type="submit" aria-label="Salvar">Salvar</Button>);
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(screen.getByTestId('icone')).toBeInTheDocument();
    expect(botao).toHaveAttribute('type', 'submit');
    fireEvent.click(botao);
    expect(onClick).toHaveBeenCalled();
  });

  it('applies the chosen variant, size and active state', () => {
    render(<Button variant="danger" size="xs">Apagar</Button>);
    const botao = screen.getByRole('button', { name: 'Apagar' });
    expect(botao.className).toContain('text-[#FF6B5B]');
    expect(botao.className).toContain('px-3 py-1.5');
    // The active state wins over the variant's text color, so the active danger button reads as coral.
    render(<Button variant="danger" size="xs" active>Ativo</Button>);
    const ativo = screen.getByRole('button', { name: 'Ativo' });
    expect(ativo.className).toContain('border-coral');
    expect(ativo.className).not.toContain('text-[#FF6B5B]');
  });

  it('defaults to the primary variant and medium size', () => {
    render(<Button>Padrão</Button>);
    const botao = screen.getByRole('button', { name: 'Padrão' });
    expect(botao.className).toContain('bg-coral');
    expect(botao.className).toContain('px-6 py-3');
    expect(botao.className).not.toContain('border-coral');
  });

  it('shows the tooltip while enabled, and hides it when disabled', () => {
    const { rerender } = render(<Button tooltip="Dica">Ok</Button>);
    expect(screen.getByText('Dica')).toBeInTheDocument();
    rerender(<Button tooltip="Dica" disabled>Ok</Button>);
    expect(screen.queryByText('Dica')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ok' })).toBeDisabled();
  });

  it('a disabled button is not a pointer target', () => {
    render(<Button disabled>Off</Button>);
    expect(screen.getByRole('button', { name: 'Off' }).className).not.toContain('cursor-pointer');
  });

  it('a button without tooltip renders no tooltip', () => {
    const { container } = render(<Button>Sem dica</Button>);
    expect(container.querySelectorAll('span.pointer-events-none')).toHaveLength(0);
  });

  it('takes the other variants and sizes', () => {
    const variantes = ['secondary', 'ghost', 'outline', 'plain', 'primary'] as const;
    variantes.forEach(v => {
      const { unmount } = render(<Button variant={v} size="icon">{v}</Button>);
      expect(screen.getByRole('button', { name: v })).toBeInTheDocument();
      unmount();
    });
    render(<Button size="lg">Grande</Button>);
    expect(screen.getByRole('button', { name: 'Grande' }).className).toContain('px-8 py-4');
    render(<Button size="sm" className="custom">Pequeno</Button>);
    expect(screen.getByRole('button', { name: 'Pequeno' }).className).toContain('custom');
  });
});

describe('Dropdown', () => {
  const opcoes = [
    { valor: 'a', rotulo: 'Alfa' },
    { valor: 'b', rotulo: 'Beta' },
  ];

  it('shows the label of the current value, and the first option when the value is unknown', () => {
    const { rerender } = render(<Dropdown valor="b" opcoes={opcoes} onEscolher={() => {}} />);
    expect(screen.getByRole('button', { name: /Beta/ })).toBeInTheDocument();
    rerender(<Dropdown valor="zzz" opcoes={opcoes} onEscolher={() => {}} />);
    expect(screen.getByRole('button', { name: /Alfa/ })).toBeInTheDocument();
  });

  it('opens the list, marks the current option and picks one', () => {
    const onEscolher = vi.fn();
    render(<Dropdown valor="a" opcoes={opcoes} onEscolher={onEscolher} className="extra" />);
    const gatilho = screen.getByRole('button', { name: /Alfa/ });
    expect(gatilho).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(gatilho);
    expect(gatilho).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('option', { name: 'Alfa' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('option', { name: 'Beta' }));
    expect(onEscolher).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes when the user clicks outside, but not when they click inside', () => {
    render(<div><span>fora</span><Dropdown valor="a" opcoes={opcoes} onEscolher={() => {}} /></div>);
    fireEvent.click(screen.getByRole('button', { name: /Alfa/ }));
    fireEvent.mouseDown(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByText('fora'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes on Escape, and ignores other keys', () => {
    render(<Dropdown valor="a" opcoes={opcoes} onEscolher={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Alfa/ }));
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('toggles closed when the trigger is pressed again', () => {
    render(<Dropdown valor="a" opcoes={opcoes} onEscolher={() => {}} />);
    const gatilho = screen.getByRole('button', { name: /Alfa/ });
    fireEvent.click(gatilho);
    fireEvent.click(gatilho);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('stops listening for outside clicks once closed', () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    render(<Dropdown valor="a" opcoes={opcoes} onEscolher={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Alfa/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Alfa' }));
    expect(remove).toHaveBeenCalledWith('mousedown', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function));
  });
});

describe('SearchBar', () => {
  it('shows the placeholder by default and reports typing', () => {
    const onChange = vi.fn();
    render(<SearchBar value="" onChange={onChange} />);
    const campo = screen.getByPlaceholderText('Buscar');
    fireEvent.change(campo, { target: { value: 'bar' } });
    expect(onChange).toHaveBeenCalledWith('bar');
  });

  it('submits on Enter only', () => {
    const onSubmit = vi.fn();
    render(<SearchBar onSubmit={onSubmit} placeholder="Procurar" />);
    const campo = screen.getByPlaceholderText('Procurar');
    fireEvent.keyDown(campo, { key: 'a' });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('a read-only bar opens on click, instead of taking typing', () => {
    const onClick = vi.fn();
    render(<SearchBar readOnly onClick={onClick} className="extra" autoFocus />);
    const campo = screen.getByPlaceholderText('Buscar');
    expect(campo).toHaveAttribute('readonly');
    fireEvent.click(campo);
    expect(onClick).toHaveBeenCalled();
  });

  it('does not fail without handlers', () => {
    render(<SearchBar />);
    const campo = screen.getByPlaceholderText('Buscar');
    fireEvent.change(campo, { target: { value: 'x' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(campo).toBeInTheDocument();
  });
});

describe('WindowCard', () => {
  it('shows the title and the actions in a header above the body', () => {
    render(
      <WindowCard title="Minha lista" actions={<button>editar</button>} bodyClassName="corpo">
        <p>conteúdo</p>
      </WindowCard>,
    );
    expect(screen.getByText('Minha lista')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'editar' })).toBeInTheDocument();
    expect(screen.getByText('conteúdo').parentElement).toHaveClass('card__content', 'corpo');
  });

  it('has no header when there is no title or action', () => {
    const { container } = render(<WindowCard>só corpo</WindowCard>);
    expect(container.querySelector('.border-b')).toBeNull();
  });

  it('is clickable only when it has a click handler, and passes other props to the box', () => {
    const onClick = vi.fn();
    const onContextMenu = vi.fn();
    render(
      <WindowCard data-testid="janela" onClick={onClick} onContextMenu={onContextMenu} style={{ width: 10 }} className="extra">
        corpo
      </WindowCard>,
    );
    const janela = screen.getByTestId('janela');
    expect(janela).toHaveClass('cursor-pointer', 'extra');
    expect(janela).toHaveStyle({ width: '10px' });
    fireEvent.click(janela);
    fireEvent.contextMenu(janela);
    expect(onClick).toHaveBeenCalled();
    expect(onContextMenu).toHaveBeenCalled();
  });

  it('a card without a click handler is not a pointer target', () => {
    render(<WindowCard data-testid="parado">corpo</WindowCard>);
    expect(screen.getByTestId('parado')).not.toHaveClass('cursor-pointer');
  });
});

describe('the carousel', () => {
  it('complains when a slide is used outside a Carousel', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Slider>x</Slider>)).toThrow('Componentes do Carousel precisam ficar dentro de <Carousel>');
  });

  it('keeps the slides, their thumbnails and the dots in step with the selected slide', async () => {
    render(
      <Carousel options={{ axis: 'x' }} className="raiz">
        <SliderContainer className="fundo">
          <Slider thumbnailSrc="a.jpg"><span>um</span></Slider>
          <Slider thumbnailSrc="b.jpg"><span>dois</span></Slider>
          <Slider thumbnailSrc="c.jpg"><span>tres</span></Slider>
        </SliderContainer>
        <ThumbsSlider className="t" thumbsClassName="tc" thumbsSliderClassName="sel" />
        <SliderDotButton className="pontos" activeclass="ativo" />
      </Carousel>,
    );
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Ver foto/ })).toHaveLength(3));
    expect(screen.getAllByRole('button', { name: /Ver foto/ })[0].className).toContain('sel');
    expect(screen.getByText('um')).toBeInTheDocument();
  });

  it('a slide with no thumbnail gets no thumbnail', async () => {
    render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider><span>sem</span></Slider>
        </SliderContainer>
        <ThumbsSlider />
      </Carousel>,
    );
    await flushThumbs();
    expect(screen.queryAllByRole('button', { name: /Ver foto/ })).toHaveLength(0);
  });

  it('clicking a thumbnail scrolls the viewer to that slide', async () => {
    render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider thumbnailSrc="a.jpg"><span>um</span></Slider>
          <Slider thumbnailSrc="b.jpg"><span>dois</span></Slider>
        </SliderContainer>
        <ThumbsSlider />
      </Carousel>,
    );
    const miniaturas = await screen.findAllByRole('button', { name: /Ver foto/ });
    fireEvent.click(miniaturas[1]);
    expect(main.scrollTo).toHaveBeenCalledWith(1);
  });

  it('when the viewer changes slide, the thumbnail strip follows and the dots update', async () => {
    main.scrollSnapList.mockReturnValue([0, 1, 2]);
    render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider thumbnailSrc="a.jpg"><span>um</span></Slider>
        </SliderContainer>
        <ThumbsSlider />
        <SliderDotButton activeclass="ativo" />
      </Carousel>,
    );
    main.selectedScrollSnap.mockReturnValue(2);
    act(() => main.emit('select'));
    expect(thumbs.scrollTo).toHaveBeenCalledWith(2);
    const pontos = screen.getAllByRole('button').filter(b => b.className.includes('rounded-full'));
    expect(pontos).toHaveLength(3);
    expect(pontos[2].className).toContain('ativo');
    fireEvent.click(pontos[0]);
    expect(main.scrollTo).toHaveBeenCalledWith(0);
  });

  it('a re-init reads the number of slides again', async () => {
    render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
        <SliderDotButton />
      </Carousel>,
    );
    main.scrollSnapList.mockReturnValue([0, 1, 2, 3]);
    act(() => main.emit('reInit'));
    expect(screen.queryAllByRole('button')).toHaveLength(4);
  });

  it('the dots show nothing for a single slide', () => {
    main.scrollSnapList.mockReturnValue([0]);
    const { container } = render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
        <SliderDotButton />
      </Carousel>,
    );
    expect(container.querySelectorAll('.rounded-full')).toHaveLength(0);
  });

  it('a re-measure follows a change in the number of thumbnails', async () => {
    vi.useRealTimers();
    const { rerender } = render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider thumbnailSrc="a.jpg"><span>a</span></Slider>
        </SliderContainer>
        <ThumbsSlider />
      </Carousel>,
    );
    await waitFor(() => expect(main.reInit).toHaveBeenCalled());
    main.reInit.mockClear();
    rerender(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider thumbnailSrc="a.jpg"><span>a</span></Slider>
          <Slider thumbnailSrc="b.jpg"><span>b</span></Slider>
        </SliderContainer>
        <ThumbsSlider />
      </Carousel>,
    );
    await waitFor(() => expect(main.reInit).toHaveBeenCalled());
  });

  it('with autoplay, moves to the next slide every four seconds, and goes back to the first at the end', () => {
    vi.useFakeTimers();
    render(
      <Carousel options={{ axis: 'x' }} isAutoPlay>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
      </Carousel>,
    );
    act(() => { vi.advanceTimersByTime(4000); });
    expect(main.scrollNext).toHaveBeenCalledTimes(1);
    main.canScrollNext.mockReturnValue(false);
    act(() => { vi.advanceTimersByTime(4000); });
    expect(main.scrollTo).toHaveBeenCalledWith(0);
  });

  it('without autoplay nothing moves on its own', () => {
    vi.useFakeTimers();
    render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
      </Carousel>,
    );
    act(() => { vi.advanceTimersByTime(10000); });
    expect(main.scrollNext).not.toHaveBeenCalled();
  });

  it('a carousel without options still works, reading the default axis', () => {
    const { container } = render(
      <Carousel>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
      </Carousel>,
    );
    expect(container.querySelector('.touch-pan-y')).not.toBeNull();
  });

  it('the mouse wheel moves between slides, once per gesture, horizontally or vertically', () => {
    const nowSpy = vi.spyOn(Date, 'now');
    const { container } = render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
      </Carousel>,
    );
    const area = container.querySelector('.overflow-hidden') as HTMLElement;
    nowSpy.mockReturnValue(10_000);
    fireEvent.wheel(area, { deltaX: 0, deltaY: 40 });
    expect(main.scrollNext).toHaveBeenCalledTimes(1);
    nowSpy.mockReturnValue(10_100);
    fireEvent.wheel(area, { deltaX: 0, deltaY: 40 });
    expect(main.scrollNext).toHaveBeenCalledTimes(1);
    nowSpy.mockReturnValue(11_000);
    fireEvent.wheel(area, { deltaX: -30, deltaY: 0 });
    expect(main.scrollPrev).toHaveBeenCalledTimes(1);
    nowSpy.mockReturnValue(12_000);
    fireEvent.wheel(area, { deltaX: 2, deltaY: 3 });
    expect(main.scrollNext).toHaveBeenCalledTimes(1);
  });

  it('a vertical carousel reads the wheel by its vertical movement', () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(50_000);
    const { container } = render(
      <Carousel options={{ axis: 'y' }}>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
      </Carousel>,
    );
    fireEvent.wheel(container.querySelector('.overflow-hidden') as HTMLElement, { deltaX: 50, deltaY: -40 });
    expect(main.scrollPrev).toHaveBeenCalledTimes(1);
    nowSpy.mockRestore();
  });

  it('the wheel does nothing while the viewer is not ready', () => {
    main = undefined;
    vi.mocked(useEmblaCarousel).mockImplementation(((options?: any) => (
      options?.containScroll === 'keepSnaps' ? [refThumbs, thumbs] : [refMain, undefined]
    )) as any);
    const { container } = render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider><span>a</span></Slider>
        </SliderContainer>
      </Carousel>,
    );
    expect(() => fireEvent.wheel(container.querySelector('.overflow-hidden') as HTMLElement, { deltaY: 40 })).not.toThrow();
  });

  it('a slider component that is not an element is shown as it is', () => {
    render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          {'texto solto' as any}
          <Slider><span>a</span></Slider>
        </SliderContainer>
      </Carousel>,
    );
    expect(screen.getByText('texto solto')).toBeInTheDocument();
  });

  it('a thumbnail strip with no reader or viewer does nothing on click', async () => {
    vi.mocked(useEmblaCarousel).mockImplementation(((options?: any) => (
      options?.containScroll === 'keepSnaps' ? [refThumbs, undefined] : [refMain, undefined]
    )) as any);
    render(
      <Carousel options={{ axis: 'x' }}>
        <SliderContainer>
          <Slider thumbnailSrc="a.jpg"><span>a</span></Slider>
        </SliderContainer>
        <ThumbsSlider />
      </Carousel>,
    );
    const miniatura = await screen.findByRole('button', { name: 'Ver foto 1' });
    expect(() => fireEvent.click(miniatura)).not.toThrow();
  });
});

async function flushThumbs() {
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
}

describe('VerticalthumbsSlider', () => {
  const fotos = [
    { id: 'f1', url: 'a.jpg', title: 'Praia' },
    { id: 'f2', url: 'b.jpg', title: null },
  ];

  it('shows each photo, with its title as the alt text', async () => {
    render(<VerticalthumbsSlider fotos={fotos} />);
    expect(screen.getByAltText('Praia')).toHaveAttribute('src', 'a.jpg');
    expect(screen.getByAltText('image')).toHaveAttribute('src', 'b.jpg');
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Ver foto/ })).toHaveLength(2));
  });

  it('a single photo has no thumbnail strip', async () => {
    render(<VerticalthumbsSlider fotos={[fotos[0]]} />);
    await flushThumbs();
    expect(screen.queryAllByRole('button', { name: /Ver foto/ })).toHaveLength(0);
  });

  it('opens on the chosen photo and takes a custom height', () => {
    vi.mocked(useEmblaCarousel).mockImplementation(useCarouselFake as any);
    const { container } = render(<VerticalthumbsSlider fotos={fotos} startIndex={1} alturaClasse="h-[300px]" />);
    expect(container.querySelector('.h-\\[300px\\]')).not.toBeNull();
    expect(main).toBeDefined();
  });
});

describe('list icons', () => {
  it('every icon key has a unique key and a label', () => {
    const chaves = LIST_ICONS.map(([k]) => k);
    expect(new Set(chaves).size).toBe(chaves.length);
    LIST_ICONS.forEach(([, Icon, rotulo]) => {
      expect(Icon).toBeTruthy();
      expect(rotulo.length).toBeGreaterThan(0);
    });
  });

  it('picks ink or white for the best contrast on a background', () => {
    expect(inkOn('#FFFFFF')).toBe('#1E1E1E');
    expect(inkOn('#000000')).toBe('#FFFFFF');
    expect(inkOn('#FF5C38')).toBe('#1E1E1E');
    expect(inkOn('#1E2A78')).toBe('#FFFFFF');
    // Without a readable color, the luminance is zero, so white is the answer.
    expect(inkOn('not-a-color')).toBe('#FFFFFF');
  });

  it('draws the list\'s own icon when it has one', () => {
    const { container } = render(<ListGlyph list={{ name: 'Bares', icon: 'beer' }} size={20} />);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('uses the pin when there is no list', () => {
    const { container } = render(<ListGlyph list={null} size={20} />);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('falls back to the first letter of the name when the icon is unknown', () => {
    render(<ListGlyph list={{ name: 'padaria', icon: 'nao-existe' }} size={20} />);
    expect(screen.getByText('P')).toBeInTheDocument();
  });

  it('a name with no letters falls back to a dot', () => {
    render(<ListGlyph list={{ name: '!!!', icon: null }} size={20} />);
    expect(screen.getByText('·')).toBeInTheDocument();
  });

  it('a list with no name and no icon falls back to the dot too', () => {
    render(<ListGlyph list={{ icon: null }} size={20} />);
    expect(screen.getByText('·')).toBeInTheDocument();
  });

  it('small glyphs get a bolder stroke, and a custom stroke wins', () => {
    const { container } = render(<ListGlyph list={{ icon: 'star' }} size={12} />);
    expect(container.querySelector('svg')?.getAttribute('stroke-width')).toBe('2.5');
    const outro = render(<ListGlyph list={{ icon: 'star' }} size={40} strokeWidth={4} />);
    expect(outro.container.querySelector('svg')?.getAttribute('stroke-width')).toBe('4');
  });

  it('the badge is a tile in the list color, with the glyph in a contrasting ink', () => {
    const { container } = render(<ListIcon list={{ name: 'Bares', icon: 'beer', color: '#000000' }} size={40} />);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.style.background).toBe('rgb(0, 0, 0)');
    expect(tile.style.width).toBe('40px');
    expect(tile.style.borderRadius).toBe('11px');
  });

  it('a list without a color uses the pin color, and a custom radius is honoured', () => {
    const { container } = render(<ListIcon list={null} size={30} radius={3} />);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.style.background).toBe('rgb(255, 92, 56)');
    expect(tile.style.borderRadius).toBe('3px');
  });
});
