import { remoteBlockedOf, useNet } from '@/auden/offline/state';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { usePlayer } from '@/state/player';
import { queryClient } from '@/lib/queryClient';
import { audenKey } from '@/auden/db/queries';
import { lyricsKeyFor } from '@/auden/lyrics/key';
import { fromStoredProvider, toStoredProvider } from '@/auden/lyrics/names';
import { listVariants, readPref } from '@/auden/lyrics/store';
import { variantToResult } from '@/auden/lyrics/variant';
import { onGranted } from './http';
import { forgetLyrics, lookupLyrics, type LyricsResult, type SourceState } from './repository';
import { useLyricsSettings } from './settings';
import { isOwnSource, type LyricsSourceId } from './sources';
import { lyricsBeside, readLyricsBeside } from '@/auden/lyrics/own';
import { useLinkVersion } from '@/auden/library/linkIndex';
import { useDownloads } from '@/playback/downloadedStore';

/** Per track: the provider the user picked in the panel, and how each provider's search went. */
interface LyricsUi {
  picked: Record<string, LyricsSourceId>;
  states: Record<string, Partial<Record<LyricsSourceId, SourceState>>>;
  pick: (videoId: string, source: LyricsSourceId | null) => void;
}

export const useLyricsUi = create<LyricsUi>()((set) => ({
  picked: {},
  states: {},
  pick: (videoId, source) =>
    set((s) => {
      const picked = { ...s.picked };
      if (source) picked[videoId] = source;
      else delete picked[videoId];
      return { picked };
    }),
}));

// A host the extension was refused for has been allowed: ask again.
onGranted(() => {
  forgetLyrics();
  void queryClient.invalidateQueries({ queryKey: ['lyrics'] });
});

// Back online: what was "nowhere" while there was no network is asked again. Lyrics already found stay as they are.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    forgetLyrics();
    void queryClient.invalidateQueries({ queryKey: ['lyrics'], predicate: (q) => !q.state.data });
  });
}

function reportState(videoId: string, source: LyricsSourceId, state: SourceState) {
  useLyricsUi.setState((s) => ({ states: { ...s.states, [videoId]: { ...s.states[videoId], [source]: state } } }));
}

/** What the panel reads from the lyrics of the playing track (the parts of a query it uses). */
export interface LyricsState {
  data: LyricsResult | null | undefined;
  isPending: boolean;
  isFetching: boolean;
  /** The lookup itself failed (not "no provider has it"): the panel offers to try again. */
  isError: boolean;
  fetchStatus: 'idle' | 'fetching' | 'paused';
  /** The key the song's saved lyrics and offset live under; null until known. */
  songKey: string | null;
  /** True when [data] was read from the song's saved lyrics, not asked of the providers. */
  saved: boolean;
  /** The provider chosen for this song (picked now, or remembered); null = "Best available". */
  chosen: LyricsSourceId | null;
}

// The network is back before it is trusted (state.ts probes it first), and a lookup in between finds nothing:
// once lookups are allowed again, those empty answers are asked anew.
useNet.subscribe((now, before) => {
  if (remoteBlockedOf(before) && !remoteBlockedOf(now)) {
    void queryClient.resetQueries({ queryKey: ['lyrics'], predicate: (q) => q.state.data === null });
  }
});

/**
 * The playing track's lyrics. The file beside the listener's own copy of the song comes before any that was not chosen
 * here (auden/lyrics/own.ts). The song's saved variant comes first and needs no network: it is the one
 * chosen for the song, and only if it is still stored. Otherwise the providers are asked: the one
 * picked now, else the one remembered for the song (falling back to the whole chain when it has
 * nothing, so a dead provider cannot leave a song without lyrics for good), else the chain. A download's
 * saved sidecar and a connected phone's answer are still read inside the lookup, after the saved variant.
 */
export function useLyrics(): LyricsState {
  const videoId = usePlayer((s) => s.nowPlaying?.videoId ?? null);
  const title = usePlayer((s) => s.nowPlaying?.title ?? '');
  const artist = usePlayer((s) => s.nowPlaying?.artist ?? '');
  const picked = useLyricsUi((s) => (videoId ? s.picked[videoId] : undefined));
  const downloadedPath = useDownloads((s) => (videoId ? (s.downloaded[videoId] ?? null) : null));
  const order = useLyricsSettings((s) => s.order.filter((id) => !s.disabled.includes(id)).join(','));
  const preferSyllables = useLyricsSettings((s) => s.preferSyllables);

  const wantsLyrics = !!videoId && !!title;
  const keyQuery = useQuery({
    queryKey: ['auden', 'lyrics-key', videoId],
    queryFn: () => lyricsKeyFor(videoId!),
    enabled: wantsLyrics,
    staleTime: Infinity,
  });
  const songKey = keyQuery.data ?? null;
  // Two queries, one per store: a write to either invalidates its own (startAudenQuerySync).
  const pref = useQuery({ queryKey: audenKey('song_lyrics_pref', songKey), queryFn: () => readPref(songKey!), enabled: !!songKey, staleTime: Infinity, retry: false });
  const variants = useQuery({ queryKey: audenKey('lyrics_variant', songKey), queryFn: () => listVariants(songKey!), enabled: !!songKey, staleTime: Infinity, retry: false });
  // A database that cannot be read must not keep the lyrics from loading: settled means answered or failed.
  const dbSettled = keyQuery.isError || (!!songKey && (pref.isFetched || pref.isError) && (variants.isFetched || variants.isError));

  const favorite = useLyricsSettings((s) => (songKey ? s.favorites[songKey] : undefined));
  // What was picked now, else the song's favourite, else what it was last set to.
  const wanted = picked ?? favorite;
  const remembered = wanted ? toStoredProvider(wanted) : (pref.data?.activeProvider ?? null);
  const stored = useMemo(() => {
    const row = remembered ? variants.data?.find((v) => v.provider === remembered) : undefined;
    return row ? variantToResult(row) : null;
  }, [remembered, variants.data]);
  const rememberedId = remembered ? fromStoredProvider(remembered) : null;
  // The words beside the listener's own file come with the song: they are what it shows, unless another was asked for here.
  // The provider the phone set by itself on a download is no such ask.
  useLinkVersion((s) => s.v);
  const playing = usePlayer((s) => s.queue[s.index]?.track ?? null);
  const beside = wantsLyrics && playing?.videoId === videoId ? lyricsBeside(playing) : null;
  const wantsFile = !!beside && (wanted ? wanted === 'folder' : remembered === null || rememberedId === 'folder' || !pref.data?.chosenAt);
  const file = useQuery({
    queryKey: ['lyrics-file', beside?.rootId ?? null, beside?.path ?? null],
    queryFn: () => readLyricsBeside(beside!),
    enabled: wantsFile,
    // The file may be written again while the app is open.
    staleTime: 0,
    retry: false,
    networkMode: 'always',
  });
  const fromFile = wantsFile ? (file.data ?? null) : null;
  const waitsForFile = wantsFile && file.isPending;
  const askable = (id: LyricsSourceId | null | undefined) => (id && !isOwnSource(id) ? id : undefined);
  const only = askable(picked) ?? (!stored ? askable(rememberedId) : undefined);
  const chosen = fromFile ? 'folder' : (picked ?? rememberedId);

  const network = useQuery<LyricsResult | null>({
    queryKey: ['lyrics', videoId, title, artist, only ?? null, downloadedPath, order, preferSyllables],
    // Not before the database has answered, or the network's answer would paint first and then switch to
    // the saved one; and not at all when a saved variant is shown.
    enabled: wantsLyrics && dbSettled && !stored && !fromFile && !waitsForFile,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    // A downloaded song has its lyrics beside it; any other waits for the network and asks when it is back.
    networkMode: downloadedPath ? 'always' : 'online',
    queryFn: async () => {
      const player = usePlayer.getState();
      const entry = player.queue[player.index];
      const durationSec = entry?.track.durationSec || player.nowPlaying?.durationSec || 0;
      const track = {
        videoId: videoId!,
        title,
        artist,
        durationMs: Math.round(durationSec * 1000),
        album: entry?.track.album?.name ?? null,
      };
      const onSource = (source: LyricsSourceId, state: SourceState) => reportState(videoId!, source, state);
      const found = await lookupLyrics(track, { ...(only && { only }), onSource });
      // A provider remembered from an earlier visit that has nothing now: the whole chain, not nothing.
      // (One picked this very session keeps its "Not on X", which is what the user asked to see.)
      if (!found && only && !picked) return lookupLyrics(track, { onSource });
      return found;
    },
  });

  // Nobody answered (no network, or every provider missed) and the song has saved lyrics it was not told to
  // use: the best of those, in the providers' order, beats an empty panel. A provider picked now keeps its "Not on X".
  const fallback = useMemo(() => {
    if (picked || !variants.data?.length) return null;
    const rank = (stored: string) => {
      const at = order.split(',').indexOf(fromStoredProvider(stored) ?? '');
      return at < 0 ? Infinity : at;
    };
    for (const row of [...variants.data].sort((a, b) => rank(a.provider) - rank(b.provider) || 0)) {
      const result = variantToResult(row);
      if (result) return result;
    }
    return null;
  }, [picked, variants.data, order]);

  if (dbSettled && fromFile) return { data: fromFile, isPending: false, isFetching: false, isError: false, fetchStatus: 'idle', songKey, saved: true, chosen };
  if (dbSettled && waitsForFile) return { data: undefined, isPending: true, isFetching: true, isError: false, fetchStatus: 'fetching', songKey, saved: false, chosen };
  if (stored) return { data: stored, isPending: false, isFetching: false, isError: false, fetchStatus: 'idle', songKey, saved: true, chosen };
  if (wantsLyrics && !dbSettled) return { data: undefined, isPending: true, isFetching: true, isError: false, fetchStatus: 'fetching', songKey, saved: false, chosen };
  if (fallback && !network.data && !network.isFetching && (network.isFetched || network.isError || network.fetchStatus === 'paused')) {
    return { data: fallback, isPending: false, isFetching: false, isError: false, fetchStatus: 'idle', songKey, saved: true, chosen };
  }
  return {
    data: network.data,
    isPending: network.isPending,
    isFetching: network.isFetching,
    isError: network.isError,
    fetchStatus: network.fetchStatus,
    songKey,
    saved: false,
    chosen,
  };
}
