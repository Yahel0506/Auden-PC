import { ArrowLeft, Check, ChevronRight, Download, FileMusic, Plus, Smartphone } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { SiSpotify, SiYoutubemusic } from 'react-icons/si';
import { useNavigate } from 'react-router';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton, dialogField } from '@/components/Dialog';
import { Artwork } from '@/components/music/Artwork';
import { useLibraryPlaylists, useSignedIn } from '@/data/music/queries';
import { fetchSpotifyPlaylistInfo } from '@/data/spotify/api';
import { toast } from '@/state/toast';
import { importFiles, newPlaylist, saveSpotifyToDevice, saveYouTubeToDevice } from '../actions';
import { setPlaylistDetails } from '../store';
import { spotifyPlaylistIdOf, useNewPlaylistFlow, youTubeMusicLinkBrowseId } from './newPlaylistFlow';

/** The same files the Playlists tab takes. */
const ACCEPT = '.m3u,.m3u8,.xspf,.json,.auden.json';

type Step = 'root' | 'create' | 'source' | 'destination' | 'spotify' | 'youtube' | 'results';
type Source = 'file' | 'spotify' | 'youtube';

/** What a finished Spotify import left behind: the playlist, how many songs matched, and the ones that did not. */
interface SpotifyResult {
  playlistId: string;
  matched: number;
  missing: string[];
}

/** The step before each step, for its Back arrow. Results has none: it ends in Done or Open playlist. */
const BACK: Record<Step, Step | null> = {
  root: null,
  create: 'root',
  source: 'root',
  destination: 'source',
  spotify: 'destination',
  youtube: 'destination',
  results: null,
};

const placeOf = (id: string) => `/local/playlist/${encodeURIComponent(id)}`;

/**
 * Mounted once in the app shell: a closed flow renders nothing, and an open one starts again at its first step each
 * time (the body unmounts on close).
 */
export function NewPlaylistDialog() {
  const isOpen = useNewPlaylistFlow((s) => s.isOpen);
  return isOpen ? <FlowBody /> : null;
}

/**
 * Making a playlist, as a few small decisions in the order they are made (the phone's NewPlaylistFlow):
 *
 * 1. Make a new one, or bring one in.
 * 2. New: its name and an optional description.
 *    Import: from a file, from Spotify or from YouTube Music, then where to keep it (this device only on PC).
 *
 * Each step is a card list with its own choices and a way back. Creating and importing both end on the new playlist.
 */
function FlowBody() {
  const close = useNewPlaylistFlow((s) => s.close);
  const navigate = useNavigate();
  const signedIn = useSignedIn();
  const library = useLibraryPlaylists();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('root');
  const [source, setSource] = useState<Source>('file');
  const [online, setOnline] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [spotifyLink, setSpotifyLink] = useState('');
  const [youTubeLink, setYouTubeLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SpotifyResult | null>(null);

  const go = (next: Step) => {
    setError(null);
    setStep(next);
  };
  // A running save keeps the flow open: its progress is on the jobs banner, and its result comes back here.
  const dismiss = () => {
    if (!busy) close();
  };
  const openPlaylist = (id: string) => {
    close();
    navigate(placeOf(id));
  };

  const create = async () => {
    const title = name.trim();
    if (!title) return;
    const id = await newPlaylist([], title);
    if (!id) return;
    const details = note.trim();
    if (details) await setPlaylistDetails(id, { title, note: details });
    openPlaylist(id);
  };

  const pickFiles = (picked: File[]) => {
    if (!picked.length) return;
    close();
    void importFiles(picked, { online }).then((id) => {
      if (id) navigate(placeOf(id));
      else toast(translateUi('playlists_actions.import_failed'));
    });
  };

  const spotifyId = spotifyPlaylistIdOf(spotifyLink);
  const importSpotify = async () => {
    if (!spotifyId) {
      setError(translateUi('spotify_import.invalid'));
      return;
    }
    setBusy(true);
    setError(null);
    // The saver names a Spotify copy only from the title it is given, so the playlist's own name is read first.
    const info = await fetchSpotifyPlaylistInfo(spotifyId).catch(() => null);
    const outcome = await saveSpotifyToDevice(spotifyId, info?.name || translateUi('spotify_import.default_title'), info?.imageUrl ?? null);
    setBusy(false);
    if ('failed' in outcome) {
      setError(outcome.failed);
      return;
    }
    setResult({ playlistId: outcome.playlistId, matched: outcome.matched ?? 0, missing: outcome.missing ?? [] });
    setStep('results');
  };

  const youTubeId = youTubeMusicLinkBrowseId(youTubeLink);
  const importYouTube = async (browseId: string, title: string, thumbnail: string | null) => {
    setBusy(true);
    const outcome = await saveYouTubeToDevice(browseId, title, thumbnail);
    setBusy(false);
    if ('failed' in outcome) {
      toast(outcome.failed);
      return;
    }
    openPlaylist(outcome.playlistId);
  };

  const chooseSource = (picked: Source) => {
    setSource(picked);
    go('destination');
  };
  const continueImport = () => {
    if (source === 'file') fileInput.current?.click();
    else go(source === 'spotify' ? 'spotify' : 'youtube');
  };

  const cancel = <DialogButton onClick={dismiss} disabled={busy}>{translateUi('new_playlist_flow.cancel')}</DialogButton>;
  let heading: string;
  let body: ReactNode;
  let actions: ReactNode;

  switch (step) {
    case 'root':
      heading = translateUi('new_playlist_flow.title');
      body = (
        <div className="flex flex-col gap-1">
          <Choice icon={<Plus size={20} />} title={translateUi('new_playlist_flow.create_new')} subtitle={translateUi('new_playlist_flow.create_new_sub')} onSelect={() => go('create')} />
          <Choice icon={<Download size={20} />} title={translateUi('new_playlist_flow.import')} subtitle={translateUi('new_playlist_flow.import_sub')} onSelect={() => go('source')} />
        </div>
      );
      actions = cancel;
      break;

    case 'create':
      heading = translateUi('new_playlist_flow.create_new');
      body = (
        <div className="flex flex-col gap-2">
          <input
            autoFocus
            className={dialogField}
            placeholder={translateUi('new_playlist_flow.name')}
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void create()}
          />
          <input
            className={dialogField}
            placeholder={translateUi('new_playlist_flow.description')}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void create()}
          />
        </div>
      );
      actions = (
        <>
          {cancel}
          <DialogButton tone="primary" disabled={!name.trim()} onClick={() => void create()}>{translateUi('new_playlist_flow.create')}</DialogButton>
        </>
      );
      break;

    case 'source':
      heading = translateUi('new_playlist_flow.import_from');
      body = (
        <div className="flex flex-col gap-1">
          <Choice icon={<FileMusic size={20} />} title={translateUi('new_playlist_flow.src_file')} subtitle={translateUi('new_playlist_flow.src_file_sub')} onSelect={() => chooseSource('file')} />
          <Choice
            icon={<SiYoutubemusic size={20} color="#ff0000" />}
            title={translateUi('new_playlist_flow.src_yt')}
            subtitle={translateUi(signedIn ? 'new_playlist_flow.src_yt_sub' : 'new_playlist_flow.src_yt_link_only_sub')}
            onSelect={() => chooseSource('youtube')}
          />
          <Choice icon={<SiSpotify size={20} color="#1ed760" />} title={translateUi('new_playlist_flow.src_spotify')} subtitle={translateUi('new_playlist_flow.src_spotify_sub')} onSelect={() => chooseSource('spotify')} />
        </div>
      );
      actions = cancel;
      break;

    case 'destination':
      heading = translateUi('new_playlist_flow.import_to');
      body = (
        <div className="flex flex-col gap-2">
          <Choice icon={<Smartphone size={20} />} title={translateUi('new_playlist_flow.dest_device')} subtitle={translateUi('new_playlist_flow.dest_device_sub')} selected />
          {source === 'file' && (
            <label className="flex items-center gap-2 px-3 type-callout text-secondary">
              <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} />
              {translateUi('playlists_tab.search_youtube_for_unmatched_songs')}
            </label>
          )}
        </div>
      );
      actions = (
        <>
          {cancel}
          <DialogButton tone="primary" onClick={continueImport}>{translateUi('new_playlist_flow.continue')}</DialogButton>
        </>
      );
      break;

    case 'spotify':
      heading = translateUi('spotify_import.title');
      body = (
        <div className="flex flex-col gap-2">
          <p className="type-callout text-secondary">{translateUi('spotify_import.description')}</p>
          <input
            autoFocus
            className={dialogField}
            placeholder={translateUi('spotify_import.hint')}
            value={spotifyLink}
            disabled={busy}
            onChange={(e) => {
              setSpotifyLink(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && spotifyLink.trim() && !busy) void importSpotify();
            }}
          />
          {busy && <p className="type-callout text-secondary">{translateUi('spotify_import.fetching')}</p>}
          {error && <p role="alert" className="type-callout text-destructive">{error}</p>}
        </div>
      );
      actions = (
        <>
          {cancel}
          <DialogButton tone="primary" disabled={!spotifyLink.trim() || busy} onClick={() => void importSpotify()}>{translateUi('spotify_import.button')}</DialogButton>
        </>
      );
      break;

    case 'youtube': {
      const playlists = signedIn ? (library.data ?? []) : [];
      heading = translateUi('new_playlist_flow.pick_yt_playlist');
      body = (
        <div className="flex flex-col gap-2">
          <input
            autoFocus
            className={dialogField}
            placeholder={translateUi('new_playlist_flow.paste_yt_link')}
            value={youTubeLink}
            disabled={busy}
            onChange={(e) => setYouTubeLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && youTubeId && !busy) void importYouTube(youTubeId, '', null);
            }}
          />
          {playlists.length > 0 && (
            <>
              <p className="pt-2 type-callout-emphasized uppercase text-secondary">{translateUi('new_playlist_flow.or_yours')}</p>
              <ul className="max-h-[240px] overflow-y-auto">
                {playlists.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void importYouTube(item.id, item.title, item.thumbnail)}
                      className="flex w-full items-center gap-3 rounded-[10px] px-2 py-2 text-left hover:bg-quinary disabled:opacity-50"
                    >
                      <span className="w-10 shrink-0">
                        <Artwork src={item.thumbnail} displayWidth={40} radius="var(--radius-artwork-small)" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate type-body-emphasized text-primary">{item.title}</span>
                        {item.subtitle && <span className="block truncate type-callout text-secondary">{item.subtitle}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      );
      actions = (
        <>
          {cancel}
          <DialogButton tone="primary" disabled={!youTubeId || busy} onClick={() => youTubeId && void importYouTube(youTubeId, '', null)}>{translateUi('new_playlist_flow.import_link')}</DialogButton>
        </>
      );
      break;
    }

    case 'results':
      heading = translateUi('spotify_import.summary', { matched: result?.matched ?? 0, missing: result?.missing.length ?? 0 });
      body = result && result.missing.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="type-callout-emphasized text-secondary">{translateUi('spotify_import.not_found_heading')}</p>
          <ul className="max-h-[200px] overflow-y-auto rounded-[10px] bg-quinary px-3 py-2">
            {result.missing.map((label, i) => (
              <li key={i} className="truncate py-0.5 type-callout text-primary">{label}</li>
            ))}
          </ul>
        </div>
      );
      actions = (
        <>
          <DialogButton onClick={() => close()}>{translateUi('new_playlist_flow.done')}</DialogButton>
          <DialogButton tone="primary" onClick={() => result && openPlaylist(result.playlistId)}>{translateUi('new_playlist_flow.open_playlist')}</DialogButton>
        </>
      );
      break;
  }

  const back = BACK[step];
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept={ACCEPT}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = '';
          pickFiles(picked);
        }}
      />
      <Dialog title={heading} onClose={dismiss} actions={actions}>
        {back && (
          <button
            type="button"
            aria-label={translateUi('new_playlist_flow.back')}
            onClick={() => go(back)}
            className="-mt-1 -ml-1 grid size-7 place-items-center self-start rounded-full text-secondary hover:bg-quinary"
          >
            <ArrowLeft size={18} aria-hidden />
          </button>
        )}
        {body}
      </Dialog>
    </>
  );
}

/**
 * One choice as a row: its icon, what it is called and one line on what it does, and at the end a chevron when it
 * leads on or a tick when it is the one in use. Without [onSelect] it is a row that only shows what is chosen.
 */
function Choice({
  icon,
  title,
  subtitle,
  onSelect,
  selected = false,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onSelect?: () => void;
  selected?: boolean;
}) {
  const content = (
    <>
      <span className="grid size-8 shrink-0 place-items-center text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block type-body-emphasized text-primary">{title}</span>
        <span className="block type-callout text-secondary">{subtitle}</span>
      </span>
      {selected ? <Check size={18} className="shrink-0 text-key" aria-hidden /> : onSelect && <ChevronRight size={14} className="shrink-0 text-tertiary" aria-hidden />}
    </>
  );
  const row = 'flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left';
  return onSelect ? (
    <button type="button" onClick={onSelect} className={`${row} hover:bg-quinary`}>
      {content}
    </button>
  ) : (
    <div className={row}>{content}</div>
  );
}
