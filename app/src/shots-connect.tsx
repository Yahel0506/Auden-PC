// Isolated Auden Connect screenshot fixture. It is not imported by the product build.
import '@/auden/appearance/shape/start';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import type { DeviceEntry, PlaybackState } from '@bitchord/shared/auden-connect';
import type { Track } from '@/data/music/types';
import { queryClient } from '@/lib/queryClient';
import { AppShell } from '@/shell/AppShell';
import { mirrorPlayer, usePlayer } from '@/state/player';
import { useConnect, useConnectSettings } from '@/auden/connect/store';
import '@/styles/global.css';
import { applyAccent, useAccent } from '@/auden/accent/accent';

applyAccent(useAccent.getState().accent);

const devices: DeviceEntry[] = [
  { deviceId: 'auden-pc-fixture', name: 'This computer', platform: 'pc', online: true },
  { deviceId: 'auden-phone-fixture', name: 'Yahel’s phone', platform: 'android', online: true },
  { deviceId: 'auden-tv-fixture', name: 'Living room TV', platform: 'tv', online: true },
];

const track: Track = {
  videoId: 'auden-connect-fixture-track',
  title: 'Midnight City',
  artists: [{ name: 'M83', id: null }],
  album: { name: 'Hurry Up, We’re Dreaming', id: null },
  durationSec: 244,
  explicit: false,
  thumbnail: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#315c68"/><circle cx="200" cy="200" r="130" fill="#b6d8d6"/><circle cx="200" cy="200" r="82" fill="#292a42"/></svg>')}`,
  index: 1,
  plays: null,
};

const remoteState: PlaybackState = {
  queue: [{
    videoId: track.videoId,
    title: track.title,
    artist: track.artists.map((artist) => artist.name).join(', '),
    album: track.album?.name,
    durationSec: track.durationSec ?? undefined,
  }],
  index: 0,
  positionMs: 42_000,
  isPlaying: true,
  volume: 0.68,
  shuffle: false,
  repeat: 'off',
};

function applyFixture() {
  useConnectSettings.setState({ enabled: true });
  useConnect.setState({
    status: 'online',
    myId: devices[0]!.deviceId,
    devices,
    activeId: devices[1]!.deviceId,
    remote: { state: remoteState, atServerMs: Date.now() },
    offsetMs: 0,
  });
  mirrorPlayer.show({ tracks: [track], index: 0, playing: true, shuffle: false, repeat: 'off', volume: remoteState.volume, source: { title: 'Auden Connect', type: 'queue' }, tiers: null });
}

declare global {
  interface Window {
    __connectShotFixture: {
      apply: () => void;
      snapshot: () => { mirror: boolean; title: string | null; videoId: string | null; activeId: string | null; devices: string[] };
    };
  }
}

applyFixture();
window.__connectShotFixture = {
  apply: applyFixture,
  snapshot: () => {
    const state = useConnect.getState();
    const playerState = usePlayer.getState();
    return {
      mirror: playerState.mirror,
      title: playerState.nowPlaying?.title ?? null,
      videoId: playerState.nowPlaying?.videoId ?? null,
      activeId: state.activeId,
      devices: state.devices.map((device) => device.deviceId),
    };
  },
};

const router = createBrowserRouter([{
  element: <AppShell />,
  children: [{ path: '*', element: <div className="min-h-screen" aria-label="Auden Connect screenshot fixture" /> }],
}]);

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>,
);
