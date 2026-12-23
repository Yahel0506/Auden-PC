/** The phone's segmented choice (PillSegmentedControl): a grey pill track, and a raised one that slides to the choice. */
export function SegmentedPills<T extends string>({
  label,
  value,
  options,
  onChange,
  wide = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  /** As wide as what holds it, as in Settings. */
  wide?: boolean;
}) {
  const at = options.findIndex((o) => o.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        // A radio group is one Tab stop; the arrows choose within it (and Home and End its ends).
        const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        const index = (next + options.length) % options.length;
        onChange(options[index]!.value);
        // By place, not by aria-checked: a choice kept in the address is only marked after the navigation.
        event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[index]?.focus();
      }}
      className={`relative ${wide ? 'grid w-full' : 'inline-grid flex-none'} auto-cols-fr grid-flow-col rounded-pill bg-(--segmentTrack) p-1`}
    >
      {at >= 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1 rounded-pill bg-(--segmentPill) transition-transform duration-[450ms] ease-(--spring-hero) motion-reduce:transition-none"
          style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${at * 100}%)` }}
        />
      )}
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            tabIndex={active ? 0 : -1}
            aria-checked={active}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => {
              // Space picks the option; without this the app's global Space (play/pause) takes it.
              if (e.key === ' ') {
                e.preventDefault();
                onChange(option.value);
              }
            }}
            className="relative rounded-pill px-[18px] py-[9px] text-center text-[12px] leading-[14px] font-medium tracking-[0.25px] whitespace-nowrap text-primary"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
