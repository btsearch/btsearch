import { cn } from "@/lib/utils";

type MobileFilterOption<TValue extends string> = {
  value: TValue;
  label: string;
  count?: string | null;
};

type MobileFilterOptionsProps<TValue extends string> = {
  label: string;
  value: TValue;
  options: readonly MobileFilterOption<TValue>[];
  onChange: (value: TValue) => void;
};

const OPTION_CLASS = cn(
  "flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm transition-colors",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
);

export function MobileFilterOptions<TValue extends string>({ label, value, options, onChange }: MobileFilterOptionsProps<TValue>) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1">
      {options.map((option) => {
        const isShown = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isShown}
            className={cn(OPTION_CLASS, isShown ? "bg-primary/10 text-primary" : "hover:bg-muted")}
            onClick={() => onChange(option.value)}
          >
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {option.count ? <span className="text-xs tabular-nums">{option.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
