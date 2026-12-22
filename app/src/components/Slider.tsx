/** The app's slider (the volume's track, filled with the accent): a native range underneath for keys and readers. */
export function Slider({ min, max, step = 1, value, onChange, label }: { min: number; max: number; step?: number; value: number; onChange: (value: number) => void; label: string }) {
  const fraction = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return (
    <div className="group/slider relative flex h-5 w-full items-center">
      <div className="h-1 w-full overflow-hidden rounded-pill bg-quaternary transition-[height] duration-120 ease-in group-hover/slider:h-2 group-has-[:focus-visible]/slider:outline-2 group-has-[:focus-visible]/slider:outline-offset-2 group-has-[:focus-visible]/slider:outline-key" aria-hidden="true">
        <div className="size-full origin-left bg-key" style={{ transform: `scaleX(${fraction})` }} />
      </div>
      <input
        type="range"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
    </div>
  );
}
