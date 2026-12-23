import { useEffect, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton, dialogField } from '@/components/Dialog';
import { searchSongs } from '@/data/music/api';
import type { Track } from '@/data/music/types';
import { useMatchDialog } from '@/data/spotify/matchDialog';
import { setManualMatch } from '@/data/spotify/matches';

const artistsOf = (t: Track) => t.artists.map((a) => a.name).join(', ');

/** "Fix Spotify match": search YouTube Music, pick the right song (SpotifyMatchSheet.kt). The pick is remembered for good. */
function MatchDialog({ row, onClose }: { row: Track; onClose: () => void }) {
  const [query, setQuery] = useState([row.title, artistsOf(row)].filter(Boolean).join(' '));
  const [results, setResults] = useState<Track[] | null>(null);
  const [failed, setFailed] = useState(false);

  // The search runs as the text settles, and a late answer for an older text is dropped.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setResults([]);
      return;
    }
    let current = true;
    setResults(null);
    setFailed(false);
    const timer = setTimeout(() => {
      searchSongs(text)
        .then((found) => current && setResults(found))
        .catch(() => current && (setFailed(true), setResults([])));
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  const choose = (track: Track) => {
    if (row.spotifyId) void setManualMatch(row.spotifyId, track);
    onClose();
  };

  return (
    <Dialog
      title={translateUi('spotify_match_dialog.fix_spotify_match')}
      description={artistsOf(row) ? translateUi('spotify_match.description_by', { title: row.title, artists: artistsOf(row) }) : translateUi('spotify_match.description', { title: row.title })}
      onClose={onClose}
      actions={<DialogButton onClick={onClose}>{translateUi('playlists_actions.cancel')}</DialogButton>}
    >
      <input
        className={dialogField}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        placeholder={translateUi('spotify_match_dialog.search_youtube_music')}
        aria-label={translateUi('spotify_match_dialog.search_youtube_music')}
        autoFocus
      />
      <ul className="max-h-[320px] overflow-auto squircle-[10px] bg-quinary">
        {results === null && <li className="px-3 py-3 type-callout text-secondary">{translateUi('spotify_match_dialog.searching')}</li>}
        {results?.length === 0 && (
          <li className="px-3 py-3 type-callout text-secondary">
            {failed ? translateUi('shell_spotifymatchdialog_couldn_t_search_youtube_music') : translateUi('shell_spotifymatchdialog_nothing_found')}
          </li>
        )}
        {results?.map((track) => (
          <li key={track.videoId} className="[&+&]:border-t-[0.5px] [&+&]:border-t-divider">
            <button className="flex w-full flex-col items-start px-3 py-2 text-start hover:bg-quaternary" onClick={() => choose(track)}>
              <span className="type-body-emphasized">{track.title}</span>
              <span className="type-callout text-secondary">{[artistsOf(track), track.album?.name].filter(Boolean).join(' · ')}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** The one dialog, opened from any Spotify row's menu; mounted once in the shell. */
export function SpotifyMatchHost() {
  const open = useMatchDialog((s) => s.open);
  const hide = useMatchDialog((s) => s.hide);
  return open ? <MatchDialog row={open} onClose={hide} /> : null;
}
