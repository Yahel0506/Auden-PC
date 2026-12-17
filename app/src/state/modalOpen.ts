import { create } from 'zustand';

/**
 * How many modals are open right now. A modal that is not in the page's own
 * stacking order (a portal, or a fixed overlay inside the page) counts itself
 * here, so chrome that sits in the page layer (the extension banner) can hide
 * under it.
 */
interface ModalOpenState {
  count: number;
  push: () => void;
  pop: () => void;
}

export const useModalOpen = create<ModalOpenState>((set) => ({
  count: 0,
  push: () => set((s) => ({ count: s.count + 1 })),
  pop: () => set((s) => ({ count: Math.max(0, s.count - 1) })),
}));
