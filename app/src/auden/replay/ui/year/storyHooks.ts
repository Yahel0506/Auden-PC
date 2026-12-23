import { useEffect, useState } from 'react';

/** The app's reduce-animation switch or the system's setting, followed as it changes. */
export { useReducedMotion } from '@/lib/reduceMotion';

/** Whether the document is visible (not in a background tab), followed as it changes. */
export function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}

/** Whether the window has the focus, followed as it changes. */
export function useWindowFocused(): boolean {
  const [focused, setFocused] = useState(() => typeof document === 'undefined' || document.hasFocus());
  useEffect(() => {
    const on = () => setFocused(true);
    const off = () => setFocused(false);
    window.addEventListener('focus', on);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('focus', on);
      window.removeEventListener('blur', off);
    };
  }, []);
  return focused;
}

/** The story is live while it is on screen: the document visible and the window focused. Nothing draws otherwise. */
export function useLiveStory(): boolean {
  const visible = useDocumentVisible();
  const focused = useWindowFocused();
  return visible && focused;
}
