/**
 * The phone's slider (Material's, as SliderRow colours it): a thick track in the page's ink, a slim upright thumb with a
 * gap either side, no ticks. A native range underneath serves keys and readers.
 */
export function Slider({ min, max, step = 1, value, onChange, label, valueText }: { min: number; max: number; step?: number; value: number; onChange: (value: number) => void; label: string; valueText?: string }) {
  const fraction = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const thumb = `calc((100% - 4px) * ${fraction})`;
  return (
    <div className="group/slider relative h-11 w-full">
      <div aria-hidden="true">
        <span className="absolute top-3.5 left-0 h-4 rounded-s-[8px] rounded-e-[2px] bg-(--set-ink,var(--systemPrimary))" style={{ width: `max(0px, ${thumb} - 6px)` }} />
        <span className="absolute top-3.5 right-0 h-4 rounded-s-[2px] rounded-e-[8px] bg-(--set-line,var(--systemQuaternary))" style={{ left: `min(100%, ${thumb} + 10px)` }} />
        <span className="absolute inset-y-0 w-1 [corner-shape:round] rounded-[2px] bg-(--set-ink,var(--systemPrimary)) transition-[scale] duration-150 group-active/slider:scale-x-50" style={{ left: thumb }} />
      </div>
      <input
        type="range"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={valueText}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
    </div>
  );
}
