import { t as translateUi } from '@/auden/backup/ui/i18n';
import { MdClose, MdGraphicEq, MdSend, MdThumbDown, MdThumbUp } from '@/components/icons/mobile';
import { useEffect, useMemo, useState } from 'react';
import { Menu, MenuItem, MenuSeparator } from '@/components/Menu';
import { usePlayer } from '@/state/player';
import { isSteerable, lessOfThis, moreOfThis, steerDj, stopDj } from '../session';
import { createLongPress } from './longPress';
import { useDjMenu } from './menuState';

/** How long the DJ's corner button is held for "surprise me" (Android: a long press). */
export const LONG_PRESS_MS = 500;
const MAX_REQUEST = 140;

/**
 * The DJ's button, in the queue's place while the DJ is on: a tap opens a
 * glass menu (Android DjAskMenu) with a field to say what to hear and more / less / stop; a long press is "surprise me".
 */
export function DjButton({ className, holdScreen = false }: { className?: string; /** The DJ's screen is up: it stays while the menu is open. Over a song the player stays as it is. */ holdScreen?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [hold, setHold] = useState(false);
  const [text, setText] = useState('');
  const press = useMemo(() => createLongPress(() => void steerDj(''), LONG_PRESS_MS), []);
  const ask = text.trim();
  // Only a song of the DJ's can be steered by, not its voice nor what the listener queued (Android's canSteer).
  const canSteer = usePlayer((s) => isSteerable(s.queue[s.index]?.entryId));
  const close = () => setAnchor(null);
  // The DJ's screen stays under the menu while it is open (a song starting must not take the field being typed in).
  useEffect(() => {
    useDjMenu.setState({ open: anchor !== null && hold });
    return () => useDjMenu.setState({ open: false });
  }, [anchor, hold]);

  return (
    <>
      <button
        className={className}
        aria-label={translateUi("dj_menu.auden_dj")}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        title={translateUi("dj_menu.tap_to_ask_the_dj")}
        onPointerDown={press.down}
        onPointerUp={press.cancel}
        onPointerLeave={press.cancel}
        onPointerCancel={press.cancel}
        onClick={(e) => {
          // The press that became a surprise is not also a tap.
          if (press.consumeLong()) return;
          setHold(holdScreen);
          setAnchor(e.currentTarget);
        }}
      >
        <MdGraphicEq size={18} />
      </button>
      {anchor && (
        <Menu anchor={anchor} placement="above-end" onClose={close} label={translateUi("dj_menu.auden_dj")} panelClassName="w-[280px]!">
          <form
            className="mx-3.5 my-1.5 flex items-center rounded-pill bg-(--menu-pressed) py-1.5 ps-3.5 pe-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ask) return;
              setText('');
              close();
              void steerDj(ask);
            }}
          >
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={translateUi('dj_menu.request_hint')}
              aria-label={translateUi('dj_menu.ask_the_dj')}
              maxLength={MAX_REQUEST}
              className="min-w-0 flex-1 border-0 bg-transparent text-[15px] leading-5 text-(--menu-label) outline-none placeholder:text-(--menu-secondary)"
            />
            <button
              type="submit"
              disabled={!ask}
              aria-label={translateUi('dj_menu.send')}
              className="grid size-[34px] flex-none place-items-center rounded-full text-(--menu-secondary) enabled:bg-key enabled:text-white"
            >
              <MdSend size={18} />
            </button>
          </form>
          <p className="px-[22px] pb-2 text-[12px] leading-4 text-(--menu-secondary)">{translateUi('dj_menu.request_examples')}</p>
          {canSteer && (
            <>
              <MenuSeparator />
              <MenuItem icon={<MdThumbUp />} onSelect={() => (close(), moreOfThis())}>{translateUi('dj_menu.more_like_this')}</MenuItem>
              <MenuItem icon={<MdThumbDown />} onSelect={() => (close(), lessOfThis(() => usePlayer.getState().next()))}>{translateUi('dj_menu.less_like_this')}</MenuItem>
            </>
          )}
          <MenuSeparator />
          <MenuItem destructive icon={<MdClose />} onSelect={() => (close(), stopDj())}>{translateUi('dj_menu.stop_the_dj')}</MenuItem>
        </Menu>
      )}
    </>
  );
}
