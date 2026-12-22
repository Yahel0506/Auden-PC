/** The settings' segmented choice: a pill track with the chosen option raised. */
export function SegmentedPills<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        // A radio group is one Tab stop; the arrows choose within it (and Home and End its ends).
        const at = options.findIndex((o) => o.value === value);
        const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        const option = options[(next + options.length) % options.length]!;
        onChange(option.value);
        // React clears currentTarget once the handler returns.
        const group = event.currentTarget;
        requestAnimationFrame(() => group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
      }}
      className="inline-flex flex-none items-center gap-0.5 rounded-pill bg-quaternary p-[3px]"
    >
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
            className={`rounded-pill px-3 py-1 type-callout-emphasized transition-[background-color,color,box-shadow] duration-150 ${
              active
                ? 'bg-page text-primary shadow-[0_1px_4px_rgb(0_0_0/0.22)]'
                : 'text-secondary hover:text-primary'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
