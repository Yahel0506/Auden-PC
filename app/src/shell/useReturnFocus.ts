import { useRef, useState } from 'react';

/**
 * An open/closed state for a dialog that hands focus back, when it closes, to what had it when it opened (a button
 * the listener pressed). The focus is given after the next frame, once the dialog's own teardown is done with it.
 */
export function useReturnFocus(): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const setOpen = (next: boolean) => {
    if (next) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    else requestAnimationFrame(() => opener.current?.focus());
    setOpenState(next);
  };
  return [open, setOpen];
}
