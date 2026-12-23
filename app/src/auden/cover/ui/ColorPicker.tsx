import { useState } from 'react';
import { CoverPalette, shade } from '../design';
import { cssColor } from '../surface';
import { t } from '@/auden/backup/ui/i18n';

/**
 * The colour of whatever is being coloured, in one place, as on Android: the nine hues, the neutral ramp, and last a
 * custom slot (a native colour input, where Android has a saturation square). A ring marks the slot in use; a hue or
 * the ramp is then adjusted by the slider under the grid. Give it a new `key` to start from another colour.
 */
export function ColorPicker({ current, onPick }: { current: number; onPick: (argb: number) => void }) {
  const hues = CoverPalette.hues;
  const mono = hues.length;
  const custom = mono + 1;
  const [swatch, setSwatch] = useState(mono);
  const [level, setLevel] = useState(0.5);

  const colorAt = (s: number, k: number): number => (s >= mono ? CoverPalette.gray(k) : shade(hues[s] ?? 0, k));

  const slot = (index: number) => {
    const ring = index === swatch ? 'ring-2 ring-primary ring-offset-2 ring-offset-page' : '';
    const base = `h-[30px] w-[30px] rounded-full ${ring}`;
    if (index === custom) {
      return (
        <button
          key={index}
          type="button"
          aria-label={t('cover_creator.custom')}
          aria-pressed={swatch === custom}
          title={t('cover_creator.custom')}
          onClick={() => setSwatch(custom)}
          className={base}
          style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
        />
      );
    }
    const background = index === mono ? 'linear-gradient(90deg,#000,#fff)' : cssColor(hues[index] ?? 0);
    return (
      <button
        key={index}
        type="button"
        aria-label={index === mono ? t('cover_creator.gray') : `#${(hues[index] ?? 0).toString(16).slice(2)}`}
        aria-pressed={swatch === index}
        onClick={() => {
          setSwatch(index);
          setLevel(0.5);
          onPick(colorAt(index, 0.5));
        }}
        className={base}
        style={{ background }}
      />
    );
  };

  const hex = `#${(current & 0xffffff).toString(16).padStart(6, '0')}`;

  return (
    <div className="flex flex-col gap-3">
      {[0, 1].map((row) => (
        <div key={row} className="flex flex-wrap gap-2.5">
          {Array.from({ length: 6 }, (_, column) => row * 6 + column)
            .filter((index) => index <= custom)
            .map(slot)}
        </div>
      ))}
      {swatch === custom ? (
        <label className="flex items-center gap-3 type-callout text-secondary">
          <span>{t('cover_creator.custom')}</span>
          <input
            type="color"
            aria-label={t('cover_creator.custom')}
            value={hex}
            onChange={(e) => onPick((0xff000000 | parseInt(e.target.value.slice(1), 16)) >>> 0)}
            className="h-8 w-12 cursor-pointer squircle-[8px] border-0 bg-transparent p-0"
          />
        </label>
      ) : (
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={level}
          aria-label={t('cover_creator.brightness')}
          onChange={(e) => {
            const next = Number(e.target.value);
            setLevel(next);
            onPick(colorAt(swatch, next));
          }}
          className="w-full accent-key"
        />
      )}
    </div>
  );
}
