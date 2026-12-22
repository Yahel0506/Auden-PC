import { AudioLines } from 'lucide-react';

/**
 * What stands in for a cover that is not there (mobile's CoverPlaceholder / the DJ mosaic): a quiet diagonal
 * gradient with a waveform glyph. Never a letter, which would not belong to the title. Fills its parent.
 */
export function CoverPlaceholder({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 grid place-items-center bg-[linear-gradient(135deg,color-mix(in_oklab,var(--systemPrimary)_16%,var(--pageBG)),color-mix(in_oklab,var(--systemPrimary)_5%,var(--pageBG)))]${className ? ` ${className}` : ''}`}
    >
      <AudioLines className="size-[36%] text-primary opacity-50" strokeWidth={1.8} />
    </div>
  );
}
