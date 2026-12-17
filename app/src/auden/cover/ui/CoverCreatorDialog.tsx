import { useEffect, useId, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Image as ImageIcon, Paintbrush, Smile, Tag, Type, type LucideIcon } from 'lucide-react';
import { t } from '@/auden/backup/ui/i18n';
import { type CoverLayer, newImageLayer, newTextLayer, serializeDesign } from '../design';
import { renderCoverToBlob } from '../render';
import { CoverCanvas } from './CoverCanvas';
import { CreatorPanel } from './CoverPanels';
import { type CoverTab, editorReducer, initialEditorState } from './editorState';
import { makeLayerEnv } from './canvasEnv';
import { useModalOpen } from '@/state/modalOpen';

export interface CoverCreatorProps {
  open: boolean;
  playlistTitle: string;
  songCount: number;
  initialDesign?: string;
  /** The pictures the design names by index: picture "n" is `images[n]`. */
  images?: Blob[];
  /** The cover, its design, and the pictures the design refers to (in id order, renumbered from "0"). */
  onSave(blob: Blob, designJson: string, images: Blob[]): void;
  onCancel(): void;
}

/** The cover creator, as a large dialog: the square cover on the left, the tabs and their panel on the right. */
export function CoverCreatorDialog(props: CoverCreatorProps): ReactNode {
  if (!props.open) return null;
  return createPortal(<CreatorSession {...props} />, document.body);
}

const TABS: { id: CoverTab; icon: LucideIcon; label: string }[] = [
  { id: 'background', icon: Paintbrush, label: 'cover_creator.tab_background' },
  { id: 'text', icon: Type, label: 'cover_creator.tab_text' },
  { id: 'image', icon: ImageIcon, label: 'cover_creator.tab_image' },
  { id: 'labels', icon: Tag, label: 'cover_creator.tab_labels' },
  { id: 'stickers', icon: Smile, label: 'cover_creator.tab_stickers' },
];

/** The pixels a saved cover is drawn at: the size the picture is stored at. */
const SAVED_SIDE = 1024;

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

function CreatorSession({ playlistTitle, songCount, initialDesign, images: initialImages, onSave, onCancel }: Omit<CoverCreatorProps, 'open'>) {
  const titleId = useId();
  const pushModal = useModalOpen((s) => s.push);
  const popModal = useModalOpen((s) => s.pop);
  useEffect(() => {
    pushModal();
    return popModal;
  }, [pushModal, popModal]);
  const [state, dispatch] = useReducer(editorReducer, undefined, () => initialEditorState(playlistTitle, initialDesign));
  const images = useRef(new Map<string, ImageBitmap>());
  // The pictures as they were given or picked, kept for saving (the bitmaps are only for drawing).
  const [sources] = useState(() => new Map<string, Blob>((initialImages ?? []).map((blob, i) => [String(i), blob])));
  const [imageVersion, bumpImages] = useReducer((n: number) => n + 1, 0);
  const [textFocus, setTextFocus] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countText = songCount > 0 ? t('cover_creator.count_songs', { count: songCount }) : '';

  // Pictures the cover was saved with arrive as blobs, in the order their layers name them: "0", "1", ...
  useEffect(() => {
    if (!initialImages?.length || typeof createImageBitmap !== 'function') return;
    let cancelled = false;
    void (async () => {
      for (const [i, blob] of initialImages.entries()) {
        try {
          const bitmap = await createImageBitmap(blob);
          if (cancelled) {
            bitmap.close();
            return;
          }
          images.current.set(String(i), bitmap);
        } catch {
          // A picture that will not decode leaves its layer empty, as on Android.
        }
      }
      if (!cancelled) bumpImages();
    })();
    return () => {
      cancelled = true;
    };
  }, [initialImages]);

  useEffect(() => {
    const pictures = images.current;
    return () => {
      for (const bitmap of pictures.values()) bitmap.close();
      pictures.clear();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // As on Android: the first Escape lets go of the selection, the next one leaves.
        if (state.selectedId !== null) dispatch({ type: 'select', id: null });
        else onCancel();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedId !== null && !isTyping(e.target)) {
        e.preventDefault();
        dispatch({ type: 'delete', id: state.selectedId });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.selectedId, onCancel]);

  const env = useMemo(() => makeLayerEnv(images.current), [imageVersion]);

  const onAddText = () => {
    dispatch({ type: 'add', build: (id) => newTextLayer(id, '') });
    setTextFocus((n) => n + 1);
  };

  const onEditText = (id: number) => {
    dispatch({ type: 'select', id });
    setTextFocus((n) => n + 1);
  };

  const onPickImage = async (file: File) => {
    try {
      const bitmap = await createImageBitmap(file);
      const taken = [...images.current.keys(), ...state.design.layers.flatMap((l: CoverLayer) => (l.kind === 'image' ? [l.blobId] : []))];
      const blobId = String(Math.max(-1, ...taken.map(Number).filter(Number.isFinite)) + 1);
      images.current.set(blobId, bitmap);
      sources.set(blobId, file);
      bumpImages();
      dispatch({ type: 'add', build: (id) => newImageLayer(id, blobId) });
      setError(null);
    } catch {
      setError(t('cover_crop.failed'));
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const blob = await renderCoverToBlob(state.design, SAVED_SIDE, images.current);
      // Only the pictures the design still uses are kept, renumbered from "0" so each one's index is its id.
      const used = [...new Set(state.design.layers.flatMap((l: CoverLayer) => (l.kind === 'image' ? [l.blobId] : [])))]
        .filter((id) => sources.has(id))
        .sort((a, b) => Number(a) - Number(b));
      const renumber = new Map(used.map((id, n) => [id, String(n)]));
      const design = {
        ...state.design,
        layers: state.design.layers.map((l: CoverLayer) => (l.kind === 'image' && renumber.has(l.blobId) ? { ...l, blobId: renumber.get(l.blobId)! } : l)),
      };
      onSave(blob, serializeDesign(design), used.map((id) => sources.get(id)!));
    } catch {
      setSaving(false);
      setError(t('cover_creator.save_failed'));
    }
  };

  return (
    <div
      className="fixed inset-0 z-(--z-modal) grid animate-fade place-items-center bg-scrim"
      onPointerDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[min(640px,calc(100vh-32px))] w-[min(880px,calc(100vw-32px))] animate-zoom flex-col overflow-hidden rounded-[14px] bg-page shadow-glass"
      >
        <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-3">
          <div className="justify-self-start">
            <button type="button" onClick={onCancel} className="rounded-[10px] px-3 py-1.5 type-callout-emphasized text-primary hover:bg-quinary">
              {t('cover_creator.cancel')}
            </button>
          </div>
          <h2 id={titleId} className="type-title-3-emphasized text-primary">
            {t('cover_creator.title')}
          </h2>
          <div className="justify-self-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded-[10px] px-3 py-1.5 type-callout-emphasized text-key hover:bg-quinary disabled:opacity-45"
            >
              {t('cover_creator.save')}
            </button>
          </div>
        </header>
        {error && (
          <p role="alert" className="shrink-0 px-5 pb-1 type-callout text-destructive">
            {error}
          </p>
        )}
        {/* On a wide screen the body is as tall as the square cover (480px) so the dialog ends right under it. */}
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-5 md:h-[480px] md:flex-row">
          <div
            className="flex shrink-0 flex-col items-center md:w-[480px]"
            // A press outside the square (not on a control) lets go of the selection.
            onPointerDown={(e) => e.target === e.currentTarget && dispatch({ type: 'select', id: null })}
          >
            <CoverCanvas
              design={state.design}
              selectedId={state.selectedId}
              images={images.current}
              imageVersion={imageVersion}
              env={env}
              dispatch={dispatch}
              onEditText={onEditText}
            />
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
            {/* Columns sized to their labels, spread across the row: "Background" is not cut to "Backgr..." in a fifth of the width. */}
            <div role="group" aria-label={t('cover_creator.title')} className="grid shrink-0 grid-cols-[repeat(5,auto)] justify-between gap-1 rounded-[14px] bg-quinary p-1">
              {TABS.map(({ id, icon: Icon, label }) => {
                const on = state.tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => dispatch({ type: 'tab', tab: id })}
                    className={`flex flex-col items-center gap-1 rounded-[10px] px-1 py-2 transition-colors ${
                      on ? 'bg-page text-key shadow-glass' : 'text-secondary hover:text-primary'
                    }`}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span className="max-w-full truncate type-caption-1">{t(label)}</span>
                  </button>
                );
              })}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <CreatorPanel
                state={state}
                dispatch={dispatch}
                title={playlistTitle.trim() === '' ? ' ' : playlistTitle}
                countText={countText}
                textFocus={textFocus}
                onAddText={onAddText}
                onPickImage={(file) => void onPickImage(file)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

