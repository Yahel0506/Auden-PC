// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { fakeDeps, offerOf, unit } from '@/auden/transfer/fakes';
import { setTransferDeps, useTransfer } from '@/auden/transfer/session';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let ytSignedIn = true;
let spotifySignedIn = true;
vi.mock('@/data/music/queries', () => ({ useSignedIn: () => ytSignedIn }));
vi.mock('@/extension/useSpotifyAuth', () => ({ useSpotifySignedIn: () => spotifySignedIn, openSpotifySignIn: vi.fn() }));
vi.mock('@/extension/useExtension', () => ({ useExtension: () => ({ state: 'present', extension: {} }) }));
vi.mock('@/components/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock('@/auden/playlists/matchReview', () => ({ useMatchReview: { getState: () => ({ open: vi.fn() }) } }));

import TransferPage from './TransferPage';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  localStorage.clear();
  ytSignedIn = true;
  spotifySignedIn = true;
  useTransfer.getState().reset();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setTransferDeps(null);
});

const render = () => act(() => root.render(<MemoryRouter><TransferPage /></MemoryRouter>));
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('Transfer page', () => {
  it('lists what the computer cannot sign in to as plain text with the reason, not as buttons', () => {
    render();
    const apple = [...host.querySelectorAll('li')].find((li) => li.textContent?.includes('Apple Music'));
    expect(apple?.textContent).toContain(translateUi('transfer.no_signin_service'));
    expect(apple?.querySelector('button')).toBeNull();
    expect([...host.querySelectorAll('li')].find((li) => li.textContent?.includes('Tidal'))?.querySelector('button')).toBeNull();
  });

  it('a service that is not signed in says how, and cannot be picked', () => {
    spotifySignedIn = false;
    render();
    const row = [...host.querySelectorAll('li')].find((li) => li.textContent?.includes(translateUi('transfer.sign_in_spotify')));
    expect(row).toBeTruthy();
    expect(row!.querySelector('[aria-pressed]')).toBeNull();
  });

  it('every button on the first screen does something: the main one waits for a choice', () => {
    render();
    expect(button(translateUi('transfer.see_music'))!.disabled).toBe(true);
  });

  it('shows the likes, playlists, albums and artists apart, each kind with its count', async () => {
    const deps = fakeDeps({ readOffer: vi.fn(async () => offerOf({ albums: [{ ...unit('album', 'a', 'Kind of Blue'), subtitle: 'Miles Davis' }], artists: [unit('artist', 'r', 'Nina Simone')] })) });
    setTransferDeps(deps);
    render();
    act(() => button('Spotify')!.click());
    await act(async () => button(translateUi('transfer.see_music'))!.click());
    await flush();
    const tab = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[role=radio]')].find((b) => b.textContent?.startsWith(name))!;
    expect([...host.querySelectorAll('[role=radio]')].map((b) => b.textContent)).toEqual(['Playlists (2)', 'Albums (1)', 'Artists (1)']);
    expect(host.textContent).toContain('One');
    expect(host.textContent).not.toContain('Kind of Blue');
    act(() => tab('Albums').click());
    expect(host.textContent).toContain('Kind of BlueMiles Davis');
    expect(host.textContent).not.toContain('One');
    act(() => tab('Artists').click());
    act(() => [...host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].at(-1)!.click());
    act(() => button(translateUi('transfer.review'))!.click());
    expect(host.textContent).toContain('1 artist');
    await act(async () => button(translateUi('transfer.confirm_button_device'))!.click());
    await flush();
    expect(vi.mocked(deps.followArtists).mock.calls[0]![0].map((a) => a.title)).toEqual(['Nina Simone']);
  });

  it('the account write is only offered after the confirmation shows the counts', async () => {
    const deps = fakeDeps();
    setTransferDeps(deps);
    render();
    act(() => button('Spotify')!.click());
    act(() => [...host.querySelectorAll<HTMLButtonElement>('[aria-pressed]')].find((b) => b.textContent?.includes(translateUi('transfer.target_ytmusic')))!.click());
    await act(async () => button(translateUi('transfer.see_music'))!.click());
    await flush();
    act(() => host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
    expect(button(translateUi('transfer.confirm_button_account'))).toBeUndefined();
    act(() => button(translateUi('transfer.review'))!.click());
    expect(host.textContent?.toLowerCase()).toContain(translateUi('transfer.count_likes').toLowerCase());
    expect(host.textContent).toContain(translateUi('transfer.target_ytmusic'));
    expect(deps.likeInAccount).not.toHaveBeenCalled();
    await act(async () => button(translateUi('transfer.confirm_button_account'))!.click());
    await flush();
    expect(deps.likeInAccount).toHaveBeenCalled();
  });
});
