import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TOOLTIP_DELAY_MS } from "@/components/ui/tooltip";

type ValuePopoverProps = {
  value: number;
  detail: string;
};

export function ValuePopover({ value, detail }: ValuePopoverProps) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={TOOLTIP_DELAY_MS}
        type="button"
        aria-label={`${value}, ${detail}`}
        className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {value}
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto px-2 py-1 font-mono text-xs tabular-nums">
        {detail}
      </PopoverContent>
    </Popover>
  );
}
