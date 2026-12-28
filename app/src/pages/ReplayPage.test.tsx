// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredBucket } from '@/auden/db/schema';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mockBuckets: StoredBucket[] = [];
vi.mock('@/auden/stats/listening', () => ({
  listeningMonths: () => Promise.resolve(mockBuckets),
}));

import ReplayPage from './ReplayPage';

/** December 2026: today is the 17th, a Thursday, so this week runs from the 14th. */
const NOW = new Date(2026, 11, 17, 12, 0, 0);

function bucket(partial: Partial<StoredBucket> & Pick<StoredBucket, 'month'>): StoredBucket {
  return {
    version: 1,
    tracks: [],
    artists: [],
    albums: [],
    hours: new Array(24).fill(0),
    days: {},
    trackDays: null,
    artistDays: null,
    albumDays: null,
    ...partial,
  };
}

/** Two songs in December: one heard on the 2nd and the 15th, one heard on the 16th. Minutes: 25 this week, 30 this month. */
const fixture = (): StoredBucket[] => [
  bucket({
    month: '2026-12',
    tracks: [
      {
        id: 'dQw4w9WgXcQ',
        title: 'Never',
        artist: 'Rick',
        album: null,
        albumId: null,
        artistId: 'UCrick',
        art: null,
        ms: 600_000,
        plays: 10,
        last: 0,
        days: { '2026-12-02': { ms: 300_000, plays: 5 }, '2026-12-15': { ms: 300_000, plays: 5 } },
      },
      {
        id: 'aaaaaaaaaaa',
        title: 'Other Song',
        artist: 'Band',
        album: 'Album X',
        albumId: 'MPREb_x',
        artistId: 'UCband',
        art: null,
        ms: 1_200_000,
        plays: 3,
        last: 0,
        days: { '2026-12-16': { ms: 1_200_000, plays: 3 } },
      },
    ],
    artists: [
      { name: 'Band', sub: null, art: null, id: 'UCband', ms: 1_200_000, plays: 3, key: null, days: { '2026-12-16': { ms: 1_200_000, plays: 3 } } },
      { name: 'Rick', sub: null, art: null, id: 'UCrick', ms: 600_000, plays: 10, key: null, days: { '2026-12-02': { ms: 300_000, plays: 5 }, '2026-12-15': { ms: 300_000, plays: 5 } } },
    ],
    hours: Array.from({ length: 24 }, (_, h) => (h === 21 ? 1_800_000 : 0)),
    days: { 2: 300_000, 15: 300_000, 16: 1_200_000 },
  }),
];

let host: HTMLDivElement;
let root: Root;
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function render() {
  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ReplayPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
}

/** Lets the stored-listening query resolve: a few short ticks, so a busy machine still gets there. */
async function flush() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

const text = () => host.textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  queryClient.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe('ReplayPage', () => {
  it('renders the period label, the sentence and the hero cards from the stored listening', async () => {
    mockBuckets = fixture();
    render();
    await flush();

    expect(text()).toContain('This week');
    expect(text()).toContain('25 minutes');
    // The minutes card, the top song and the top artist of the week.
    expect(text()).toContain('Minutes listened');
    expect(text()).toContain('Other Song');
    expect(host.querySelector('h1')?.textContent).toBe('Rewind');
  });

  it('switches to the month and recomputes the period from the same listening', async () => {
    mockBuckets = fixture();
    render();
    await flush();
    expect(text()).toContain('25 minutes');

    const month = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Month');
    expect(month).toBeTruthy();
    act(() => month!.click());
    await flush();

    expect(month!.getAttribute('aria-pressed')).toBe('true');
    expect(text()).toContain('30 minutes');
    expect(text()).toContain('in December');
  });

  it('says so when the period holds no listening', async () => {
    mockBuckets = [];
    render();
    await flush();

    expect(text()).toContain('Not enough listening yet');
    expect(text()).toContain('Play a few more songs this week to unlock your Auden Rewind.');
    expect(text()).not.toContain('Minutes listened');
  });
});
