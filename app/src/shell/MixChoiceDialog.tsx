import { useEffect } from 'react';
import { MdCheck } from '@/components/icons/mobile';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { DialogButton } from '@/components/Dialog';
import { Modal } from '@/components/Modal';
import { MIX_CHOICES, type MixChoice } from '@/state/mixChoice';

const NAME: Record<MixChoice, string> = {
  AUTO: 'mix.auto',
  LOOP: 'mix.loop',
  BLEND: 'mix.blend',
  FILTER: 'mix.filter',
  BASS: 'mix.bass',
  ECHO: 'mix.echo',
  CROSSFADE: 'mix.crossfade',
  NONE: 'mix.none',
};

export const mixLabel = (choice: MixChoice) => translateUi(NAME[choice]);
/** What it sounds like. */
export const mixDetail = (choice: MixChoice) => translateUi(`${NAME[choice]}_detail`);

/**
 * The transitions there are, a line each straight on the glass (the phone's MixChoiceAlert, AUD-71): its name, what it
 * sounds like and a tick on the one chosen. Those the two songs can't take are dimmed. Choosing one closes it.
 */
export function MixChoiceDialog({ chosen, available = MIX_CHOICES, footer, dark, onChoose, onClose }: {
  chosen: MixChoice;
  available?: readonly MixChoice[];
  footer?: string;
  dark?: boolean;
  onChoose: (choice: MixChoice) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const title = translateUi('mix.transition');
  return (
    <Modal role="dialog" aria-label={title} dark={dark} onClose={onClose}>
      <h2 className="shrink-0 px-6 pt-5 pb-2 text-center type-[600_16px/20px]">{title}</h2>
      <div className="min-h-0 slim-scroll overflow-y-auto px-5" role="radiogroup" aria-label={title}>
        {MIX_CHOICES.map((choice) => {
          const selected = choice === chosen;
          return (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!available.includes(choice) && !selected}
              onClick={() => {
                onChoose(choice);
                onClose();
              }}
              className="flex w-full items-center border-t border-(--menu-separator) py-2 text-start transition-opacity duration-150 first:border-t-0 enabled:hover:opacity-70 disabled:opacity-35"
            >
              <span className="min-w-0 flex-1">
                <span className={`block ${selected ? 'type-[600_14px/19px]' : 'type-[400_14px/19px]'}`}>{mixLabel(choice)}</span>
                <span className="block type-[400_12px/16px] text-secondary">{mixDetail(choice)}</span>
              </span>
              {selected && <MdCheck size={18} aria-hidden className="ms-3 flex-none" />}
            </button>
          );
        })}
      </div>
      {footer && <p className="shrink-0 px-5 pt-3 type-[400_12px/16px] text-secondary">{footer}</p>}
      <div className="flex shrink-0 justify-end px-5 pt-3 pb-5">
        <DialogButton onClick={onClose}>{translateUi('ui.cancel')}</DialogButton>
      </div>
    </Modal>
  );
}
