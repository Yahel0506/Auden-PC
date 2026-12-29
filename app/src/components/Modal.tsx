import { useLayoutEffect, useRef, type CSSProperties, type FormEvent, type HTMLAttributes, type PointerEvent, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { useUi } from '@/state/ui';
import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { flexFrom } from './liquid/glassFlex';
import { DIALOG_MOTION, leavePopup, morphIn } from './popup';

/** A question and its answers. A card with more in it says how wide it is. */
export const ALERT_WIDTH = 380;

interface ModalProps extends Omit<HTMLAttributes<HTMLElement>, 'onSubmit'> {
  onClose: () => void;
  width?: number;
  /** The player's own dark palette whatever the theme is. */
  dark?: boolean;
  /** Given, the card is a form. */
  onSubmit?: () => void;
  cardRef?: Ref<HTMLElement>;
  children: ReactNode;
}

/**
 * The frame of every dialog : the scrim, and a card of glass.
 * The scrim is beside the card, not around it, so the card's glass sees the page. Escape is the caller's.
 */
export function Modal({ onClose, width = ALERT_WIDTH, dark, onSubmit, cardRef, className = '', style, children, ...card }: ModalProps) {
  const overPlayer = useUi((s) => s.fullScreen);
  const root = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    morphIn(el.querySelector<HTMLElement>('[data-popup-card]')!, scrim.current, DIALOG_MOTION);
    return () => leavePopup(el, DIALOG_MOTION);
  }, []);
  const props = {
    ...card,
    'aria-modal': true,
    'data-popup-card': '',
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      card.onPointerDown?.(event);
      if (!('morphing' in event.currentTarget.dataset)) flexFrom(event.currentTarget, event.nativeEvent, 'menu');
    },
    className: `glass-alert ${overPlayer ? 'over-player' : ''} rounded-[34px] relative flex max-h-[calc(100vh-96px)] flex-col overflow-hidden outline-none ${dark ? 'glass-dark text-white' : 'text-primary'} ${className}`,
    style: { width: `min(${width}px, calc(100vw - 32px))`, ...style } as CSSProperties,
  };
  const inside = (
    <>
      <GlassRim />
      {children}
    </>
  );
  return createPortal(
    <div ref={root} className="fixed inset-0 z-(--z-modal) grid place-items-center">
      <div ref={scrim} data-popup-scrim="" className="absolute inset-0 bg-black/28" onPointerDown={onClose} aria-hidden="true" />
      {onSubmit ? (
        <form
          {...props}
          ref={cardRef as Ref<HTMLFormElement>}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {inside}
        </form>
      ) : (
        <div {...props} ref={cardRef as Ref<HTMLDivElement>}>
          {inside}
        </div>
      )}
    </div>,
    document.body,
  );
}
