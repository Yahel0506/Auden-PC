/** A thin track in the page's ink and a round thumb. A native range underneath serves the pointer, keys and readers. */
export function Slider({ min, max, step = 1, value, onChange, label, valueText }: { min: number; max: number; step?: number; value: number; onChange: (value: number) => void; label: string; valueText?: string }) {
  const fraction = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const thumb = `calc((100% - 14px) * ${fraction})`;
  return (
    <div className="group/slider relative h-5 w-full">
      <div aria-hidden="true">
        <span className="absolute inset-x-0 top-2 h-1 rounded-pill bg-(--set-line,var(--systemQuaternary))" />
        <span className="absolute top-2 left-0 h-1 rounded-pill bg-(--set-ink,var(--systemPrimary))" style={{ width: `calc(${thumb} + 7px)` }} />
        <span className="absolute top-[3px] size-3.5 rounded-full bg-white shadow-[0_1px_4px_rgb(0_0_0/0.4)] transition-[scale] duration-150 group-hover/slider:scale-110" style={{ left: thumb }} />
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
