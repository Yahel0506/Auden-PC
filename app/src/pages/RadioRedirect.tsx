import { useEffect } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { usePlayer } from '@/state/player';
import { toast } from '@/state/toast';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useRecents } from '@/auden/library/recents';

/** /radio/<videoId>: a song's radio replayed from its seed (what Recientes opens for a mix), then back to where it came from. */
export default function RadioRedirect() {
  const id = useParams().id ?? '';
  const navigate = useNavigate();
  useEffect(() => {
    if (!id) return;
    // The seed's name and cover come from the recent itself ("<song> Radio"): without them the player would show no title.
    const kept = useRecents.getState().lists.find((r) => r.kind === 'radio' && r.id === id);
    const title = kept?.title.replace(/ Radio$/, '') ?? '';
    const seed = { videoId: id, title, artists: [], album: null, durationSec: null, explicit: false, thumbnail: kept?.thumbnail ?? null, index: null, plays: null };
    void usePlayer.getState().startRadio(seed).catch(() => toast(translateUi('track_menu.radio_failed')));
    navigate(-1);
  }, [id, navigate]);
  return id ? null : <Navigate to="/home" replace />;
}
