import { useEffect, useRef, useState, type Dispatch, type ReactNode } from 'react';
import { MdAddCircleOutline, MdRemoveCircleOutline, MdShuffle } from '@/components/icons/mobile';
import { t } from '@/auden/backup/ui/i18n';
import {
  BACKGROUND_STYLES, COVER_FONTS, CoverPalette, IMAGE_EFFECTS, IMAGE_SHAPES, LABEL_STYLES, STICKER_GROUPS,
  TEXT_EFFECTS, effectDefaults, newLabelLayer, newStickerLayer, randomBackground, randomizeText,
  type CoverBackground, type CoverFont, type CoverLayer, type ImageEffect, type ImageLayer, type ImageShape,
  type StickerGroup, type TextEffect, type TextLayer, type StickerKind,
} from '../design';
import { renderCover, FONT_STACK } from '../render';
import { drawLabelPreview } from '../labels';
import { STICKER_KINDS, drawStickerPreview } from '../stickers';
import { cssColor } from '../surface';
import { ColorPicker } from './ColorPicker';
import { type EditorAction, type EditorState, selectedLayer } from './editorState';

export interface PanelProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  /** The playlist's name: what the labels are set with. */
  title: string;
  /** "N songs" for the labels that carry it; empty when the count is not known. */
  countText: string;
  /** Changes when the text being typed into should take the focus. */
  textFocus: number;
  onAddText: () => void;
  onPickImage: (file: File) => void;
}

/** The tab's panel: what the chosen tab adds to the cover and how the selected layer is styled. */
export function CreatorPanel(props: PanelProps) {
  const { state } = props;
  switch (state.tab) {
    case 'background':
      return (
        <BackgroundPanel
          bg={state.design.background}
          onChange={(background) => props.dispatch({ type: 'background', background })}
        />
      );
    case 'text': {
      const layer = selectedLayer(state);
      return <TextPanel layer={layer?.kind === 'text' ? layer : null} {...props} />;
    }
    case 'image': {
      const layer = selectedLayer(state);
      return <ImagePanel layer={layer?.kind === 'image' ? layer : null} {...props} />;
    }
    case 'labels':
      return <LabelPanel {...props} selected={selectedLayer(state)} />;
    case 'stickers':
      return <StickerPanel dispatch={props.dispatch} />;
  }
}

// ---- Shared controls ----

/** A preview tile: [paint] draws into the canvas at its pixel size; the tile keeps [ratio] width over height. */
function Painted({ paint, deps, ratio = 1 }: { paint: (c: CanvasRenderingContext2D, w: number, h: number) => void; deps: unknown[]; ratio?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    const c = canvas.getContext('2d');
    if (c) paint(c, canvas.width, canvas.height);
    // The painter is re-made each render; its inputs are the deps.
  }, deps);
  return <canvas ref={ref} aria-hidden="true" className="block w-full squircle-[10px] bg-quinary" style={{ aspectRatio: String(ratio) }} />;
}

function Tile({ selected, label, testId, onClick, children }: {
  selected: boolean; label?: string; testId?: string; onClick: () => void; children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-w-0 flex-col gap-1.5 squircle-[12px] p-1 text-left outline-none transition-colors ${
        selected ? 'ring-2 ring-key' : 'hover:bg-quinary'
      }`}
    >
      {children}
      {label && <span className={`truncate px-0.5 type-caption-1 ${selected ? 'text-primary' : 'text-secondary'}`}>{label}</span>}
    </button>
  );
}

function Segments<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" className="flex gap-1 squircle-[10px] bg-quinary p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
          className={`min-w-0 flex-1 truncate squircle-[8px] px-2 py-1.5 type-callout-emphasized transition-colors ${
            o.id === value ? 'bg-page text-primary shadow-glass' : 'text-secondary hover:text-primary'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-pill px-3.5 py-1.5 type-callout-emphasized transition-colors ${
        on ? 'bg-key text-white' : 'bg-quinary text-primary hover:bg-quaternary'
      }`}
    >
      {children}
    </button>
  );
}

function Pill({ onClick, icon, children }: { onClick: () => void; icon?: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-pill bg-quinary px-4 py-2 type-callout-emphasized text-primary transition-colors hover:bg-quaternary"
    >
      {icon}
      {children}
    </button>
  );
}

function IconButton({ label, onClick, children, tone = 'text-secondary' }: { label: string; onClick: () => void; children: ReactNode; tone?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-quinary ${tone}`}
    >
      {children}
    </button>
  );
}

function Slider({ label, value, min, max, step, display, onChange }: {
  label: string; value: number; min: number; max: number; step: number; display: string; onChange: (v: number) => void;
}) {
  return (
    <label className="grid grid-cols-[6.5rem_minmax(0,1fr)_3rem] items-center gap-3 type-callout text-primary">
      <span className="truncate text-secondary">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-key"
      />
      <span className="text-right tabular-nums text-tertiary">{display}</span>
    </label>
  );
}

function EmptyPanel({ button, hint, onClick }: { button: string; hint: string; onClick: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <Pill onClick={onClick} icon={<MdAddCircleOutline size={18} />}>{button}</Pill>
      <p className="type-callout text-secondary">{hint}</p>
    </div>
  );
}

const percent = (v: number) => `${Math.round(v * 100)}%`;

// ---- Background ----

function BackgroundPanel({ bg, onChange }: { bg: CoverBackground; onChange: (bg: CoverBackground) => void }) {
  const [page, setPage] = useState<'color' | 'style'>('color');
  const [stop, setStop] = useState(0);
  const colors = bg.colors.length === 0 ? [0xff000000] : bg.colors;
  const selectedStop = Math.min(stop, colors.length - 1);

  return (
    <div className="flex flex-col gap-4">
      <Segments
        options={[
          { id: 'color', label: t('cover_creator.color') },
          { id: 'style', label: t('cover_creator.style') },
        ]}
        value={page}
        onChange={setPage}
      />
      {page === 'color' ? (
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            {colors.map((color, i) => (
              <button
                key={i}
                type="button"
                aria-label={`${t('cover_creator.color')} ${i + 1}`}
                aria-pressed={i === selectedStop}
                onClick={() => setStop(i)}
                className={`h-8 w-8 rounded-full ${i === selectedStop ? 'ring-2 ring-primary ring-offset-2 ring-offset-page' : ''}`}
                style={{ background: cssColor(color) }}
              />
            ))}
            {colors.length > 2 && (
              <IconButton
                label={t('cover_creator.remove_color')}
                onClick={() => {
                  onChange({ ...bg, colors: colors.filter((_, i) => i !== selectedStop) });
                  setStop(0);
                }}
              >
                <MdRemoveCircleOutline size={18} />
              </IconButton>
            )}
            {colors.length < 4 && (
              <IconButton
                label={t('cover_creator.add_color')}
                onClick={() => {
                  onChange({ ...bg, colors: [...colors, CoverPalette.random(Math.random)] });
                  setStop(colors.length);
                }}
              >
                <MdAddCircleOutline size={18} />
              </IconButton>
            )}
            <span className="flex-1" />
            <IconButton
              label={t('cover_creator.shuffle_colors')}
              onClick={() => onChange({ ...bg, colors: colors.map(() => CoverPalette.random(Math.random)) })}
            >
              <MdShuffle size={18} />
            </IconButton>
          </div>
          <ColorPicker
            key={selectedStop}
            current={colors[selectedStop] ?? 0xff000000}
            onPick={(picked) => onChange({ ...bg, colors: colors.map((c, i) => (i === selectedStop ? picked : c)) })}
          />
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <Slider
                label={t('cover_creator.grain')}
                value={bg.grain}
                min={0}
                max={1}
                step={0.01}
                display={percent(bg.grain)}
                onChange={(grain) => onChange({ ...bg, grain })}
              />
            </div>
            <IconButton
              label={t('cover_creator.reroll')}
              onClick={() => onChange({ ...bg, seed: Math.floor(Math.random() * 10_000) })}
            >
              <MdShuffle size={18} />
            </IconButton>
          </div>
          <div>
            <Pill onClick={() => onChange(randomBackground(Math.random))} icon={<MdShuffle size={16} />}>
              {t('cover_creator.randomize')}
            </Pill>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {BACKGROUND_STYLES.map((style) => (
              <Tile
                key={style}
                label={t(`cover_creator.bg_${style.toLowerCase()}`)}
                selected={style === bg.style}
                onClick={() => onChange({ ...bg, style })}
              >
                <Painted
                  deps={[style, bg.colors, bg.seed]}
                  paint={(c, w, h) => {
                    renderCover(c, { background: { ...bg, style, grain: 0 }, layers: [] }, Math.min(w, h), new Map());
                  }}
                />
              </Tile>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---- Text ----

const TEXT_FONT_KEY: Record<CoverFont, string> = {
  PRO: 'cover_creator.font_pro',
  SANS: 'cover_creator.font_sans',
  CONDENSED: 'cover_creator.font_condensed',
  SERIF: 'cover_creator.font_serif',
  MONO: 'cover_creator.font_mono',
  TYPEWRITER: 'cover_creator.font_typewriter',
  SCRIPT: 'cover_creator.font_script',
  HANDWRITTEN: 'cover_creator.font_handwritten',
  SMALLCAPS: 'cover_creator.font_smallcaps',
};

const EFFECT_KEY: Record<TextEffect, string> = {
  NONE: 'cover_creator.effect_none',
  SHADOW: 'cover_creator.effect_shadow',
  NEON: 'cover_creator.effect_neon',
  GLITCH: 'cover_creator.effect_glitch',
  EXTRUDE: 'cover_creator.effect_extrude',
  ECHO: 'cover_creator.effect_echo',
  ARC: 'cover_creator.effect_arc',
  WAVE: 'cover_creator.effect_wave',
  DISPLACE: 'cover_creator.effect_displace',
  STACK: 'cover_creator.effect_stack',
  FLAG: 'cover_creator.effect_flag',
  SPHERE: 'cover_creator.effect_sphere',
};

/** The two numbers an effect is set by: what each is called and how far it goes (TextEffect.params on Android). */
const EFFECT_PARAMS: Record<TextEffect, [string, number, number, string, number, number] | null> = {
  NONE: null,
  SHADOW: ['cover_creator.param_distance', 0, 40, 'cover_creator.param_blur', 1, 40],
  NEON: ['cover_creator.param_glow', 2, 24, 'cover_creator.param_intensity', 1, 10],
  GLITCH: ['cover_creator.param_split', 1, 20, 'cover_creator.param_cuts', 0, 10],
  EXTRUDE: ['cover_creator.param_depth', 2, 40, 'cover_creator.param_angle', 0, 360],
  ECHO: ['cover_creator.param_copies', 1, 8, 'cover_creator.param_distance', 2, 40],
  ARC: ['cover_creator.param_bend', -10, 10, 'cover_creator.param_taper', 0, 10],
  WAVE: ['cover_creator.param_amplitude', 1, 20, 'cover_creator.param_frequency', 1, 10],
  DISPLACE: ['cover_creator.param_frequency', 1, 8, 'cover_creator.param_intensity', 1, 30],
  STACK: ['cover_creator.param_copies', 1, 8, 'cover_creator.param_spacing', 2, 15],
  FLAG: ['cover_creator.param_copies', 1, 8, 'cover_creator.param_spacing', 2, 15],
  SPHERE: ['cover_creator.param_intensity', 1, 10, '', 0, 0],
};

function TextPanel({ layer, dispatch, textFocus, onAddText }: PanelProps & { layer: TextLayer | null }) {
  const [page, setPage] = useState<'font' | 'style' | 'color' | 'effects'>('font');
  const [mode, setMode] = useState<'fill' | 'stroke'>('fill');
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (textFocus > 0) textRef.current?.focus();
  }, [textFocus]);

  if (!layer) {
    return <EmptyPanel button={t('cover_creator.add_text')} hint={t('cover_creator.add_text_hint')} onClick={onAddText} />;
  }
  const set = (patch: Partial<TextLayer>) => dispatch({ type: 'replace', layer: { ...layer, ...patch } });
  const params = EFFECT_PARAMS[layer.effect];

  return (
    <div className="flex flex-col gap-4">
      <textarea
        ref={textRef}
        aria-label={t('cover_creator.tab_text')}
        value={layer.text}
        placeholder={t('cover_creator.type_here')}
        rows={2}
        onChange={(e) => set({ text: e.target.value })}
        onBlur={() => dispatch({ type: 'finishText', id: layer.id })}
        className="w-full resize-none squircle-[10px] border-0 bg-quinary px-3 py-2 type-body text-primary shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)] outline-none placeholder:text-tertiary "
      />
      <Segments
        options={[
          { id: 'font', label: t('cover_creator.font') },
          { id: 'style', label: t('cover_creator.style') },
          { id: 'color', label: t('cover_creator.color') },
          { id: 'effects', label: t('cover_creator.effects') },
        ]}
        value={page}
        onChange={setPage}
      />

      {page === 'font' && (
        <div className="grid grid-cols-3 gap-2.5">
          {COVER_FONTS.map((font) => (
            <Tile key={font} label={t(TEXT_FONT_KEY[font])} selected={font === layer.font} onClick={() => set({ font })}>
              <span
                aria-hidden="true"
                className="grid aspect-[1.25] w-full place-items-center squircle-[10px] bg-quinary text-[30px] leading-none text-primary"
                style={{ fontFamily: FONT_STACK[font], fontWeight: 700 }}
              >
                Aa
              </span>
            </Tile>
          ))}
        </div>
      )}

      {page === 'style' && (
        <div className="flex flex-col gap-2.5">
          <Slider label={t('cover_creator.size')} value={layer.size} min={30} max={220} step={1} display={String(Math.round(layer.size))} onChange={(size) => set({ size })} />
          <Slider label={t('cover_creator.width')} value={layer.stretch} min={0.5} max={3} step={0.01} display={percent(layer.stretch)} onChange={(stretch) => set({ stretch })} />
          <Slider label={t('cover_creator.weight')} value={layer.weight} min={100} max={900} step={100} display={String(layer.weight)} onChange={(weight) => set({ weight })} />
          <Slider label={t('cover_creator.slant')} value={layer.slant} min={0} max={1} step={0.01} display={percent(layer.slant)} onChange={(slant) => set({ slant })} />
          <Slider label={t('cover_creator.letter_spacing')} value={layer.spacing} min={-0.1} max={0.6} step={0.01} display={percent(layer.spacing)} onChange={(spacing) => set({ spacing })} />
          <Slider label={t('cover_creator.line_height')} value={layer.leading} min={0.6} max={1.6} step={0.01} display={percent(layer.leading)} onChange={(leading) => set({ leading })} />
          <Slider label={t('cover_creator.opacity')} value={layer.opacity} min={0.1} max={1} step={0.01} display={percent(layer.opacity)} onChange={(opacity) => set({ opacity })} />
          <div className="flex items-center gap-3 pt-1">
            <Chip on={layer.caps} onClick={() => set({ caps: !layer.caps })}>{t('cover_creator.caps')}</Chip>
            <Pill onClick={() => set(randomizeText(layer, Math.random))} icon={<MdShuffle size={16} />}>{t('cover_creator.randomize')}</Pill>
          </div>
        </div>
      )}

      {page === 'color' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2.5">
            <Chip on={mode === 'fill'} onClick={() => setMode('fill')}>
              <Swatch color={layer.fill} />
              {t('cover_creator.fill')}
            </Chip>
            <Chip
              on={mode === 'stroke'}
              onClick={() => {
                setMode('stroke');
                if (layer.stroke === null) set({ stroke: 0xff000000 });
              }}
            >
              <Swatch color={layer.stroke ?? 0xff000000} />
              {t('cover_creator.stroke')}
            </Chip>
            <span className="flex-1" />
            {mode === 'stroke' && layer.stroke !== null && (
              <IconButton
                label={t('cover_creator.remove_color')}
                onClick={() => {
                  set({ stroke: null });
                  setMode('fill');
                }}
              >
                <MdRemoveCircleOutline size={18} />
              </IconButton>
            )}
          </div>
          <ColorPicker
            key={`${layer.id}-${mode}`}
            current={mode === 'stroke' ? layer.stroke ?? 0xff000000 : layer.fill}
            onPick={(picked) => set(mode === 'stroke' ? { stroke: picked } : { fill: picked })}
          />
        </div>
      )}

      {page === 'effects' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {TEXT_EFFECTS.map((effect) => (
              <Chip
                key={effect}
                on={layer.effect === effect}
                onClick={() => set({ effect, ...effectDefaults(effect) })}
              >
                {t(EFFECT_KEY[effect])}
              </Chip>
            ))}
          </div>
          {params && (
            <>
              <Slider label={t(params[0])} value={layer.effectA} min={params[1]} max={params[2]} step={0.5} display={String(Math.round(layer.effectA))} onChange={(effectA) => set({ effectA })} />
              {params[3] && (
                <Slider label={t(params[3])} value={layer.effectB} min={params[4]} max={params[5]} step={0.5} display={String(Math.round(layer.effectB))} onChange={(effectB) => set({ effectB })} />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Swatch({ color }: { color: number }) {
  return <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full border border-primary/30" style={{ background: cssColor(color) }} />;
}

// ---- Image ----

const IMAGE_EFFECT_KEY: Record<ImageEffect, string> = {
  GRAYSCALE: 'cover_creator.fx_mono',
  SEPIA: 'cover_creator.fx_sepia',
  DUOTONE: 'cover_creator.fx_duotone',
  INVERT: 'cover_creator.fx_invert',
  POSTERIZE: 'cover_creator.fx_posterize',
  BLUR: 'cover_creator.param_blur',
  PIXELATE: 'cover_creator.fx_pixelate',
  HALFTONE: 'cover_creator.fx_halftone',
  GLITCH: 'cover_creator.effect_glitch',
  GLOW: 'cover_creator.param_glow',
  VIGNETTE: 'cover_creator.fx_vignette',
};

const SHAPE_KEY: Record<ImageShape, string> = {
  RECTANGLE: 'cover_creator.shape_square',
  ROUNDED: 'cover_creator.shape_rounded',
  CIRCLE: 'cover_creator.shape_circle',
};

function ImagePanel({ layer, dispatch, onPickImage }: PanelProps & { layer: ImageLayer | null }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const pick = () => fileRef.current?.click();
  const input = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      className="hidden"
      aria-label={t('cover_creator.add_image')}
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) onPickImage(file);
      }}
    />
  );
  if (!layer) {
    return (
      <>
        {input}
        <EmptyPanel button={t('cover_creator.add_image')} hint={t('cover_creator.add_image_hint')} onClick={pick} />
      </>
    );
  }
  const set = (patch: Partial<ImageLayer>) => dispatch({ type: 'replace', layer: { ...layer, ...patch } });
  // One effect per picture: choosing another replaces it, choosing the same one again takes it off.
  const active = (Object.entries(layer.effects) as [ImageEffect, number][])[0];

  return (
    <div className="flex flex-col gap-4">
      {input}
      <div>
        <Pill onClick={pick} icon={<MdAddCircleOutline size={16} />}>{t('cover_creator.add_image')}</Pill>
      </div>
      <section aria-label={t('cover_creator.effects')} className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {IMAGE_EFFECTS.map((fx) => (
            <Chip
              key={fx}
              on={active?.[0] === fx}
              onClick={() => set({ effects: active?.[0] === fx ? {} : { [fx]: 0.6 } })}
            >
              {t(IMAGE_EFFECT_KEY[fx])}
            </Chip>
          ))}
        </div>
        {active && (
          <Slider
            label={t(IMAGE_EFFECT_KEY[active[0]])}
            value={active[1]}
            min={0}
            max={1}
            step={0.01}
            display={percent(active[1])}
            onChange={(v) => set({ effects: { [active[0]]: v } })}
          />
        )}
      </section>
      <section aria-label={t('cover_creator.shape')} className="flex flex-wrap gap-2">
        {IMAGE_SHAPES.map((shape) => (
          <Chip key={shape} on={layer.shape === shape} onClick={() => set({ shape })}>
            {t(SHAPE_KEY[shape])}
          </Chip>
        ))}
      </section>
    </div>
  );
}

// ---- Labels ----

function LabelPanel({ dispatch, title, countText, selected }: PanelProps & { selected: CoverLayer | null }) {
  const current = selected?.kind === 'label' ? selected : null;
  const text = title.trim() === '' ? ' ' : title;
  return (
    <div className="flex flex-col gap-3">
      <p className="type-callout text-secondary">{t('cover_creator.labels_hint')}</p>
      <div className="grid grid-cols-2 gap-2.5">
        {LABEL_STYLES.map((style) => (
          <Tile
            key={style}
            selected={current?.style === style}
            testId={`label-${style}`}
            onClick={() => {
              if (current) dispatch({ type: 'replace', layer: { ...current, style } });
              else dispatch({ type: 'add', build: (id) => newLabelLayer(id, style, text, countText) });
            }}
          >
            <Painted ratio={1.9} deps={[style, text]} paint={(c) => drawLabelPreview(c.canvas, style, text)} />
          </Tile>
        ))}
      </div>
    </div>
  );
}

// ---- Stickers ----

const STICKER_GROUP_KEY: Record<StickerGroup, string> = {
  AUDEN: 'cover_creator.stickers_auden',
  VINTAGE: 'cover_creator.stickers_vintage',
  FUTURE: 'cover_creator.stickers_future',
  Y2K: 'cover_creator.stickers_y2k',
  GRAPHIC: 'cover_creator.stickers_graphic',
};

function StickerPanel({ dispatch }: { dispatch: Dispatch<EditorAction> }) {
  const [group, setGroup] = useState<StickerGroup>('AUDEN');
  const kinds = STICKER_KINDS.filter((k) => k.group === group).map((k) => k.kind);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {STICKER_GROUPS.map((g) => (
          <Chip key={g} on={g === group} onClick={() => setGroup(g)}>
            {t(STICKER_GROUP_KEY[g])}
          </Chip>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {kinds.map((kind: StickerKind) => (
          <Tile key={kind} selected={false} testId={`sticker-${kind}`} onClick={() => dispatch({ type: 'add', build: (id) => newStickerLayer(id, kind) })}>
            <Painted deps={[kind]} paint={(c) => drawStickerPreview(c.canvas, kind)} />
          </Tile>
        ))}
      </div>
    </div>
  );
}
