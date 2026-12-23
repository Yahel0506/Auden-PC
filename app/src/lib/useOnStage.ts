import { useEffect, useState, type RefObject } from 'react';
import { useUi } from '@/state/ui';

/** Whether [ref] can be seen: on screen, in a visible window and not under the full-screen player. What moves asks this. */
export function useOnStage(ref: RefObject<Element | null>): boolean {
  const covered = useUi((s) => s.fullScreen);
  const [inView, setInView] = useState(false);
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? false));
    observer.observe(el);
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ref]);
  return inView && visible && !covered;
}
